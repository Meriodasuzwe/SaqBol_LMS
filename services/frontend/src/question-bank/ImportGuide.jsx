import {useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Check, ChevronDown, Copy} from 'lucide-react';
import {importGuide} from './importGuide.js';
import './import-guide.css';

function Prompt({c, prompt}) {
  const text = useRef(null);
  const [result, setResult] = useState('');
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setResult('copied');
    } catch {
      if (!text.current) return;
      setResult('manual');
      window.getSelection()?.selectAllChildren(text.current);
    }
  }
  return <div className="qb-prompt">
    <div className="qb-prompt-bar">
      <strong>{c.prompt}</strong>
      <button type="button" className="btn btn-sm btn-outline" onClick={copyPrompt}>
        {result === 'copied' ? <Check size={16} aria-hidden/> : <Copy size={16} aria-hidden/>}
        <span aria-live="polite">{result === 'copied' ? c.copied : c.copy}</span>
      </button>
    </div>
    <div role="status">{result === 'manual' && c.manual}</div>
    <div className="qb-prompt-text" ref={text}>{prompt}</div>
  </div>;
}

export default function ImportGuide({kind, copy, subject, language}) {
  const {i18n} = useTranslation();
  const {c, intro, prompt, sample} = importGuide(i18n.resolvedLanguage || i18n.language, kind, subject, language);
  return <details className="qb-guide">
    <summary>
      <strong>{copy?.help || c.shotsTitle}</strong>
      <span>{c.hint}</span>
      <ChevronDown size={18} aria-hidden/>
    </summary>
    <div className="qb-guide-body">
      <ol>{(copy?.instructions || c.steps).map(line => <li key={line}>{line}</li>)}</ol>
      <div>
        <strong>{c.example}</strong>
        <pre>{sample}</pre>
      </div>
      {copy && <p>{copy.note}</p>}
      <p>{intro}</p>
      <Prompt key={prompt} c={c} prompt={prompt}/>
      <small>{c.privacy}</small>
    </div>
  </details>;
}
