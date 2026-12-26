import {useEffect, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Headphones, Upload} from 'lucide-react';
import api from './api';
import {audioLimit, listeningCopy} from './quizRecording';

export function Player({quizId, id, file, copy, path, client=api}) {
    const [url, setUrl] = useState('');
    const [failed, setFailed] = useState(false);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        let objectUrl;
        setFailed(false);
        setUrl('');
        async function load() {
            try {
                const blob = file || (await client.get(path || `quizzes/${quizId}/audio/${id}/`, {
                    responseType:'blob', inlineError:true, signal:controller.signal,
                })).data;
                if (controller.signal.aborted) return;
                objectUrl = URL.createObjectURL(blob);
                setUrl(objectUrl);
            } catch {
                if (!controller.signal.aborted) setFailed(true);
            }
        }
        load();
        return () => {
            controller.abort();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [quizId, id, file, retry, path, client]);

    if (failed) return <p role="alert" className="text-sm text-error">{copy.failed} {!file &&
        <button type="button" className="underline" onClick={() => setRetry(n => n+1)}>{copy.retry}</button>}</p>;
    if (!url) return <p role="status">{copy.loading}</p>;
    return <audio controls className="w-full" aria-label={copy.title} src={url} onError={() => setFailed(true)}/>;
}

export default function Listening({quizId, audio, change, disabled}) {
    const {i18n} = useTranslation();
    const copy = listeningCopy(i18n.resolvedLanguage || i18n.language);
    const input = useRef(null);
    const [error, setError] = useState('');
    const attached = !audio.remove && (audio.id || audio.file);

    function select(event) {
        const file = event.target.files[0];
        event.target.value = '';
        if (!file) return;
        if (file.size > audioLimit) return setError(copy.size);
        if (!file.size || !/\.(mp3|wav)$/i.test(file.name)) return setError(copy.format);
        setError('');
        change({id:audio.id, file});
    }

    return <section className="mb-6 rounded-2xl border border-base-300 bg-base-100 p-5 space-y-3">
        <div className="flex flex-wrap gap-3 items-center justify-between">
            <h3 className="flex items-center gap-2 font-semibold"><Headphones size={19}/>{copy.title}</h3>
            {change && <div className="flex flex-wrap items-center gap-3 text-sm">
                <input hidden ref={input} type="file" accept=".mp3,.wav" onChange={select}/>
                <button type="button" disabled={disabled} className="btn btn-sm btn-outline gap-2"
                    onClick={() => input.current.click()}><Upload size={15}/>{attached ? copy.replace : copy.add}</button>
                {(audio.file || audio.remove) ?
                    <button type="button" disabled={disabled} onClick={() => {setError(''); change({id:audio.id});}}>{copy.undo}</button>
                    : audio.id && <button type="button" disabled={disabled} onClick={() => {setError(''); change({id:audio.id, remove:true});}}>{copy.remove}</button>}
            </div>}
        </div>
        <p className="text-sm text-base-content/75">{change ? copy.hint : copy.listen}</p>
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        {audio.file && <p className="text-sm break-all">{audio.file.name}</p>}
        {attached && <Player quizId={quizId} {...audio} copy={copy}/>}
        {(audio.file || audio.remove) && <p role="status" className="text-sm">{audio.remove ? copy.removed : copy.pending}</p>}
    </section>;
}
