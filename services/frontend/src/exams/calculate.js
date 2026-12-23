// Only arithmetic, with % interpreted as a hundredth of its operand.
export function calculate(input) {
  if (!input || input.length > 120) return null;
  const text = input.replaceAll(',', '.');
  let i = 0;
  function factor() {
    if (text[i] === '-') { i++; return -factor(); }
    let value;
    const root = text[i] === '√';
    if (root) i++;
    if (text[i] === '(') {
      i++;
      value = sum();
      if (text[i++] !== ')') return NaN;
    } else {
      const number = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/.exec(text.slice(i));
      if (!number) return NaN;
      i += number[0].length;
      value = Number(number[0]);
    }
    if (root) value = Math.sqrt(value);
    while (text[i] === '²' || text[i] === '%') {
      value = text[i++] === '²' ? value ** 2 : value / 100;
    }
    return value;
  }
  function product() {
    let value = factor();
    while (text[i] === '×' || text[i] === '÷') {
      const op = text[i++];
      const next = factor();
      if (op === '÷' && !next) return NaN;
      value = op === '×' ? value * next : value / next;
    }
    return value;
  }
  function sum() {
    let value = product();
    while (text[i] === '+' || text[i] === '-') {
      value += (text[i++] === '+' ? 1 : -1) * product();
    }
    return value;
  }
  const result = sum();
  return i === text.length && Number.isFinite(result) ? String(Number(result.toPrecision(14))) : null;
}
