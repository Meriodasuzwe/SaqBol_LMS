const base = '/quizzes/bank/import/';
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const message = value => (Array.isArray(value) ? value : [value]).filter(v => typeof v === 'string').join(' ');

export function fileProblem(files, word = false) {
  const extension = word ? /\.docx$/i : /\.xlsx$/i;
  if (files.length !== 1 || !extension.test(files[0].name)) return 'format';
  return files[0].size > 900 * 1024 || !files[0].size ? 'size' : '';
}

export async function downloadTemplate(api, word = false) {
  const {data} = await api.get(base + 'template/' + (word ? '?kind=word' : ''), {responseType: 'blob', timeout: 30000});
  if (!(data instanceof Blob) || await data.slice(0, 2).text() !== 'PK') throw new Error('Invalid template');
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'KazMagistr-bank-v1.' + (word ? 'docx' : 'xlsx');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function importReport(status, data) {
  const errors = Array.isArray(data?.errors) ? data.errors : [];
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const items = [...rows, ...errors.map(({row, fields}) => ({
    row, action: 'error',
    fields: Object.entries(fields || {}).map(([name, value]) => [name, message(value)])
  }))].sort((a, b) => a.row - b.row);
  const counts = {create: 0, skip: 0, error: 0};
  for (const item of items) {
    if (!Number.isInteger(item.row) || !Object.hasOwn(counts, item.action) ||
        (item.action !== 'error' && !Array.isArray(item.data?.choices))) throw new Error('Invalid row');
    counts[item.action]++;
  }
  const valid = status === 200 && items.length > 0 && !counts.error &&
    data.create === counts.create && data.skip === counts.skip && typeof data.token === 'string' && data.token;
  if (status === 200 && !valid) throw new Error('Invalid preview');
  return {items, counts, token: valid || null, detail: message(data?.file || data?.detail || data?.token)};
}

export async function submitWorkbook(api, file, preview = null, word = null) {
  const body = new FormData();
  body.append('file', file);
  if (word) {
    body.append('subject', word.subject);
    body.append('language', word.language);
  }
  if (preview) {
    if (!preview.token || !preview.counts.create || preview.counts.error) throw new Error('Preview required');
    body.append('token', preview.token);
  }
  const {status, data} = await api.post(base + (preview ? 'confirm/' : 'preview/'), body, {
    timeout: 60000,
    // Handle structured row errors here instead of sending private preview JSON to a toast.
    validateStatus: code => [200, 201, 400, 409, 413, 415].includes(code),
  });
  if (status === 413) return {problem: 'size'};
  if (status === 415) return {problem: 'format'};
  if (status === 400 || status === 409) {
    return {report: importReport(status, data), problem: preview ? 'stale' : 'invalid'};
  }
  if (!preview) {
    if (status !== 200) throw new Error('Unexpected preview response');
    return {report: importReport(status, data)};
  }
  if (![200, 201].includes(status) || !isCount(data?.created) || !isCount(data.skipped) ||
      data.created > preview.counts.create || data.created + data.skipped !== preview.items.length) {
    throw new Error('Unconfirmed import');
  }
  return {done: {created: data.created, skipped: data.skipped}};
}
