import {useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import api from '../../api';

const copy = {
    ru: ['Направление подготовки','Без привязки','Предмет','Выберите предмет','Язык курса','Не указан','Тема раздела','Без темы','Сохранить тему','Загрузка…','Справочник пока пуст','Обновить','Не удалось загрузить справочник','Выберите предмет и язык','Сначала снимите темы других предметов в разделах'],
    kk: ['Дайындық бағыты','Бағытсыз','Пән','Пәнді таңдаңыз','Курс тілі','Көрсетілмеген','Бөлім тақырыбы','Тақырыпсыз','Тақырыпты сақтау','Жүктелуде…','Анықтамалық бос','Жаңарту','Анықтамалық жүктелмеді','Пән мен тілді таңдаңыз','Алдымен бөлімдердегі басқа пәндердің тақырыптарын алып тастаңыз'],
    en: ['Study programme','No programme','Subject','Select subject','Course language','Not specified','Section topic','No topic','Save topic','Loading…','The catalogue is empty','Refresh','Could not load catalogue','Choose a subject and language','Remove topics from other subjects first'],
};

export function useStudyCatalog(enabled = true) {
    const {i18n} = useTranslation();
    const lang = (i18n.resolvedLanguage || i18n.language || 'ru').split('-')[0];
    const [rows, setRows] = useState(null);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        if (!enabled) return;
        let live = true;
        setRows(null);
        api.get('courses/study-catalog/', {inlineError:true})
            .then(({data}) => { if (live) setRows(data); })
            .catch(() => { if (live) setRows(false); });
        return () => { live = false; };
    }, [enabled,retry]);
    return {rows, chooseProgram: {kk:'Бағытты таңдаңыз',en:'Select programme'}[lang] || 'Выберите направление', labels:copy[lang] || copy.ru, refresh:()=>setRetry(n=>n+1),
        title:item=>lang==='kk' && item.title_kk ? item.title_kk : item.title};
}

function Status({catalog:{rows, labels, refresh}}) {
    return <div className="text-sm" role="status">
        {rows === null ? labels[9] : rows === false ? labels[12] : labels[10]}
        {rows !== null && <button type="button" className="btn btn-link btn-sm" onClick={refresh}>{labels[11]}</button>}
    </div>;
}

function Field({label, value, empty, change, children}) {
    return <label className="block min-w-0 text-sm font-medium">{label}
        <select className="select select-bordered select-sm w-full mt-1" value={value || ''}
            onChange={e=>change(e.target.value)}>
            <option value="">{empty}</option>{children}
        </select>
    </label>;
}

export function courseFields(value) {
    return {program_subject:value.program_subject || null, language:value.language || ''};
}

export function classificationError(catalog, value, lessons=[]) {
    const link = catalog.rows?.length && catalog.rows.find(row=>row.id===value.program_subject);
    if ((value.program && !value.program_subject) || (value.program_subject && !value.language)) return catalog.labels[13];
    if (catalog.rows?.length && lessons.some(l=>l.topic && !link?.topics.some(t=>t.id===l.topic))) return catalog.labels[14];
    return '';
}

export function StudyFields({catalog, value, change, lessons, creating = false}) {
    const {rows, labels, title} = catalog;
    if (!rows?.length) return <Status catalog={catalog}/>;
    const programs = new Map(rows.map(row=>[row.program.id,row.program]));
    const program = value.program ?? rows.find(r=>r.id===value.program_subject)?.program.id;
    const error = classificationError(catalog,value,lessons);
    return <div className="grid gap-3">
        <Field label={labels[0]} empty={creating ? catalog.chooseProgram : labels[1]} value={program}
            change={id=>change({...value,program:Number(id),program_subject:null})}>
            {[...programs.values()].map(p=><option key={p.id} value={p.id}>{p.code !== 'COMMON' && p.code + ' · '}{title(p)}</option>)}
        </Field>
        {!!program && <Field label={labels[2]} empty={labels[3]} value={value.program_subject}
            change={id=>change({...value,program_subject:Number(id)||null})}>
            {rows.filter(r=>r.program.id===program).map(r=><option key={r.id} value={r.id}>{title(r.subject)}</option>)}
        </Field>}
        <Field label={labels[4]} empty={labels[5]} value={value.language} change={language=>change({...value,language})}>
            <option value="kk">Қазақша</option><option value="ru">Русский</option>
        </Field>
        {error && <p className="text-sm text-warning-content bg-warning/30 rounded-lg p-2">{error}</p>}
    </div>;
}

export function TopicField({catalog, link, value, change}) {
    if (!link) return null;
    const {rows,labels,title} = catalog;
    if (!rows?.length) return <Status catalog={catalog}/>;
    const topics = rows.find(r=>r.id===link)?.topics || [];
    if (!topics.length && !value) return null;
    const selected = topics.find(t=>t.id===value);
    return <div className="min-w-0 flex-1">
        <Field label={labels[6]} empty={labels[7]} value={value} change={id=>change(Number(id)||null)}>
            {topics.map(t=><option key={t.id} value={t.id}>{t.code} · {title(t)}</option>)}
        </Field>
        {selected && <p className="text-xs mt-1 opacity-75">{title(selected)}</p>}
    </div>;
}

export function SectionTopic({catalog, link, lesson, onSaved}) {
    const [topic,setTopic] = useState(lesson.topic);
    const [busy,setBusy] = useState(false);
    if (!link) return null;
    async function save() {
        setBusy(true);
        try {
            const {data} = await api.patch(`courses/lessons/${lesson.id}/`, {topic});
            onSaved(lesson.id, data.topic);
        } catch { /* The API interceptor displays the error. Keep the selection for retry. */ }
        finally { setBusy(false); }
    }
    return <fieldset disabled={busy} className="flex flex-wrap gap-3 items-center px-6 py-3 border-b border-base-200">
        <TopicField catalog={catalog} link={link} value={topic} change={setTopic}/>
        {topic!==lesson.topic && <button type="button" className="btn btn-primary btn-sm" onClick={save}>{catalog.labels[8]}</button>}
    </fieldset>;
}
