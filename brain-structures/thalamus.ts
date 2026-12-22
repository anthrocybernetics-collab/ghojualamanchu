/**
 * Thalamus: asks the other eight, weighs the answers, and decides whether to speak.
 * Output is discovered, not sampled: the same state and input always give the same result.
 */
import { Sense, State, StructureName, STRUCTURES, Trace } from '../kernel/types';

export const VOCALIZATION_THRESHOLD = 0.85;
export const PHASE_THRESHOLD = 0.8;
export const CONSENSUS = 6;

export class Thalamus {
  constructor(private s: State) {}

  /** The vitals decide which structures are listened to most. */
  weights(): Record<StructureName, number> {
    const v = this.s.vitals;
    return {
      medulla: 1, rcomplex: 1, corpus: 1,
      amygdala: 0.5 + v.warmth, cortex: 0.5 + v.curiosity, akashic: 0.5 + v.anticipation,
      lethe: 0.5 + v.wonder, hippocampus: 0.5 + v.pride,
    };
  }

  gate(senses: Record<StructureName, Sense>): { open: boolean; vocalization: number; alignment: number; consensus: number } {
    const w = this.weights();
    const total = STRUCTURES.reduce((n, k) => n + w[k], 0);
    const vocalization = STRUCTURES.reduce((n, k) => n + w[k] * senses[k].phase, 0) / total;
    const alignment = STRUCTURES.reduce((n, k) => n + senses[k].phase, 0) / STRUCTURES.length;
    const consensus = STRUCTURES.filter((k) => senses[k].phase >= PHASE_THRESHOLD).length;
    return {
      open: vocalization >= VOCALIZATION_THRESHOLD && alignment >= PHASE_THRESHOLD && consensus >= CONSENSUS,
      vocalization, alignment, consensus,
    };
  }

  record(t: Trace): void {
    this.s.thalamus.trace = [...this.s.thalamus.trace, t].slice(-8);
  }
}
