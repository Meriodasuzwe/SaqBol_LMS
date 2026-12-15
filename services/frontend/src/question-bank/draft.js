export const newChoice = () => ({id:crypto.randomUUID(),text:'',is_correct:false});
export const newDraft = () => ({subject:'first_subject',topic:'',language:'kk',usage:'exam',exam_topic_code:'',difficulty:'',text:'',explanation:'',choices:[newChoice(),newChoice()]});

export function followingDraft(previous,record){
 const {subject,language,topic,exam_topic_code,difficulty}=previous;
 const next={...newDraft(),subject,language,_shot:record};
 return previous._reuseTopic?{...next,topic,exam_topic_code,difficulty,_reuseTopic:true}:next;
}
export function selectCorrect(draft, id, checked) {
 return {...draft,choices:draft.choices.map(c=>({...c,is_correct:c.id===id?checked:(draft.subject==='first_subject'?false:c.is_correct)}))};
}
export function payload(draft) {
 const data = Object.fromEntries(['subject','topic','language','usage','text','explanation','choices'].map(k=>[k,draft[k]]));
 if(typeof draft.exam_topic_code==='string') data.exam_topic_code=draft.exam_topic_code;
 if(typeof draft.difficulty==='string') data.difficulty=draft.difficulty;
 if(draft.image_data!==undefined) data.image_data=draft.image_data;
 if(draft.id) data.revision=draft.revision;
 return data;
}
export function validDraft(d) {
 const correct=d.choices.filter(c=>c.is_correct).length;
 return !!d.topic.trim() && !!d.text.trim() && d.choices.length>=2 && d.choices.length<=8 && d.choices.every(c=>c.text.trim()&&c.text.length<=255) && correct>=1 && correct<=(d.subject==='first_subject'?1:3);
}

export function restoreDraft(storage,key) {
 try {
  const d=JSON.parse(storage.getItem(key));
  if(!d || !['first_subject','second_subject'].includes(d.subject) || !['ru','kk'].includes(d.language) || !['exam','training','both'].includes(d.usage)) return null;
  if(!['topic','text','explanation'].every(k=>typeof d[k]==='string') || !Array.isArray(d.choices) || d.choices.length<2 || d.choices.length>8) return null;
  if(!d.choices.every(c=>c&&typeof c.id==='string'&&typeof c.text==='string'&&typeof c.is_correct==='boolean')) return null;
  if(d.id && (!Number.isInteger(d.id)||!Number.isInteger(d.revision))) return null;
  return d;
 } catch { return null; }
}
export function storeDraft(storage,key,draft,dirty) {
 try { if(dirty)storage.setItem(key,JSON.stringify(draft));else storage.removeItem(key); return true; } catch { return false; }
}

export function creationRequest(draft, pending = null) {
 return pending || {key:draft._shot?.key||crypto.randomUUID(),body:structuredClone(payload(draft))};
}

// Resolve the browser storage inside each call: even access to localStorage can throw.
const browserStorage = name => ({
 getItem: key => globalThis[name].getItem(key),
 setItem: (key,value) => globalThis[name].setItem(key,value),
 removeItem: key => globalThis[name].removeItem(key),
});
export const browserDraftStorage = browserStorage('localStorage');
export const browserSessionStorage = browserStorage('sessionStorage');


export function examTopic(draft, rules) {
 return rules.find(rule=>rule.code===draft.exam_topic_code&&rule.subject===draft.subject)||null;
}
export function chooseExamTopic(draft,code,rules) {
 const rule=rules.find(rule=>rule.code===code&&rule.subject===draft.subject);
 if(!rule)return {...draft,exam_topic_code:'',difficulty:''};
 const levels=Object.keys(rule.quotas);
 const difficulty=levels.length===1?levels[0]:draft.exam_topic_code===code&&levels.includes(draft.difficulty)?draft.difficulty:'';
 return {...draft,topic:rule.title,exam_topic_code:code,difficulty};
}
export function classifiedForExam(draft,rules) {
 const rule=examTopic(draft,rules);
 return !!rule&&Object.hasOwn(rule.quotas,draft.difficulty);
}
