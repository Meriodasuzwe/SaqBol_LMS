// Presentation only: quotas and eligibility are calculated by the existing server API.
export function readinessSummary(report, topics, language) {
 const expected = topics.flatMap(topic => Object.entries(topic.quotas).map(([difficulty, required]) => ({subject:topic.subject, topic_code:topic.code, difficulty, required})));
 if (!expected.length || report?.language !== language || typeof report.ready !== 'boolean' || !Array.isArray(report.requirements) || report.requirements.length !== expected.length || !Array.isArray(report.invalid_approved_questions)) throw new Error('Invalid readiness report');
 const seen = new Set();
 for (const row of report.requirements) {
  const key = row.topic_code + '/' + row.difficulty;
  const rule = expected.find(rule => rule.topic_code === row.topic_code && rule.difficulty === row.difficulty);
  if (seen.has(key) || !rule || row.subject !== rule.subject || row.required !== rule.required || typeof row.topic_title !== 'string' || !row.topic_title.trim() || !Number.isSafeInteger(row.available) || row.available < 0 || row.missing !== Math.max(0, row.required - row.available)) throw new Error('Invalid readiness quota');
  seen.add(key);
 }
 if (report.ready !== report.requirements.every(row => row.missing === 0)) throw new Error('Inconsistent readiness');
 return ['first_subject','second_subject'].map(subject => {
  const rows = report.requirements.filter(row => row.subject === subject);
  const required = rows.reduce((sum,row) => sum + row.required, 0);
  const missing = rows.reduce((sum,row) => sum + row.missing, 0);
  return {subject, rows, required, missing, covered:required - missing};
 });
}

export function coverageRows(groups,subject='') {
 return groups.filter(group=>!subject || group.subject===subject)
  .flatMap(group=>group.rows)
  .map(row=>({...row,reserve:Math.max(0,row.available-row.required)}))
  .sort((a,b)=>b.missing-a.missing || a.reserve-b.reserve);
}
