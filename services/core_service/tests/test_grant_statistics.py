from io import StringIO

import pytest
from django.core.management import call_command, CommandError

from analytics.models import GrantStatistics
from analytics.extract_grants import extract


@pytest.mark.django_db
def test_all_summer_grants(client):
    def run(**opts):
        call_command('import_grants', stdout=StringIO(), **opts)

    run()
    lists = GrantStatistics.objects.all()
    assert not lists.exists()
    run(apply=True)
    run(apply=True)
    assert lists.count() == 1128
    assert sum(x.recipients for x in lists) == 147+8000+51+283+9384+3+26+401+8934+9+40
    for year, track, number, low, high in [
        (2024, 'profile', 29, 30, 46), (2024, 'scientific', 855, 99, 132),
        (2025, 'profile', 38, 30, 47), (2025, 'scientific', 837, 103, 132),
        (2026, 'profile', 55, 36, 61), (2026, 'scientific', 734, 113, 136),
    ]:
        record = lists.get(year=year, program='M094', scope='general', track=track)
        stats = record.statistics
        assert record.recipients == number
        assert (stats['minimum'], stats['maximum']) == (low, high)
        assert low <= stats['median'] <= high
    assert lists.get(year=2025, program='M094', scope='branch_unscored').statistics is None
    response = client.get('/analytics/grants/')
    assert response.status_code == 200
    data = response.json()
    programs = {p['code']: p for p in data['programs']}
    assert len(programs) == 131
    assert set(data['sources']) == {'2024', '2025', '2026'}
    assert sum(len(p[t]) for p in programs.values() for t in ('scientific', 'profile')) == 450
    assert any(not p['profile'] for p in programs.values())
    scientific = programs['M094']['scientific']
    assert [s['minimum'] for s in scientific] == [99, 103, 113]
    assert [s['minimum'] for s in programs['M094']['profile']] == [30, 30, 36]
    assert scientific[-1]['recipients'] == 734
    assert set(scientific[-1]) == {'year', 'page', 'minimum', 'maximum', 'median', 'mean', 'recipients'}
    assert client.post('/analytics/grants/').status_code == 405
    lists.filter(year=2024).delete()
    lists.filter(year=2026, program='M094', scope='general').update(title='edited')
    with pytest.raises(CommandError, match='Conflicting'):
        run(apply=True)
    assert not lists.filter(year=2024).exists()


def test_histogram_and_pdf_tables(monkeypatch):
    from analytics.grant_sources import SOURCES

    monkeypatch.setitem(SOURCES, 2026, ('', '', 3, 3, (4, 1, 0, 1)))
    pages = [
        '1\nПРОФИЛЬНАЯ МАГИСТРАТУРА\nM094 - IT\n№ ИКТ\n1 00000001 Example\n50 001\n2 00000002 Example 42 001',
        '2\n3 00000003 Example 40 002\n4 00000004 Example 40 002\nНАУЧНО-ПЕДАГОГИЧЕСКАЯ МАГИСТРАТУРА\n'
        'M094 - IT\n002 - University\n№ ИКТ\n1 00000005 Example 90',
        '3\n1 Example M094 (RU-531)',
    ]
    records = extract(2026, pages)
    assert 'Example' not in str(records) and '00000001' not in str(records)
    assert records[0]['places'] == {'001': 2, '002': 2}
    assert GrantStatistics(**records[0]).statistics == dict(minimum=40, maximum=50, mean=43, median=41)
    assert records[1]['scope'] == 'university'
    assert records[2]['scores'] == {}
    for bad in ['9 00000001', '1 missing']:
        with pytest.raises(ValueError):
            extract(2026, [pages[0].replace('1 00000001', bad), *pages[1:]])


@pytest.mark.django_db
def test_grant_goal_does_not_select_an_unrelated_course(django_user_model):
    from rest_framework.test import APIClient
    from courses.models import Program

    call_command('load_m094_catalog', stdout=StringIO())
    call_command('import_grants', apply=True, stdout=StringIO())
    learner = django_user_model.objects.create_user(username='grant_learner')
    client = APIClient()
    url = '/courses/preparation/'
    goals = url + '?goals=1'
    goal = {'total': 120, 'format': 'scientific'}
    data = {'language': 'kk', 'program_code': 'M001', 'goal': goal}
    assert client.put(goals, data, format='json').status_code in (401, 403)
    client.force_authenticate(learner)
    assert client.put(goals, data, format='json').json()['preference'] == data
    assert not Program.objects.filter(code='M001').exists()
    assert client.get(url).json()['preference'] is None
    study = dict(program_code='M094', language='kk')
    assert client.put(url, study, format='json').json() == study
    assert client.get(goals).json()['preference'] == data
    for invalid in [dict(data, program_code='M999'), dict(data, goal=dict(format='profile', total=60)),
                    dict(data, goal=dict(goal, grant_program='M001'))]:
        assert client.put(goals, invalid, format='json').status_code == 400
    assert client.put(goals, dict(data, goal=None), format='json').json()['preference'] == study
    for mode, target, minimum in [('scientific', 120, 113), ('profile', 60, 36)]:
        payload = dict(study, goal=dict(format=mode, total=target))
        response = client.put(goals, payload, format='json').json()
        assert response['reference'] == {'year': 2026, 'minimum': minimum}
        assert client.get(goals).json()['preference'] == payload
    client.force_authenticate(django_user_model.objects.create_user(username='other_grant_learner'))
    assert client.get(goals).json()['preference'] is None
