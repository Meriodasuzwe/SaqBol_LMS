import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import api from './api';
import CourseEditLink from './learning/CourseEditLink';
import {
    ChevronLeft,
    Check,
    PlayCircle,
    HelpCircle,
    Code2,
    FileText,
    ArrowRight,
    ArrowLeft,
    Award,
    List, ChevronDown, Lock
} from 'lucide-react';

import './lesson.css';
import LessonPractice from './exams/LessonPractice';

import BugReportWidget from './BugReportWidget';
import katex from 'katex';
import 'katex/dist/katex.min.css';

import PythonEditor from './PythonEditor';
import { sanitizeRichHtml } from './utils/sanitizeHtml';

const renderMath = (html) => {
    if (!html) return '';
    return html.split(/(<[^>]*>)/g).map((segment) => {
        if (segment.startsWith('<')) return segment;
        // Блочные формулы $$...$$
        let result = segment.replace(/\$\$(.+?)\$\$/gs, (_, formula) => {
            try {
                return katex.renderToString(formula, { displayMode: true, throwOnError: false });
            } catch { return _; }
        });
        // Инлайн формулы $...$
        result = result.replace(/\$(.+?)\$/g, (_, formula) => {
            try {
                return katex.renderToString(formula, { displayMode: false, throwOnError: false });
            } catch { return _; }
        });
        return result;
    }).join('');
};

