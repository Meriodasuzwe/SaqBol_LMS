import {newChoice} from './draft.js';

// Only trust explicit, consecutive A–H labels. Tick marks are never an answer key.
const labels = {А:'A',В:'B',С:'C',Д:'D',Е:'E',Н:'H'};
const marker = /^\s*(?:(?:\[[ xX✓✔]*\]|[☐☑□■✓✔])\s*)?\(?([A-ZАВСДЕН])\s*[).:]\s*(.*)$/u;

export function splitQuestion(raw){
  const stem=[], options=[];
  let ambiguous=false;
  for(const line of raw.replace(/\r\n?/g,'\n').split('\n')){
    const match=line.match(marker);
    if(match){
      const letter=labels[match[1]]||match[1];
      if(letter!=='ABCDEFGH'[options.length]) ambiguous=true;
      options.push([match[2]]);
    } else (options.at(-1)||stem).push(line);
  }
  const text=stem.join('\n').trim();
  const choices=options.map(lines=>lines.join('\n').trim());
  if(ambiguous || !text || choices.length<2 || choices.some(v=>!v||v.length>255)){
    return {text:raw.trim(),choices:[]};
  }
  return {text,choices};
}

export function recognizedFields({text,choices}){
  if(!text || text.length>50000) throw new Error('Invalid question length');
  if(!choices.length) return {text};
  return {text,choices:choices.map(value=>({...newChoice(),text:value}))};
}

export function wouldReplace(draft,parsed){
  return !!draft.text.trim() || (parsed.choices.length>0 && draft.choices.some(c=>c.text.trim()||c.is_correct));
}
