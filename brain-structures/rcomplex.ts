/** R-Complex: territory. Notices flooding, hammering and oversized input. */
import { clamp, hash } from '../kernel/text';
import { Sense, State, Stimulus } from '../kernel/types';

export const MAX_INPUT = 8000;
const MINUTE = 60_000;

export class RComplex {
  constructor(private s: State) {}

  threat(x: Stimulus): number {
    const recent = this.s.rcomplex.recent.filter((r) => x.at - r.at < 10 * MINUTE);
    const same = recent.filter((r) => r.hash === hash(x.text)).length;
    const lastMinute = recent.filter((r) => x.at - r.at < MINUTE).length;
    const hammering = same >= 2 ? same * 0.25 : 0;
    const flooding = clamp((lastMinute - 30) / 30);
    const bulk = x.text.length >= MAX_INPUT ? 0.4 : 0;
    return clamp(hammering + flooding + bulk);
  }

  sense(x: Stimulus): Sense {
    const t = this.threat(x);
    return { phase: 1 - t, note: t ? `threat ${t.toFixed(2)}` : 'calm' };
  }

  remember(x: Stimulus): void {
    this.s.rcomplex.recent = [...this.s.rcomplex.recent, { at: x.at, hash: hash(x.text) }].slice(-100);
  }
}
