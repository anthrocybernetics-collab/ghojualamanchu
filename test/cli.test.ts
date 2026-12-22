import { after, test } from 'node:test';
import * as assert from 'node:assert/strict';
import { spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import { createServer } from 'http';
import { AddressInfo } from 'net';
import * as os from 'os';
import * as path from 'path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ghoju-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const CLI = path.join(__dirname, '..', 'kernel', 'cli.js');
const env = { ...process.env, GHOJU_MODEL: '', GHOJU_HOME: '' };

const run = (home: string, args: string[], input?: string) => {
  const r = spawnSync(process.execPath, [CLI, '--home', path.join(root, home), ...args], { encoding: 'utf8', env, input });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
};
const state = (home: string) => JSON.parse(fs.readFileSync(path.join(root, home, 'state.json'), 'utf8'));

test('memory survives between runs, and init will not overwrite', () => {
  assert.equal(run('a', ['init', '--name', 'Loaf']).code, 0);
  run('a', ['feed', 'the well is dry']);
  assert.match(run('a', ['ask', 'well']).out, /the well is dry/);
  assert.equal(run('a', ['init']).code, 1);
  assert.match(run('a', ['ask', 'well']).out, /the well is dry/);
});

test('a damaged state file falls back to the previous save and is set aside', () => {
  run('b', ['init']); run('b', ['feed', 'first thing']); run('b', ['feed', 'second thing']);
  fs.writeFileSync(path.join(root, 'b', 'state.json'), '{"schema":5,');
  const r = run('b', ['ask', 'first']);
  assert.match(r.err, /previous save/);
  assert.match(r.out, /first thing/);
  assert.ok(fs.readdirSync(path.join(root, 'b')).some((f) => f.startsWith('state.damaged')));
});

test('forget --wholly also clears the previous save', () => {
  run('c', ['init']); run('c', ['feed', 'xylophone secret']);
  assert.equal(run('c', ['forget', 'm1', '--wholly']).code, 0);
  for (const f of fs.readdirSync(path.join(root, 'c'))) {
    if (f.endsWith('.json')) assert.ok(!fs.readFileSync(path.join(root, 'c', f), 'utf8').includes('xylophone'), f);
  }
});

test('while dormant, letters wait', () => {
  run('d', ['init']); run('d', ['sleep']);
  assert.match(run('d', ['feed', 'good night']).out, /asleep/);
  assert.equal(state('d').hippocampus.working.length, 0);
  assert.match(run('d', ['wake']).out, /1 letter read/);
  assert.equal(state('d').hippocampus.working[0].text, 'good night');
});

test('pipe answers each line, including bad ones', () => {
  run('e', ['init']);
  const { out } = run('e', ['pipe'], 'plain line\n{"text":"json line","source":"uno"}\n{"nope":1}\n{broken\n');
  const lines = out.split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 4);
  assert.equal(lines[0].spoke, false);
  assert.ok(lines[2].error && lines[3].error);
  assert.equal(state('e').hippocampus.working[1].source, 'uno');
});

test('live beats, reads its inbox, and lets go of the lock when stopped', async () => {
  run('f', ['init']);
  const p = spawn(process.execPath, [CLI, '--home', path.join(root, 'f'), 'live'], { env });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  const until = async (re: RegExp) => {
    for (let i = 0; i < 100 && !re.test(out); i++) await new Promise((r) => setTimeout(r, 100));
    assert.match(out, re);
  };
  await until(/is awake/);
  assert.match(run('f', ['feed', 'hello from outside']).out, /inbox/);
  await until(/hello from outside/);
  const closed = new Promise((r) => p.on('close', r));
  p.kill('SIGTERM');
  await closed;
  assert.equal(state('f').hippocampus.working[0].source, 'postman');
  assert.deepEqual(fs.readdirSync(path.join(root, 'f', 'inbox')), []);
  // Windows kills outright, so the final save and unlock only happen elsewhere.
  if (process.platform !== 'win32') {
    assert.ok(state('f').medulla.beats > 5);
    assert.ok(!fs.existsSync(path.join(root, 'f', 'lock')));
  }
  assert.equal(run('f', ['feed', 'still fine']).code, 0); // a stale lock is no obstacle
});

test('Ollama rewords an answer, and a missing model falls back to plain findings', async () => {
  run('g', ['init']); run('g', ['feed', 'the red door sticks']);
  const seen: { prompt: string }[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; }).on('end', () => { seen.push(JSON.parse(body)); res.end('{"response":"The red one."}'); });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const ask = (url: string) => new Promise<string>((done) => {
    const p = spawn(process.execPath, [CLI, '--home', path.join(root, 'g'), 'ask', 'which door'],
      { env: { ...env, GHOJU_MODEL: 'tiny', GHOJU_OLLAMA: url } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; }).on('end', () => done(out));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  assert.match(await ask(url), /The red one/);
  assert.match(seen[0].prompt, /the red door sticks/);
  await new Promise((r) => server.close(r));
  assert.match(await ask(url), /the red door sticks/);
});
