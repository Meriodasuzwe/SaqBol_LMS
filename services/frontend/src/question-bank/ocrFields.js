import {newChoice} from './draft.js';

// Preserve positions, even if OCR skipped a selected row. Never derive an answer key.
const labels = {А:'A',В:'B',С:'C',Д:'D',Е:'E',Н:'H'};
const marker = /^\s*(?:(?:\[[ xX✓✔]*\]|[☐☑□■✓✔○●☒]|(?:[oо0|1JП]|\[[01IJ]|IJ|ПІ)\s)\s*)?\(?([A-ZАВСДЕН])\s*(?:[)）]|[.:](?=\s|$))\s*(.*)$/iu;
export const letters='ABCDEFGH';

export function optionIndex(line){
  const letter=line.match(marker)?.[1].toUpperCase();
  return letters.indexOf(labels[letter]||letter);
}

export function splitQuestion(raw){
  const stem=[], options=[];
  let ambiguous=false;
  let inferred=false;
  for(const line of raw.replace(/\r\n?/g,'\n').split('\n')){
    // Only consider a misread G in the seventh slot after six explicit
    // non-empty answers. Never replace lookalikes inside an answer or SQL.
    const seventh=options.length===6&&!ambiguous&&options.every(lines=>lines.some(v=>v.trim()));
    const candidate=seventh?line.replace(/^\s*[6бСC]\s*[)）]\s*(?=\S)/iu,'G) '):line;
    if(candidate!==line)inferred=true;
    const match=candidate.match(marker);
    if(match){
      const index=optionIndex(candidate);
      if(index<options.length)ambiguous=true;
      while(options.length<index)options.push([]);
      options.push([match[2]]);
    } else (options.at(-1)||stem).push(line);
  }
  const text=stem.join('\n').trim();
  const choices=options.map(lines=>lines.join('\n').trim());
  if(ambiguous || choices.filter(Boolean).length<2 || choices.some(v=>v.length>255)){
    return {text:raw.trim(),choices:[]};
  }
  return inferred?{text,choices,inferred:true}:{text,choices};
}

export function recognizedFields({text,choices}){
  if((!text&&!choices.length) || text.length>50000) throw new Error('Invalid question length');
  const fields=text?{text}:{};
  if(choices.length)fields.choices=choices.map(value=>({...newChoice(),text:value}));
  return fields;
}

export function wouldReplace(draft,parsed){
  return !!draft.text.trim() || (parsed.choices.length>0 && draft.choices.some(c=>c.text.trim()||c.is_correct));
}
