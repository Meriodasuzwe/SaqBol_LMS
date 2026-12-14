import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {I18nextProvider} from 'react-i18next';
import i18n from '../../src/i18n';
import './preview.css';
import blueprint from './blueprint.json';
import QuestionBankPage from '../../src/question-bank/QuestionBankPage';
i18n.changeLanguage('ru');
const options=()=>[{id:crypto.randomUUID(),text:'Первый искусственный вариант',is_correct:true},{id:crypto.randomUUID(),text:'Второй искусственный вариант',is_correct:false},{id:crypto.randomUUID(),text:'Третий искусственный вариант',is_correct:true}];
let items=[{id:901,revision:1,exam_topic_code:'DB-09',difficulty:'B',exam_status:'draft',subject:'second_subject',topic:'Фильтрация и поиск данных в БД',language:'kk',usage:'exam',text:'Демонстрационный вопрос: какие записи вернёт запрос?\n\n```sql\nSELECT name\nFROM demo_students\nWHERE score >= 60;\n```',explanation:'Искусственное объяснение для проверки редактора. Условие включает нижнюю границу.',choices:options()}, {id:902,revision:1,exam_topic_code:'',difficulty:'',exam_status:'draft',subject:'first_subject',topic:'Алгоритмы сортировки и поиска',language:'ru',usage:'training',text:'Искусственный вопрос с длинным текстом для проверки читаемости и отображения нескольких строк без потери содержания.',explanation:'Демонстрационное объяснение.',choices:options().map((o,i)=>({...o,is_correct:i===0}))}];
const topics=Object.fromEntries(['first_subject','second_subject'].map(subject=>[subject,blueprint.topics.filter(t=>t.subject===subject).map(t=>t.title)]));
const receipts=new Map();
let loseNextCreate=false,loseNextReview=false,failReviewRead=false,previewManager=true,readinessScenario='bank',onPreviewMutation=()=>{};
const fail=(status,data)=>{throw {response:{status,data}}};
const client={
 async get(url){
  if(url.includes('/bank/import/'))fail(404,{detail:'Use runBankPreview.mjs --excel'});
  if(url.includes('/exam-pool/')){
   if(!previewManager)fail(403,{detail:'Нет прав проверки'});
   if(readinessScenario==='error')fail(503,{detail:'Искусственная ошибка сводки'});
   const language=new URL(url,'http://preview').searchParams.get('language');
   const requirements=blueprint.topics.flatMap(t=>Object.entries(t.quotas).map(([difficulty,required])=>{
    const available=readinessScenario==='full'?required+2:readinessScenario==='empty'?0:items.filter(q=>q.language===language&&q.exam_status==='approved'&&q.usage!=='training'&&q.exam_topic_code===t.code&&q.difficulty===difficulty).length;
    return {subject:t.subject,topic_code:t.code,topic_title:t.title,difficulty,required,available,missing:Math.max(0,required-available)};
   }));
   return {data:{blueprint_version:blueprint.version,language,ready:requirements.every(r=>!r.missing),requirements,invalid_approved_questions:readinessScenario==='invalid'?[{question_id:999,fields:{format:'Искусственная ошибка'}}]:[]}};
  }
  if(url.includes('/topics/'))return {data:{topics,author_id:previewManager?999999:999998,can_review_exam_bank:previewManager,exam_blueprint:blueprint}};
  const detail=url.match(/bank\/(\d+)\/$/);
  if(detail){if(failReviewRead){failReviewRead=false;fail(503,{detail:'Искусственная потеря чтения статуса'})}const row=items.find(i=>i.id===Number(detail[1]));return {data:structuredClone(row)}}
  const q=new URL(url,'http://preview').searchParams;
  const fields=['subject','usage','language','exam_topic_code','difficulty','exam_status'];
  const rows=items.filter(o=>fields.every(key=>!q.get(key)||q.get(key)===o[key])&&
    (q.get('for_exam')!=='true'||o.usage!=='training')&&
    (!q.get('search')||(o.text+' '+o.topic).toLowerCase().includes(q.get('search').toLowerCase())));
  return {data:{count:rows.length,results:structuredClone(rows),next:null,previous:null}};
 },
 async post(url,data,config){
  if(url.includes('/bank/import/'))fail(404,{detail:'Use runBankPreview.mjs --excel'});
  const review=url.match(/bank\/(\d+)\/exam-review\/$/);
  if(review){
   if(!previewManager)fail(403,{detail:'Нет прав проверки'});
   const row=items.find(i=>i.id===Number(review[1]));
   if(row.revision!==data.revision)fail(400,{revision:['Вопрос изменён']});
   const rule=blueprint.topics.find(t=>t.code===row.exam_topic_code&&t.subject===row.subject);
   if(data.action==='approve'&&(!rule||!Object.hasOwn(rule.quotas,row.difficulty)))fail(400,{detail:'Нужны тема и уровень'});
   const status=data.action==='approve'?'approved':'draft';if(row.exam_status!==status){row.exam_status=status;row.revision++}
   onPreviewMutation();
   if(loseNextReview){loseNextReview=false;throw new Error('Artificial lost review response')}
   return {data:structuredClone(row)};
  }
  const key=config?.headers?.['Idempotency-Key'];if(key&&receipts.has(key))return {data:structuredClone(receipts.get(key))};
  const item={...structuredClone(data),id:Math.max(900,...items.map(i=>i.id))+1,revision:1,exam_status:'draft'};
  items.unshift(item);if(key)receipts.set(key,structuredClone(item));
  if(loseNextCreate){loseNextCreate=false;onPreviewMutation();throw new Error('Artificial lost response after synthetic commit')}
  onPreviewMutation();return {data:structuredClone(item)};
 },
 async put(url,data){const id=Number(url.split('/').filter(Boolean).at(-1));const index=items.findIndex(i=>i.id===id);if(items[index].revision!==data.revision)fail(400,{revision:['Конфликт искусственного превью']});items[index]={...structuredClone(data),id,revision:data.revision+1,exam_status:'draft'};return {data:structuredClone(items[index])}}
};
function Preview(){const [show,setShow]=useState(true),[loss,setLoss]=useState(false),[tick,setTick]=useState(0),[manager,setManager]=useState(true),[scenario,setScenario]=useState('bank');onPreviewMutation=()=>{setLoss(loseNextCreate);setTick(n=>n+1)};return <I18nextProvider i18n={i18n}><MemoryRouter><div style={{padding:'12px 20px',background:'#172554',color:'white'}}>SAQBol · Изолированное превью. Искусственные вопросы, сохранение только в памяти вкладки. <label><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> Показать редактор (проверка возврата)</label><div><label>Роль превью <select value={manager?'admin':'teacher'} onChange={e=>{previewManager=e.target.value==='admin';setManager(previewManager)}}><option value="admin">Администратор</option><option value="teacher">Преподаватель</option></select></label><label>Искусственная сводка <select value={scenario} onChange={e=>{readinessScenario=e.target.value;setScenario(e.target.value)}}><option value="bank">По записям превью</option><option value="empty">Пустой банк</option><option value="full">Все квоты закрыты</option><option value="error">Ошибка загрузки</option><option value="invalid">Исключённый вопрос</option></select></label><label>Язык интерфейса <select defaultValue="ru" onChange={e=>i18n.changeLanguage(e.target.value)}><option value="ru">Русский</option><option value="kk">Қазақша</option><option value="en">English</option></select></label><button type="button" onClick={()=>{loseNextReview=true;failReviewRead=true}}>Потерять ответ проверки и первое чтение статуса</button><button type="button" disabled={loss} onClick={()=>{loseNextCreate=true;setLoss(true)}} style={{padding:8,margin:8,border:"1px solid white"}}>Имитировать потерю ответа следующего сохранения</button><span role="status">Искусственных записей в памяти: {items.length}. {loss?"Следующий ответ будет потерян.":""}</span></div></div><div style={{maxWidth:1320,margin:'auto',padding:'24px'}}>{show?<QuestionBankPage key={(manager?'admin':'teacher')+scenario} apiClient={client}/>:<p>Искусственная другая страница. Включите редактор, чтобы проверить восстановление.</p>}</div></MemoryRouter></I18nextProvider>}
createRoot(document.getElementById('root')).render(<Preview/>);
