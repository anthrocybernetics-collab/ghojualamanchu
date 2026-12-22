/** Checks each part and reports what it saw. Changes nothing. */
import { Store } from '../kernel/state';
import { read } from './pheromone';
import { searxng } from './search';

export interface Check { name: string; state: 'ok' | 'off' | 'bad'; detail: string }

export async function doctor(home: string, now: number, env: NodeJS.ProcessEnv): Promise<Check[]> {
  const out: Check[] = [];
  const add = (name: string, state: Check['state'], detail: string): void => { out.push({ name, state, detail }); };
  const major = Number(process.versions.node.split('.')[0]);
  add('Node.js', major >= 18 ? 'ok' : 'bad', `${process.version}${major >= 18 ? '' : ', needs 18 or newer'}`);
  add('time zone', 'ok', `${Intl.DateTimeFormat().resolvedOptions().timeZone}, now ${new Date(now).toLocaleString()}`);

  const store = new Store(home);
  const state = store.peek();
  if (state) add('organism', 'ok', `${state.name}, ${state.hippocampus.working.length + state.hippocampus.longterm.length} memories, in ${home}`);
  else add('organism', store.exists() ? 'bad' : 'off', store.exists() ? `state.json in ${home} cannot be read` : `none in ${home}; run ghoju init`);

  const r = read(home, now);
  if (r.pheromone) add('pheromone', 'ok', `#${r.pheromone.seq}, ${r.pheromone.regime}, ${Math.round((now - Date.parse(r.pheromone.ts_utc)) / 1000)} s old`);
  else add('pheromone', r.reason.includes('missing') ? 'off' : 'bad', r.reason);

  const wanted = [env.GHOJU_QUEEN, env.GHOJU_MODEL].filter((m): m is string => Boolean(m));
  const host = (env.GHOJU_OLLAMA || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  try {
    const res = await fetch(`${host}/api/tags`, { signal: AbortSignal.timeout(4000) });
    const { models = [] } = (await res.json()) as { models?: { name: string }[] };
    const names = models.map((m) => m.name);
    const missing = wanted.filter((w) => !names.includes(w) && !names.includes(`${w}:latest`));
    add('Ollama', missing.length ? 'bad' : 'ok', missing.length ? `running, but not pulled: ${missing.join(', ')}` : `running, ${names.length} models`);
  } catch {
    add('Ollama', wanted.length ? 'bad' : 'off', `no answer at ${host}`);
  }
  try {
    const res = await fetch(`${searxng(env)}/search?q=test&format=json`, { signal: AbortSignal.timeout(8000) });
    add('SearXNG', res.ok ? 'ok' : 'bad', res.ok ? searxng(env) : `answered ${res.status}${res.status === 403 ? '; allow json under search.formats in settings.yml' : ''}`);
  } catch {
    add('SearXNG', env.GHOJU_SEARXNG ? 'bad' : 'off', `no answer at ${searxng(env)}`);
  }
  add('mesh', 'off', 'waiting for LoRa hardware');
  return out;
}
