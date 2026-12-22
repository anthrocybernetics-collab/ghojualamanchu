/** Carry the memories of a v4 (Pumpernickel) state.json into a v5 organism. */
import { Hippocampus } from '../brain-structures/hippocampus';
import { MAX_INPUT } from '../brain-structures/rcomplex';
import { clamp, clean, keysOf } from './text';
import { State } from './types';

export function migrateV4(state: State, json: string, now: number): number {
  const h4 = JSON.parse(json)?.hippocampus;
  const items = ['longterm_memory', 'consolidation_queue', 'working_memory'].flatMap((k) => (Array.isArray(h4?.[k]) ? h4[k] : []));
  const h = new Hippocampus(state);
  const held = new Set(h.all().map((m) => m.text));
  let count = 0;
  for (const item of items) {
    const text = clean(typeof item?.content === 'string' ? item.content : JSON.stringify(item?.content ?? ''), MAX_INPUT);
    if (!text || text === '""' || held.has(text)) continue;
    held.add(text);
    const salience = typeof item.salience === 'number' ? clamp(item.salience) : 0.5;
    const m = h.encode({ text, keys: keysOf(text), at: now, source: 'v4' }, salience);
    if (typeof item.encoded_at === 'number' && item.encoded_at < now) m.born = item.encoded_at;
    count++;
  }
  return count;
}
