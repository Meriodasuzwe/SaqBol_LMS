from rest_framework.exceptions import ValidationError

# TGO specification supplied by the owner, effective from 2024.
# English sample sections are editorial labels, not exam quotas.
TOPICS = [
    dict(subject='readiness', code=f'TGO-{n:02}', title=title, quotas=quotas, material='text')
    for n, (title, quotas) in enumerate([
        ('Сравнение величин', {'A': 2, 'B': 1}),
        ('Уравнения, неравенства, геометрия и текстовые задачи', {'A': 1, 'B': 3, 'C': 4}),
        ('Таблицы, диаграммы, схемы и тексты', {'A': 1, 'B': 2, 'C': 1}),
        ('Заполнение пропусков в тексте', {'A': 2, 'B': 1}),
        ('Понимание и анализ текста', {'A': 3, 'B': 5, 'C': 1}),
        ('Анализ информации из разных источников', {'C': 3}),
    ], 1)
] + [
    dict(subject='english', code='EN-LISTEN', title='Listening', material='audio'),
    dict(subject='english', code='EN-GRAM', title='Grammar and vocabulary', material=None),
    dict(subject='english', code='EN-READ', title='Reading', material='text'),
]
RULES = {rule['code']: rule for rule in TOPICS}


def valid_language(subject, language):
    return language in (['en'] if subject == 'english' else ['ru', 'kk'])


def validate_common(value, material):
    rule = RULES.get(value('exam_topic_code'))
    if not rule or rule['subject'] != value('subject'):
        raise ValidationError({'exam_topic_code': 'Выберите раздел предмета.'})
    if not valid_language(rule['subject'], value('language')) or value('usage') != 'exam':
        raise ValidationError({'language': 'Проверьте язык и назначение вопроса.'})
    if rule['subject'] == 'readiness':
        if value('difficulty') not in rule['quotas']:
            raise ValidationError({'difficulty': 'Уровень не соответствует теме ТГО.'})
        if len(value('choices')) not in (4, 5):
            raise ValidationError({'choices': 'Для ТГО нужны 4 или 5 вариантов.'})
    elif value('difficulty'):
        raise ValidationError({'difficulty': 'Для английского уровни пока не заданы.'})
    if material:
        if (not rule['material'] or material.topic_code != rule['code']
                or material.language != value('language')):
            raise ValidationError({'material_id': 'Материал не соответствует разделу или языку.'})
    elif rule['code'] in ('EN-LISTEN', 'EN-READ'):
        raise ValidationError({'material_id': 'Добавьте общий материал для вопросов.'})
    return rule['title']
