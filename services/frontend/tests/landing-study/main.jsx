import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import StudyLanding from '../../src/landing/study/StudyLanding';
import './preview.css';

function Preview() {
  const [lang, setLang] = useState(() => localStorage.getItem('study-language') === 'kk' ? 'kk' : 'ru');
  function changeLanguage(next) {
    localStorage.setItem('study-language', next);
    setLang(next);
  }
  return <StudyLanding lang={lang} onLanguageChange={changeLanguage} site="http://localhost"/>;
}

createRoot(document.getElementById('root')).render(<Preview/>);
