/** Hippocampus: encode, recall, consolidate. */
import { clamp, saturate, similarity } from '../kernel/text';
import { Memory, Sense, State, Stimulus } from '../kernel/types';

export const WORKING_MAX = 8;
export const LONGTERM_MAX = 2000;
const SAME = 0.75;

export interface Recall { memory: Memory; score: number }

export class Hippocampus {
  constructor(private s: State) {}

  all(): Memory[] {
    return [...this.s.hippocampus.working, ...this.s.hippocampus.longterm];
  }

  find(id: string): Memory | undefined {
    return this.all().find((m) => m.id === id);
  }

  /** Best matches first. Looking does not change anything; see touch(). */
  recall(keys: string[], limit = 5): Recall[] {
    return this.all()
      .map((memory) => ({ memory, score: similarity(keys, memory.keys) * (0.5 + 0.5 * memory.strength) }))
      .filter((r) => r.score > 0.1)
      .sort((a, b) => b.score - a.score || b.memory.born - a.memory.born)
      .slice(0, limit);
  }

  /** Being recalled makes a memory stronger. */
  touch(m: Memory, now: number): void {
    m.strength = clamp(m.strength + 0.2);
    m.touched = now;
  }

  sense(x: Stimulus): Sense {
    const found = this.recall(x.keys);
    const evidence = found.reduce((sum, r) => sum + r.score, 0);
    return { phase: saturate(evidence), note: found.length ? `${found.length} related` : 'nothing like it' };
  }

  encode(x: Stimulus, salience: number): Memory {
    const h = this.s.hippocampus;
    const m: Memory = {
      id: `m${h.nextId++}`, text: x.text, keys: x.keys, salience, strength: 1,
      born: x.at, touched: x.at, decayed: x.at, times: 1, kept: false, source: x.source,
    };
    h.working.push(m);
    while (h.working.length > WORKING_MAX) h.longterm.push(h.working.shift()!);
    return m;
  }

  /** Working memory moves to long-term, and near-duplicates become one stronger memory. */
  consolidate(): { moved: number; merged: number } {
    const h = this.s.hippocampus;
    const moved = h.working.length;
    const kept: Memory[] = [];
    let merged = 0;
    for (const m of [...h.longterm, ...h.working].sort((a, b) => a.born - b.born)) {
      const twin = m.keys.length ? kept.find((k) => similarity(k.keys, m.keys) >= SAME) : undefined;
      if (!twin) { kept.push(m); continue; }
      merged++;
      // Presence must follow the merge, or forgetting the twin would leave a copy there.
      for (const p of this.s.akashic.stream) if (p.id === m.id) p.id = twin.id;
      // The newer wording wins; the history adds up.
      Object.assign(twin, {
        text: m.text, keys: m.keys, touched: Math.max(twin.touched, m.touched), decayed: Math.max(twin.decayed, m.decayed),
        times: twin.times + m.times, salience: Math.max(twin.salience, m.salience),
        strength: Math.max(twin.strength, m.strength), kept: twin.kept || m.kept,
      });
    }
    h.working = [];
    h.longterm = kept;
    return { moved, merged };
  }

  remove(id: string): Memory | undefined {
    const m = this.find(id);
    const h = this.s.hippocampus;
    h.working = h.working.filter((x) => x.id !== id);
    h.longterm = h.longterm.filter((x) => x.id !== id);
    return m;
  }
}
