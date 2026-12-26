import React from 'react';
import { useTranslation } from 'react-i18next';
import TiptapEditor from './TiptapEditor';
import TextStepRecovery from './TextStepRecovery';
import Listening from '../../Listening.jsx';
import QuizGenerator from './QuizGenerator';
import CodeEditor from './CodeEditor';
import { 
    Trash2, Save, FileText, MonitorPlay
} from 'lucide-react';

// ==========================================
// ОСНОВНОЙ КОМПОНЕНТ STEP EDITOR
// ==========================================
const StepEditorBody = ({
    activeStep, setActiveStep, handleDeleteStep, handleSaveStep, loading,
    quizProps
}) => {
    const { t } = useTranslation();

    if (!activeStep) return null;

    return (
        <div className="max-w-4xl mx-auto animate-in fade-in duration-300 pb-20 space-y-6">
            
            {/* ШАПКА ШАГА */}
            <div className="bg-base-100 rounded-2xl border border-base-300 p-6 flex flex-col md:flex-row gap-4 items-start md:items-end justify-between">
                <div className="flex-1 w-full">
                    <label className="text-sm font-medium text-base-content/70 mb-2 block">
                        {t('builder.stepName')}
                    </label>
                    <input 
                        type="text" 
                        className="w-full bg-transparent font-bold text-2xl text-base-content border-b-2 border-transparent focus:border-blue-400 focus:outline-none transition-colors px-0 py-1"
                        value={activeStep.title || ""} 
                        onChange={(e) => setActiveStep({...activeStep, title: e.target.value})} 
                        placeholder={t('builder.stepNamePh')} 
                    />
                </div>
                <div className="flex items-center gap-3 shrink-0">
                    <button 
                        className="p-3 text-base-content/40 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-colors" 
                        onClick={handleDeleteStep} 
                        title={t('builder.delStepIconTitle')}
                    >
                        <Trash2 size={18} />
                    </button>
                    <button 
                        className={`bg-blue-600 text-white px-6 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-blue-700 transition-colors ${loading ? 'opacity-70 pointer-events-none' : ''}`}
                        onClick={handleSaveStep} 
                        disabled={loading}
                    >
                        {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div> : <Save size={16} />}
                        {t('builder.saveStep')}
                    </button>
                </div>
            </div>

            {/* ТЕКСТ ИЛИ ВИДЕО */}
            {(activeStep.step_type === 'text' || activeStep.step_type === 'video_url') && (
                <div className="bg-base-100 rounded-2xl border border-base-300 overflow-hidden">
                    {activeStep.step_type === 'video_url' && (
                        <div className="p-6 border-b border-base-200 bg-base-200/30">
                            <label className="text-sm font-medium text-base-content/70 mb-2 block">
                                {t('builder.youtubeLink')}
                            </label>
                            <input 
                                type="text" 
                                className="w-full px-4 py-3 bg-base-100 border border-base-300 rounded-xl text-sm font-medium focus:border-blue-600 outline-none transition-all shadow-sm" 
                                placeholder="https://youtu.be/..." 
                                value={activeStep.content || ""} 
                                onChange={(e) => setActiveStep({...activeStep, content: e.target.value})} 
                            />
                        </div>
                    )}
                    <div className="px-6 py-4 border-b border-base-200 bg-base-200/50 flex items-center gap-3">
                        <div className="text-base-content/50">
                            {activeStep.step_type === 'text' ? <FileText size={18} /> : <MonitorPlay size={18} />}
                        </div>
                        <span className="text-sm font-bold text-base-content">
                            {activeStep.step_type === 'text' ? t('builder.lectureContent') : t('builder.videoDescLabel')}
                        </span>
                    </div>
                    <TiptapEditor key={activeStep.id} content={activeStep.content || ""} onChange={(newContent) => setActiveStep({...activeStep, content: newContent})} />
                </div>
            )}

            {/* ТЕСТ (КВИЗ) */}
            {activeStep.step_type === 'quiz' && Array.isArray(quizProps.quizQuestions) &&
                <Listening key={'audio-' + activeStep.id} quizId={quizProps.currentQuizId} audio={quizProps.audio}
                    change={quizProps.setAudio} disabled={loading}/>}
            {activeStep.step_type === 'quiz' && <QuizGenerator key={activeStep.id} {...quizProps} />}

            {/* ТРЕНАЖЕР КОДА */}
            {activeStep.step_type === 'interactive_code' && <CodeEditor activeStep={activeStep} setActiveStep={setActiveStep} />}
        </div>
    );
};

export default function StepEditor(props){
 if(props.activeStep?.step_type==='text')return <TextStepRecovery key={`${props.courseId}:${props.activeStep.id}`} {...props} renderEditor={recovery=><StepEditorBody {...props} {...recovery}/>}/>;
 return <StepEditorBody {...props}/>;
}
