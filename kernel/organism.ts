/** The whole organism: nine structures over one state. No clock and no files of its own. */
import { Akashic } from '../brain-structures/akashic';
import { Amygdala } from '../brain-structures/amygdala';
import { Corpus } from '../brain-structures/corpus';
import { Cortex } from '../brain-structures/cortex';
import { Hippocampus, LONGTERM_MAX, Recall } from '../brain-structures/hippocampus';
import { FORGET_BELOW, isCritical, label, Lethe, protectedFromLethe } from '../brain-structures/lethe';
import { Medulla } from '../brain-structures/medulla';
import { MAX_INPUT, RComplex } from '../brain-structures/rcomplex';
import { Thalamus } from '../brain-structures/thalamus';
import { detect } from './danger';
import { clean, keysOf, similarity } from './text';
import { CycleName, Memory, Reading, Sense, State, Stimulus, StructureName, Utterance } from './types';

export * from './types';
export { newState, Store } from './state';

const DAY = 86_400_000;

export function ago(ms: number): string {
  const units: [number, string][] = [[DAY, 'day'], [3600_000, 'hour'], [60_000, 'minute']];
  for (const [size, unit] of units) {
    const n = Math.floor(ms / size);
    if (n >= 1) return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  }
  return 'just now';
}

export interface DreamReport {
  moved: number;
  merged: number;
  bridges: { from: string; through: string; to: string }[];
}

export interface CycleReport { cycle: CycleName; at: number; summary: string; dream?: DreamReport; forgotten?: string[][] }

export interface Answer { found: Recall[]; absent: { keys: string[]; lost: number }[]; expects: string[]; text: string }

export class Organism {
  readonly medulla: Medulla;
  readonly rcomplex: RComplex;
  readonly amygdala: Amygdala;
  readonly hippocampus: Hippocampus;
  readonly cortex: Cortex;
  readonly thalamus: Thalamus;
  readonly akashic: Akashic;
  readonly lethe: Lethe;
  readonly corpus: Corpus;

  constructor(readonly state: State) {
    this.medulla = new Medulla(state);
    this.rcomplex = new RComplex(state);
    this.amygdala = new Amygdala(state);
    this.hippocampus = new Hippocampus(state);
    this.cortex = new Cortex(state);
    this.thalamus = new Thalamus(state);
    this.akashic = new Akashic(state);
    this.lethe = new Lethe(state);
    this.corpus = new Corpus(state);
  }

  /** Take something in. It is remembered, and if it resonates, answered. */
  feed(raw: string, now: number, source = 'human'): Reading {
    if (this.state.status === 'DORMANT') throw new Error('The organism is dormant. Wake it first.');
    const text = clean(raw, MAX_INPUT);
    if (!text) throw new Error('There is nothing in that input.');
    const x: Stimulus = { text, keys: keysOf(text), at: now, source };

    const returning = this.lethe.returning(x.keys);
    const presence = this.akashic.sense(x);
    const senses: Record<StructureName, Sense> = {
      medulla: this.medulla.sense(),
      rcomplex: this.rcomplex.sense(x),
      amygdala: this.amygdala.sense(x, returning),
      hippocampus: this.hippocampus.sense(x),
      cortex: this.cortex.sense(x),
      akashic: presence,
      lethe: this.lethe.sense(x),
      corpus: this.corpus.sense(presence, returning),
    };
    const { open, ...levels } = this.thalamus.gate(senses);
    const echo = this.cortex.isEcho(x);
    const trace = { spoke: open, echo, threat: 1 - senses.rcomplex.phase };
    const dangers = detect(this.state, trace, this.cortex.size());
    const has = (name: string): boolean => dangers.some((d) => d.name === name);

    // Someone repeating SOS looks like hammering. It is never turned away.
    const refuse = (has('symbolic_drift') || has('territory_collapse')) && !isCritical(x.keys);
    const spoke = open && !refuse && !has('resonance_cascade');
    const utterance = spoke ? this.compose(x, now) : null;

    // Only now does the input change anything, so nothing resonates with itself.
    this.rcomplex.remember(x);
    this.thalamus.record({ ...trace, spoke });
    let memoryId: string | null = null;
    if (!refuse) {
      const m = this.hippocampus.encode(x, this.amygdala.salience(x, returning));
      memoryId = m.id;
      this.akashic.arrive(m.id, x);
      this.cortex.learn(x);
      if (text.endsWith('?')) this.state.questions = [...new Set([...this.state.questions, text.slice(0, 300)])].slice(-12);
    }
    if (utterance) {
      for (const id of utterance.memories) this.hippocampus.touch(this.hippocampus.find(id)!, now);
      this.cortex.said(keysOf(utterance.text));
    }
    this.corpus.integrate(this.akashic.density(now), now);
    return { heard: text, spoke, ...levels, senses, dangers, utterance, memoryId };
  }

  /** Ask directly. Always answers and stores nothing, but recalling strengthens what is found. */
  ask(question: string, now: number, touch = true): Answer {
    const keys = keysOf(clean(question, MAX_INPUT));
    const found = this.hippocampus.recall(keys);
    const absent = this.lethe.missing(keys).map(({ keys: k, lost }) => ({ keys: k, lost }));
    const expects = this.cortex.expect(keys);
    const lines = found.map((r) => `${r.memory.id}, ${ago(now - r.memory.born)}: ${r.memory.text}`);
    if (!found.length) lines.push('I hold nothing about that.');
    for (const a of absent) lines.push(`I once held something about ${a.keys.join(', ')}. It went ${ago(now - a.lost)}.`);
    if (touch) for (const r of found) this.hippocampus.touch(r.memory, now);
    return { found, absent, expects, text: this.labelled(lines.join('\n')) };
  }

