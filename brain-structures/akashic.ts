/** Akashic: presence. What is here now, fading within hours. */
import { saturate, similarity } from '../kernel/text';
import { Sense, State, Stimulus } from '../kernel/types';

const STREAM_MAX = 32;
const HALF_LIFE = 6 * 3600_000;

export class Akashic {
  constructor(private s: State) {}

  private freshness(at: number, now: number): number {
    return Math.pow(0.5, Math.max(0, now - at) / HALF_LIFE);
  }

  sense(x: Stimulus): Sense {
    const evidence = this.s.akashic.stream.reduce((n, p) => n + similarity(x.keys, p.keys) * this.freshness(p.at, x.at), 0);
    return { phase: saturate(evidence), note: evidence > 0.1 ? 'already in the air' : 'new to the room' };
  }

  arrive(id: string, x: Stimulus): void {
    this.s.akashic.stream = [...this.s.akashic.stream, { id, text: x.text, keys: x.keys, at: x.at }].slice(-STREAM_MAX);
  }

  leave(id: string): void {
    this.s.akashic.stream = this.s.akashic.stream.filter((p) => p.id !== id);
  }

  density(now: number): number {
    return this.s.akashic.stream.reduce((n, p) => n + this.freshness(p.at, now), 0);
  }

  /** The strongest themes present now. */
  themes(now: number, limit = 5): string[] {
    const score = new Map<string, number>();
    for (const p of this.s.akashic.stream) {
      const f = this.freshness(p.at, now);
      if (f > 0.05) for (const k of p.keys) score.set(k, (score.get(k) ?? 0) + f);
    }
    return [...score].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([k]) => k);
  }
}
