/**
 * The seam for a future LoRa mesh. This only packs and unpacks bytes: nothing here,
 * and nothing that calls it, can transmit. Numbers are from the v5 fractal seed.
 */
import { Pheromone } from './pheromone';

export const CHUNK_BYTES = 190;
export const MAX_CHUNKS = 4;
export const CHUNK_DELAY_MS = 2500;
const HEADER_BYTES = 6; // "[1/4] "
const ROOM = CHUNK_BYTES - HEADER_BYTES;

/** Null if it does not fit. It is never cut short. */
export function chunk(text: string): Buffer[] | null {
  const body = Buffer.from(text, 'utf8');
  const n = Math.max(1, Math.ceil(body.length / ROOM));
  if (n > MAX_CHUNKS) return null;
  return Array.from({ length: n }, (_, i) => Buffer.concat([Buffer.from(`[${i + 1}/${n}] `), body.subarray(i * ROOM, (i + 1) * ROOM)]));
}

/** Chunks in any order, repeats allowed. Null until every one has arrived. */
export function reassemble(chunks: Buffer[]): string | null {
  const parts = new Map<number, Buffer>();
  let total = 0;
  for (const c of chunks) {
    const m = /^\[([1-4])\/([1-4])\] $/.exec(c.subarray(0, HEADER_BYTES).toString('latin1'));
    if (!m || c.length > CHUNK_BYTES || Number(m[1]) > Number(m[2]) || (total && total !== Number(m[2]))) return null;
    total = Number(m[2]);
    parts.set(Number(m[1]), c.subarray(HEADER_BYTES));
  }
  if (!total || parts.size !== total) return null;
  // Decode only when whole: a letter can be split across two chunks.
  return Buffer.concat(Array.from({ length: total }, (_, i) => parts.get(i + 1)!)).toString('utf8');
}

/** Drops alerts, then focus, until it fits. */
export function packPheromone(p: Pheromone): Buffer[] | null {
  const lighter = { ...p, signals: { ...p.signals, alerts: [] } };
  return chunk(JSON.stringify(p)) ?? chunk(JSON.stringify(lighter)) ?? chunk(JSON.stringify({ ...lighter, signals: { ...lighter.signals, focus: '' } }));
}
