export const audioLimit = 10 * 1024 * 1024;

export function quizBody(payload, audio) {
    if (audio.remove) return {...payload, previous_audio: audio.id, remove_audio: true};
    if (!audio.file) return payload;
    const body = new FormData();
    body.append('payload', JSON.stringify({...payload, previous_audio: audio.id ?? null}));
    body.append('audio', audio.file);
    return body;
}

const labels = {
    ru: {
        title:'Аудирование', add:'Добавить аудио', replace:'Заменить', remove:'Убрать', undo:'Отменить',
        hint:'Одна запись для всех вопросов этого шага. MP3 или WAV до 10 МБ.',
        pending:'Изменения вступят в силу после сохранения шага.',
        removed:'Запись будет удалена при сохранении шага.',
        size:'Размер записи превышает 10 МБ.', format:'Выберите исправный MP3 или WAV (PCM 8 или 16 бит).',
        stale:'Запись уже изменена. Обновите страницу, прежде чем заменить её.',
        failed:'Не удалось воспроизвести запись.', retry:'Повторить', loading:'Загрузка аудио…',
        listen:'Прослушайте запись и ответьте на вопросы. При переходе между вопросами запись продолжится.',
    },
    kk: {
        title:'Тыңдалым', add:'Аудио қосу', replace:'Ауыстыру', remove:'Алып тастау', undo:'Бас тарту',
        hint:'Осы қадамның барлық сұрағына ортақ бір жазба. MP3 немесе WAV, 10 МБ дейін.',
        pending:'Өзгерістер қадамды сақтағаннан кейін күшіне енеді.',
        removed:'Қадамды сақтағанда жазба жойылады.',
        size:'Жазба көлемі 10 МБ-тан асады.', format:'Жарамды MP3 немесе WAV (8 не 16 биттік PCM) таңдаңыз.',
        stale:'Жазба өзгертілген. Ауыстыру алдында бетті жаңартыңыз.',
        failed:'Жазбаны ойнату мүмкін болмады.', retry:'Қайталау', loading:'Аудио жүктелуде…',
        listen:'Жазбаны тыңдап, сұрақтарға жауап беріңіз. Сұрақ ауысқанда жазба тоқтамайды.',
    },
    en: {
        title:'Listening', add:'Add audio', replace:'Replace', remove:'Remove', undo:'Undo',
        hint:'One recording for every question in this step. MP3 or WAV up to 10 MB.',
        pending:'Save the step to apply changes.', removed:'Saving this step will remove the recording.',
        size:'The recording exceeds 10 MB.', format:'Choose a valid MP3 or WAV (8 or 16-bit PCM).',
        stale:'The recording changed. Refresh before replacing it.',
        failed:'Unable to play this recording.', retry:'Retry', loading:'Loading audio…',
        listen:'Listen and answer the questions. Audio keeps playing as you move between questions.',
    },
};

export const listeningCopy = language => labels[language?.split('-')[0]] || labels.ru;
