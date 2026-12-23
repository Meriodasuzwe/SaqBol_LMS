// Only pass a validated exam destination or grant draft. Email and verification
// details belong to their own screen, and arbitrary return URLs are not allowed.
const examPath = /^\/exams(?:\/attempts\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}(?:\/(?:result|review))?)?\/?(?:\?[^#]*)?$/i;

export function examReturnState(state) {
  const path = state?.examReturn;
  if (typeof path === 'string' && examPath.test(path)) return { examReturn: path };
  const goal = state?.grantGoal;
  if (!goal || typeof goal.program !== 'string' || !/^M[0-9]{3}$/.test(goal.program)) return undefined;
  const { program, format, total } = goal;
  const limit = format === 'profile' ? 70 : format === 'scientific' ? 150 : 0;
  if (Number.isInteger(total) && total >= 1 && total <= limit) {
    return {grantGoal: {program, format, total}};
  }
  return undefined;
}
