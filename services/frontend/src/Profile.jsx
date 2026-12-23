import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from './api';
import { toast } from 'react-toastify';
import { ArrowRight, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { studentCopy } from './student/studentCopy';
import StudentProfile from './student/StudentProfile';
import { StudyFields, useStudyCatalog, classificationError, courseFields } from './CourseBuilder/components/StudyFields';
import { getExamCopy } from './exams/examCopy';

function Profile() {
    const { t, i18n } = useTranslation();
    const copy = studentCopy(i18n.resolvedLanguage || i18n.language);
    const [failed, setFailed] = useState(false);
    const [user, setUser] = useState(null);
    const [teachingCourses, setTeachingCourses] = useState([]);
    
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const catalog = useStudyCatalog(isModalOpen);
    const [study,setStudy] = useState({});
    const [newCourseTitle, setNewCourseTitle] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("");
    const [isCreating, setIsCreating] = useState(false);

    const navigate = useNavigate();

    useEffect(() => {
        const fetchData = async () => {
            try {
                const userRes = await api.get('users/me/');
                const userData = userRes.data;
                setUser(userData);
                if (!['teacher','admin'].includes(userData.role)) return;
                setFailed(false);
                const [courses, categories] = await Promise.all([
                    api.get('courses/my_courses/?type=teaching'),
                    api.get('courses/categories/'),
                ]);
                setTeachingCourses(courses.data);
                setCategories(categories.data);
                setSelectedCategory(categories.data[0]?.id ?? '');
            } catch (err) {
                setFailed(true);
                toast.error(t('profile.profileLoadError') || "Ошибка загрузки профиля");
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [t]);

    const handleAvatarUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const formData = new FormData();
        formData.append('avatar', file);
        setUser(prev => ({ ...prev, avatar: URL.createObjectURL(file) }));
        try {
            const res = await api.patch('users/me/', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
            setUser(res.data);
            toast.success(t('profile.avatarUpdateSuccess') || "Аватар обновлен");
        } catch (err) {
            toast.error(t('profile.avatarUpdateError') || "Ошибка при обновлении аватара");
        }
    };

    const handleCreateCourse = async () => {
        setIsCreating(true);
        try {
            const res = await api.post('courses/', {
                title: newCourseTitle, description: "Описание...", category: selectedCategory, price: 0,
                ...courseFields(study)
            });
            setIsModalOpen(false);
            navigate(`/teacher/course/${res.data.id}/builder`);
        } catch (err) {
            toast.error(t('profile.courseCreateError') || "Ошибка создания курса");
        } finally {
            setIsCreating(false);
        }
    };

    // 🔥 НОВЫЕ ФУНКЦИИ ДЛЯ УПРАВЛЕНИЯ СТАТУСАМИ КУРСА 🔥
    
    const handleDeleteCourse = async (id) => {
        if (!window.confirm("Вы уверены, что хотите удалить этот курс навсегда?")) return;
        try {
            await api.delete(`courses/${id}/`);
            setTeachingCourses(prev => prev.filter(c => c.id !== id));
            toast.success("Курс успешно удален");
        } catch (err) {
            toast.error("Ошибка при удалении курса");
            console.error(err);
        }
    };

    const handleArchiveCourse = async (id) => {
        try {
            // Отправляем PATCH запрос для изменения статуса
            await api.patch(`courses/${id}/`, { status: 'archived' });
            setTeachingCourses(prev => prev.map(c => c.id === id ? { ...c, status: 'archived' } : c));
            toast.success("Курс перемещен в архив");
        } catch (err) {
            toast.error("Ошибка при архивации курса");
            console.error(err);
        }
    };

    const handleSubmitReview = async (id) => {
        try {
            // Отправляем PATCH запрос для изменения статуса
            await api.patch(`courses/${id}/`, { status: 'review' });
            setTeachingCourses(prev => prev.map(c => c.id === id ? { ...c, status: 'review' } : c));
            toast.success("Курс отправлен на модерацию");
        } catch (err) {
            toast.error("Ошибка при отправке на модерацию");
            console.error(err);
        }
    };

    const isTeacher = user?.role === 'teacher' || user?.role === 'admin';
    const isFakeEmail = user?.email?.includes('@telegram.fake') || user?.email?.includes('@telegram.com');
    const displaySubtext = isFakeEmail ? `@${user?.username} (Telegram)` : user?.email;

    if (loading) {
        return (
            <div className="flex min-h-[50vh] items-center justify-center">
                <span className="loading loading-spinner text-blue-600"></span>
            </div>
        );
    }

    if (!user) {
        return <div className="py-16 text-center" role="alert">
            <p>{t('profile.profileLoadError')}</p>
            <button className="btn mt-4" onClick={() => window.location.reload()}>{getExamCopy(i18n.language).retry}</button>
        </div>;
    }

    const admin = user.role === 'admin';
    const tools = [
        ['/teacher/question-bank', copy.bank],
        ['/teacher/question-bank?open=import', 'Excel'],
        ['/teacher/question-bank?open=word', 'Word'],
        ['/teacher/question-bank?open=shots', copy.shots],
        ...(admin ? [
            ['/teacher/question-bank?open=moderation', copy.review],
            ['/admin', copy.adminPanel], ['/admin/stats', copy.stats],
        ] : []),
    ];
    return (
    <>
        <StudentProfile key={user.id} user={user} contact={displaySubtext} onPhoto={handleAvatarUpload}>
            {isTeacher && <div className="study-work">
                <section>
                    <div className="study-heading">
                        <h2>{copy.authored}</h2>
                        <button className="study-open" disabled={failed} onClick={() => { setStudy({}); setIsModalOpen(true); }}>
                            <Plus size={17}/>{t('profile.createCourseBtn')}
                        </button>
                    </div>
                    {failed ? <p role="alert">{copy.failed} <button className="study-link" onClick={() => window.location.reload()}>{getExamCopy(i18n.language).retry}</button></p>
                        : !teachingCourses.length && <p>{copy.noCourses}</p>}
                    {teachingCourses.map(course => {
                        const status = course.status || 'draft';
                        return <article key={course.id} className="study-row">
                            <div className="study-label">
                                <small>{copy.status[status] || status}</small>
                                <strong><Link to={'/courses/' + course.id}>{course.title}</Link></strong>
                                <div className="study-controls">
                                    {['draft','rejected'].includes(status) && <>
                                        <button onClick={() => handleSubmitReview(course.id)}>{copy.submit}</button>
                                        <button onClick={() => handleDeleteCourse(course.id)}>{copy.remove}</button>
                                    </>}
                                    {status === 'published' && <button onClick={() => handleArchiveCourse(course.id)}>{copy.archive}</button>}
                                </div>
                            </div>
                            <Link className="study-link" to={'/teacher/course/' + course.id + '/builder'}>
                                {t('profile.editorBtn')} <ArrowRight size={16}/>
                            </Link>
                        </article>;
                    })}
                </section>
                <section>
                    <div className="study-heading"><h2>{copy.tools}</h2></div>
                    {tools.map(([path,label]) => <Link key={path} className="study-row" to={path}>
                        <strong className="study-label">{label}</strong><ArrowRight size={17}/>
                    </Link>)}
                </section>
            </div>}
        </StudentProfile>

            {/* Модалка создания курса */}
            {isModalOpen && isTeacher && (
                <div className="fixed inset-0 bg-base-300/50 backdrop-blur-sm flex items-center justify-center z-50 px-4">
                     <div className="bg-base-100 rounded-2xl shadow-xl border border-base-200 w-full max-w-md p-6 max-h-[92dvh] overflow-y-auto">
                        <h3 className="font-bold text-lg mb-4">{t('profile.newCourseModalTitle') || 'Новый курс'}</h3>
                        <div className="space-y-4">
                            <div>
                                <label className="label py-0 pb-1.5"><span className="text-xs font-medium text-base-content/70">{t('profile.courseNameLabel') || 'Название курса'}</span></label>
                                <input type="text" className="input input-sm input-bordered w-full" value={newCourseTitle} onChange={(e) => setNewCourseTitle(e.target.value)} />
                            </div>
                            <div>
                                <label className="label py-0 pb-1.5"><span className="text-xs font-medium text-base-content/70">{t('profile.categoryLabel') || 'Категория'}</span></label>
                                <select className="select select-sm select-bordered w-full" value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)}>
                                    {categories.map(cat => (
                                        <option key={cat.id} value={cat.id}>{t(`categories.${cat.title}`, { defaultValue: cat.title })}</option>
                                    ))}
                                </select>
                            </div>
                            <StudyFields catalog={catalog} value={study} change={setStudy}/>
                        </div>
                        <div className="flex justify-end gap-3 mt-8">
                            <button className="btn btn-sm btn-ghost" onClick={() => setIsModalOpen(false)}>{t('profile.cancelBtn') || 'Отмена'}</button>
                            <button className={`btn btn-sm bg-blue-600 text-white border-0 ${isCreating ? 'loading' : ''}`} onClick={handleCreateCourse} disabled={isCreating || !newCourseTitle.trim() || !!classificationError(catalog,study)}>
                                {t('profile.createBtn') || 'Создать'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
    </>
    );
}

export default Profile;
