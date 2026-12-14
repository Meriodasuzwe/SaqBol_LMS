import QuestionImage from './QuestionImage';
import {Check} from 'lucide-react';
import {ExamText} from '../exams/ExamPrimitives';

export default function QuestionDetails({data, bank, answers, showText=true}) {
  const letter = i => String.fromCharCode(65 + i);
  return (
    <div className="qbi-detail">
      <p>{data.subject === 'first_subject' ? bank.first : bank.second} · {data.topic}</p>
      {showText && <ExamText text={data.text}/>}
      <QuestionImage item={data}/>
      <h3>{answers} · {data.choices.flatMap((option, i) => option.is_correct ? [letter(i)] : []).join(', ')}</h3>
      <ol>{data.choices.map((option, i) => <li key={option.id} className={option.is_correct ? 'qbi-key' : ''}>
        <b>{letter(i)}</b><ExamText text={option.text}/>{option.is_correct && <Check size={18} aria-label={bank.correct}/>}
      </li>)}</ol>
      {data.explanation && <><h3>{bank.explanation}</h3><ExamText text={data.explanation}/></>}
    </div>
  );
}
