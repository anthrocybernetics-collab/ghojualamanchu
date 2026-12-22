/** Cortex: learns which themes arrive together, and expects them to again. */
import { similarity } from '../kernel/text';
import { Sense, State, Stimulus } from '../kernel/types';

export const LINKS_MAX = 4000;

export class Cortex {
  constructor(private s: State) {}

  /** Object.hasOwn: a word such as "constructor" must not find a built-in. */
  weight(a: string, b: string): number {
    const l = this.s.cortex.links;
    return Object.hasOwn(l, a) && Object.hasOwn(l[a], b) ? l[a][b] : 0;
  }

  neighbours(key: string): [string, number][] {
    const l = this.s.cortex.links;
    return Object.hasOwn(l, key) ? Object.entries(l[key]) : [];
  }

  link(a: string, b: string, amount: number): void {
    const l = this.s.cortex.links;
    for (const [x, y] of [[a, b], [b, a]]) {
      if (!Object.hasOwn(l, x)) l[x] = {};
      l[x][y] = Math.min(10, this.weight(x, y) + amount);
    }
  }

  /** The share of this stimulus that fits known patterns. */
  sense(x: Stimulus): Sense {
    if (!x.keys.length) return { phase: 0, note: 'no pattern' };
    const context = [...new Set([...x.keys, ...this.s.cortex.previous])];
    const known = x.keys.filter((k) => context.some((c) => c !== k && this.weight(k, c) > 0)).length;
    return { phase: Math.sqrt(known / x.keys.length), note: `${known} of ${x.keys.length} themes expected` };
  }

  /** The themes most tied to these keys that are not among them. */
  expect(keys: string[], limit = 3): string[] {
    const score = new Map<string, number>();
    for (const k of keys) {
      for (const [n, w] of this.neighbours(k)) if (!keys.includes(n)) score.set(n, (score.get(n) ?? 0) + w);
    }
    return [...score].filter(([, w]) => w >= 1.5)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([k]) => k);
  }

  learn(x: Stimulus): void {
    const keys = x.keys.slice(0, 12);
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) this.link(keys[i], keys[j], 1);
    this.s.cortex.previous = keys;
  }

  /** Is this the organism's own voice coming back? */
  isEcho(x: Stimulus): boolean {
    return this.s.cortex.said.some((said) => similarity(said, x.keys) > 0.8);
  }

  said(keys: string[]): void {
    this.s.cortex.said = [...this.s.cortex.said, keys].slice(-8);
  }

  size(): number {
    return Object.values(this.s.cortex.links).reduce((n, row) => n + Object.keys(row).length, 0) / 2;
  }

  /** Old associations weaken. If there are still too many, the weakest go. */
  fade(factor: number): void {
    const l = this.s.cortex.links;
    const weights: number[] = [];
    for (const a of Object.keys(l)) for (const b of Object.keys(l[a])) weights.push(l[a][b] *= factor);
    const cut = weights.length > LINKS_MAX * 2 ? weights.sort((x, y) => y - x)[LINKS_MAX * 2] : 0;
    this.prune((a, b) => l[a][b] > Math.max(0.2, cut));
  }

  forgetKeys(keys: string[]): void {
    const gone = new Set(keys);
    this.prune((a, b) => !gone.has(a) && !gone.has(b));
    this.s.cortex.previous = this.s.cortex.previous.filter((k) => !gone.has(k));
    this.s.cortex.said = this.s.cortex.said.map((ks) => ks.filter((k) => !gone.has(k)));
  }

  private prune(keep: (a: string, b: string) => boolean): void {
    const l = this.s.cortex.links;
    for (const a of Object.keys(l)) {
      for (const b of Object.keys(l[a])) if (!keep(a, b)) delete l[a][b];
      if (!Object.keys(l[a]).length) delete l[a];
    }
  }

}
