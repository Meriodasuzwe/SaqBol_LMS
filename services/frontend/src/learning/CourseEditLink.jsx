import {Pencil} from 'lucide-react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';

const labels = {
  ru: ['Редактировать курс', 'Редактировать шаг'],
  kk: ['Курсты өңдеу', 'Қадамды өңдеу'],
  en: ['Edit course', 'Edit step'],
};

export default function CourseEditLink({courseId, stepId, title}) {
  const {i18n} = useTranslation();
  const lang = (i18n.resolvedLanguage || i18n.language).split('-')[0];
  const label = (labels[lang] || labels.ru)[stepId ? 1 : 0];
  return <Link to={`/teacher/course/${courseId}/builder${stepId ? '?step='+stepId : ''}`}
    aria-label={title ? label+' · '+title : label}
    className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-blue-600 hover:bg-blue-500/10 focus-visible:outline-2 dark:text-blue-400">
    <Pencil size={16} aria-hidden="true"/>{label}
  </Link>;
}
