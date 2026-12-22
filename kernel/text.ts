import { createHash } from 'crypto';

const STOP = new Set((
  'a an and are as at be been but by can could did do does for from get got had has have he her him his how i if in into is it its ' +
  'just like me my no not of on or our out she should so some than that the their them then there these they this those to too up us ' +
  'very was we were what when where which who why will with would you your about again all also am any because before after being ' +
  'dont im ive isnt cant wont one more most only over own same such through while'
).split(' '));

/** Plurals only. Heavier stemming would merge words that differ. */
function singular(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

/** The distinct meaningful words of a text, at most 40. */
export function keysOf(text: string): string[] {
  const words = text.toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];
  const out = new Set<string>();
  for (const w of words) {
    if (w.length < 2 || STOP.has(w)) continue;
    out.add(singular(w).slice(0, 40));
    if (out.size === 40) break;
  }
  return [...out];
}

/** Cosine similarity of two key sets, 0..1. */
export function similarity(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const set = new Set(b);
  return a.filter((k) => set.has(k)).length / Math.sqrt(a.length * b.length);
}

export const clamp = (n: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, n));

/** Turns piled-up evidence (0 and up) into a phase that approaches 1. */
export const saturate = (evidence: number): number => 1 - Math.exp(-2.2 * evidence);

/** Strips control characters and cuts to a maximum length. */
export function clean(text: string, max: number): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, max);
}

export const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);
