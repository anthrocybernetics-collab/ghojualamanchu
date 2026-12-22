/** Lethe: absence. Memories fade here, and what is left is the shape of the gap. */
import { similarity } from '../kernel/text';
import { Absence, Memory, Sense, State, Stimulus } from '../kernel/types';

const DAY = 86_400_000;
/** From the colony SOPs. Memories that mention these never fade by themselves. */
export const CRITICAL = new Set(['fire', 'storm', 'water', 'medical', 'power', 'communication', 'security', 'equipment', 'shelter', 'sos']);
export const isCritical = (keys: string[]): boolean => keys.some((k) => CRITICAL.has(k));

/** Keywords cannot tell an emergency from a chore, and nothing here is checked by a person. */
export const CRITICAL_LABEL = 'unverified AI';
export const label = (text: string, keys: string[]): string =>
  (isCritical(keys) && !text.startsWith(CRITICAL_LABEL) ? `${CRITICAL_LABEL}: ${text}` : text);

export const protectedFromLethe = (m: Memory): boolean => m.kept || isCritical(m.keys);
const ABSENCES_MAX = 256;
export const FORGET_BELOW = 0.1;

export class Lethe {
  constructor(private s: State) {}

  /** Salient, repeated memories fade slower. A warm organism holds on longer. */
  halfLife(m: Memory): number {
    return 7 * DAY * (0.5 + this.s.vitals.warmth) * (0.5 + m.salience) * (1 + Math.log2(m.times));
  }

  decay(m: Memory, now: number): void {
    const elapsed = Math.max(0, now - m.decayed);
    if (!protectedFromLethe(m)) m.strength *= Math.pow(0.5, elapsed / this.halfLife(m));
    m.decayed = now;
  }

  mark(m: Memory, now: number): void {
    const l = this.s.lethe;
    l.forgotten++;
    l.absences = [...l.absences, { id: m.id, keys: m.keys.slice(0, 6), lost: now }].slice(-ABSENCES_MAX);
  }

  /** Gaps that match these keys, best first. */
  missing(keys: string[], limit = 2): Absence[] {
    return this.s.lethe.absences.map((a) => ({ a, n: similarity(keys, a.keys) })).filter((r) => r.n >= 0.3)
      .sort((x, y) => y.n - x.n || y.a.lost - x.a.lost).slice(0, limit).map((r) => r.a);
  }

  /** 0..1: how strongly this resembles something already let go. */
  returning(keys: string[]): number {
    return this.s.lethe.absences.reduce((n, a) => Math.max(n, similarity(keys, a.keys)), 0);
  }

  sense(x: Stimulus): Sense {
    const r = this.returning(x.keys);
    return { phase: 1 - 0.5 * r, note: r >= 0.3 ? 'something let go is returning' : 'no gap here' };
  }
}
