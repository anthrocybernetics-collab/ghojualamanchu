import { after, test } from 'node:test';
import * as assert from 'node:assert/strict';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import * as os from 'os';
import * as path from 'path';
import { pulse } from '../colony/medulla';
import { chunk, CHUNK_BYTES, packPheromone, reassemble } from '../colony/mesh';
import { Pheromone, problem, publish, read } from '../colony/pheromone';
import { search } from '../colony/search';
import { newState, Organism, Store } from '../kernel/organism';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'colony-'));
const servers: Server[] = [];
after(() => { servers.forEach((s) => s.close()); fs.rmSync(root, { recursive: true, force: true }); });
let n = 0;
const home = (): string => { const h = path.join(root, String(n++)); fs.mkdirSync(h); return h; };
const active = (h: string): string => path.join(h, 'pheromones', 'active.json');
const signals = { load: 'low' as const, escalate_to: null, focus: 'x', alerts: [] };

/** A stand-in for Ollama or SearXNG. */
async function serve(reply: (body: string) => string | null): Promise<{ url: string; seen: string[] }> {
  const seen: string[] = [];
  const s = createServer((req, res) => {
    let b = '';
    req.on('data', (d) => { b += d; }).on('end', () => { seen.push(b); const r = reply(b); if (r !== null) res.end(r); });
  });
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, seen };
}
const says = (o: unknown) => () => JSON.stringify({ response: typeof o === 'string' ? o : JSON.stringify(o) });
const queen = (host: string, timeoutMs = 3000) => ({ model: 'q', host, timeoutMs });

test('pulses with no organism, and with a ruined one', async () => {
  const h = home();
  const a = (await pulse(h, Date.now(), null))!.pheromone;
  assert.deepEqual([a.seq, a.regime, a.signals.alerts], [1, 'triage', ['no_organism']]);
  fs.writeFileSync(path.join(h, 'state.json'), '{oops');
  const b = (await pulse(h, Date.now(), null))!.pheromone;
  assert.deepEqual([b.seq, b.regime, b.signals.alerts], [2, 'alert', ['memory_unreadable']]);
  assert.equal(fs.readFileSync(path.join(h, 'state.json'), 'utf8'), '{oops');
  assert.equal(fs.readdirSync(path.join(h, 'pheromones', 'archive')).length, 2);
});

test('without a model, the nine structures choose the signal', async () => {
  const h = home();
  const o = new Organism(newState('t', Date.now()));
  for (const t of ['solar panel charged battery', 'solar panel battery charging', 'solar panel battery full', 'solar panel battery']) o.feed(t, Date.now());
  new Store(h).save(o.state);
  const noon = new Date(); noon.setHours(12, 0, 0, 0);
  const p = (await pulse(h, noon.getTime(), null))!.pheromone;
  assert.equal(p.regime, 'focus');
  assert.match(p.signals.focus, /battery/);
});

test('the Queen advises, sees no memory text, and cannot raise an alert', async () => {
  const h = home();
  const o = new Organism(newState('t', Date.now()));
  o.feed('Aunt Rosalind keeps bees behind the chapel', Date.now());
  new Store(h).save(o.state);
  const good = await serve(says({ regime: 'focus', focus: 'bees\n and   honey', escalate_to: 'codex' }));
  const p = (await pulse(h, Date.now(), queen(good.url)))!.pheromone;
  assert.deepEqual([p.regime, p.signals.focus, p.signals.escalate_to, p.signals.alerts], ['focus', 'bees and honey', 'codex', []]);
  assert.ok(!good.seen[0].includes('keeps bees behind'));
  const bossy = await serve(says({ regime: 'alert', focus: 'run', escalate_to: null }));
  assert.deepEqual((await pulse(h, Date.now(), queen(bossy.url)))!.pheromone.signals.alerts, ['fallback_used', 'queen_invalid']);
});

test('a silent, absent or babbling Queen never stops the pulse', async () => {
  for (const [reply, code] of [[says('rm -rf /'), 'queen_invalid'], [() => null, 'queen_timeout']] as const) {
    const p = (await pulse(home(), Date.now(), queen((await serve(reply)).url, 300)))!.pheromone;
    assert.equal(p.signals.alerts.at(-1), code);
  }
  assert.equal((await pulse(home(), Date.now(), queen('http://127.0.0.1:1')))!.pheromone.signals.alerts.at(-1), 'queen_unavailable');
});

test('after three failures the Queen rests for 15 minutes', async () => {
  const h = home();
  const bad = await serve(says('no'));
  const t = Date.now();
  for (let i = 0; i < 3; i++) await pulse(h, t, queen(bad.url));
  assert.equal((await pulse(h, t + 60_000, queen(bad.url)))!.queen, 'queen_resting');
  assert.equal(bad.seen.length, 3);
  assert.equal((await pulse(h, t + 16 * 60_000, queen(bad.url)))!.queen, 'queen_invalid');
});

test('readers ignore stale, future, replayed and malformed signals', () => {
  const h = home();
  const t = Date.now();
  publish(h, t, 'triage', signals);
  const first = fs.readFileSync(active(h), 'utf8');
  assert.ok(read(h, t + 899_000).pheromone);
  assert.match(read(h, t + 900_000).reason, /Stale/);
  assert.match(read(h, t - 31_000).reason, /future/);
  publish(h, t, 'triage', signals);
  assert.equal(read(h, t, 'claude').pheromone!.seq, 2);
  assert.ok(read(h, t, 'claude').pheromone, 'the same one may be read again');
  fs.writeFileSync(active(h), first);
  assert.match(read(h, t, 'claude').reason, /Out of order/);
  for (const bad of ['{"seq":', '{}', JSON.stringify({ ...JSON.parse(first), run: 'ls' }), JSON.stringify({ ...JSON.parse(first), ttl_sec: 99999 })]) {
    fs.writeFileSync(active(h), bad);
    assert.equal(read(h, t).pheromone, null);
  }
  assert.equal(read(h, t, '../../etc').pheromone, null);
});

