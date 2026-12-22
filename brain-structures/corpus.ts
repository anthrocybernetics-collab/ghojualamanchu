/** Corpus callosum: do presence and absence agree about this? */
import { Sense, State } from '../kernel/types';

export class Corpus {
  constructor(private s: State) {}

  /** A theme that is both here and forgotten splits the hemispheres. */
  sense(presence: Sense, returning: number): Sense {
    const split = presence.phase * returning;
    return { phase: 1 - split, note: split > 0.3 ? 'hemispheres disagree' : 'hemispheres agree' };
  }

  /** 1 is all presence, 0 is all absence. */
  integrate(density: number, now: number): number {
    const recent = this.s.lethe.absences.filter((a) => now - a.lost < 7 * 86_400_000).length;
    const total = density + recent;
    return (this.s.corpus.balance = total ? density / total : 0.5);
  }
}
