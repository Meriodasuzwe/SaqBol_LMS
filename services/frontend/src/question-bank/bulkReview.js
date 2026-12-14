export const initialFilters = {
  exam_status:'draft', subject:'', language:'', exam_topic_code:'', difficulty:'', search:''
};

export function reviewQuery(filters, page) {
  return '/quizzes/bank/?' + new URLSearchParams({
    ...filters, for_exam:'true', page_size:'50', page:String(page)
  });
}

export function reviewPayload(rows, status) {
  if (!['draft','approved'].includes(status) || !rows.length || rows.length > 50 ||
      new Set(rows.map(row => row.id)).size !== rows.length ||
      rows.some(row => row.exam_status !== status || !['exam','both'].includes(row.usage) ||
        !Number.isSafeInteger(row.id) || row.id < 1 || !Number.isSafeInteger(row.revision) || row.revision < 1)) {
    throw new Error('Invalid review selection');
  }
  return {
    action:status === 'draft' ? 'approve' : 'withdraw',
    items:rows.map(({id, revision}) => ({id, revision}))
  };
}

export function confirmedReview(request, data) {
  const expected = request.action === 'approve' ? 'approved' : 'draft';
  if (data?.status !== expected || !Array.isArray(data.items) || data.items.length !== request.items.length) return false;
  const revisions = new Map(data.items.map(item => [item.id, item.revision]));
  return request.items.every(({id, revision}) => revisions.get(id) === revision + 1);
}
