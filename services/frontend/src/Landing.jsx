import {useTranslation} from 'react-i18next';
import StudyLanding from './landing/study/StudyLanding';

export default function Landing({isLoggedIn}){
 const {i18n}=useTranslation();
 const language=i18n.language?.startsWith('kk')?'kk':'ru';
 function changeLanguage(value){i18n.changeLanguage(value);localStorage.setItem('language',value)}
 return <StudyLanding lang={language} onLanguageChange={changeLanguage} isLoggedIn={isLoggedIn}/>;
}
