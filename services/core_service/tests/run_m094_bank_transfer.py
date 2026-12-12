"""Disposable PostgreSQL check of the real reviewed batch and existing bank API.

Only explicit app modules/migrations, the two content JSONs and transfer helper
are copied. No .env, working database, passwords or user data are read.
"""
import os
import sys
import json
import shutil
import tempfile
import importlib.util
from pathlib import Path
from copy import deepcopy
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

sys.dont_write_bytecode = True
os.environ.clear()
os.environ.update(PATH='/usr/local/bin:/usr/bin:/bin', LANG='C.UTF-8', DJANGO_SETTINGS_MODULE='batch_pg_settings', PYTHONDONTWRITEBYTECODE='1', AI_ENABLED='False')
source = Path('/source')
assert sys.platform == 'linux' and source.is_dir()
with tempfile.TemporaryDirectory(prefix='saqbol-reviewed-bank-') as temporary:
    work = Path(temporary)
    paths=[]
    for package in ('core','users','courses','quizzes','analytics','notifications','bug_reports'):
        paths.extend((source/package).glob('*.py'))
        paths.extend((source/package/'migrations').glob('*.py'))
    for rel in ('quizzes/management/__init__.py','quizzes/management/commands/__init__.py','quizzes/management/commands/import_kt_variant.py'):
        paths.append(source/rel)
    for path in paths:
        assert not path.is_symlink() and source in path.resolve().parents
        target=work/path.relative_to(source);target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(path,target)
    for name in ('transfer_m094_bank.py','m094-bank-kk-20261211-v1.json','m094-profile-kk-saqbol-20261112-v1.json'):
        shutil.copyfile(Path('/batch')/name,work/name)
    (work/'batch_pg_settings.py').write_text("from core.test_settings import *\nDATABASES={'default':{'ENGINE':'django.db.backends.postgresql','NAME':'saqbol_kt_import_test','USER':'postgres','HOST':'kt-import-db','PORT':'5432','CONN_MAX_AGE':0,'OPTIONS':{'options':'-c statement_timeout=30000 -c lock_timeout=20000'}}}\n",encoding='utf-8')
    os.chdir(work)
    sys.path[:]=[str(work)]+[p for p in sys.path if p and Path(p).resolve().is_relative_to(Path(sys.base_prefix))]
    import django
    django.setup()
    from django.contrib.auth import get_user_model
    from django.core.management import call_command
    from django.db import connection, connections, close_old_connections, transaction, DatabaseError
    from courses.models import Course,Lesson,Category
    from quizzes.models import Quiz,Question,BankQuestion,BankCreateReceipt,ExamAttempt,Result
    from quizzes.kt_variant_import import import_variant
    from quizzes.exam_bank_selection import readiness,select_profile_content
    from quizzes.exam_config import get_configuration
    from transfer_m094_bank import execute,validate,verify_source,checksum,TransferConflict
    assert connection.vendor=='postgresql' and connection.settings_dict['HOST']=='kt-import-db'
    assert connection.settings_dict['NAME']=='saqbol_kt_import_test' and not connection.settings_dict.get('PASSWORD')
    call_command('migrate',interactive=False,verbosity=0)
    package=json.loads((work/'m094-bank-kk-20261211-v1.json').read_text(encoding='utf-8'))
    original=json.loads((work/'m094-profile-kk-saqbol-20261112-v1.json').read_text(encoding='utf-8'))
    users=get_user_model()
    author=users.objects.create_user(username='isolated_content_author',role='teacher',is_active=True)
    reviewer=users.objects.create_user(username='isolated_content_reviewer',role='admin',is_active=True)
    category=Category.objects.create(title='Disposable content verification')
    course=Course.objects.create(category=category,teacher=author,title='Isolated fixed source',status='draft')
    lesson=Lesson.objects.create(course=course,title='Isolated source')
    quiz=Quiz.objects.create(pk=118,lesson=lesson,title='Isolated source',mode='kt_profile')
    import_variant(original,quiz.pk,apply=True)
    quiz.exam_configuration_key='m094_profile_kk_v1';quiz.save(update_fields=['exam_configuration_key'])
    course.status='published';course.save(update_fields=['status'])
    items={i['id']:i['payload'] for i in package['items']}
    checks=[]
    def check(name,condition=True):
        assert condition,name
        checks.append(name);print('PASS '+name,flush=True)
    def correct(id):return {chr(65+n) for n,c in enumerate(items[id]['choices']) if c['is_correct']}
    def expect(id,letters):check('key '+id,correct(id)==set(letters))
    def query(sql):
        with connection.cursor() as c:c.execute(sql);return c.fetchall() if c.description else None
    def sql_keys(id,prefix,expected,*,ordered=False):
        found=set()
        for n,c in enumerate(items[id]['choices']):
            try:
                with transaction.atomic():
                    got=query(prefix+c['text'])
                    transaction.set_rollback(True)
                if got is not None and (got==expected if ordered else sorted(got)==sorted(expected)):found.add(chr(65+n))
            except DatabaseError:pass
        check('SQL all choices '+id,found==correct(id))
    # Actual PostgreSQL oracles use only explicitly created disposable tables.
    query('CREATE TEMP TABLE students(name TEXT NOT NULL)')
    query("INSERT INTO students VALUES ('C'),('A'),('B')")
    sql_keys('DB-002','SELECT name FROM students ',[('A',),('B',),('C',)],ordered=True)
    query('CREATE TEMP TABLE orders(id INTEGER,order_amount NUMERIC,order_date DATE)')
    query("INSERT INTO orders VALUES (1,10,DATE '2022-01-01'),(2,200,DATE '2023-02-01'),(3,70,DATE '2024-03-01'),(4,90,DATE '2025-01-01'),(5,100,DATE '2023-01-01'),(6,250,DATE '2025-01-01')")
    sql_keys('DB-005','',query('SELECT * FROM orders WHERE id IN (2,6)'))
    query('DROP TABLE orders');query('CREATE TEMP TABLE orders(customer_id INTEGER,amount INTEGER)')
    query('INSERT INTO orders VALUES (1,40),(1,70),(2,80)')
    sql=items['DB-009']['text'].split('```sql\n')[1].split('```')[0]
    check('SQL grouped HAVING result',query(sql)==[(1,110)]);expect('DB-009','A')
    query('CREATE TEMP TABLE items(id INTEGER,price INTEGER)');query('INSERT INTO items VALUES (1,10),(2,NULL),(3,25),(4,40)')
    sql_keys('DB-011','',[(1,),(3,)])
    query('CREATE TEMP TABLE t(x INTEGER)');query('INSERT INTO t VALUES (10),(NULL),(20)')
    found={chr(65+n) for n,c in enumerate(items['DB-012']['choices']) if query('SELECT '+c['text']+' FROM t')[0][0] is True}
    check('SQL aggregate NULL keys',found==correct('DB-012'))
    query('CREATE TEMP TABLE parent(id INTEGER PRIMARY KEY)');query('INSERT INTO parent VALUES (1)')
    query('CREATE TEMP TABLE child(parent_id INTEGER NOT NULL REFERENCES parent(id))')
    def accepted_inserts(id,sql_for):
        found=set()
        for n,c in enumerate(items[id]['choices']):
            try:
                with transaction.atomic():query(sql_for(c['text']));transaction.set_rollback(True)
                found.add(chr(65+n))
            except DatabaseError:pass
        check('SQL constraints all choices '+id,found==correct(id))
    accepted_inserts('DB-014',lambda text:text)
    query('CREATE TEMP TABLE stock(qty INTEGER NOT NULL CHECK(qty>=0))')
    accepted_inserts('DB-016',lambda text:'INSERT INTO stock VALUES ('+text+')')
    query('DROP TABLE students');query('CREATE TEMP TABLE students(id INTEGER,name TEXT)')
    query("INSERT INTO students VALUES (1,'A'),(2,'B')")
    query('CREATE TEMP TABLE enrolments(student_id INTEGER,course_id INTEGER)');query('INSERT INTO enrolments VALUES (1,10),(1,20)')
    inner=query('SELECT name,course_id FROM students JOIN enrolments ON students.id=enrolments.student_id')
    left=query('SELECT name,course_id FROM students LEFT JOIN enrolments ON students.id=enrolments.student_id')
    check('SQL INNER/LEFT JOIN multiplicity',len(inner)==2 and len(left)==3 and ('B',None) in left);expect('DB-015','ABC')
    query('CREATE TEMP TABLE employees(id INTEGER,dept_id INTEGER,salary INTEGER)')
    query('INSERT INTO employees VALUES (1,10,100),(2,10,200),(3,20,300),(4,20,100)')
    sql=items['ADD-DB-13-C']['text'].split('```sql\n')[1].split('```')[0]
    check('SQL correlated subquery rows and group averages',query(sql)==[(2,),(3,)] and query('SELECT AVG(salary) FROM employees GROUP BY dept_id ORDER BY dept_id')==[(150,),(200,)])
    expect('ADD-DB-13-C','ACD')
    # Independent algorithm/data oracles; no scoring algorithm is duplicated.
    import math, heapq
    check('ceil signed operands',(math.ceil(9.2),math.ceil(-9.8))==(10,-9));expect('ALG-006','D')
    check('integer conversion example',int(2*3.5**3)==85);expect('ALG-030','C')
    a=[4,7,2,9,5];a[2]=a[1]+a[3];check('array index trace',a[2]==16);expect('ALG-018','D')
    q=deque();q.append(4);q.append(7);q.popleft();q.append(9);check('FIFO trace',list(q)==[7,9]);expect('ALG-020','B')
    runs=[]
    for n in [2,3,17,7,8,9,1,4,6,9,2,3,1,18]:
        if not runs or n<runs[-1][-1]:runs.append([])
        runs[-1].append(n)
    passes=0
    while len(runs)>1:
        runs=[list(heapq.merge(*runs[i:i+2])) for i in range(0,len(runs),2)];passes+=1
    check('natural merge three passes',passes==3 and ' '.join(map(str,runs[0]))==items['ALG-014']['choices'][0]['text']);expect('ALG-014','A')
    chain=[]
    for op,k in [('add',7),('add',12),('add',17),('delete',12),('add',22),('add',7)]:
        if op=='delete':chain.remove(k)
        elif k not in chain:chain.append(k)
    check('chained hash deletion/dedup search',len(chain)==3 and all(k%5==27%5 for k in chain));expect('ALG-023','C')
    # BST insertion/deletion is independent of the question's claimed result.
    def insert(t,k):
        if t is None:return [k,None,None]
        side=1 if k<t[0] else 2;t[side]=insert(t[side],k);return t
    def delete(t,k):
        if k<t[0]:t[1]=delete(t[1],k)
        elif k>t[0]:t[2]=delete(t[2],k)
        elif t[1] is None:return t[2]
        elif t[2] is None:return t[1]
        else:
            successor=t[2]
            while successor[1]:successor=successor[1]
            t[0]=successor[0];t[2]=delete(t[2],successor[0])
        return t
    tree=None
    for n in [40,20,60,10,30,25,35]:tree=insert(tree,n)
    tree=delete(delete(tree,20),40)
    check('BST two successor deletions',(tree[0],tree[1][0])==(60,25));expect('ALG-028','A')
    # Explicit two elementary rotations verify the LR example's final tree.
    tree=[30,[10,None,[20,None,None]],None]
    x=tree[1];y=x[2];x[2]=y[1];y[1]=x;tree[1]=y
    x=tree;y=x[1];x[1]=y[2];y[2]=x;tree=y
    check('AVL LR double rotation',(tree[0],tree[1][0],tree[2][0])==(20,10,30));expect('ALG-026','C')
    graph={'S':[('A',4),('B',1)],'B':[('A',2),('T',6)],'A':[('T',1)],'T':[]}
    heap=[(0,'S')];dist={'S':0};parent={}
    while heap:
        cost,node=heapq.heappop(heap)
        if cost!=dist[node]:continue
        for v,w in graph[node]:
            if cost+w<dist.get(v,float('inf')):dist[v]=cost+w;parent[v]=node;heapq.heappush(heap,(cost+w,v))
    check('Dijkstra distance and predecessor path',dist['T']==4 and parent=={'A':'B','B':'S','T':'A'});expect('ALG-029','C')
    for n in [2,4,8,16,32]:
        work_count=0;i=1
        while i<=n:work_count+=sum(1 for j in range(i));i*=2
        assert work_count==2*n-1
    check('nested geometric loop linear total');expect('ADD-ADS-06-C','B')
    stack=[];next_in=1;peak=0
    for target in [2,4,3,1]:
        while not stack or stack[-1]!=target:
            assert next_in<=4;stack.append(next_in);next_in+=1;peak=max(peak,len(stack))
        assert stack.pop()==target
    check('stack permutation minimum capacity',peak==3);expect('ADD-ADS-07-C1','C')
    q=deque('ABC');head=3;q.popleft();head=(head+1)%5;q.extend('DE');q.popleft();head=(head+1)%5
    check('ring queue wrap and logical order',head==0 and list(q)==list('CDE') and len(q)==3);expect('ADD-ADS-07-C2','A')
    graph={'A':['B','C'],'B':['D'],'C':['D','E'],'D':['F'],'E':['F'],'F':[]}
    q=deque('A');distance={'A':0};order=[]
    while q:
        node=q.popleft();order.append(node)
        for v in graph[node]:
            if v not in distance:distance[v]=distance[node]+1;q.append(v)
    check('BFS enqueue marking and shortest distance',''.join(order)=='ABCDEF' and distance['F']==3);expect('ADD-ADS-10-C','A')
    def closure(attrs,fds):
        attrs=set(attrs)
        while True:
            before=set(attrs)
            for lhs,rhs in fds:
                if set(lhs)<=attrs:attrs.update(rhs)
            if before==attrs:return attrs
    check('functional closure and minimal candidate key',closure('A',[('A','B'),('B','C')])==set('ABC') and closure('B',[('A','B'),('B','C')])==set('BC'))
    expect('ADD-DB-06-B','ACE')
    # Full batch behaviour through real handlers/ORM, without mocks of validation.
    source_before=verify_source(package)[1]
    source_author=author
    source_author.is_active=False;source_author.save(update_fields=['is_active'])
    transfer=execute
    try:transfer(package);raise AssertionError('inactive source owner was accepted')
    except TransferConflict:pass
    check('inactive source owner causes no writes',BankQuestion.objects.count()==BankCreateReceipt.objects.count()==0)
    def execute(package,*,apply=False):
        return transfer(package,apply=apply,owner_id=reviewer.pk)
    report=execute(package)
    check('dry-run creates no bank rows or receipts',report['would_create']==60 and BankQuestion.objects.count()==BankCreateReceipt.objects.count()==0)
    broken=deepcopy(package);broken['items'][-1]['payload']['choices'][1]['id']=broken['items'][-1]['payload']['choices'][0]['id']
    try:execute(broken,apply=True);raise AssertionError('invalid final row accepted')
    except TransferConflict:pass
    check('invalid final row rejects entire package',BankQuestion.objects.count()==BankCreateReceipt.objects.count()==0)
    first_source=Question.objects.filter(quiz=quiz).order_by('id').first()
    original_text=first_source.text
    first_source.text+=' isolated source edit';first_source.save(update_fields=['text'])
    try:execute(package,apply=True);raise AssertionError('changed source was accepted')
    except TransferConflict:pass
    check('changed source blocks every write',BankQuestion.objects.count()==BankCreateReceipt.objects.count()==0)
    first_source.text=original_text;first_source.save(update_fields=['text'])
    duplicate=BankQuestion.objects.create(owner=reviewer,**package['items'][0]['payload'])
    try:execute(package,apply=True);raise AssertionError('existing external duplicate was accepted')
    except TransferConflict:pass
    check('existing question outside batch blocks duplicate creation',BankQuestion.objects.count()==1 and BankCreateReceipt.objects.count()==0)
    duplicate.delete()  # Disposable synthetic database only.
    class InjectedFailure(RuntimeError):pass
    inserted=[0]
    def fail_third(executor,sql,params,many,context):
        if sql.lstrip().startswith('INSERT INTO "quizzes_bankquestion"'):
            inserted[0]+=1
            if inserted[0]==3:raise InjectedFailure('isolated insert fault')
        return executor(sql,params,many,context)
    try:
        with connection.execute_wrapper(fail_third):execute(package,apply=True)
        raise AssertionError('fault was not triggered')
    except InjectedFailure:pass
    check('real partial INSERT failure rolls back both models',inserted[0]==3 and BankQuestion.objects.count()==BankCreateReceipt.objects.count()==0)
    gate=Barrier(2)
    def transfer_worker():
        close_old_connections();gate.wait(timeout=10)
        try:return execute(package,apply=True)
        finally:connections.close_all()
    with ThreadPoolExecutor(max_workers=2) as executor:
        reports=list(executor.map(lambda _:transfer_worker(),range(2)))
    check('concurrent repeat creates exactly one batch',sorted(r['created'] for r in reports)==[0,60] and BankQuestion.objects.count()==BankCreateReceipt.objects.count()==60)
    report=execute(package,apply=True)
    check('third apply is idempotent',report['created']==0 and report['reused']==60 and report['kk_ready'])
    for item in package['items']:
        target=next(t for t in report['targets'] if t['item_id']==item['id'])
        row=BankQuestion.objects.get(pk=target['bank_id'])
        assert all(getattr(row,k)==v for k,v in item['payload'].items())
        assert row.exam_status=='approved' and row.revision==2
    check('all statements choices keys explanations codes and line breaks persisted')
    frozen=select_profile_content('kk')
    check('real sampler assembles 30+20 from this content',sum(q['section_id']=='first_subject' for q in frozen['questions'])==30 and sum(q['section_id']=='second_subject' for q in frozen['questions'])==20 and readiness('kk')['ready'])
    # Test the actual content through the real start/save/resume endpoints.
    from django.conf import settings
    from rest_framework.test import APIClient
    from quizzes.exam_blueprint import TOPIC_RULES
    from collections import Counter
    from uuid import uuid4
    import runpy
    learner=users.objects.create_user(username='isolated_bank_switch_learner',role='student',is_active=True)
    client=APIClient();client.force_authenticate(learner)
    url='/exams/attempts/'
    old=client.post(url,{'configuration_id':'m094_profile_kk_v1','request_id':str(uuid4())},format='json')
    check('legacy attempt starts before switch',old.status_code==201)
    old_attempt=ExamAttempt.objects.get(pk=old.data['id']);old_content=deepcopy(old_attempt.content_snapshot)
    old_deadline=old_attempt.deadline
    os.environ['EXAM_SOURCE_MODES']='{"m094_profile_kk_v1":"question_bank"}'
    settings.EXAM_SOURCE_MODES=runpy.run_path(str(work/'core/settings.py'))['EXAM_SOURCE_MODES']
    check('environment setting enables KK only',get_configuration('m094_profile_kk_v1')['content_source']=='question_bank' and get_configuration('m094_profile_ru_v1')['content_source']=='legacy_quiz')
    listing=client.get('/exams/configurations/')
    check('real configuration API reports KK bank ready',listing.status_code==200 and next(c for c in listing.data if c['id']=='m094_profile_kk_v1')['available'])
    keys=[];new_starts=[];selections=[]
    expected_quotas=Counter({(r['code'],level):n for r in TOPIC_RULES for level,n in r['quotas'].items()})
    def redacted(value):
        if isinstance(value,dict):
            assert not ({'is_correct','correct_choice_ids','explanation','difficulty','exam_topic_code','source_bank_id','topic'} & set(value))
            for v in value.values():redacted(v)
        elif isinstance(value,list):
            for v in value:redacted(v)
    for _ in range(5):
        key=str(uuid4());response=client.post(url,{'configuration_id':'m094_profile_kk_v1','request_id':key},format='json')
        assert response.status_code==201,response.status_code
        saved=ExamAttempt.objects.get(pk=response.data['id']);questions=saved.content_snapshot['questions']
        assert saved.source_quiz_id is None and saved.configuration_snapshot['content_source']=='question_bank'
        assert Counter((q['exam_topic_code'],q['difficulty']) for q in questions)==expected_quotas
        assert len({q['source_bank_id'] for q in questions})==50
        redacted(response.data)
        keys.append(key);new_starts.append(saved);selections.append(tuple(q['source_bank_id'] for q in questions))
    check('five real starts each have exact quotas unique questions and no answer-key leak')
    # Two draws of k out of n share at least max(0, 2k-n) items in each cell.
    minimum = sum(max(0, 2*r['required'] - r['available']) for r in readiness('kk')['requirements'])
    overlaps = [len(set(a) & set(b)) for a, b in zip(selections, selections[1:])]
    check('consecutive exams share only quota-forced questions', overlaps == [minimum] * 4)
    check('five exams cover every eligible question in this package', len(set().union(*selections)) == 60)
    print(json.dumps({'minimum_overlap':minimum, 'consecutive_overlaps':overlaps}), flush=True)
    check('observed different random selections/order',len(set(selections))>1)
    observed_sets=len({frozenset(ids) for ids in selections})
    print(json.dumps({'observed_distinct_sets_in_5_starts':observed_sets,'not_a_guarantee_every_next_attempt_is_unique':True}),flush=True)
    bank_attempt=new_starts[0];q=bank_attempt.content_snapshot['questions'][0]
    chosen=[q['choices'][0]['id']]
    write={'request_id':str(uuid4()),'revision':0,'answers':[{'question_id':q['id'],'choice_ids':chosen}]}
    response=client.patch(url+str(bank_attempt.pk)+'/answers/',write,format='json')
    check('real bank answer save works',response.status_code==200)
    bank_attempt.refresh_from_db();frozen_content=deepcopy(bank_attempt.content_snapshot)
    response=client.get(url+str(bank_attempt.pk)+'/')
    check('resume keeps same attempt snapshot and selected answer',response.status_code==200 and response.data['id']==str(bank_attempt.pk) and next(a for a in response.data['answers'] if a['question_id']==q['id'])['choice_ids']==chosen)
    redacted(response.data)
    before_count=ExamAttempt.objects.count()
    replay=client.post(url,{'configuration_id':'m094_profile_kk_v1','request_id':keys[0]},format='json')
    check('same start UUID reuses same frozen bank attempt',replay.status_code==200 and replay.data['id']==str(bank_attempt.pk) and ExamAttempt.objects.count()==before_count)
    old_response=client.get(url+str(old_attempt.pk)+'/');old_attempt.refresh_from_db()
    check('old fixed attempt survives source switch unchanged',old_response.status_code==200 and old_attempt.content_snapshot==old_content and old_attempt.deadline==old_deadline and old_attempt.source_quiz_id==118 and old_attempt.configuration_snapshot['content_source']=='legacy_quiz')
    bank_attempt.refresh_from_db();check('bank content unchanged after save/resume/retry',bank_attempt.content_snapshot==frozen_content)
    settings.EXAM_SOURCE_MODES={};os.environ.pop('EXAM_SOURCE_MODES',None)
    first=BankQuestion.objects.get(pk=report['targets'][0]['bank_id'])
    first.explanation+='\nManual edit in disposable database';first.save(update_fields=['explanation'])
    try:execute(package,apply=True);raise AssertionError('edited bank row was silently overwritten')
    except TransferConflict:pass
    check('edited target causes conflict without new rows',BankQuestion.objects.count()==60)
    first.explanation=items['ALG-001']['explanation'];first.save(update_fields=['explanation'])
    first.exam_status='draft';first.revision=3;first.save(update_fields=['exam_status','revision'])
    try:execute(package,apply=True);raise AssertionError('withdrawn question was silently reapproved')
    except TransferConflict:pass
    check('withdrawal is not silently reversed',first.exam_status=='draft')
    check('source unchanged and only six isolated attempts exist without results',verify_source(package)[1]==source_before and ExamAttempt.objects.count()==6 and not Result.objects.exists() and get_configuration('m094_profile_kk_v1')['content_source']=='legacy_quiz')
    print(json.dumps({'passed':len(checks),'questions':60,'source_questions':50,'missing_quotas_before_withdrawal':report['kk_missing'],'database':'disposable PostgreSQL','cpp_compilation':'not available; independent traces and editorial review only'}),flush=True)