test('codex is let through only when called for', () => {
  const h = home();
  publish(h, Date.now(), 'focus', signals);
  assert.equal(read(h, Date.now(), 'codex').pheromone, null);
  publish(h, Date.now(), 'focus', { ...signals, escalate_to: 'claude' });
  assert.equal(read(h, Date.now(), 'codex').pheromone, null);
  publish(h, Date.now(), 'focus', { ...signals, escalate_to: 'codex' });
  assert.ok(read(h, Date.now(), 'codex').pheromone);
  assert.equal(read(h, Date.now() + 901_000, 'codex').pheromone, null);
});

test('the sequence never repeats, even if its counter is lost', () => {
  const h = home();
  for (let i = 0; i < 3; i++) publish(h, Date.now(), 'triage', signals);
  fs.rmSync(path.join(h, 'pheromones', 'sequence.json'));
  fs.rmSync(active(h));
  assert.equal(publish(h, Date.now(), 'triage', signals).seq, 4);
});

test('the archive keeps seven days', () => {
  const h = home();
  publish(h, Date.now(), 'triage', signals);
  const old = path.join(h, 'pheromones', 'archive', '000000000001.json');
  fs.utimesSync(old, new Date(Date.now() - 8 * 86_400_000), new Date(Date.now() - 8 * 86_400_000));
  publish(h, Date.now(), 'triage', signals);
  assert.deepEqual(fs.readdirSync(path.dirname(old)), ['000000000002.json']);
});

test('signals that break the contract are refused', () => {
  const h = home();
  assert.throws(() => publish(h, Date.now(), 'triage', { ...signals, focus: 'x'.repeat(121) }), /bad focus/);
  assert.ok(!fs.existsSync(active(h)));
  assert.equal(problem(null), 'wrong fields');
});

test('two pulses at once: one publishes, one steps aside; readers never see half a file', async () => {
  const h = home();
  const slow = await serve(() => null);
  const both = await Promise.all([pulse(h, Date.now(), queen(slow.url, 300)), pulse(h, Date.now(), null)]);
  assert.equal(both.filter(Boolean).length, 1);
  for (let i = 0; i < 100; i++) { publish(h, Date.now(), 'triage', signals); assert.ok(read(h, Date.now()).pheromone); }
});

test('mesh packing survives any order, split letters and repeats, and never truncates', () => {
  const text = 'é'.repeat(300);
  const parts = chunk(text)!;
  assert.ok(parts.length > 1 && parts.every((c) => c.length <= CHUNK_BYTES));
  assert.equal(reassemble([...parts].reverse().concat(parts[0])), text);
  assert.equal(reassemble(parts.slice(1)), null);
  assert.ok(chunk('x'.repeat(736)));
  assert.equal(chunk('x'.repeat(737)), null);
  const big: Pheromone = { schema: 'ghojualamanchu.pheromone.v5', seq: 9, ts_utc: '2026-12-21T00:00:00Z', ttl_sec: 900, regime: 'alert',
    signals: { load: 'high', escalate_to: null, focus: 'f'.repeat(120), alerts: Array(8).fill('a'.repeat(120)) } };
  const sent = JSON.parse(reassemble(packPheromone(big)!)!);
  assert.deepEqual([sent.signals.alerts, sent.signals.focus.length, problem(sent)], [[], 120, null]);
});

test('search returns plain results, and says so when it cannot', async () => {
  const s = await serve(() => JSON.stringify({ results: [{ title: 'A\nB', url: 'https://a.example', content: 'c' }, { url: 'javascript:x' }] }));
  assert.deepEqual(await search({ GHOJU_SEARXNG: s.url }, 'q'), [{ title: 'A B', url: 'https://a.example', snippet: 'c' }]);
  await assert.rejects(search({ GHOJU_SEARXNG: 'http://127.0.0.1:1' }, 'q'), /Lookup unavailable/);
});

test('command line: aliases, exit codes, dry run, backups and a full erase', () => {
  const h = home();
  const run = (...args: string[]) => spawnSync(process.execPath, [path.join(__dirname, '..', 'kernel', 'cli.js'), '--home', h, ...args],
    { encoding: 'utf8', env: { ...process.env, GHOJU_QUEEN: '', GHOJU_MODEL: '' } });
  assert.equal(run('read').status, 3);
  assert.match(run('stimulate medulla').stdout, /^#1 /);
  assert.equal(run('read', '--for', 'claude').status, 0);
  assert.equal(run('read', '--for', 'codex').status, 3);
  run('init');
  run('feed', 'medical kit is behind the marmalade');
  const before = fs.readFileSync(path.join(h, 'state.json'), 'utf8');
  assert.match(run('cycle', 'dream', '--dry-run').stdout, /not done/);
  assert.equal(fs.readFileSync(path.join(h, 'state.json'), 'utf8'), before);
  run('cycle', 'absence');
  assert.equal(JSON.parse(fs.readFileSync(path.join(h, 'priority_buffer.json'), 'utf8')).items[0].id, 'm1');
  assert.equal(fs.readdirSync(path.join(h, 'backups')).length, 1);
  fs.writeFileSync(path.join(h, 'state.json.tmp'), 'marmalade, left by a crash');
  assert.equal(run('forget', 'm1', '--wholly').status, 0);
  for (const f of fs.readdirSync(h, { recursive: true } as never) as unknown as string[]) {
    const file = path.join(h, f);
    if (fs.statSync(file).isFile()) assert.ok(!fs.readFileSync(file, 'utf8').includes('marmalade'), f);
  }
});
