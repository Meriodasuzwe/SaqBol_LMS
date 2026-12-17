// Only pass the exam destination between auth screens. Email and verification
// details belong to their own screen, and arbitrary return URLs are not allowed.
const examPath = /^\/exams(?:\/attempts\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}(?:\/(?:result|review))?)?\/?(?:\?[^#]*)?$/i;

export function examReturnState(state) {
  const path = state?.examReturn;
  if (typeof path === 'string' && examPath.test(path)) return { examReturn: path };
  return undefined;
}