function LessonPage({isAdmin}) {
    const { lessonId } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { t, i18n } = useTranslation();
    const menu = useRef(null);
    const [outline, stepLabel, completed] = ({
        kk: ['Курс мазмұны', 'Қадам', 'Аяқталды'],
        en: ['Course outline', 'Step', 'Completed'],
    })[(i18n.resolvedLanguage || i18n.language).split('-')[0]] || ['Содержание курса', 'Шаг', 'Пройдено'];

    const exam = new URLSearchParams(location.search).get('exam');
    const examId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(exam) ? exam : null;
    const stepUrl = id => `/lesson/${lessonId}?step=${id}${examId ? '&exam=' + examId : ''}`;
    const [lesson, setLesson] = useState(null);
    const [courseLessons, setCourseLessons] = useState([]);
    const [course, setCourse] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeStepIndex, setActiveStepIndex] = useState(0);
    const [showCompletionModal, setShowCompletionModal] = useState(false);
    const [positionError, setPositionError] = useState(false);
    const readingStep = lesson?.steps?.[activeStepIndex]?.id;
    const trackReading = !loading && lesson?.topic && String(lesson.id) === lessonId &&
        course?.id === lesson.course && course.program_subject && (course.open_study || course.is_enrolled);

    useEffect(() => {
        if (!trackReading || !readingStep) return;
        let live = true;
        setPositionError(false);
        api.put(`courses/steps/${readingStep}/position/`, {}, {inlineError:true})
            .catch(() => { if (live) setPositionError(true); });
        return () => { live = false; };
    }, [trackReading, readingStep]);

    useEffect(() => {
        if (menu.current) menu.current.open = window.matchMedia('(min-width: 960px)').matches;
    }, [loading, lessonId]);

    const getYoutubeEmbedUrl = (url) => {
        if (!url) return null;
        if (url.includes("embed")) return url;
        let videoId = "";
        if (url.includes("youtu.be")) {
            videoId = url.split("/").pop();
        } else if (url.includes("v=")) {
            videoId = url.split("v=")[1].split("&")[0];
        }
        return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
    };

    useEffect(() => {
        const fetchLessonData = async () => {
            setLoading(true);
            try {
                const lessonRes = await api.get(`courses/lessons/${lessonId}/`);
                setLesson(lessonRes.data);

                const searchParams = new URLSearchParams(location.search);
                const targetStepId = searchParams.get('step');

                if (targetStepId && lessonRes.data.steps) {
                    const stepIndex = lessonRes.data.steps.findIndex(step => step.id === parseInt(targetStepId));
                    if (stepIndex !== -1) {
                        setActiveStepIndex(stepIndex);
                    } else {
                        const firstUncompletedIndex = lessonRes.data.steps?.findIndex(step => !step.is_completed);
                        setActiveStepIndex(firstUncompletedIndex !== -1 ? firstUncompletedIndex : 0);
                    }
                } else {
                    const firstUncompletedIndex = lessonRes.data.steps?.findIndex(step => !step.is_completed);
                    setActiveStepIndex(firstUncompletedIndex !== -1 ? firstUncompletedIndex : 0);
                }

                const allLessonsRes = await api.get(`courses/${lessonRes.data.course}/lessons/`);
                setCourseLessons(allLessonsRes.data);

                const courseRes = await api.get(`courses/${lessonRes.data.course}/`);
                setCourse(courseRes.data);

            } catch (err) {
                console.error("Ошибка загрузки урока", err);
            } finally {
                setLoading(false);
            }
        };

        if (lessonId) fetchLessonData();
    }, [lessonId, location.search]);

    const onPath = course?.id === lesson?.course && course?.status === 'published' &&
        course.program_subject && lesson.topic;
    const returnUrl = onPath ? '/courses?course='+course.id : '/courses/'+lesson?.course;

    const handleStepComplete = async (score = 10) => {
        if (!lesson || !lesson.steps || lesson.steps.length === 0) return;
        const currentStep = lesson.steps[activeStepIndex];

        try {
            const res = await api.post(`courses/steps/${currentStep.id}/complete/`, { score });

            setLesson(prevLesson => {
                const updatedSteps = [...prevLesson.steps];
                updatedSteps[activeStepIndex] = { ...updatedSteps[activeStepIndex], is_completed: true };
                return { ...prevLesson, steps: updatedSteps };
            });

            try {
                const updatedCourseRes = await api.get(`courses/${lesson.course}/`);
                setCourse(updatedCourseRes.data);
            } catch (courseErr) {
                console.error("Не удалось обновить прогресс курса", courseErr);
            }

            if (res.data?.just_completed) {
                setShowCompletionModal(true);
                return;
            }

            const currentIndexInCourse = courseLessons.findIndex(l => l.id === lesson.id);
            const nextLessonObj = currentIndexInCourse < courseLessons.length - 1 ? courseLessons[currentIndexInCourse + 1] : null;

            if (activeStepIndex < lesson.steps.length - 1) {
                setActiveStepIndex(activeStepIndex + 1);
                const nextStepId = lesson.steps[activeStepIndex + 1].id;
                window.history.replaceState(null, '', stepUrl(nextStepId));
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
                if (course?.program_subject) {
                    navigate(returnUrl);
                } else if (nextLessonObj) {
                    toast.success(t('builder.toasts.simEnd', 'Раздел завершен! Переходим к следующему.'));
                    setTimeout(() => {
                        navigate(`/lesson/${nextLessonObj.id}`);
                    }, 1200);
                } else {
                    toast.success(t('builder.toasts.simCongrat', 'Поздравляем! Вы завершили курс.'));
                    setTimeout(() => {
                        navigate(`/courses/${lesson.course}`);
                    }, 1500);
                }
            }
        } catch (err) {
            if (err.response?.data?.error) toast.error(err.response.data.error);
        }
    };

    const handleTabClick = (index, stepId) => {
        setActiveStepIndex(index);
        window.history.replaceState(null, '', stepUrl(stepId));
    };

    const getStepIcon = (type, isCompleted, isActive) => {
        if (isCompleted && !isActive) return <Check size={18} />;
        const props = { size: 18 };
        switch (type) {
            case 'video_url':
            case 'video_file': return <PlayCircle {...props} />;
            case 'quiz': return <HelpCircle {...props} />;
            case 'interactive_code': return <Code2 {...props} />;
            default: return <FileText {...props} />;
        }
    };

    // 🔥 ИДЕАЛЬНАЯ И БЕЗОПАСНАЯ ЛОГИКА БЛОКИРОВКИ 🔥
    const isModuleLocked = (idx) => {
        if (course?.open_study) return false;
        // 1. Блокируем ТОЛЬКО последний урок
        if (idx !== courseLessons.length - 1) return false;
        if (courseLessons.length <= 1) return false;

        // 2. Если юзер УЖЕ находится в этом уроке, замок не ставим
        if (lesson?.id === courseLessons[idx].id) return false;

        // 3. Проверяем ПРЕДЫДУЩИЙ модуль (защита от дурака)
        const prevLesson = courseLessons[idx - 1];
        if (prevLesson && typeof prevLesson.is_completed !== 'undefined') {
            return !prevLesson.is_completed;
        }

        // 4. Резервная защита: если бэкенд не вернул is_completed, не блочим наглухо!
        // Требуем лишь половину общего прогресса, чтобы избежать вечной блокировки.
        return (course?.progress || 0) < 50;
    };

    if (loading) return (
        <div className="flex items-center justify-center min-h-screen bg-base-200">
            <div className="w-8 h-8 border-4 border-base-300 border-t-blue-600 rounded-full animate-spin"></div>
        </div>
    );

    if (!lesson) return <div className="p-10 text-center font-bold text-base-content/50">{t('lesson.notFound', 'Урок не найден')}</div>;

    const currentStep = lesson.steps && lesson.steps.length > 0 ? lesson.steps[activeStepIndex] : null;
    const isLastLessonInCourse = courseLessons.findIndex(l => l.id === lesson.id) === courseLessons.length - 1;
    const topicAction = onPath
        ? ({kk:'Оқу бағытына оралу', en:'Back to learning path'})[
            (i18n.resolvedLanguage || i18n.language).split('-')[0]] || 'К учебному маршруту'
        : t('lesson.backToCourse');

    const lessonIndex = courseLessons.findIndex(item => item.id === lesson.id);
    const steps = lesson.steps || [];
    const heading = currentStep?.title || lesson.title;
    const selectStep = (index) => {
        handleTabClick(index, steps[index].id);
        if (window.matchMedia('(max-width: 959px)').matches) menu.current.open = false;
        window.scrollTo(0, 0);
    };

    return (
        <div className="km-lesson">
            <aside>
                <Link className="kl-return" to={returnUrl}>
                    <ChevronLeft size={18} />{topicAction}
                </Link>
                <details ref={menu}>
                    <summary><List size={18} />{outline}<ChevronDown size={17}/></summary>
                    {course && <div className="kl-course">
                        <strong>{course.title}</strong>
                        <div>{t('lesson.progress')} <span>{course.progress ?? 0}%</span></div>
                        <progress aria-label={t('lesson.progress')} value={course.progress ?? 0} max="100"/>
                    </div>}
                    <nav aria-label={outline}>
                        {courseLessons.map((item, index) => {
                            const active = item.id === lesson.id;
                            const locked = isModuleLocked(index);
                            const entry = <>
                                <span className="kl-node">{locked ? <Lock size={13}/> : item.is_completed ?
                                    <Check size={15} aria-label={completed}/> : index + 1}</span>
                                {item.title}
                            </>;
                            return <div key={item.id} className="kl-unit">
                                {locked ? <button className="kl-locked" aria-disabled="true"
                                    onClick={() => toast.info(t('lesson.lockedModuleToast'))}>{entry}</button> :
                                    <Link to={`/lesson/${item.id}`} aria-current={active ? 'page' : undefined}>{entry}</Link>}
                                {active && steps.map((step, i) => (
                                    <button key={step.id} className="kl-step" aria-current={i === activeStepIndex ? 'step' : undefined}
                                        onClick={() => selectStep(i)}>
                                        {getStepIcon(step.step_type, step.is_completed, i === activeStepIndex)}
                                        {step.title || `${stepLabel} ${i+1}`}
                                        {step.is_completed && <span className="sr-only">{completed}</span>}
                                    </button>
                                ))}
                            </div>;
                        })}
                    </nav>
                </details>
            </aside>
            <section className="kl-reader">
                {examId && <LessonPractice key={examId + ':' + lesson.id} examId={examId}
                    lessonId={lesson.id} language={i18n.resolvedLanguage || i18n.language} />}
                {trackReading && positionError && <p role="status" className="text-sm mb-3">
                    {({kk:'Оқу орнын сақтау мүмкін болмады.', en:'Could not save your reading position.'})[
                        (i18n.resolvedLanguage || i18n.language).split('-')[0]] || 'Не удалось сохранить место в уроке.'}
                </p>}
                {currentStep && <div className="kl-track">
                    <span>{stepLabel} {activeStepIndex+1} / {steps.length}</span>
                    <div>{steps.map((step,i) => (
                        <button key={step.id} onClick={() => selectStep(i)}
                            aria-label={`${stepLabel} ${i+1}. ${step.title || ''}${step.is_completed ? '. '+completed : ''}`}
                            title={step.title} data-done={step.is_completed}
                            aria-current={i === activeStepIndex ? 'step' : undefined}/>
                    ))}</div>
                </div>}
                <header>
                    <div className="flex flex-wrap items-center justify-between gap-x-4">
                        <h1 aria-live="polite">{heading}</h1>
                        {isAdmin && <CourseEditLink courseId={lesson.course} stepId={currentStep?.id}/>}
                    </div>
                    {heading !== lesson.title && <p>{lessonIndex >= 0 && <>{t('lesson.lessonLabel')} {lessonIndex+1} · </>}{lesson.title}</p>}
                </header>
                <div>
                <div className="flex-1 flex flex-col">
                    {currentStep ? (
                        <div className="kl-content">

                            {(currentStep.step_type === 'video_url' || currentStep.step_type === 'video_file') && (
                                <div className="bg-black aspect-video w-full overflow-hidden">
                                    {currentStep.step_type === 'video_url' ? (
                                        <iframe title={heading} src={getYoutubeEmbedUrl(currentStep.content)} className="w-full h-full" frameBorder="0" allowFullScreen></iframe>
                                    ) : (
                                        <video src={currentStep.file} controls className="w-full h-full" />
                                    )}
                                </div>
                            )}

                            <div>
                                <div>
                                    {currentStep.step_type === 'interactive_code' ? (
                                        <div className="rounded-xl overflow-hidden border border-base-300 dark:border-slate-700">
                                            <PythonEditor stepData={currentStep} onSuccess={() => handleStepComplete(20)} />
                                        </div>
                                    ) : currentStep.step_type === 'quiz' ? (
                                        <div className="text-center py-8">
                                            <div className={`w-16 h-16 rounded-full shadow-sm flex items-center justify-center mx-auto mb-6 ${currentStep.is_completed ? 'bg-emerald-50 dark:bg-emerald-900/30' : 'bg-blue-50 dark:bg-blue-900/30'}`}>
                                                {currentStep.is_completed ? (
                                                    <Check className="text-emerald-600 dark:text-emerald-400" size={32} />
                                                ) : (
                                                    <HelpCircle className="text-blue-600 dark:text-blue-400" size={32} />
                                                )}
                                            </div>
                                            <h3 className="text-xl font-black mb-2 text-base-content">
                                                {currentStep.is_completed ? t('lesson.quizPassed', 'Тест пройден!') : t('lesson.quizTitle', 'Проверка знаний')}
                                            </h3>
                                            <p className="text-base-content/60 text-sm mb-8 max-w-xs mx-auto">
                                                {currentStep.is_completed
                                                    ? t('lesson.quizPassedDesc', 'Вы успешно сдали тест. Нажмите кнопку ниже, чтобы перейти к следующему этапу.')
                                                    : t('lesson.quizDesc', 'Пройдите тест по материалам урока, чтобы разблокировать следующий модуль.')}
                                            </p>

                                            <div className="flex flex-col items-center gap-4">
                                                {/* Кнопка сдачи теста (пропадает, если уже сдал) */}
                                                {!currentStep.is_completed && (
                                                    <Link
                                                        to={`/quiz/lesson/${lesson.id}?quiz_id=${currentStep.scenario_data?.quiz_id || ''}`}
                                                        className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded-xl font-bold transition-all shadow-lg shadow-blue-900/20"
                                                    >
                                                        {t('lesson.startQuiz', 'Начать тест')} <ArrowRight size={18} />
                                                    </Link>
                                                )}

                                                {/* 🔥 ЖЕСТКО ЗАБЛОКИРОВАННАЯ КНОПКА ЗАВЕРШЕНИЯ 🔥 */}
                                                <button
                                                    onClick={() => handleStepComplete(10)}
                                                    disabled={!currentStep.is_completed}
                                                    className={`inline-flex items-center gap-2 px-8 py-3 rounded-xl font-bold transition-all ${
                                                        currentStep.is_completed
                                                            ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-900/20 cursor-pointer"
                                                            : "bg-base-200 text-base-content/40 cursor-not-allowed border border-base-300"
                                                    }`}
                                                >
                                                    {activeStepIndex < lesson.steps.length - 1 ? (
                                                        <>{t('lesson.nextStep', 'Следующий шаг')} <ArrowRight size={18} /></>
                                                    ) : course?.program_subject ? (
                                                        <>{topicAction} <ArrowRight size={18} /></>
                                                    ) : !isLastLessonInCourse ? (
                                                        <>{t('lesson.finishSection', 'Завершить раздел')} <Check size={18} /></>
                                                    ) : (
                                                        <>{t('lesson.finishCourse', 'Завершить курс')} <Award size={18} /></>
                                                    )}
                                                </button>

                                                {!currentStep.is_completed && (
                                                    <p className="text-[10px] text-base-content/40 uppercase tracking-widest text-center mt-[-8px]">
                                                        {t('lesson.passQuizToUnlock', 'Сдайте тест, чтобы разблокировать кнопку')}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    ) : (
                                        <div
                                            className="kl-text"
                                            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(renderMath(currentStep.content)) }}
                                        />
                                    )}
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="flex-1 flex items-center justify-center text-base-content/30 italic">
                            {t('lesson.emptyContent', 'Контент шага пуст')}
                        </div>
                    )}
                </div>

                {/* Стандартный подвал для текста и видео */}
                {currentStep && !['quiz', 'interactive_code'].includes(currentStep.step_type) && (
                    <div className="kl-actions">
                        {activeStepIndex > 0 ? (
                            <button onClick={() => {
                                setActiveStepIndex(activeStepIndex - 1);
                                window.history.replaceState(null, '', `/lesson/${lessonId}?step=${lesson.steps[activeStepIndex - 1].id}`);
                                window.scrollTo(0, 0);
                            }}
                                className="flex items-center gap-2 text-xs font-bold text-base-content/50 hover:text-base-content transition-colors uppercase tracking-widest"
                            >
                                <ArrowLeft size={16} /> {t('lesson.back', 'Назад')}
                            </button>
                        ) : <div />}

                        <button
                            onClick={() => handleStepComplete(10)}
                            className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded-xl font-bold flex items-center gap-2 transition-all shadow-lg shadow-blue-900/20 ml-auto"
                        >
                            {activeStepIndex < lesson.steps.length - 1 ? (
                                <>{t('lesson.nextStep', 'Следующий шаг')} <ArrowRight size={18} /></>
                            ) : course?.program_subject ? (
                                <>{topicAction} <ArrowRight size={18} /></>
                            ) : !isLastLessonInCourse ? (
                                <>{t('lesson.finishSection', 'Завершить раздел')} <Check size={18} /></>
                            ) : (
                                <>{t('lesson.finishCourse', 'Завершить курс')} <Award size={18} /></>
                            )}
                        </button>
                    </div>
                )}
            </div>
                <div className="kl-feedback"><BugReportWidget /></div>
            </section>
                {/* Модалка завершения курса */}
                {showCompletionModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-base-300/80 backdrop-blur-md animate-in fade-in duration-300">
                    <div className="bg-base-100 rounded-3xl p-8 max-w-sm w-full shadow-2xl text-center relative animate-in zoom-in-95 duration-300">
                        <div className="w-24 h-24 bg-blue-600 rounded-full flex items-center justify-center mx-auto mb-6 ">
                            <Award size={48} className="text-white" />
                        </div>
                        <h2 className="text-2xl font-black mb-2 text-base-content">{t('lesson.courseCompletedTitle', 'Курс пройден!')}</h2>
                        <p className="mb-6">{course?.title}</p>
                        <Link
                            to="/profile"
                            className="w-full py-4 bg-blue-600 text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20"
                        >
                            {t('lesson.goToProfile', 'Перейти в профиль')} <ArrowRight size={18} />
                        </Link>
                        <button
                            onClick={() => {
                                setShowCompletionModal(false);
                                navigate(`/courses/${lesson.course}`);
                            }}
                            className="mt-4 text-sm text-base-content/50 hover:text-base-content font-medium w-full py-2"
                        >
                            {t('lesson.close', 'Закрыть')}
                        </button>
                    </div>
                </div>
            )}
            </div>
    );
}

export default LessonPage;
