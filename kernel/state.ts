/**
 * The one state file. Writes go to a temporary file and are then renamed over
 * the old one, so a crash mid-write cannot leave half a memory behind.
 */
import * as fs from 'fs';
import * as path from 'path';
import { SCHEMA, State, VERSION, Vitals } from './types';

export const DEFAULT_VITALS: Vitals = { curiosity: 0.5, warmth: 0.5, anticipation: 0.5, wonder: 0.5, pride: 0.5 };

export function newState(name: string, now: number): State {
  return {
    schema: SCHEMA, version: VERSION, name, status: 'ALIVE', born: now, heartbeat: 1, parent: null, mission: '',
    vitals: { ...DEFAULT_VITALS },
    medulla: { beats: 0, lastPulse: null, boots: 0, gaps: 0 },
    rcomplex: { recent: [] },
    hippocampus: { working: [], longterm: [], nextId: 1 },
    cortex: { links: {}, previous: [], said: [] },
    thalamus: { trace: [] },
    akashic: { stream: [] },
    lethe: { absences: [], forgotten: 0 },
    corpus: { balance: 0.5 },
    cycles: { dream: now, pulse: now, presence: now, absence: now },
    questions: [],
  };
}

/** Whole or not at all: temporary file, flush to disk, rename. */
export function writeAtomic(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // One fixed name, so whatever a crash leaves behind is overwritten next time. Locks keep writers apart.
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
  if (process.platform === 'win32') return; // Windows cannot flush a folder
  const dir = fs.openSync(path.dirname(file), 'r');
  try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
}

function parse(file: string): State {
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (s?.schema !== SCHEMA) {
    throw new Error(`${file} is not a v5 state file. For a v4 file, use: ghoju migrate <file>`);
  }
  for (const part of Object.keys(newState('', 0))) {
    if (s[part] === undefined) throw new Error(`${file} is missing "${part}"`);
  }
  return s;
}

export class Store {
  readonly file: string;
  private readonly previous: string;
  /** Set when the main file was unreadable and the previous save was used. */
  warning: string | null = null;

  constructor(readonly home: string) {
    this.file = path.join(home, 'state.json');
    this.previous = path.join(home, 'state.prev.json');
  }

  exists(): boolean {
    return fs.existsSync(this.file) || fs.existsSync(this.previous);
  }

  load(): State {
    try {
      return parse(this.file);
    } catch (err) {
      if (!fs.existsSync(this.previous)) throw err;
      const state = parse(this.previous);
      this.warning = `state.json could not be read (${(err as Error).message}). Using the previous save.`;
      // Keep the damaged file: it may still be repairable by hand.
      if (fs.existsSync(this.file)) fs.renameSync(this.file, path.join(this.home, `state.damaged-${Date.now()}.json`));
      return state;
    }
  }

  /** Read without repairing or changing anything. Null if nothing readable is there. */
  peek(): State | null {
    for (const f of [this.file, this.previous]) {
      try { return parse(f); } catch { /* try the next */ }
    }
    return null;
  }

  /** With `scrub`, the previous save goes too, so erased text is not left in it. */
  save(state: State, scrub = false): void {
    if (scrub) fs.rmSync(this.previous, { force: true });
    else if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.previous);
    writeAtomic(this.file, JSON.stringify(state, null, 1));
  }
}
