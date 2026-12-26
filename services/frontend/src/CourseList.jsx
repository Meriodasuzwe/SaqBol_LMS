import React, { useEffect, useState, useMemo, useId } from 'react';
import { Link } from 'react-router-dom';
import api from './api';
import OnboardingTour from './OnboardingTour';
import { useTranslation } from 'react-i18next';
import { Search, BookOpen, PlayCircle, Clock, Users, Star, ChevronDown, X, CheckCircle, ArrowRight, SlidersHorizontal } from 'lucide-react';
import './CourseCatalog.css';
import {languageName} from './learning/preparation';
import {libraryCourses, subjectTitle} from './learning/courseLibrary';

const stripHtml = (html) => html ? html.replace(/<[^>]+>/g, '') : '';
const hasNumber = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;

function CourseCover({ imageUrl, title }) {
    const [failedUrl, setFailedUrl] = useState(null);
    return (
        <div className="catalog-cover">
            {imageUrl && failedUrl !== imageUrl ? (
                <img src={imageUrl} alt={title} loading="lazy" onError={() => setFailedUrl(imageUrl)} />
            ) : (
                <div className="catalog-cover-fallback" aria-hidden="true">
                    <BookOpen size={40} strokeWidth={1.25} />
                    <span>KazMagistr</span>
                </div>
            )}
        </div>
    );
}

function CourseCard({ course, compact = false }) {
    const { t, i18n } = useTranslation();
    const imageUrl = course.image || course.cover_image || course.image_url;
    const price = parseFloat(course.price);
    const isFree = price === 0;
    const progress = course.progress || 0;
    const isEnrolled = course.is_enrolled === true;
    const isCompleted = progress === 100;
    const hasProgress = hasNumber(course.progress) && Number(course.progress) <= 100;
    const hasRating = hasNumber(course.average_rating) && Number(course.average_rating) > 0;
    const number = value => new Intl.NumberFormat(i18n.resolvedLanguage).format(Number(value));

    return (
        <Link to={`/courses/${course.id}`} className={`catalog-card ${compact ? 'catalog-card--learning' : ''}`}>
            <CourseCover imageUrl={imageUrl} title={course.title} />
            <div className="catalog-card-body">
                <h3>{course.title}</h3>
                {(course.study_subject || course.language) && <p className="catalog-category">
                    {[subjectTitle(course.study_subject, i18n.resolvedLanguage), languageName[course.language]].filter(Boolean).join(' · ')}
                </p>}
                {!compact && stripHtml(course.description) && <p className="catalog-description">{stripHtml(course.description)}</p>}
                {!compact && (hasRating || hasNumber(course.students_count) || hasNumber(course.duration)) && (
                    <div className="catalog-meta">
                        {hasRating && <span><Star size={14} aria-hidden="true" />{Number(course.average_rating).toFixed(1)}
                            {hasNumber(course.reviews_count) && <span>({number(course.reviews_count)} {t('courseList.reviewsText')})</span>}
                        </span>}
                        {hasNumber(course.students_count) && <span><Users size={14} aria-hidden="true" />{number(course.students_count)}</span>}
                        {hasNumber(course.duration) && <span><Clock size={14} aria-hidden="true" />{new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'unit', unit: 'hour', unitDisplay: 'short' }).format(Number(course.duration))}</span>}
                    </div>
                )}
                <div className="catalog-card-bottom">
                    {isEnrolled && <div className="catalog-progress">
                        <div><span>{isCompleted ? t('courseList.completedStatus') : t('courseList.myLearning')}</span>{hasProgress && <span>{progress}%</span>}</div>
                        {hasProgress && <progress value={progress} max="100" aria-label={t('courseList.currentProgress')} />}
                    </div>}
                    <div className="catalog-card-action">
                        {!isEnrolled && Number.isFinite(price) && <span className={`catalog-price ${isFree ? 'catalog-price--free' : ''}`}>{isFree ? t('courseList.free') : `${number(price)} ₸`}</span>}
                        <span className={`catalog-open ${isEnrolled ? 'catalog-open--enrolled' : ''}`}>
                            {isEnrolled ? isCompleted ? <><CheckCircle size={16} />{t('courseList.completedBtn')}</> : progress > 0 ? <><PlayCircle size={16} />{t('courseList.continueBtn')}</> : <><PlayCircle size={16} />{t('courseList.startBtn')}</> : <>{t('courseList.openBtn')}<ArrowRight size={16} /></>}
                        </span>
                    </div>
                </div>
            </div>
        </Link>
    );
}

