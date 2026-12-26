import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {ImagePlus,Plus,ArrowLeft,Trash2,FileSpreadsheet,FileText,ListChecks,LibraryBig,ChartNoAxesColumn,FilePenLine} from 'lucide-react';
import BankMaterial from './BankMaterial';
import BankModeration from './BankModeration';
import {moderationCopy} from './moderationCopy';
import api from '../api';
import {ExamText} from '../exams/ExamPrimitives';
import {bankCopy} from './copy';
import {switchSubject,nextInGroup,newDraft,followingDraft,newChoice,selectCorrect,payload,validDraft,restoreDraft,storeDraft,creationRequest,browserDraftStorage,browserSessionStorage,examTopic,chooseExamTopic,classifiedForExam} from './draft';
import {reviewQuestion} from './reviewQuestion';
import BankReadiness from './BankReadiness';
import BankExcelImport from './BankExcelImport';
import {excelCopy, wordCopy} from './excelCopy';
import QuestionImage,{ImageEditor,hasImage} from './QuestionImage';
import ScreenshotQueue,{ShotSource} from './ScreenshotQueue';
import {shotCopy} from './shotCopy';
import {finishShot} from './shotQueue';
import QuestionLibrary from './QuestionLibrary';
import {bankCounts, emptyFilters, libraryCopy, libraryQuery} from './library';
import './question-bank.css';
import './bank-workspace.css';

