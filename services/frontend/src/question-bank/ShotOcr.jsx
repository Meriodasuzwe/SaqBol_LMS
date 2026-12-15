import {useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {ScanText} from 'lucide-react';
import {recognizeShot} from './localOcr';
import {splitQuestion,recognizedFields,wouldReplace} from './ocrFields';
import './shot-ocr.css';

const labels={
  ru:{
    run:'Распознать текст', cancel:'Отменить', wait:'Загружаем распознавание…',
    hint:'В этом браузере. Для смены языка выберите язык вопроса в форме.',
    check:'Сверьте текст, код и варианты со снимком. Правильные ответы отметьте сами.',
    input:'Распознанный текст', apply:'Заполнить вопрос и варианты', only:'Перенести только текст', found:'Вариантов',
    manual:'Для разделения начните каждый вариант с новой строки с A), B), C) и далее. Пока переносится только текст, варианты останутся прежними.',
    overwrite:'Заменить введённое условие и варианты? Отметки правильных ответов будут сняты.',
    replace:'Заменить введённый текст вопроса?', empty:'Текст не найден. Попробуйте более чёткий снимок или заполните поля вручную.',
    error:'Распознавание недоступно. Проверьте загрузку языковых файлов или заполните вопрос вручную.',
    done:'Перенесено в форму. Проверьте поля перед сохранением.',
  },
  kk:{
    run:'Мәтінді тану',cancel:'Бас тарту',wait:'Тану құралы жүктелуде…',
    hint:'Осы браузерде орындалады. Тілді өзгерту үшін сұрақ тілін таңдаңыз.',
    check:'Мәтінді, кодты және нұсқаларды суретпен салыстырыңыз. Дұрыс жауаптарды өзіңіз белгілеңіз.',
    input:'Танылған мәтін',apply:'Сұрақ пен нұсқаларды толтыру',only:'Тек мәтінді көшіру',found:'Нұсқалар саны',
    manual:'Әр нұсқаны жаңа жолдан A), B), C) ретімен бастаңыз. Әзірге тек мәтін көшіріледі, нұсқалар өзгермейді.',
    overwrite:'Сұрақ пен нұсқаларды ауыстырасыз ба? Дұрыс жауап белгілері алынады.',
    replace:'Сұрақ мәтінін ауыстырасыз ба?',empty:'Мәтін табылмады. Анық суретті қолданыңыз немесе қолмен толтырыңыз.',
    error:'Тану қолжетімсіз. Тіл файлдарының жүктелуін тексеріңіз немесе қолмен толтырыңыз.',
    done:'Мәтін көшірілді. Сақтау алдында тексеріңіз.',
  },
  en:{
    run:'Recognize text',cancel:'Cancel',wait:'Loading recognition…',
    hint:'Runs in this browser. Set the question language in the form.',
    check:'Compare the text, code and options with the image. Mark correct answers yourself.',
    input:'Recognized text',apply:'Fill question and options',only:'Copy text only',found:'Options',
    manual:'Start each option on a new line with A), B), C) and so on. Only text will transfer. Existing options will stay unchanged.',
    overwrite:'Replace the question and options? Correct answer selections will be cleared.',
    replace:'Replace the question text?',empty:'No text found. Try a clearer image or fill in the form manually.',
    error:'Recognition unavailable. Check language files or fill in the question manually.',
    done:'Copied to the form. Check the fields before saving.',
  },
};

export default function ShotOcr({encoded,draft,disabled,change,region,children}){
  const {i18n}=useTranslation();
  const c=labels[(i18n.resolvedLanguage||i18n.language).split('-')[0]]||labels.ru;
  const running=useRef(null);
  const [status,setStatus]=useState('');
  const [progress,setProgress]=useState(null);
  const [raw,setRaw]=useState('');
  const parsed=splitQuestion(raw);
  const full=parsed.choices.length>0;
  const busy=status==='working';

  useEffect(()=>()=>running.current?.abort(),[]);
  async function run(){
    const controller=new AbortController();
    running.current=controller;
    setProgress(null);setStatus('working');
    try{
      const text=await recognizeShot(encoded,draft.language,controller.signal,setProgress,region);
      if(controller.signal.aborted)return;
      setRaw(text);setStatus(text?'preview':'empty');
    }catch{
      if(!controller.signal.aborted)setStatus('error');
    }
  }
  function apply(){
    if(wouldReplace(draft,parsed)&&!window.confirm(full?c.overwrite:c.replace))return;
    change(recognizedFields(parsed));
    setStatus('done');setRaw('');
  }
  return <section className="sq-ocr">
    {status!=='preview'&&!busy&&<>
      {children}
      <button type="button" className="btn btn-primary" onClick={run} disabled={disabled}>
        <ScanText size={18}/>{c.run} · {draft.language==='kk'?'Қазақша':'Русский'}
      </button>
      <p className="qb-help">{c.hint}</p>
    </>}
    {busy&&<div role="status">
      {progress===null?c.wait:c.run+' · '+progress+'%'}
      <progress className="progress progress-primary" max="100" value={progress??undefined}/>
    </div>}
    {status==='preview'&&<>
      <label>{c.input}<textarea rows={8} value={raw} disabled={disabled} onChange={e=>setRaw(e.target.value)}/></label>
      <p aria-live="polite">{full?c.found+' · '+parsed.choices.length:c.manual}</p>
      <p className="qb-help">{c.check}</p>
      <button type="button" className="btn btn-primary" disabled={disabled||!parsed.text||parsed.text.length>50000} onClick={apply}>
        {full?c.apply:c.only}
      </button>
    </>}
    {(busy||status==='preview')&&<button type="button" className="btn btn-ghost btn-sm" onClick={()=>{
      running.current?.abort();setStatus('');setRaw('');
    }}>{c.cancel}</button>}
    {['empty','error','done'].includes(status)&&<p role="status">{c[status]}</p>}
  </section>;
}
