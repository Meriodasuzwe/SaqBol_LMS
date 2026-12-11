"""Bank-only mode for the isolated real-API browser runner. Never a seed command."""
from collections import Counter
from copy import deepcopy
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
from uuid import uuid4

spec=importlib.util.spec_from_file_location('bank_preview_base',Path(__file__).with_name('run_exam_preview.py'))
base=importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
harness=base.harness
CONFIG='m094_profile_kk_v1'
harness.IDS.update({'bank_mode':True,'configuration_id':CONFIG})
original_rows=[]

def seed():
    from django.conf import settings
    from django.contrib.auth import get_user_model
    base.assert_isolated()
    settings.EXAM_DEMO_ENABLED=False
    settings.EXAM_SOURCE_MODES={CONFIG:'question_bank','m094_profile_ru_v1':'question_bank'}
    users=get_user_model()
    users.objects.create_user(username='synthetic_bank_author',role='teacher')
    users.objects.create_user(username=harness.LOGIN['username'],password=harness.LOGIN['password'],
        email='bank_learner@example.invalid',first_name='Искусственный пользователь стенда',role='student',is_active=True)
    # Initially empty: the UI must show unavailability without creating an attempt.


def fill_bank():
    from django.contrib.auth import get_user_model
    from quizzes.exam_blueprint import TOPIC_RULES
    from quizzes.models import BankQuestion
    base.assert_isolated()
    if not original_rows:
        author=get_user_model().objects.get(username='synthetic_bank_author')
        for rule in TOPIC_RULES:
            for level,required in rule['quotas'].items():
                for index in range(required+2):
                    number=len(original_rows)+1
                    correct=1 if rule['subject']=='first_subject' else 1+index%3
                    original_rows.append(BankQuestion.objects.create(owner=author,subject=rule['subject'],
                        topic=rule['title'],exam_topic_code=rule['code'],difficulty=level,language='kk',usage='exam',exam_status='approved',
                        text=f'ИСКУССТВЕННОЕ ЗАДАНИЕ СТЕНДА {number}. Выберите технический вариант. Не учебный материал.'+('\n\n```sql\nSELECT id\nFROM demo_materials\nWHERE id >= 1;\n```' if rule['subject']=='second_subject' else ''),
                        explanation=f'Искусственное объяснение стенда {number}.\n  Проверяем сохранность переносов строк.',
                        choices=[{'id':str(uuid4()),'text':f'Технический вариант {chr(65+n)}','is_correct':n<correct} for n in range(6)]))
    else:
        # Restore only these in-memory synthetic rows, never rewrite an attempt.
        for original in original_rows:
            BankQuestion.objects.filter(pk=original.pk).update(text=original.text,explanation=original.explanation,
                choices=deepcopy(original.choices),exam_status='approved')
    return {'isolated':True,'bank_questions':BankQuestion.objects.count()}


def digest(value):
    return sha256(json.dumps(value,sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def audit(attempt_id):
    from quizzes.models import ExamAttempt
    base.assert_isolated()
    attempt=ExamAttempt.objects.get(pk=attempt_id)
    questions=attempt.content_snapshot['questions']
    return {'isolated':True,'attempt_id':str(attempt.pk),'source':attempt.configuration_snapshot['content_source'],
        'snapshot_hash':digest(attempt.content_snapshot),'bank_ids':[q['source_bank_id'] for q in questions],
        'quotas':[{'topic_code':code,'difficulty':level,'count':count} for (code,level),count in sorted(Counter((q['exam_topic_code'],q['difficulty']) for q in questions).items())],
        # Test-only oracle, not the learner API or a frontend implementation of scoring.
        'correct_answers':[{'question_id':q['id'],'choice_ids':q['correct_choice_ids']} for q in questions]}

original_dispatch=base.dispatch

def dispatch(client,message,requests,faults):
    control=message.get('control') if isinstance(message,dict) else None
    if control in ('fill_bank','mutate_bank','audit_attempt'):
        from quizzes.models import BankQuestion
        base.assert_isolated()
        if control=='fill_bank':return 200,fill_bank()
        if control=='mutate_bank':
            for row in BankQuestion.objects.all():
                row.text=f'ПОЗДНЯЯ ПРАВКА ИСКУССТВЕННОГО БАНКА {row.revision}'
                row.explanation=f'Другое искусственное объяснение {row.revision}'
                row.choices=[{**c,'text':'Изменённый технический вариант','is_correct':i==5} for i,c in enumerate(row.choices)]
                row.exam_status='draft';row.revision+=1
                row.save()
            return 200,{'isolated':True,'changed':BankQuestion.objects.count()}
        return 200,audit(message.get('attempt_id'))
    status,data=original_dispatch(client,message,requests,faults)
    if control=='state':
        from quizzes.models import BankQuestion,Quiz,ExamAttempt
        data['bank_mode']=True;data['counts']['bank_questions']=BankQuestion.objects.count();data['counts']['quizzes']=Quiz.objects.count()
        for item in data['attempts']:
            attempt=ExamAttempt.objects.get(pk=item['id'])
            item['snapshot_hash']=digest(attempt.content_snapshot)
            item['content_source']=attempt.configuration_snapshot.get('content_source')
    return status,data

harness.seed_synthetic_content=seed
harness.dispatch=dispatch
if __name__=='__main__':raise SystemExit(harness.main())
