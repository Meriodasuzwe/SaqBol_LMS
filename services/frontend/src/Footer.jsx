import {grantsCopy} from './grants/copy';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUp } from 'lucide-react';
import Wordmark from './Wordmark';

export default function Footer({ landing }) {
  const { t, i18n } = useTranslation();
  return <footer className={'km-footer' + (landing ? ' km-public' : '')}>
    <div className="km-frame">
      <div className="km-footer-row">
        <Link to="/" onClick={() => window.scrollTo(0, 0)}><Wordmark /></Link>
        <nav aria-label={t('footer.col1Title')}>
          <Link to="/courses">{t('nav.study')}</Link>
          <Link to="/exams">{t('nav.exams')}</Link>
          <Link to="/grants">{grantsCopy(i18n.language).nav}</Link>
          <Link to="/courses/library">{t('footer.navCatalog')}</Link>
          <Link to="/about">{t('footer.navAbout')}</Link>
        </nav>
        <button onClick={() => window.scrollTo(0, 0)} aria-label={t('footer.top')} title={t('footer.top')}><ArrowUp size={18}/></button>
      </div>
      <div className="km-footer-row km-fine">
        <span>© {new Date().getFullYear()} KazMagistr</span>
        <nav aria-label={t('footer.col3Title')}>
          <Link to="/privacy">{t('footer.navPrivacy')}</Link>
          <Link to="/terms">{t('footer.navTerms')}</Link>
          <Link to="/data-processing">{t('footer.navData')}</Link>
          <Link to="/cookies">{t('footer.navCookies')}</Link>
        </nav>
        <a href="mailto:dev.saqbol@gmail.com">dev.saqbol@gmail.com</a>
      </div>
    </div>
  </footer>;
}
