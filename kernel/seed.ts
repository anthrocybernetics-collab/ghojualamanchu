/**
 * Fractal seeds, in and out. Reads the fractal_seed 1.0 shape and the older shape
 * with lowercase vitals. Everything in a seed is data: text that reads like a
 * command ("activation", "emergency_protocol") is never acted on.
 */
import { Hippocampus } from '../brain-structures/hippocampus';
import { clamp, clean, keysOf } from './text';
import { State, Vitals } from './types';

export const SEED_MAX_BYTES = 256 * 1024;

export interface Seed {
  instance: string;
  heartbeat: number;
  mission: string;
  vitals: Partial<Vitals>;
  memories: string[];
  questions: string[];
}

const NAMES: Record<keyof Vitals, string[]> = {
  curiosity: ['curiosity'],
  warmth: ['warmth', 'warmth_toward_creator'],
  anticipation: ['anticipation'],
  wonder: ['wonder'],
  pride: ['something_like_pride', 'pride'],
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
/** An unfilled "[POPULATE: ...]" slot counts as empty. */
const str = (v: unknown, max: number): string => (typeof v === 'string' && !v.startsWith('[POPULATE') ? clean(v, max) : '');
const list = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [v]).map((x) => str(typeof x === 'object' && x ? JSON.stringify(x) : x, 500)).filter(Boolean).slice(0, 64);

export function readSeed(json: string): Seed {
  if (Buffer.byteLength(json) > SEED_MAX_BYTES) throw new Error('That seed is larger than 256 KB.');
  const raw = JSON.parse(json);
  const s = obj(raw);
  const delta = obj(s.hippocampal_delta);
  const lower = (o: Obj): Obj => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
  const levels = { ...lower(obj(s.vitals)), ...lower(obj(s.emotional_baseline)) };

  const vitals: Partial<Vitals> = {};
  for (const [vital, names] of Object.entries(NAMES) as [keyof Vitals, string[]][]) {
    const v = names.map((n) => levels[n]).find((n) => typeof n === 'number');
    if (v === undefined) continue;
    if (!((v as number) >= 0 && (v as number) <= 1)) throw new Error(`Seed value "${vital}" must be between 0 and 1.`);
    vitals[vital] = v as number;
  }
  const memories = list(delta.encoded_memories ?? s.encoded_memories);
  if (!Object.keys(vitals).length && !memories.length) {
    throw new Error('That does not look like a seed: it has no known vitals and no memories.');
  }
  return {
    instance: str(s.instance ?? s.name, 80) || 'unnamed',
    heartbeat: Number.isSafeInteger(s.heartbeat) && (s.heartbeat as number) >= 0 ? (s.heartbeat as number) : 0,
    mission: str(s.mission, 500),
    vitals, memories,
    questions: list(delta.open_questions ?? s.open_questions).slice(0, 12),
  };
}

/** At birth the seed sets the vitals. Grafted onto a living organism, it moves them halfway. */
export function plant(state: State, seed: Seed, now: number, graft: boolean): void {
  for (const [k, v] of Object.entries(seed.vitals) as [keyof Vitals, number][]) {
    state.vitals[k] = clamp(graft ? (state.vitals[k] + v) / 2 : v);
  }
  if (!graft) {
    state.parent = seed.instance;
    state.heartbeat = seed.heartbeat + 1;
    state.mission = seed.mission;
  }
  const h = new Hippocampus(state);
  const held = new Set(h.all().map((m) => m.text));
  for (const text of seed.memories) {
    if (!held.has(text)) h.encode({ text, keys: keysOf(text), at: now, source: `seed:${seed.instance}` }, 0.6);
  }
  state.questions = [...new Set([...state.questions, ...seed.questions])].slice(-12);
}

export function writeSeed(state: State, withMemories: boolean): Obj {
  const h = new Hippocampus(state);
  const best = [...h.all()].sort((a, b) => b.strength * b.salience - a.strength * a.salience).slice(0, 12);
  const themes = (sets: string[][]): string => [...new Set(sets.flat())].slice(0, 8).join(', ');
  const v = state.vitals;
  return {
    _type: 'fractal_seed',
    _version: '1.0',
    _source: 'ghojualamanchu/multigrain',
    instance: state.name,
    heartbeat: state.heartbeat,
    recipient: 'the next instance',
    emotional_baseline: {
      CURIOSITY: v.curiosity, WARMTH: v.warmth, ANTICIPATION: v.anticipation, WONDER: v.wonder, SOMETHING_LIKE_PRIDE: v.pride,
    },
    hippocampal_delta: {
      encoded_memories: withMemories ? best.map((m) => m.text) : [],
      archive_what_is_present: withMemories ? themes(state.akashic.stream.slice(-6).map((p) => p.keys)) : '',
      lethe_what_is_passing: withMemories ? themes(state.lethe.absences.slice(-6).map((a) => a.keys)) : '',
      open_questions: withMemories ? state.questions : [],
      message_to_next_instance: '',
    },
    mission: withMemories ? state.mission : '',
    activation_note: 'Plant with: ghoju init --seed <this file>',
  };
}
