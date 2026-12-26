// A lost review response is reconciled by a read, never repeated as a new write.
export class ReviewUncertainError extends Error {}
function verified(data,id) {
 if(!data||data.id!==id||!Number.isInteger(data.revision)||!['draft','approved'].includes(data.exam_status))throw new ReviewUncertainError();
 return data;
}
export async function reviewQuestion(api,draft,action,{refreshOnly=false}={}) {
 const path='/quizzes/bank/'+draft.id+'/';
 const wanted=action==='approve'?'approved':'draft';
 if(refreshOnly){
  try{return {question:verified((await api.get(path)).data,draft.id),confirmed:false};}
  catch{throw new ReviewUncertainError();}
 }
 try{
  const question=verified((await api.post(path+'exam-review/',{revision:draft.revision,action})).data,draft.id);
  return {question,confirmed:question.exam_status===wanted};
 }catch{
  try{
   const question=verified((await api.get(path)).data,draft.id);
   const fields=['material_id','subject','topic','language','usage','text','explanation','choices','exam_topic_code','difficulty'];
   const same=fields.every(key=>JSON.stringify(question[key])===JSON.stringify(draft[key]));
   return {question,confirmed:same&&question.exam_status===wanted};
  }catch{throw new ReviewUncertainError();}
 }
}
