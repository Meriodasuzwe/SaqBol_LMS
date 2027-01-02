"""Read the derived PostgreSQL index without trusting it as an answer key."""
from collections import defaultdict, namedtuple
from django.db import connection
from django.db.models.expressions import RawSQL
from rest_framework.exceptions import ValidationError


Candidate = namedtuple('Candidate', 'pk material_id')


def installed():
    if connection.vendor != 'postgresql':
        return False
    with connection.cursor() as cursor:
        cursor.execute("SELECT to_regclass('quizzes_exam_pool') IS NOT NULL")
        return cursor.fetchone()[0]


def mark_checked(rows):
    """Caller holds the question locks and has validated these exact rows."""
    if not installed():
        return
    with connection.cursor() as cursor:
        cursor.execute("""
            UPDATE quizzes_exam_pool p SET checked = true
              FROM unnest(%s::bigint[], %s::integer[]) AS batch(id, revision)
             WHERE p.id = batch.id AND p.revision = batch.revision AND NOT checked
        """, [[row.pk for row in rows], [row.revision for row in rows]])


def checked_versions(rows):
    # Called after the selected question rows are locked, never before.
    if not rows or not installed():
        return {}
    with connection.cursor() as cursor:
        cursor.execute("SELECT id, revision FROM quizzes_exam_pool WHERE checked AND id = ANY(%s)",
                       [[row.pk for row in rows]])
        return dict(cursor.fetchall())


def pending(query):
    return query.filter(pk__in=RawSQL('SELECT id FROM quizzes_exam_pool WHERE NOT checked', ()))


def candidates(query, language, *, common, counts_only):
    from .exam_bank_selection import checked_candidates
    groups, counts, invalid = defaultdict(list), defaultdict(int), []
    if installed():
        if common:
            where = "((language = %s AND subject = 'readiness') OR (language = 'en' AND subject = 'english'))"
        else:
            where = "language = %s AND subject IN ('first_subject','second_subject')"
        if counts_only:
            sql = "SELECT topic, difficulty, material, available FROM quizzes_exam_counts WHERE available > 0 AND " + where
        else:
            sql = ("SELECT topic, difficulty, material, array_agg(id ORDER BY id) "
                   "FROM quizzes_exam_pool WHERE checked AND " + where +
                   " GROUP BY topic, difficulty, material")
        # Capture pending IDs in the same statement snapshot as the grouped
        # data. An edit between queries must not count a question twice.
        sql += (" UNION ALL SELECT NULL, NULL, NULL, " +
                ("id" if counts_only else "ARRAY[id]") +
                " FROM quizzes_exam_pool WHERE NOT checked AND " + where)
        unchecked = []
        with connection.cursor() as cursor:
            cursor.execute(sql, [language, language])
            for topic, level, material, value in cursor.fetchall():
                if topic is None:
                    unchecked.append(value if counts_only else value[0])
                    continue
                key = (topic, level)
                if counts_only:
                    counts[key] += value
                    if common:
                        # Availability needs group sizes, never real IDs. No rule
                        # consumes more than 18 members of a single group.
                        groups[key].extend(Candidate(i, material or None) for i in range(min(value, 18)))
                else:
                    counts[key] += len(value)
                    groups[key].extend(Candidate(pk, material or None) for pk in value)
        query = query.filter(pk__in=unchecked)

    # SQLite, pre-migration deployments and direct imports remain fail-closed:
    # validate every candidate that has no persisted check.
    for row, errors in checked_candidates(query, lock=False):
        if errors is not None:
            invalid.append({'question_id': row.pk, 'fields': errors})
            continue
        key = row.exam_topic_code, row.difficulty
        counts[key] += 1
        groups[key].append(Candidate(row.pk, str(row.material_id) if row.material_id else None))
    return groups, counts, invalid


def load_selection(query, selected, groups):
    """Lock only the draw, in PK order. A concurrent withdrawal cannot slip in."""
    from .exam_bank_selection import checked_candidates
    ids = {q.pk for q in selected}
    expected = {q.pk: key for key, rows in groups.items() for q in rows if q.pk in ids}
    found = {}
    for row, errors in checked_candidates(query.filter(pk__in=ids), lock=True):
        if errors is None and expected[row.pk] == (row.exam_topic_code, row.difficulty):
            found[row.pk] = row
    if len(ids) != len(selected) or any(
        q.pk not in found or str(found[q.pk].material_id) != str(q.material_id) for q in selected
    ):
        raise ValidationError('Bank changed during selection')
    return [found[q.pk] for q in selected]
