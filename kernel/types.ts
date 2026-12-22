export const VERSION = '5.1.0-MG';
export const RELEASE = 'Multigrain';
export const SCHEMA = 5;

export const STRUCTURES = [
  'medulla', 'rcomplex', 'amygdala', 'hippocampus', 'cortex', 'akashic', 'lethe', 'corpus',
] as const;
/** The eight that answer. The ninth, the thalamus, asks them. */
export type StructureName = (typeof STRUCTURES)[number];

export type CycleName = 'dream' | 'pulse' | 'presence' | 'absence';

/** Set by a seed. Each one changes behaviour; see docs/SEEDS.md. All 0..1. */
export interface Vitals {
  curiosity: number;
  warmth: number;
  anticipation: number;
  wonder: number;
  pride: number;
}

export interface Memory {
  id: string;
  text: string;
  keys: string[];
  salience: number;
  /** 1 when fresh. Halves over time; below 0.1 it is forgotten. */
  strength: number;
  born: number;
  touched: number;
  /** When decay was last applied. */
  decayed: number;
  /** How many times this was met. */
  times: number;
  kept: boolean;
  source: string;
}

/** What is left of a forgotten memory: its themes and the date, never its text. */
export interface Absence { id: string; keys: string[]; lost: number }
export interface Presence { id: string; text: string; keys: string[]; at: number }
export interface Trace { spoke: boolean; echo: boolean; threat: number }

export interface State {
  schema: number;
  version: string;
  name: string;
  status: 'ALIVE' | 'DORMANT';
  born: number;
  heartbeat: number;
  parent: string | null;
  mission: string;
  vitals: Vitals;
  medulla: { beats: number; lastPulse: number | null; boots: number; gaps: number };
  rcomplex: { recent: { at: number; hash: string }[] };
  hippocampus: { working: Memory[]; longterm: Memory[]; nextId: number };
  cortex: { links: Record<string, Record<string, number>>; previous: string[]; said: string[][] };
  thalamus: { trace: Trace[] };
  akashic: { stream: Presence[] };
  lethe: { absences: Absence[]; forgotten: number };
  corpus: { balance: number };
  cycles: Record<CycleName, number>;
  questions: string[];
}

export interface Stimulus { text: string; keys: string[]; at: number; source: string }

/** One structure's answer to one stimulus. */
export interface Sense { phase: number; note: string }

export type DangerName = 'symbolic_drift' | 'state_explosion' | 'territory_collapse' | 'resonance_cascade';
export interface Danger { name: DangerName; level: 'HIGH' | 'MEDIUM' | 'LOW'; action: string }

export interface Utterance {
  text: string;
  memories: string[];
  expects: string[];
  absent: string[];
}

export interface Reading {
  heard: string;
  spoke: boolean;
  /** Weighted mean phase. Must reach VOCALIZATION_THRESHOLD. */
  vocalization: number;
  /** Plain mean phase. Must reach PHASE_THRESHOLD. */
  alignment: number;
  /** How many of the eight reached PHASE_THRESHOLD. */
  consensus: number;
  senses: Record<StructureName, Sense>;
  dangers: Danger[];
  utterance: Utterance | null;
  memoryId: string | null;
}
