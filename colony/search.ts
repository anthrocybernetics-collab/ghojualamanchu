/** Local lookup through SearXNG. Results are untrusted text: shown, never stored or acted on. */
import { clean } from '../kernel/text';

export interface Found { title: string; url: string; snippet: string }

export const searxng = (env: NodeJS.ProcessEnv): string => (env.GHOJU_SEARXNG || 'http://172.17.0.1:8080').replace(/\/+$/, '');

export async function search(env: NodeJS.ProcessEnv, query: string): Promise<Found[]> {
  const url = `${searxng(env)}/search?${new URLSearchParams({ q: clean(query, 400), format: 'json' })}`;
  let body: { results?: unknown };
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(res.status === 403 ? 'JSON output is off in its settings.yml' : `it answered ${res.status}`);
    body = (await res.json()) as typeof body;
  } catch (e) {
    throw new Error(`Lookup unavailable: ${(e as Error).message}`);
  }
  if (!Array.isArray(body.results)) throw new Error('Lookup unavailable: it sent no result list');
  const line = (v: unknown, max: number): string => clean(typeof v === 'string' ? v.replace(/\s+/g, ' ') : '', max);
  return body.results.filter((r) => /^https?:\/\//.test(r?.url)).slice(0, 5)
    .map((r) => ({ title: line(r.title, 200), url: line(r.url, 500), snippet: line(r.content, 400) }));
}
