"""Versioned quotas transcribed from the two owner-supplied 2024 specifications.

Not a claim of current official coverage. Source SHA-256 values identify the
provided files, not a verification of individual questions or difficulty.
"""
from .bank_topics import TOPICS

VERSION = 'm094_profile_spec_2024_v1'
SOURCES = {
    'first_subject': {'filename':'Алгоритмы и структуры данных.docx', 'sha256':'581c016183bfde4e5caf0858d01502add3a9c30d8f2746065800460434c8660e'},
    'second_subject': {'filename':'Базы данных.doc', 'sha256':'39a1c0646663019a2a0773e2672c7821304ea6c14244e06856ea16f26b885726'},
}
_ADS = [dict(A=2,B=1),dict(A=2,B=1),dict(A=2,B=1),dict(A=1,B=2),dict(A=1,B=2),
        dict(A=1,B=1,C=1),dict(B=1,C=2),dict(B=1,C=2),dict(B=1,C=2),dict(B=1,C=2)]
_DB = [('A',1),('B',2),('A',1),('A',1),('A',1),('B',1),('B',1),('B',1),
       ('B',1),('B',2),('B',1),('A',1),('C',2),('C',1),('C',2),('C',1)]
TOPIC_RULES = tuple(
    {'code':f'ADS-{i+1:02d}','subject':'first_subject','title':title,'quotas':dict(_ADS[i])}
    for i,title in enumerate(TOPICS['first_subject'])
) + tuple(
    {'code':f'DB-{i+1:02d}','subject':'second_subject','title':title,'quotas':dict([_DB[i]])}
    for i,title in enumerate(TOPICS['second_subject'])
)
RULE_BY_CODE = {rule['code']:rule for rule in TOPIC_RULES}


def classification_error(subject, code, difficulty, *, complete=False):
    if not code:
        if difficulty: return 'Для уровня сначала выберите код темы спецификации.'
        return 'Укажите тему и уровень спецификации.' if complete else None
    rule = RULE_BY_CODE.get(code)
    if rule is None or rule['subject'] != subject:
        return 'Код темы не относится к выбранному предмету.'
    if not difficulty:
        return 'Укажите уровень для выбранной темы.' if complete else None
    if difficulty not in rule['quotas']:
        return 'Этот уровень не предусмотрен для выбранной темы в спецификации.'
    return None
