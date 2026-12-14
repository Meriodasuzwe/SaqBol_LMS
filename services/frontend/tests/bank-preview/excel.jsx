import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {I18nextProvider} from 'react-i18next';
import i18n from '../../src/i18n';
import './preview.css';
import QuestionBankPage from '../../src/question-bank/QuestionBankPage';

i18n.changeLanguage('ru');
createRoot(document.getElementById('root')).render(
  <I18nextProvider i18n={i18n}><MemoryRouter>
    <div style={{background:'#172554',color:'white',padding:'10px 5%',fontSize:14}}>
      SAQBol · Изолированное превью Excel · Только искусственные данные · Временная SQLite
      <select aria-label="Язык интерфейса" defaultValue="ru" style={{marginLeft:16,background:'#172554'}}
        onChange={event => i18n.changeLanguage(event.target.value)}>
        <option value="ru">Русский</option><option value="kk">Қазақша</option><option value="en">English</option>
      </select>
    </div>
    <main style={{maxWidth:1320,margin:'auto',padding:'24px 5%'}}><QuestionBankPage/></main>
  </MemoryRouter></I18nextProvider>
);
