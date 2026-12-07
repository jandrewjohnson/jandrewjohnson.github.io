const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

// 1234 -> "1.23K". Rounds down so the display never shows more than you have.
export function fmt(n) {
  if (n < 1000) return String(Math.floor(n));
  let i = 0;
  while (n >= 1000 && i < SUFFIX.length - 1) { n /= 1000; i++; }
  const digits = n < 10 ? 2 : n < 100 ? 1 : 0;
  const p = 10 ** digits;
  return (Math.floor(n * p) / p).toFixed(digits) + SUFFIX[i];
}