function FilterBlock({ title, children, defaultOpen = true }) {
    const [open, setOpen] = useState(defaultOpen);
    const id = useId();
    return <section className="catalog-filter-block">
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={id}>
            {title}<ChevronDown size={16} className={open ? 'catalog-chevron-open' : ''} aria-hidden="true" />
        </button>
        {open && <div id={id} className="catalog-filter-options">{children}</div>}
    </section>;
}

export default function CourseList() {
    const { t, i18n } = useTranslation();

    const SORT_OPTIONS = [
        { value: 'popular',    label: t('courseList.sortPopular') },
        { value: 'new',        label: t('courseList.sortNew') },
        { value: 'rating',     label: t('courseList.sortRating') },
        { value: 'price_asc',  label: t('courseList.sortPriceAsc') },
        { value: 'price_desc', label: t('courseList.sortPriceDesc') },
    ];

    const [courses, setCourses]       = useState([]);
    const [loading, setLoading]       = useState(true);
    
    const [searchTerm, setSearchTerm] = useState('');
    const [subject, setSubject] = useState('');
    const [language, setLanguage] = useState('');
    const [failed, setFailed] = useState(false);
    const [sortBy, setSortBy]         = useState('popular');
    const [onlyFree, setOnlyFree]     = useState(false);
    const [mobileSidebar, setMobileSidebar] = useState(false);

    useEffect(() => {
        let live = true;
        api.get('courses/')
            .then(({data}) => { if (live) setCourses(data.filter(c => c.status === 'published')); })
            .catch(() => { if (live) setFailed(true); })
            .finally(() => { if (live) setLoading(false); });
        return () => { live = false; };
    }, []);

    const subjects = new Map(courses.filter(c => c.study_subject).map(({study_subject: item}) =>
        [item.code, subjectTitle(item, i18n.resolvedLanguage)]));
    const languages = Object.keys(languageName).filter(code => courses.some(c => c.language === code));
    const filtered = useMemo(() => libraryCourses(courses, {subject, language, onlyFree, search: searchTerm, sortBy}),
        [courses, subject, language, onlyFree, searchTerm, sortBy]);
    const myLearning = filtered.filter(c => c.is_enrolled && (c.progress || 0) < 100);
    const activeFilters = [subject, language, onlyFree].filter(Boolean).length;
    const showLearning = !searchTerm && !activeFilters && myLearning.length > 0;
    const clearAll = () => {
        setSubject(''); setLanguage(''); setOnlyFree(false); setSearchTerm('');
    };

    const SidebarContent = () => (
        <>
            <div className="catalog-filter-heading">
                <h2>{t('courseList.filters')}</h2>
                {activeFilters > 0 && <button onClick={clearAll} className="catalog-text-button"><X size={14} aria-hidden="true" />{t('courseList.reset')}</button>}
            </div>
            {subjects.size > 0 && <FilterBlock title={t('courseList.subject')}>
                {[...subjects].map(([code, title]) => <button key={code} className="catalog-category-filter"
                    aria-pressed={subject === code} onClick={() => setSubject(subject === code ? '' : code)}>{title}</button>)}
            </FilterBlock>}
            {languages.length > 0 && <FilterBlock title={t('courseList.courseLanguage')}>
                {languages.map(code => <button key={code} className="catalog-category-filter"
                    aria-pressed={language === code} onClick={() => setLanguage(language === code ? '' : code)}>{languageName[code]}</button>)}
            </FilterBlock>}
            <FilterBlock title={t('courseList.cost')}>
                <label className="catalog-checkbox"><input type="checkbox" checked={onlyFree} onChange={() => setOnlyFree(f => !f)} /><span>{t('courseList.onlyFree')}</span></label>
            </FilterBlock>
        </>
    );

    return (
        <>
            <OnboardingTour />
            <div className="saqbol-catalog">
                <header className="catalog-header">
                    <h1>{t('courseList.courseCatalog')}</h1>
                    <div className="catalog-search">
                        <Search size={20} aria-hidden="true" />
                        <input type="search" aria-label={t('courseList.searchPlaceholder')} placeholder={t('courseList.searchPlaceholder')} value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                        {searchTerm && <button onClick={() => setSearchTerm('')} aria-label={t('courseList.clearSearch')}><X size={18} aria-hidden="true" /></button>}
                    </div>
                </header>
                <div className="catalog-layout">
                    <aside className="catalog-sidebar"><SidebarContent /></aside>
                    <div className="catalog-results">
                        <div className="catalog-toolbar">
                            <p className="catalog-count" role="status">{loading ? t('courseList.searching') : `${filtered.length} ${filtered.length === 1 ? t('courseList.courseSingle') : t('courseList.coursePlural')}`}</p>
                            <button onClick={() => setOnlyFree(f => !f)} aria-pressed={onlyFree} className="catalog-free-toggle"><CheckCircle size={16} aria-hidden="true" />{t('courseList.onlyFree')}</button>
                            <div className="catalog-sort"><select aria-label={t('courseList.sortLabel')} value={sortBy} onChange={e => setSortBy(e.target.value)}>{SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select><ChevronDown size={16} aria-hidden="true" /></div>
                            <button onClick={() => setMobileSidebar(true)} className="catalog-mobile-filter"><SlidersHorizontal size={18} aria-hidden="true" />{t('courseList.filters')}{activeFilters > 0 && <span>{activeFilters}</span>}</button>
                        </div>
                        {activeFilters > 0 && <div className="catalog-chips">
                            {subject && <button onClick={() => setSubject('')}>{subjects.get(subject)}<X size={16}/></button>}
                            {language && <button onClick={() => setLanguage('')}>{languageName[language]}<X size={16}/></button>}
                            {onlyFree && <button onClick={() => setOnlyFree(false)}>{t('courseList.free')}<X size={16} aria-hidden="true" /></button>}
                        </div>}
                        {loading ? <div className="catalog-grid" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <div key={i} className="catalog-skeleton"><div /><span /><span /></div>)}</div> : failed ? (
                            <p role="alert">{t('courseList.loadError')}</p>
                        ) : filtered.length > 0 ? (
                            <>
                                {showLearning && <section className="catalog-learning">
                                    <h2>{t('courseList.continueLearningTitle')}</h2>
                                    <div className="catalog-learning-grid">{myLearning.map(c => <CourseCard key={c.id} course={c} compact />)}</div>
                                </section>}
                                {showLearning && <h2 className="catalog-section-title">{t('courseList.courseCatalog')}</h2>}
                                <div className="catalog-grid">
                                    {filtered.filter(c => {
                                        if (showLearning) return !(c.is_enrolled === true && (c.progress || 0) < 100);
                                        return true;
                                    }).map(c => <CourseCard key={c.id} course={c} />)}
                                </div>
                            </>
                        ) : <div className="catalog-empty">
                            <Search size={36} strokeWidth={1.5} aria-hidden="true" />
                            <h2>{t('courseList.notFoundTitle')}</h2><p>{t('courseList.notFoundDesc')}</p>
                            <button onClick={clearAll} className="catalog-primary-button">{t('courseList.resetFilters')}</button>
                        </div>}
                    </div>
                </div>
                {mobileSidebar && <div className="catalog-mobile-overlay" onKeyDown={e => { if (e.key === 'Escape') setMobileSidebar(false); }}>
                    <div className="catalog-mobile-backdrop" onClick={() => setMobileSidebar(false)} />
                    <div className="catalog-mobile-panel" role="dialog" aria-modal="true" aria-label={t('courseList.filters')}>
                        <div className="catalog-mobile-panel-header"><span>{t('courseList.filters')}</span><button autoFocus onClick={() => setMobileSidebar(false)} aria-label={t('courseList.closeFilters')}><X size={22} aria-hidden="true" /></button></div>
                        <div className="catalog-mobile-panel-content"><SidebarContent /></div>
                        <div className="catalog-mobile-panel-footer"><button onClick={() => setMobileSidebar(false)} className="catalog-primary-button">{t('courseList.showCourses')}</button></div>
                    </div>
                </div>}
            </div>
        </>
    );
}
