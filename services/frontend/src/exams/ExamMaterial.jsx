import { Player } from '../Listening';
import { listeningCopy } from '../quizRecording';

export default function ExamMaterial({ attemptId, materialId, material, language }) {
  if (!material) return null;
  const label = language === 'kk' ? 'Мәтін' : language === 'en' ? 'Reading passage' : 'Текст к вопросам';
  return <aside key={attemptId + '/' + materialId} className="exam-shared-material">
    {material.audio
      ? <Player path={`exams/attempts/${attemptId}/audio/${materialId}/`} copy={listeningCopy(language)} />
      : <details open><summary>{label}</summary>
          <div tabIndex={0}>{material.passage}</div>
        </details>}
  </aside>;
}
