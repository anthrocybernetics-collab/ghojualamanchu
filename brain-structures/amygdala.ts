/** Amygdala: how much does this matter? Sets how slowly a memory fades. */
import { clamp } from '../kernel/text';
import { Sense, State, Stimulus } from '../kernel/types';

const CHARGED = new Set((
  'love hate fear afraid scared angry happy sad joy grief lost lose dead died born danger urgent emergency help important never always ' +
  'remember forget promise secret broke broken failed fire beautiful terrible amazing hurt safe warning critical finally'
).split(' '));

export class Amygdala {
  constructor(private s: State) {}

  salience(x: Stimulus, returning: number): number {
    const charged = x.keys.filter((k) => CHARGED.has(k)).length;
    return clamp(
      0.35 + 0.15 * this.s.vitals.warmth
      + Math.min(0.4, charged * 0.2)
      + (x.text.includes('!') ? 0.1 : 0)
      + (x.text.includes('?') ? 0.2 * this.s.vitals.curiosity : 0)
      + 0.3 * returning, // something once forgotten has come back
    );
  }

  sense(x: Stimulus, returning: number): Sense {
    const v = this.salience(x, returning);
    return { phase: v, note: `salience ${v.toFixed(2)}` };
  }
}