export default function QuestionBankPage({apiClient=api}) {
 const {i18n}=useTranslation(), c=bankCopy(i18n.resolvedLanguage||i18n.language);
 const excel=excelCopy(i18n.resolvedLanguage||i18n.language);
 const word=wordCopy(i18n.resolvedLanguage||i18n.language);
 const language=i18n.resolvedLanguage||i18n.language;
 const t=libraryCopy(language);
 const shots=shotCopy(language);
 const [queueMessage,setQueueMessage]=useState('');
 const [shotLanguage,setShotLanguage]=useState('kk');
 const [view,setView]=useState('library');
 const [panel,setPanel]=useState(null);
 const [stats,setStats]=useState(null);
 const origin=useRef(null),scrollTop=useRef(0),title=useRef(null),activeTab=useRef(null);
 const moderation=moderationCopy(i18n.resolvedLanguage||i18n.language);
 const [draft,setDraft]=useState(newDraft),[dirty,setDirty]=useState(false),[saving,setSaving]=useState(false);
 const [rows,setRows]=useState([]),[count,setCount]=useState(0),[hasNext,setHasNext]=useState(false);
 const [filters,setFilters]=useState(emptyFilters),[page,setPage]=useState(1),[reload,setReload]=useState(0);
 const [topics,setTopics]=useState({}),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [examTopics,setExamTopics]=useState([]),[canReview,setCanReview]=useState(false),[reviewState,setReviewState]=useState('idle');
 const profileTopics=useMemo(()=>examTopics.filter(rule=>['first_subject','second_subject'].includes(rule.subject)),[examTopics]);
 const heading=useRef(null),inflight=useRef(false);
 const [pendingCreate,setPendingCreate]=useState(null);
 const [storageKey,setStorageKey]=useState(null);
 const [metadataAttempt,setMetadataAttempt]=useState(0),[metadataError,setMetadataError]=useState(false),[storageProblem,setStorageProblem]=useState(false);
 useEffect(()=>{
  let active=true;
  setMetadataError(false);
  apiClient.get('/quizzes/bank/topics/').then(r=>{
   if(!active)return;
   if(!Number.isInteger(r.data.author_id)||r.data.author_id<=0)throw new Error('Missing author identity');
   const key='saqbol.bank.draft.'+r.data.author_id;
   const restored=restoreDraft(browserDraftStorage,key)||restoreDraft(browserSessionStorage,key);
   setTopics(r.data.topics);
   const profile=r.data.exam_blueprint?.topics||[];
   setExamTopics([...profile,...(r.data.common_topics||[])]);
   setCanReview(r.data.can_review_exam_bank===true);
   if(restored){setDraft(restored);setPendingCreate(restored._pendingCreate||null);setDirty(true);setMessage(restored._pendingCreate?.savedId?'':c.restored)}
   // Direct links must never cover a restored question or bypass moderation access.
   const target=window.location?.search && new URLSearchParams(window.location.search).get('open');
   if(!restored){
    if(target==='moderation' && r.data.can_review_exam_bank===true)setView('moderation');
    if(['import','word','shots'].includes(target))setPanel(target);
   }
   setStorageKey(key);
  }).catch(()=>{if(active)setMetadataError(true)});
  return()=>{active=false};
 },[apiClient,metadataAttempt]);
 useEffect(()=>{
  let active=true;setLoading(true);setLoadError(false);
  apiClient.get(libraryQuery(filters,page)).then(r=>{if(active){setRows(r.data.results);setCount(r.data.count);setHasNext(!!r.data.next)}}).catch(()=>{if(active)setLoadError(true)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[filters,page,reload,apiClient]);
 useEffect(()=>{
  if(!storageKey)return;
  let active=true;
  setStats(null);
  bankCounts(apiClient).then(data=>{if(active)setStats(data)}).catch(()=>{if(active)setStats(null)});
  return ()=>{active=false};
 },[storageKey,apiClient,reload]);
 const apply=useCallback(next=>{setFilters(next);setPage(1)},[]);
 function showPanel(next,trigger){
  origin.current=trigger;
  scrollTop.current=window.scrollY;
  setPanel(next);
  requestAnimationFrame(()=>{
   window.scrollTo(0,0);
   if(next==='editor') heading.current?.focus({preventScroll:true});
  });
 }
 function closePanel(){
  setPanel(null);
  requestAnimationFrame(()=>{
   window.scrollTo(0,scrollTop.current);
   const target=origin.current;
   (target?.isConnected&&!target.disabled?target:title.current)?.focus({preventScroll:true});
  });
 }
 useEffect(()=>{const guard=e=>{if(dirty||saving){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard)},[dirty,saving]);
 useEffect(()=>{
  if(!storageKey)return;
  const stored=storeDraft(browserDraftStorage,storageKey,{...draft,_pendingCreate:pendingCreate},dirty||!!pendingCreate);
  setStorageProblem(!stored);
  // Remove the legacy tab copy only after the durable write (or removal) succeeds.
  if(stored)storeDraft(browserSessionStorage,storageKey,null,false);
 },[storageKey,draft,dirty,pendingCreate]);
 useEffect(()=>{
  if(pendingCreate||saving)return;
  const rule=examTopic(draft,examTopics);
  if(rule?.quotas&&Object.keys(rule.quotas).length===1){
   const level=Object.keys(rule.quotas)[0];
   if(draft.difficulty!==level){setDraft(d=>({...d,difficulty:level}));setDirty(true)}
  }
 },[draft.exam_topic_code,draft.subject,draft.difficulty,examTopics,pendingCreate,saving]);
 const change=updates=>{setDraft(d=>({...d,...updates}));setDirty(true);setMessage('');setError('')};
 const open=(item,trigger)=>{
  if(!storageKey||saving||pendingCreate||(dirty&&!window.confirm(c.discard)))return;
  setDraft(item?structuredClone(item):newDraft());setDirty(false);setError('');setMessage('');
  showPanel('editor',trigger);
 };
 const startForQuota=(quota,language)=>{
  if(!canReview||!storageKey||saving||inflight.current||pendingCreate)return;
  const rule=examTopics.find(rule=>rule.code===quota.topic_code&&rule.subject===quota.subject);
  if(!rule||!Object.hasOwn(rule.quotas,quota.difficulty)||!['kk','ru'].includes(language))return;
  if(dirty&&!window.confirm(c.discard))return;
  const next=chooseExamTopic({...newDraft(),subject:rule.subject,language},rule.code,examTopics);
  setDraft({...next,difficulty:quota.difficulty});setDirty(true);setError('');setMessage('');
  heading.current?.focus();
  return true;
 };
 function editShot(record,language='kk'){
  if(draft._shot?.hash!==record.hash){
   if(dirty&&!window.confirm(c.discard))return;
   setDraft({...newDraft(),language,_shot:record});setDirty(true);
   setMessage('');setError('');
  }
  setQueueMessage('');
  setPanel('editor');
  requestAnimationFrame(()=>{window.scrollTo(0,0);heading.current?.focus({preventScroll:true})});
 }
 function leaveEditor(){
  if(!draft._shot||pendingCreate?.savedId)return closePanel();
  setPanel('shots');window.scrollTo(0,0);
 }
 function skipQueueUpdate(){
  if(!draft._shot||!pendingCreate?.savedId||inflight.current||!window.confirm(shots.skipWarning))return;
  setPendingCreate(null);setDraft(newDraft());setDirty(false);setMessage('');setError('');
  closePanel();
 }
 const save=async e=>{
  e.preventDefault();if(!storageKey||inflight.current)return;setMessage('');setError('');
  const advance=pendingCreate?.advance??(e.nativeEvent?.submitter?.value==='nextShot');
  if(!pendingCreate&&!validDraft(draft)){setError(c.invalid);return;}
  inflight.current=true;setSaving(true);
  const operation=draft.id?null:creationRequest(draft,pendingCreate);
  const remember=pending=>{
   const stored=storeDraft(browserDraftStorage,storageKey,{...draft,_pendingCreate:pending},true);
   setStorageProblem(!stored);setPendingCreate(pending);
  };
  try {
   let savedId=draft._shot&&operation?.savedId;
   if(!savedId){
    // Freeze the request, including the original "open next" choice, before dispatch.
    if(operation)remember(draft._shot?{...operation,advance}:operation);
    const response=draft.id?await apiClient.put('/quizzes/bank/'+draft.id+'/',payload(draft)):await apiClient.post('/quizzes/bank/',operation.body,{headers:{'Idempotency-Key':operation.key}});
    if(!draft._shot){
     setDraft(response.data);setPendingCreate(null);setDirty(false);setMessage(c.saved);setReload(n=>n+1);
     return;
    }
    savedId=response.data.id;
    if(!Number.isSafeInteger(savedId)||savedId<1)throw Error('Missing question id');
    // The server write is final. Only a local IndexedDB transaction remains.
    remember({savedId,advance});
    setReload(n=>n+1);
   }
   let next;
   try {next=await finishShot(storageKey,draft._shot,savedId,advance)}
   catch {return} // Keep the receipt and offer a local-only retry.
   setPendingCreate(null);
   if(next){
    setDraft(followingDraft(draft,next));setDirty(true);
    setMessage(c.saved+' '+draft._shot.name);
    requestAnimationFrame(()=>{window.scrollTo(0,0);heading.current?.focus({preventScroll:true})});
    return;
   }
   setDraft(newDraft());setDirty(false);
   setQueueMessage(c.saved+' '+draft._shot.name);
   setPanel('shots');window.scrollTo(0,0);
  } catch(e){
   if(e.response?.status===400)setPendingCreate(null);
   const detail=e.response?.data;setError(detail?Object.entries(detail).map(([field,value])=>(c[field]||field)+': '+(Array.isArray(value)?value.join(' '):String(value))).join(' · '):operation?c.pendingCreate:c.saveError);
  } finally{inflight.current=false;setSaving(false)}
 };
 const review=async(action,refreshOnly=false)=>{
  if(!storageKey||inflight.current||dirty||pendingCreate||!draft.id||!canReview)return;
  inflight.current=true;setSaving(true);setReviewState('working');setError('');setMessage('');
  let uncertain=false;
  try{
   const result=await reviewQuestion(apiClient,draft,action,{refreshOnly});
   setDraft(result.question);setDirty(false);setReload(n=>n+1);
   if(result.confirmed)setMessage(action==='approve'?c.reviewed:c.withdrawn);
   else if(refreshOnly)setMessage(c.statusRefreshed);
   else setError(c.reviewConflict);
  }catch{uncertain=true;setReviewState('uncertain');setError(c.reviewUncertain)}
  finally{inflight.current=false;if(!uncertain){setSaving(false);setReviewState('idle')}}
 };
 const selectedTopic=examTopic(draft,examTopics),examUsage=draft.usage!=='training';
 const common=['english','readiness'].includes(draft.subject);
 const classificationReady=classifiedForExam(draft,examTopics);
 const approved=draft.exam_status==='approved'&&!dirty;
 const blocked=!storageKey||saving||!!pendingCreate;
 const queueRetry=!!(draft._shot&&pendingCreate?.savedId);
 const tabs=[['library',t.library,LibraryBig],['moderation',moderation.title,ListChecks],['coverage',t.coverage,ChartNoAxesColumn]];
 const switchView=next=>{
  setView(next);
  requestAnimationFrame(()=>{
   title.current?.scrollIntoView({block:'start'});
   activeTab.current?.focus({preventScroll:true});
  });
 };
 function header(leave=()=>true){
  return <>
   <Link className="qb-back" to="/profile?tab=manage" onClick={e=>{if(!leave()||saving||(dirty&&!window.confirm(c.discard)))e.preventDefault()}}><ArrowLeft size={16}/>{c.back}</Link>
   <header className="qbw-heading">
    <div>
     <h1 id="bank-title" tabIndex={-1} ref={title}>{c.title}</h1>
     {stats && <div className="qbw-counts" role="group" aria-label={t.summary}>
      <span>{t.all} <b>{stats.total}</b></span>
      <span className="pending">{t.pending} <b>{stats.pending}</b></span>
      <span className="approved">{t.approved} <b>{stats.approved}</b></span>
     </div>}
    </div>
    <div className="qbw-actions">
     <button className="btn btn-outline" disabled={blocked} onClick={e=>leave()&&showPanel('import',e.currentTarget)}><FileSpreadsheet size={18}/>{excel.title}</button>
     <button className="btn btn-outline" disabled={blocked} onClick={e=>leave()&&showPanel('word',e.currentTarget)}><FileText size={18}/>{word.title}</button>
     <button className="btn btn-outline sq-trigger" disabled={blocked} onClick={e=>{if(leave()){setQueueMessage('');showPanel('shots',e.currentTarget)}}}><ImagePlus size={18}/>{shots.title}</button>
     <button className="btn btn-primary" disabled={blocked} onClick={e=>leave()&&open(null,e.currentTarget)}><Plus size={19}/>{c.new}</button>
    </div>
   </header>
   {dirty && <div className="qbw-restore" role="status"><FilePenLine size={18}/>
    <span>{queueRetry?shots.done:storageProblem?c.localError:pendingCreate?c.localPending:c.dirty}</span>
    <button className="btn btn-outline" onClick={e=>leave()&&showPanel('editor',e.currentTarget)}>{t.resume}</button>
   </div>}
   {canReview && <nav className="qbw-nav" aria-label={c.title}>
    {tabs.map(([key,label,Icon])=><button key={key} ref={view===key?activeTab:null} aria-current={view===key?'page':undefined}
      disabled={key==='moderation'&&(blocked||!!(dirty&&draft.id))}
      onClick={()=>{if(view!==key&&leave())switchView(key)}}>
      <Icon size={18}/><span>{label}</span>{key==='coverage'&&<span className="qbw-short">{t.shortCoverage}</span>}
    </button>)}
   </nav>}
   {canReview&&dirty&&draft.id&&<p className="qb-help">{moderation.savedOnly}</p>}
  </>;
 }
 return <section className="qb qbw" aria-label={c.title}>
  {panel==='shots'&&<ScreenshotQueue owner={storageKey} c={{...shots,resume:t.resume}} back={closePanel} start={editShot}
    language={shotLanguage} setLanguage={setShotLanguage}
   discardDraft={c.discard} forgetDraft={()=>{setDraft(newDraft());setDirty(false);setError('');setMessage('')}}
   locked={blocked} current={draft._shot?.hash} message={queueMessage}/>}
  {(panel==='import'||panel==='word')&&<BankExcelImport key={panel} apiClient={apiClient} bank={c}
   c={panel==='word'?word:excel} word={panel==='word'}
   onImported={()=>{setPage(1);setReload(n=>n+1)}}
   reviewLabel={t.goReview}
   onReview={canReview&&!(dirty&&draft.id)?()=>{setPanel(null);switchView('moderation')}:null}
   onBack={closePanel}/>}
  <div hidden={!!panel}>
   {view!=='moderation'&&header()}
   {!storageKey&&(metadataError?<div role="alert"><p>{c.recoveryError}</p><button type="button" className="btn btn-sm" onClick={()=>setMetadataAttempt(n=>n+1)}>{c.retry}</button></div>:<p role="status">{c.recovering}</p>)}
   {view==='library' && <QuestionLibrary {...{filters,apply,c,t,rows,count,loading,loadError,hasNext,page}}
     topics={examTopics} m={moderation} answers={excel.answers} disabled={blocked} onOpen={open}
     retry={()=>setReload(n=>n+1)} changePage={n=>{setPage(n);title.current?.scrollIntoView({block:'start'})}}/>}
   {canReview&&view==='moderation'&&!panel&&<BankModeration apiClient={apiClient} topics={examTopics} bank={c} c={moderation} answers={excel.answers}
     header={header} onChange={items=>{
      if(!dirty&&items.some(item=>item.id===draft.id)){setDraft(newDraft());setMessage('');setError('')}
      setPage(1);setReload(n=>n+1);
     }}/>}
   {canReview&&view==='coverage'&&<BankReadiness apiClient={apiClient} topics={profileTopics} uiLanguage={language}
     revision={reload} addDisabled={blocked} onAddQuestion={(quota,lang)=>{
      if(startForQuota(quota,lang))showPanel('editor',document.activeElement);
     }}/>}
  </div>
  {panel==='editor' && <div className={draft._shot?'sq-work':undefined}>
   {draft._shot&&<ShotSource owner={storageKey} record={draft._shot} c={shots} disabled={blocked} draft={draft} change={change}
    onAttach={image_data=>change({image_data,usage:'exam'})}/>}
   <div className="qb-editor">
    <button type="button" className="qb-back" disabled={saving} onClick={leaveEditor}><ArrowLeft size={16}/>{queueRetry?shots.back:draft._shot?shots.queue:excel.back}</button>
    <h1 ref={heading} tabIndex={-1}>{draft.id?c.edit:c.new}</h1><p className="qb-help">{c.required}</p>
    <form onSubmit={save}>
     <fieldset disabled={!storageKey||saving||!!pendingCreate} className="qb-fields">
      <div className="qb-pair"><label><span>{c.subject} *</span><select value={draft.subject} onChange={e=>change(switchSubject(draft,e.target.value))}><option value="first_subject">{c.first}</option><option value="second_subject">{c.second}</option>
       {!draft._shot && <><option value="readiness">{c.readiness}</option><option value="english">{c.english}</option></>}</select></label>
      <label><span>{c.language} *</span><select disabled={draft.subject==='english'} value={draft.language} onChange={e=>change({language:e.target.value,material_id:null})}>
       {draft.subject==='english'?<option value="en">English</option>:<><option value="kk">Қазақша</option><option value="ru">Русский</option></>}
      </select></label></div>
      <label><span>{c.usage} *</span><select disabled={common||hasImage(draft)||!!draft._shot} value={draft.usage} onChange={e=>change({usage:e.target.value,...(e.target.value==='training'?{exam_topic_code:'',difficulty:''}:{})})}>{['exam','training','both'].map(v=><option key={v} value={v}>{c[v]}</option>)}</select></label>
      {examUsage?<fieldset className="qb-classification"><legend>{c.examClassification}</legend>
       <p className="qb-help">{common?(draft.subject==='english'?c.englishHint:c.tgoHint):c.classificationHelp}</p>
       <label><span>{common?c.topic:c.specTopic} *</span><select required value={selectedTopic?.code||''} onChange={e=>change(chooseExamTopic(draft,e.target.value,examTopics))} aria-describedby="exam-topic-help"><option value="">{c.chooseSpecTopic}</option>{examTopics.filter(rule=>rule.subject===draft.subject).map(rule=><option key={rule.code} value={rule.code}>{rule.title}</option>)}</select></label>
       <p id="exam-topic-help" className="qb-help">{selectedTopic?selectedTopic.title:draft.topic?c.legacyTopic+' '+draft.topic:c.chooseTopicHelp}</p>
       {selectedTopic?.quotas&&<div className="qb-level">
        {Object.keys(selectedTopic.quotas).length===1?<p><strong>{c.level}: {c['level'+Object.keys(selectedTopic.quotas)[0]]}</strong><span className="qb-help">{c.autoLevel}</span></p>:<label><span>{c.level} *</span><select required value={draft.difficulty||''} onChange={e=>change({difficulty:e.target.value})}><option value="">{c.chooseLevel}</option>{Object.keys(selectedTopic.quotas).map(level=><option key={level} value={level}>{c['level'+level]}</option>)}</select></label>}
        <p className="qb-help">{c.levelHelp}</p>
       </div>}
      </fieldset>:<><label><span>{c.topic} *</span><input required maxLength={255} value={draft.topic} list="bank-topics" onChange={e=>change({topic:e.target.value})} placeholder={c.selectTopic} aria-describedby="topic-help"/><small id="topic-help">{c.topicHint}</small></label><datalist id="bank-topics">{(topics[draft.subject]||[]).map(t=><option key={t} value={t}/>)}</datalist></>}
      {selectedTopic?.material && <BankMaterial key={selectedTopic.code+draft.language}
        client={apiClient} draft={draft} rule={selectedTopic} change={change} c={c} reload={reload}/>}
      <label><span>{c.text} *</span><textarea required rows={7} maxLength={50000} value={draft.text} onChange={e=>change({text:e.target.value})}/></label>
      <ImageEditor item={draft} change={change} setBusy={setSaving}/>
      <fieldset className="qb-options"><legend>{c.options} *</legend><p className="qb-help">{draft.subject!=='second_subject'?c.single:c.multiple}</p>
      {draft.choices.map((option,index)=><div key={option.id} className={'qb-option'+(option.is_correct?' is-correct':'')}>
       <label className="qb-correct"><input type={draft.subject!=='second_subject'?'radio':'checkbox'} name="correct" checked={option.is_correct} onChange={e=>{setDraft(selectCorrect(draft,option.id,e.target.checked));setDirty(true);setMessage('');setError('')}} aria-label={c.correct+' '+String.fromCharCode(65+index)}/><span aria-hidden="true">{String.fromCharCode(65+index)}</span></label>
       <label className="qb-option-input"><span className="sr-only">{c.option} {String.fromCharCode(65+index)}</span><textarea required maxLength={255} rows={2} value={option.text} onChange={e=>change({choices:draft.choices.map(o=>o.id===option.id?{...o,text:e.target.value}:o)})}/></label>
       <button type="button" className="btn btn-ghost btn-square btn-sm" disabled={draft.choices.length<=2} aria-label={c.remove+' '+String.fromCharCode(65+index)} onClick={()=>change({choices:draft.choices.filter(o=>o.id!==option.id)})}><Trash2 size={17}/></button>
      </div>)}
      <button type="button" className="btn btn-ghost btn-sm" disabled={draft.choices.length>=(draft.subject==='readiness'?5:8)} onClick={()=>change({choices:[...draft.choices,newChoice()]})}><Plus size={16}/>{c.add}</button></fieldset>
      <label><span>{c.explanation}</span><textarea rows={4} maxLength={50000} value={draft.explanation} onChange={e=>change({explanation:e.target.value})}/><small>{c.explainHint}</small></label>
     </fieldset>
     {queueRetry?!saving&&<p className="qb-error" role="alert">{shots.done} {storageProblem&&shots.storage}</p>
      :storageKey&&<p className="qb-help" role={storageProblem?'alert':'status'}>{storageProblem?c.localError:pendingCreate?c.localPending:dirty?c.localSaved:c.localHint}</p>}
     {pendingCreate&&!queueRetry&&!saving&&<p role="status">{c.pendingCreate}</p>}
     {error&&<p className="qb-error" role="alert">{error}</p>}
     {draft._shot&&!pendingCreate&&<div className="sq-next">
      <p className="qb-help">{shots.carry}</p>
      <label><input type="checkbox" disabled={saving} checked={!!draft._reuseTopic}
        onChange={e=>change({_reuseTopic:e.target.checked})}/> {shots.reuseTopic}</label>
     </div>}
     <div className="qb-save"><button className="btn btn-primary" disabled={!storageKey||saving||(!dirty&&!!draft.id&&!pendingCreate)}>{reviewState==='working'?c.reviewing:reviewState==='uncertain'?c.save:saving?c.saving:queueRetry?shots.retryQueue:pendingCreate?c.retry:c.save}</button>
      {draft._shot&&!pendingCreate&&<button className="btn btn-outline" type="submit" value="nextShot" disabled={!storageKey||saving}>{shots.next}</button>}
      {queueRetry&&!saving&&<button type="button" className="btn btn-outline" onClick={skipQueueUpdate}>{shots.skipQueue}</button>}
      <span role="status">{message||(dirty&&!queueRetry?c.dirty:'')}</span></div>
    </form>
    {draft.id && draft.material_id && !dirty && !blocked && <button className="btn btn-outline" type="button"
      onClick={()=>{setDraft(nextInGroup(draft));setDirty(true);setMessage('');setError('');heading.current?.focus();}}>
      <Plus size={16}/>{c.nextGroup}</button>}
    {examUsage&&!queueRetry&&<section className="qb-review" aria-labelledby="exam-review-title">
     <div className="qb-review-heading"><h3 id="exam-review-title">{c.reviewTitle}</h3><span className={'qb-status'+(approved?' is-approved':'')}>{reviewState==='uncertain'?c.statusUnknown:reviewState==='working'?c.reviewing:dirty?c.unsavedStatus:approved?c.approved:c.needsReview}</span></div>
     <p className="qb-help">{reviewState==='uncertain'?c.reviewUncertain:approved?c.approvedHelp:canReview?c.reviewHelp:c.teacherReviewHelp}</p>
     {canReview&&<>
      {reviewState==='uncertain'?<button type="button" className="btn btn-outline" onClick={()=>review('approve',true)}>{c.refreshStatus}</button>:<button type="button" className={approved?'btn btn-outline':'btn btn-primary'} disabled={!draft.id||dirty||saving||!!pendingCreate||(!approved&&!classificationReady)} onClick={()=>review(approved?'withdraw':'approve')}>{reviewState==='working'?c.reviewing:approved?c.withdraw:c.approve}</button>}
      {!approved&&(!draft.id||dirty||!classificationReady)&&<p className="qb-help">{!classificationReady?c.classifyFirst:c.saveFirst}</p>}
     </>}
    </section>}
    <details className="qb-preview"><summary>{c.preview}</summary><ExamText text={draft.text||c.noPreview}/><QuestionImage item={draft}/><ol type="A">{draft.choices.map(o=><li key={o.id}><ExamText text={o.text}/>{o.is_correct&&<small>{c.correct}</small>}</li>)}</ol><h3>{c.explanation}</h3><ExamText text={draft.explanation}/></details>
    <button type="button" className="btn btn-outline" disabled={saving} onClick={leaveEditor}>{queueRetry?shots.back:draft._shot?shots.queue:t.saved}</button>
   </div>
  </div>}
 </section>;
}
