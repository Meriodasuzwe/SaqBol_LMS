import {letters,optionIndex} from './ocrFields.js';

// Second pass for light exam screenshots. Ignore pale fills and long table rules.
export function answerRows({data,width,height}){
  const bands=[];
  let last;
  for(let y=0;y<height;y++){
    const start=y*width*4;
    let ink=0,run=0,longest=0;
    for(let i=start;i<start+width*4;i+=4){
      const value=Math.max(data[i],data[i+1],data[i+2]);
      if(value<165){
        ink++;
        longest=Math.max(longest,++run);
      }else run=0;
      data[i]=data[i+1]=data[i+2]=(value-55)*1.65;
    }
    if(longest>width*.42)data.fill(255,start,start+width*4);
    else if(ink>Math.max(8,width*.005)){
      if(!last || y-last.bottom>4){
        last={top:y};
        bands.push(last);
      }
      last.bottom=y+1;
    }
  }
  const lines=bands.filter(b=>b.bottom-b.top>=9);
  if(lines.length<4)return null;
  // A list ends with 4–8 regularly spaced lines. Require the same gap
  // between the small label column and the answer in every line.
  const tail=lines.slice(-9);
  const pitch=tail.at(-1).top-tail.at(-2).top;
  const candidates=[];
  for(const line of tail.reverse()){
    const h=line.bottom-line.top;
    if(pitch<h*1.6 || (candidates.length&&Math.abs(candidates[0].top-line.top-pitch)>pitch*.13))break;
    const spans=[];
    for(let x=0;x<width;x++){
      for(let y=line.top;y<line.bottom;y++){
        if(data[(y*width+x)*4]>=174)continue;
        if(!spans.length||x-spans.at(-1).end>h*.23)spans.push({start:x});
        spans.at(-1).end=x+1;
        break;
      }
    }
    const gaps=spans.filter((s,i)=>i>0 && s.start<width*.34 && s.start-spans[i-1].end>=h*.7);
    if(!gaps.length)break;
    const border=spans.at(-1);
    const isolated=border.start>width*.85 && border.end-border.start<h*.75 &&
      border.start-spans.at(-2).end>h*2;
    const right=isolated?border.start:width;
    candidates.unshift({...line,h,right,gaps,spans});
  }
  // Checkboxes create an extra column. Use the rightmost gap common to
  // the longest aligned run, not the first gap on any individual line.
  let rows=[];
  for(const column of candidates.at(-1)?.gaps??[]){
    const aligned=[];
    for(let i=candidates.length-1;i>=0;i--){
      const {top,bottom,h,right,gaps,spans}=candidates[i];
      const gap=gaps.find(s=>Math.abs(s.start-column.start)<h*.55);
      if(!gap)break;
      const label=spans[spans.indexOf(gap)-1];
      const markerLeft=Math.max(0,Math.floor(label.end-h*1.65));
      aligned.unshift({top,bottom,markerLeft,left:gap.start,right});
    }
    if(aligned.length>=rows.length)rows=aligned;
  }
  if(rows.length<4||rows.length>letters.length)return null;
  return {rows,stemEnd:lines.at(-rows.length-1)?.bottom||0};
}

export function rowAnchors(original,count){
  const anchors=new Map();
  const lines=original.split('\n').filter(line=>line.trim());
  // With one OCR line per measured row, trust only labels confirmed at
  // their actual positions. Re-read mismatches from the image without labels.
  if(lines.length===count){
    for(const [i,line] of lines.entries()){
      if(optionIndex(line)===i)anchors.set(i,line.replace(/^.*?[)）.:]\s*/u,''));
    }
    if(anchors.size>=Math.ceil(count/2) && anchors.has(0))return anchors;
    anchors.clear();
  }
  for(const line of lines){
    // OCR sometimes reads the checkbox as another small glyph next to A).
    const clean=line.replace(/^[СCОO0]\.?(?=[AА]\))/iu,'');
    const i=optionIndex(clean);
    if(i<0)continue;
    if(i>=count || (anchors.size && i<=[...anchors.keys()].at(-1)))return null;
    anchors.set(i,clean.replace(/^.*?[)）.:]\s*/u,''));
  }
  return anchors.size>=2 && anchors.has(0)?anchors:null;
}

// Technical identifiers are often read as Cyrillic when both models are
// active. Require several independent uppercase Latin tokens before retrying.
export function technicalList(text){
  const lines=text.split('\n');
  const codes=lines.filter(line=>/\s[A-Z][A-Z_0-9]{3,}\s*$/.test(line));
  return codes.length>=2 && !lines.some(line=>/[)）]\s*\p{Script=Cyrillic}{3,}/u.test(line));
}

export function rowText(stem,values){
  values=values.map(v=>v.replace(/\s{8,}\|$/u,''));
  if(values.filter(Boolean).length<2 || values.some(v=>v.length>255))return null;
  return {byRows:true,text:[stem,...values.map((v,i)=>letters[i]+') '+v)].join('\n').trim()};
}
