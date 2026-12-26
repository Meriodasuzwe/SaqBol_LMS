"""Versioned server configuration. Binding content is a separate explicit action."""
from copy import deepcopy
from django.conf import settings
from .grading import KT_PROFILE_SCORING_VERSION


SCIENTIFIC_VERSION = 'kt_scientific_sample_v1'

_PROFILE_SECTIONS = [
    {'id': 'first_subject', 'title': 'Алгоритмы и структуры данных', 'response_type': 'single',
     'question_count': 30, 'max_points': 30},
    {'id': 'second_subject', 'title': 'Базы данных', 'response_type': 'multiple',
     'question_count': 20, 'max_points': 40},
]
_PROFILE = {
    'id': 'm094_profile_ru_v1', 'version': 1, 'format': 'profile',
    'program': {'code': 'M094', 'title': 'Информационные технологии'}, 'language': 'ru',
    'title': 'Профильная магистратура · M094', 'duration_seconds': 6000,
    'total_questions': 50, 'max_points': 70, 'scoring_version': KT_PROFILE_SCORING_VERSION,
    'sections': _PROFILE_SECTIONS, 'is_demo': False,
}


def configurations():
    profile = deepcopy(_PROFILE)
    kazakh = {
        **deepcopy(_PROFILE), 'id': 'm094_profile_kk_v1', 'language': 'kk',
        'program': {'code': 'M094', 'title': 'Ақпараттық технологиялар'},
        'title': 'Бейіндік магистратура · M094',
        'sections': [
            {**deepcopy(_PROFILE_SECTIONS[0]), 'title': 'Алгоритмдер және деректер құрылымы'},
            {**deepcopy(_PROFILE_SECTIONS[1]), 'title': 'Деректер базасы'},
        ],
    }
    scientific = {
        **deepcopy(_PROFILE), 'id': 'm094_scientific_ru_v1', 'format': 'scientific',
        'title': 'Научно-педагогическая магистратура · M094', 'duration_seconds': 14100,
        'total_questions': 130, 'max_points': 150, 'scoring_version': SCIENTIFIC_VERSION,
        'sections': [
            {'id': 'english', 'title': 'Английский язык', 'response_type': 'single', 'question_count': 50, 'max_points': 50},
            {'id': 'readiness', 'title': 'Тест на определение готовности к обучению', 'response_type': 'single', 'question_count': 30, 'max_points': 30},
            *deepcopy(_PROFILE_SECTIONS),
        ],
        'unavailable_reason': 'Полный учебный формат пока не подключён.',
    }
    demo = {
        **deepcopy(_PROFILE), 'id': 'm094_profile_ru_demo_v1', 'is_demo': True,
        'title': 'Демонстрация двух профильных предметов', 'duration_seconds': None,
        'notice': 'Искусственные данные. Не официальный банк и не полный научно-педагогический пробник. Без экзаменационного таймера.',
    }
    if not getattr(settings, 'EXAM_DEMO_ENABLED', False):
        demo['unavailable_reason'] = 'Техническая демонстрация отключена в этом окружении.'
    # A deployment must explicitly opt a supported profile into the bank.
    # Unknown keys/modes fail closed; they never silently choose legacy content.
    modes = getattr(settings, 'EXAM_SOURCE_MODES', {})
    scientific_kk = {
        **deepcopy(scientific), 'id': 'm094_scientific_kk_v1', 'language': 'kk',
        'title': 'Ғылыми-педагогикалық магистратура · M094', 'program': kazakh['program'],
        'sections': [
            {**scientific['sections'][0], 'title': 'Ағылшын тілі'},
            {**scientific['sections'][1], 'title': 'Оқуға дайындығын анықтау тесті'},
            *deepcopy(kazakh['sections']),
        ],
    }
    allowed_keys = {profile['id'], kazakh['id'], scientific['id'], scientific_kk['id']}
    valid_mapping = type(modes) is dict and set(modes) <= allowed_keys
    for item in (profile, kazakh):
        wanted = modes.get(item['id'], 'legacy_quiz') if valid_mapping else None
        if type(wanted) is not str or wanted not in ('legacy_quiz', 'question_bank'):
            item['content_source'] = 'invalid'
            item['unavailable_reason'] = 'Некорректно настроен источник вопросов экзамена.'
        else:
            item['content_source'] = wanted
            if wanted == 'question_bank':
                from .exam_blueprint import VERSION
                item['blueprint_version'] = VERSION
    full = [scientific]
    if valid_mapping:
        from .exam_blueprint import VERSION
        for item in (scientific, scientific_kk):
            if modes.get(item['id']) == 'question_bank':
                item.pop('unavailable_reason')
                item.update(content_source='question_bank', blueprint_version=VERSION)
                if item is scientific_kk:
                    full.append(item)
    return [profile, kazakh, *full, demo]


def get_configuration(key):
    return next((item for item in configurations() if item['id'] == key), None)
