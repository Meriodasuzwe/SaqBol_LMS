'''Offline extractor. Read a pinned PDF from stdin, never persist applicant rows.'''
import hashlib
import io
import json
import re
import sys
from collections import Counter, defaultdict

if __package__:
    from .grant_sources import SOURCES
else:
    from grant_sources import SOURCES


def check(condition, page):
    if not condition:
        raise ValueError(f'Unexpected grant table on page {page}')


def extract(year, pages):
    _, _, appendix, end, counts = SOURCES[year]
    rows = []
    track = ''
    current = None
    # Table boundaries are headings, not page breaks. Names may span several lines.
    for page, text in enumerate(pages, 1):
        if page > end:
            break
        lines = [' '.join(line.split()) for line in text.splitlines() if line.strip()]
        if lines and lines[0] == str(page):
            lines.pop(0)
        if page >= appendix:
            continue
        for line in lines:
            if line in ('ПРОФИЛЬНАЯ МАГИСТРАТУРА', 'НАУЧНО-ПЕДАГОГИЧЕСКАЯ МАГИСТРАТУРА'):
                track = 'profile' if line.startswith('ПРОФ') else 'scientific'
                current = None
                continue
            heading = re.match(r'^[МM](\d{3})( \(KZ-HKG-538\))? - (.+)', line)
            if heading:
                check(track, page)
                code, branch, title = heading.groups()
                current = dict(program='M'+code, title=title, track=track, page=page,
                               scope='branch' if branch else 'general',
                               university='538' if branch else '', table=False, lines=[])
                rows.append(current)
            elif current and line.startswith('№'):
                check(not current['table'], page)
                current['table'] = True
            elif current and not current['table']:
                if re.match(r'^\d{3} - ', line):
                    current['university'] = line[:3]
                    if current['scope'] != 'branch':
                        current['scope'] = 'university'
                elif not current['university'] and not re.search(r'балл|сертификат|^Итого|параметры|GPA', line, re.I):
                    current['title'] += ' ' + line
            elif current:
                current['lines'].append(line)

    for row in rows:
        page = row['page']
        check(row.pop('table'), page)
        data = '\n'.join(row.pop('lines'))
        parts = re.split(r'(?m)^(\d+) \d{6,}\b', data)
        check(len(parts) > 1 and not parts[0].strip(), page)
        scores, places = Counter(), Counter()
        previous = 70 if row['track'] == 'profile' else 150
        for index, (number, body) in enumerate(zip(parts[1::2], parts[2::2]), 1):
            values = re.findall(r'\b\d+\b', body)
            general = row['scope'] == 'general'
            check(int(number) == index and len(values) == (2 if general else 1), page)
            points = int(values[0])
            university = values[-1] if general else row['university']
            check(0 <= points <= previous and len(university) == 3, page)
            scores[str(points)] += 1
            places[university] += 1
            previous = points
        row.update(recipients=sum(scores.values()), scores=dict(scores), places=dict(places))

    # Appendices without test scores contain the programme and institution at line end.
    extra = defaultdict(Counter)
    for page in range(appendix, end+1):
        for line in pages[page-1].splitlines():
            entry = re.search(r'^\s*\d+\s+.+?[МM](\d{3})\s*\((?:RU-)?(\d{3})\)\s*$', line)
            if entry:
                extra['M'+entry[1]][entry[2]] += 1
    for code, places in extra.items():
        rows.append(dict(program=code, title='', track='unknown' if year == 2024 else 'scientific',
                         scope='international' if year == 2024 else 'branch_unscored',
                         university='', page=appendix, scores={}, places=dict(places),
                         recipients=sum(places.values())))
    titles = {r['program']: r['title'] for r in rows if r['scope'] == 'general'}
    for row in rows:
        if not row['title']:
            row['title'] = titles[row['program']]
        check(not re.search(r'GPA|параметры|[0-9]{5}', row['title']), row['page'])
    totals = Counter()
    for row in rows:
        key = 'unscored' if not row['scores'] else 'branch' if row['scope']=='branch' else row['track']
        totals[key] += row['recipients']
    check(tuple(totals[k] for k in ('profile','scientific','branch','unscored')) == counts, end)
    return rows


def main():
    from pypdf import PdfReader

    year = int(sys.argv[1])
    raw = sys.stdin.buffer.read()
    if hashlib.sha256(raw).hexdigest() != SOURCES[year][1]:
        raise ValueError('PDF does not match the reviewed source')
    reader = PdfReader(io.BytesIO(raw))
    pages = [reader.pages[i].extract_text() for i in range(SOURCES[year][3])]
    rows = extract(year, pages)
    with open(sys.argv[2], 'w', encoding='utf8', newline='\n') as out:
        out.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, sort_keys=True) for r in rows) + '\n]\n')


if __name__ == '__main__':
    main()
