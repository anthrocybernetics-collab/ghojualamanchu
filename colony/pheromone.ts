/**
 * The pheromone bus: one small file that tells every worker how things stand.
 * It directs attention. It never carries work, commands or permission.
 */
import * as fs from 'fs';
import * as path from 'path';
import { writeAtomic } from '../kernel/state';
import { clean } from '../kernel/text';

export const SCHEMA = 'ghojualamanchu.pheromone.v5';
export const TTL_SEC = 900;
export const MAX_BYTES = 4096;
const SKEW_MS = 30_000;
const ARCHIVE_DAYS = 7;

export const REGIMES = ['triage', 'focus', 'consolidate', 'alert'] as const;
export const LOADS = ['low', 'medium', 'high'] as const;
export const TARGETS = ['codex', 'claude'] as const;
export type Regime = (typeof REGIMES)[number];
export type Load = (typeof LOADS)[number];
export type Target = (typeof TARGETS)[number] | null;

export interface Signals { load: Load; escalate_to: Target; focus: string; alerts: string[] }
export interface Pheromone { schema: typeof SCHEMA; seq: number; ts_utc: string; ttl_sec: number; regime: Regime; signals: Signals }

export const busDir = (home: string): string => path.join(home, 'pheromones');
const activeFile = (home: string): string => path.join(busDir(home), 'active.json');
const archiveDir = (home: string): string => path.join(busDir(home), 'archive');
const seqFile = (home: string): string => path.join(busDir(home), 'sequence.json');

export const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const keysAre = (o: unknown, keys: string[]): o is Record<string, unknown> =>
  typeof o === 'object' && o !== null && !Array.isArray(o) && Object.keys(o).sort().join() === [...keys].sort().join();
const short = (v: unknown): boolean => typeof v === 'string' && [...v].length <= 120 && v === clean(v, 1000);

/** The reason a record is invalid, or null. Unknown fields are refused. */
export function problem(p: unknown): string | null {
  if (!keysAre(p, ['schema', 'seq', 'ts_utc', 'ttl_sec', 'regime', 'signals'])) return 'wrong fields';
  if (p.schema !== SCHEMA) return 'unknown schema';
  if (!Number.isSafeInteger(p.seq) || (p.seq as number) < 1) return 'bad seq';
  if (typeof p.ts_utc !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(p.ts_utc) || Number.isNaN(Date.parse(p.ts_utc))) return 'bad ts_utc';
  if (p.ttl_sec !== TTL_SEC) return 'bad ttl_sec';
  if (!isOneOf(REGIMES, p.regime)) return 'bad regime';
  const s = p.signals;
  if (!keysAre(s, ['load', 'escalate_to', 'focus', 'alerts'])) return 'wrong signal fields';
  if (!isOneOf(LOADS, s.load)) return 'bad load';
  if (s.escalate_to !== null && !isOneOf(TARGETS, s.escalate_to)) return 'bad escalate_to';
  if (!short(s.focus)) return 'bad focus';
  if (!Array.isArray(s.alerts) || s.alerts.length > 8 || !s.alerts.every(short)) return 'bad alerts';
  return null;
}

function load(file: string): Pheromone | string {
  let text: string;
  try {
    if (fs.statSync(file).size > MAX_BYTES) return 'too large';
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return 'missing';
  }
  let p: unknown;
  try { p = JSON.parse(text); } catch { return 'not JSON'; }
  return problem(p) ?? (p as Pheromone);
}

export interface ReadResult { pheromone: Pheromone | null; reason: string }

/**
 * What a worker may rely on right now. Naming the worker also checks that the sequence
 * never goes backwards for it, and lets codex through only when it was called for.
 */
export function read(home: string, now: number, worker?: string): ReadResult {
  const no = (reason: string): ReadResult => ({ pheromone: null, reason });
  if (worker !== undefined && !/^[a-z0-9_-]{1,40}$/.test(worker)) return no('A worker name is lowercase letters, digits, - and _.');
  const p = load(activeFile(home));
  if (typeof p === 'string') return no(`No usable pheromone: ${p}.`);
  const age = now - Date.parse(p.ts_utc);
  if (age >= p.ttl_sec * 1000) return no(`Stale: ${Math.round(age / 1000)} seconds old. Ignore it.`);
  if (age < -SKEW_MS) return no('Dated in the future. Check the clock.');
  if (worker) {
    const file = path.join(busDir(home), 'readers', `${worker}.json`);
    let seen = 0;
    try { seen = Number(JSON.parse(fs.readFileSync(file, 'utf8')).seq) || 0; } catch { /* first read */ }
    if (p.seq < seen) return no(`Out of order: #${p.seq} after #${seen}. Ignore it.`);
    // Two reads by one worker at once may collide here. The other one has recorded it.
    if (p.seq > seen) try { writeAtomic(file, JSON.stringify({ seq: p.seq })); } catch { /* see above */ }
    if (worker === 'codex' && p.signals.escalate_to !== 'codex') return no('Codex was not called for.');
  }
  return { pheromone: p, reason: '' };
}

const archived = (home: string): string[] => {
  try { return fs.readdirSync(archiveDir(home)).filter((f) => /^\d{12}\.json$/.test(f)).sort(); } catch { return []; }
};

/** Saved before publishing, so a crash leaves a gap in the sequence and never a repeat. */
function reserve(home: string): number {
  let last = 0;
  try { last = Number(JSON.parse(fs.readFileSync(seqFile(home), 'utf8')).last) || 0; } catch { /* lost: rebuild below */ }
  const active = load(activeFile(home));
  const newest = archived(home).at(-1);
  const seq = Math.max(last, typeof active === 'string' ? 0 : active.seq, newest ? Number(newest.slice(0, 12)) : 0) + 1;
  writeAtomic(seqFile(home), JSON.stringify({ last: seq }));
  return seq;
}

/** The caller must hold the bus lock. */
export function publish(home: string, now: number, regime: Regime, signals: Signals): Pheromone {
  const p: Pheromone = { schema: SCHEMA, seq: reserve(home), ts_utc: new Date(now).toISOString(), ttl_sec: TTL_SEC, regime, signals };
  const wrong = problem(p);
  if (wrong) throw new Error(`Refusing to publish: ${wrong}`);
  const text = JSON.stringify(p);
  if (Buffer.byteLength(text) > MAX_BYTES) throw new Error('Refusing to publish: too large');
  writeAtomic(activeFile(home), text);
  // The signal is out. A problem with the archive must not undo that.
  try {
    writeAtomic(path.join(archiveDir(home), `${String(p.seq).padStart(12, '0')}.json`), text);
    for (const f of archived(home)) {
      const file = path.join(archiveDir(home), f);
      if (now - fs.statSync(file).mtimeMs < ARCHIVE_DAYS * 86_400_000) break;
      fs.rmSync(file);
    }
  } catch (e) {
    console.error(`Published #${p.seq}, but the archive failed: ${(e as Error).message}`);
  }
  return p;
}