  /** Says only what the structures found. No template filler and no invented content. */
  private compose(x: Stimulus, now: number): Utterance {
    const found = this.hippocampus.recall(x.keys, 6).map((r) => r.memory).filter((m) => m.text !== x.text);
    // Quote one near memory and, if there is one, a second that adds something different.
    const first = found[0];
    const second = first && found.slice(1).find((m) => similarity(m.keys, first.keys) < 0.6);
    const quoted = [first, second].filter((m): m is Memory => Boolean(m));
    const expects = this.cortex.expect(x.keys);
    const absent = this.lethe.missing(x.keys, 1);
    const parts = quoted.map((m) => `This meets "${m.text.slice(0, 200)}" (${ago(now - m.born)}).`);
    if (expects.length) parts.push(`I expect ${expects.join(', ')} next.`);
    if (absent.length) parts.push(`I let go of something here once: ${absent[0].keys.join(', ')}.`);
    if (!parts.length) parts.push(`This keeps returning: ${x.keys.slice(0, 4).join(', ')}.`);
    return { text: this.labelled(parts.join(' ')), memories: quoted.map((m) => m.id), expects, absent: absent.flatMap((a) => a.keys) };
  }

  private labelled(text: string): string {
    return label(text, keysOf(text));
  }

  /** Forget on request. `wholly` leaves no gap behind either. */
  forget(id: string, now: number, wholly = false): boolean {
    const m = this.hippocampus.remove(id);
    if (!m) return false;
    this.akashic.leave(id);
    this.state.questions = this.state.questions.filter((q) => similarity(keysOf(q), m.keys) < 0.75);
    if (wholly) {
      const still = new Set(this.hippocampus.all().flatMap((o) => o.keys));
      this.cortex.forgetKeys(m.keys.filter((k) => !still.has(k)));
    } else {
      this.lethe.mark(m, now);
    }
    return true;
  }

  keep(id: string): boolean {
    const m = this.hippocampus.find(id);
    if (m) m.kept = true;
    return Boolean(m);
  }

  cycle(name: CycleName, now: number): CycleReport {
    const last = this.state.cycles[name];
    this.state.cycles[name] = now;
    const report = (summary: string, dream?: DreamReport): CycleReport => ({ cycle: name, at: now, summary, ...(dream && { dream }) });
    const list = (keys: string[], none: string): string => keys.join(', ') || none;

    if (name === 'pulse') {
      this.medulla.beat(now, 0);
      const h = this.state.hippocampus;
      return report(`Alive. ${h.working.length + h.longterm.length} memories held, ${this.state.lethe.forgotten} let go.`);
    }
    if (name === 'presence') return report(`Present: ${list(this.akashic.themes(now), 'a quiet room')}.`);
    if (name === 'absence') {
      const forgotten = this.letGo(now);
      return { ...report(`Gone quiet: ${list(this.quiet(now), 'nothing')}. ${forgotten.length} let go.`), forgotten };
    }
    const dream = this.dream(now, last);
    return report(`${dream.moved} settled, ${dream.merged} merged, ${dream.bridges.length} new links.`, dream);
  }

  /** Themes held in strong memories that nothing has mentioned for three days. */
  private quiet(now: number): string[] {
    const present = new Set(this.akashic.themes(now, 100));
    const old = this.state.hippocampus.longterm.filter((m) => now - m.touched > 3 * DAY && m.strength > 0.3);
    return [...new Set(old.sort((a, b) => b.salience - a.salience).flatMap((m) => m.keys))].filter((k) => !present.has(k)).slice(0, 5);
  }

  private dream(now: number, last: number): DreamReport {
    const { moved, merged } = this.hippocampus.consolidate();
    this.cortex.fade(Math.pow(0.5, Math.max(0, now - last) / (30 * DAY)));
    return { moved, merged, bridges: this.bridge() };
  }

  /** Lethe's turn: long-term memories fade, and the faintest go. */
  private letGo(now: number): string[][] {
    const h = this.state.hippocampus;
    for (const m of h.longterm) this.lethe.decay(m, now);
    const ranked = [...h.longterm].sort((a, b) => Number(protectedFromLethe(b)) - Number(protectedFromLethe(a)) || b.strength - a.strength);
    const gone = ranked.filter((m, i) => !protectedFromLethe(m) && (m.strength < FORGET_BELOW || i >= LONGTERM_MAX));
    for (const m of gone) {
      this.hippocampus.remove(m.id);
      this.akashic.leave(m.id);
      this.lethe.mark(m, now);
    }
    this.corpus.integrate(this.akashic.density(now), now);
    return gone.map((m) => m.keys.slice(0, 4));
  }

  /**
   * Finds memories that share no theme but are both tied to a third one, and links them.
   * That link then shapes what the cortex expects while awake.
   */
  private bridge(): DreamReport['bridges'] {
    const pool = [...this.state.hippocampus.longterm].sort((a, b) => b.salience * b.strength - a.salience * a.strength).slice(0, 40);
    const near = pool.map((m) => new Set(m.keys.flatMap((k) => this.cortex.neighbours(k).map(([n]) => n))));
    const out: DreamReport['bridges'] = [];
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length && out.length < 3; j++) {
        const [a, b] = [pool[i], pool[j]];
        if (!a.keys.length || !b.keys.length || a.keys.some((k) => b.keys.includes(k))) continue;
        const through = [...near[i]].find((k) => near[j].has(k) && !a.keys.includes(k) && !b.keys.includes(k));
        if (!through || this.cortex.weight(a.keys[0], b.keys[0]) > 0) continue;
        this.cortex.link(a.keys[0], b.keys[0], 0.5);
        out.push({ from: a.keys[0], through, to: b.keys[0] });
      }
    }
    return out;
  }
}
