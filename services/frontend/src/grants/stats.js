export function findPrograms(programs, query) {
  const words = query.trim().toLowerCase().split(/\s+/).map(word =>
    word.replace(/^м(?=\d)/, 'm').replace(/^m?(\d{1,3})$/, (_, n) => 'm' + n.padStart(3, '0')));
  return programs.filter(p => words.every(w => (p.code+' '+p.title).toLowerCase().includes(w)));
}

export function compareScore(value, track, minimum) {
  if (!value) return null;
  const max = track === 'profile' ? 70 : 150;
  if (!/^\d+$/.test(value) || Number(value)>max) return {invalid:true};
  return {difference:Number(value)-minimum};
}

export function grantSeries(program, track, sources) {
  return Object.keys(sources).sort().map(year => ({
    year, row:program[track].find(item=>item.year===Number(year)),
  }));
}
