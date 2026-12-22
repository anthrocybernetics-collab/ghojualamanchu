import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { due } from '../kernel/circadian';
import { migrateV4 } from '../kernel/migrate';
import { newState, Organism } from '../kernel/organism';
import { plant, readSeed, writeSeed } from '../kernel/seed';
import { STRUCTURES } from '../kernel/types';

const T0 = new Date(2026, 11, 21, 12).getTime();
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const SOLAR = [
  'The solar panel charged the battery today',
  'Moved the solar panel, battery is charging faster',
  'Battery hit full charge before noon, solar panel is great',
  'Will the solar panel charge the battery in winter?',
];
const make = (): Organism => new Organism(newState('test', T0));
/** One dream, then Lethe. */
const night = (o: Organism, at: number) => { o.cycle('dream', at); return o.cycle('absence', at); };
const feedAll = (o: Organism, texts: string[], start = T0) => texts.map((t, i) => o.feed(t, start + i * 60_000));

test('stays silent on something new and speaks once a theme has built up', () => {
  const o = make();
  const readings = feedAll(o, SOLAR);
  assert.equal(readings[0].spoke, false);
  assert.equal(readings[3].spoke, true);
  assert.match(readings[3].utterance!.text, /solar panel/);
  assert.equal(o.feed('My cat likes tuna', T0 + HOUR).spoke, false);
});

test('is deterministic', () => {
  const [a, b] = [make(), make()];
  assert.deepEqual(feedAll(a, SOLAR), feedAll(b, SOLAR));
  night(a, T0 + DAY); night(b, T0 + DAY);
  assert.deepEqual(a.state, b.state);
});

test('no source file uses Math.random', () => {
  const root = path.join(__dirname, '..', '..');
  for (const dir of ['kernel', 'brain-structures', 'colony']) {
    for (const f of fs.readdirSync(path.join(root, dir))) {
      assert.ok(!fs.readFileSync(path.join(root, dir, f), 'utf8').includes('Math.random('), f);
    }
  }
});

test('every structure can move its own phase', () => {
  const seen = Object.fromEntries(STRUCTURES.map((k) => [k, new Set<string>()]));
  const o = make();
  const note = (r: ReturnType<Organism['feed']>) => STRUCTURES.forEach((k) => seen[k].add(r.senses[k].phase.toFixed(3)));
  feedAll(o, SOLAR).forEach(note);
  night(o, T0 + 200 * DAY); // all of it fades
  note(o.feed(SOLAR[0], T0 + 200 * DAY));
  note(o.feed(SOLAR[1], T0 + 200 * DAY));
  for (let i = 0; i < 4; i++) note(o.feed('knock knock', T0 + 201 * DAY));
  for (const k of STRUCTURES) if (k !== 'medulla') assert.ok(seen[k].size > 1, `${k} never changed`);
  assert.equal(o.medulla.sense().phase, 1);
  o.state.status = 'DORMANT';
  assert.equal(o.medulla.sense().phase, 0);
});

test('dreams move working memory to long-term and merge near-duplicates', () => {
  const o = make();
  feedAll(o, ['the garden gate is broken', 'garden gate broken', 'rain on the roof']);
  const { dream } = o.cycle('dream', T0 + HOUR);
  assert.deepEqual([dream!.moved, dream!.merged], [3, 1]);
  assert.equal(o.state.hippocampus.longterm.length, 2);
  assert.equal(o.state.hippocampus.longterm[0].times, 2);
});

test('memories fade, leave a gap without their text, and the gap is noticed', () => {
  const o = make();
  o.feed('The blue kettle whistles at dawn', T0);
  night(o, T0 + 5 * DAY);
  assert.equal(o.hippocampus.all().length, 1);
  night(o, T0 + 60 * DAY);
  assert.equal(o.hippocampus.all().length, 0);
  assert.equal(o.state.lethe.forgotten, 1);
  assert.ok(!JSON.stringify(o.state).includes('whistles at dawn'));
  assert.match(o.ask('blue kettle', T0 + 61 * DAY).text, /I once held something about .*kettle/);
  assert.match(o.feed('the blue kettle', T0 + 61 * DAY).senses.lethe.note, /returning/);
});

test('decay does not depend on how often Lethe runs', () => {
  const [often, once] = [make(), make()];
  often.feed(SOLAR[0], T0); once.feed(SOLAR[0], T0);
  for (let d = 1; d <= 10; d++) night(often, T0 + d * DAY);
  night(once, T0 + 10 * DAY);
  assert.ok(Math.abs(often.hippocampus.all()[0].strength - once.hippocampus.all()[0].strength) < 1e-9);
});

test('kept memories do not fade', () => {
  const o = make();
  o.keep(o.feed('The spare key is under the stone', T0).memoryId!);
  night(o, T0 + 900 * DAY);
  assert.equal(o.hippocampus.all().length, 1);
});

test('forget --wholly removes every copy, even after a merge', () => {
  const o = make();
  feedAll(o, ['is Zebulon coming to dinner?', 'Zebulon coming to dinner?', 'dinner was soup']);
  o.cycle('dream', T0 + HOUR);
  const m = o.ask('Zebulon', T0 + HOUR).found[0].memory;
  o.forget(m.id, T0 + HOUR, true);
  assert.ok(!/zebulon/i.test(JSON.stringify(o.state)));
  assert.match(JSON.stringify(o.state), /soup/);
});

test('asking stores nothing', () => {
  const o = make();
  feedAll(o, SOLAR);
  const before = o.hippocampus.all().length;
  assert.equal(o.ask('battery', T0 + HOUR).found.length, 4);
  assert.equal(o.hippocampus.all().length, before);
});

test('danger: its own voice fed back is noticed and refused', () => {
  const o = make();
  const said = feedAll(o, SOLAR)[3].utterance!.text;
  const r = [1, 2, 3].map((i) => o.feed(said, T0 + i * HOUR))[2];
  assert.ok(r.dangers.some((d) => d.name === 'symbolic_drift'));
  assert.deepEqual([r.spoke, r.memoryId], [false, null]);
  assert.ok(o.feed('something else entirely', T0 + 5 * HOUR).memoryId);
});

test('danger: speaking too often forces a rest', () => {
  const o = make();
  feedAll(o, SOLAR);
  const words = ['north', 'south', 'east', 'west', 'roof', 'shed', 'barn', 'porch'];
  const rs = words.map((w, i) => o.feed(`solar panel battery charge ${w}`, T0 + (i + 1) * HOUR));
  const rest = rs.findIndex((r) => r.dangers.some((d) => d.name === 'resonance_cascade'));
  assert.ok(rest > 0);
  assert.equal(rs[rest].spoke, false);
  assert.equal(rs[rest + 1].spoke, true);
});

test('danger: hammering is refused', () => {
  const o = make();
  const rs = Array.from({ length: 10 }, (_, i) => o.feed('let me in', T0 + i * 1000));
  assert.ok(rs[9].dangers.some((d) => d.name === 'territory_collapse'));
  assert.equal(rs[9].memoryId, null);
});

test('danger: over capacity is reported, and Lethe drops the weakest', () => {
  const o = make();
  o.feed('seed memory', T0);
  o.cycle('dream', T0);
  const [m] = o.state.hippocampus.longterm;
  o.state.hippocampus.longterm = Array.from({ length: 2100 }, (_, i) => (
    { ...m, id: `x${i}`, text: `t${i}`, keys: [`k${i}`], strength: i < 100 ? 0.2 : 1 }));
  assert.ok(o.feed('hello there', T0).dangers.some((d) => d.name === 'state_explosion'));
  night(o, T0);
  assert.equal(o.state.hippocampus.longterm.length, 2000);
  assert.ok(!o.hippocampus.find('x0'));
});

test('a dream links two memories through a third theme', () => {
  const o = make();
  feedAll(o, ['copper wire conducts', 'conducts orchestra', 'copper wire', 'orchestra violin']);
  o.forget('m1', T0, false); o.forget('m2', T0, false);
  const { dream } = o.cycle('dream', T0 + HOUR);
  assert.equal(dream!.bridges.length, 1);
  const [b] = dream!.bridges;
  assert.deepEqual([[b.from, b.to].sort(), b.through], [['copper', 'orchestra'], 'conduct']);
  assert.ok(o.cortex.weight('copper', 'orchestra') > 0);
});

test('words that name built-in properties are safe', () => {
  const o = make();
  const words = 'constructor prototype hasOwnProperty toString __proto__';
  feedAll(o, [words, words]);
  assert.equal(({} as Record<string, unknown>).prototype, undefined);
  assert.ok(o.ask('constructor', T0).found.length);
});

test('wordless and non-Latin input is accepted', () => {
  const o = make();
  assert.equal(o.feed('!!! 🙂', T0).spoke, false);
  o.feed('Привет, как дела', T0);
  assert.equal(o.ask('привет', T0).found.length, 1);
  assert.throws(() => o.feed(' \n ', T0));
});

test('different seeds answer the same inputs differently', () => {
  const grow = (file: string): Organism => {
    const s = newState('t', T0);
    plant(s, readSeed(fs.readFileSync(path.join(__dirname, '..', '..', 'seeds', file), 'utf8')), T0, false);
    return new Organism(s);
  };
  const [crumb, crust] = [grow('crumb.json'), grow('crust.json')];
  const voices = [crumb, crust].map((o) => feedAll(o, SOLAR).map((r) => r.vocalization.toFixed(3)));
  assert.notDeepEqual(voices[0], voices[1]);
  night(crumb, T0 + 14 * DAY); night(crust, T0 + 14 * DAY);
  assert.ok(crumb.hippocampus.all().length > crust.hippocampus.all().length);
});

test('a seed survives export and planting', () => {
  const o = make();
  feedAll(o, SOLAR);
  o.state.vitals.wonder = 0.9;
  const child = newState('child', T0);
  plant(child, readSeed(JSON.stringify(writeSeed(o.state, true))), T0, false);
  assert.deepEqual([child.parent, child.heartbeat, child.vitals.wonder], ['test', 2, 0.9]);
  assert.equal(child.hippocampus.working.length, 4);
  const bare = JSON.stringify(writeSeed(o.state, false));
  assert.ok(!/solar/i.test(bare));
  assert.equal(readSeed(bare).memories.length, 0);
});

test('reads the older seed shape, skips blanks, refuses bad values', () => {
  const s = readSeed(JSON.stringify({
    name: 'Old', type: 'fractal_seed_security', heartbeat: 5, vitals: { curiosity: 0.3 }, activation: 'stimulate perimeter',
    emotional_baseline: { curiosity: 0.4, warmth_toward_creator: 0.75, something_like_pride: 0.82, hunger: 0.2 },
    encoded_memories: ['one', '[POPULATE: more]'], open_questions: ['why?'],
  }));
  assert.deepEqual(s.vitals, { curiosity: 0.4, warmth: 0.75, pride: 0.82 });
  assert.deepEqual([s.instance, s.heartbeat, s.memories, s.questions], ['Old', 5, ['one'], ['why?']]);
  assert.throws(() => readSeed('{"emotional_baseline":{"CURIOSITY":7}}'), /between 0 and 1/);
  assert.throws(() => readSeed('{"hello":1}'), /does not look like a seed/);
});

test('v4 memories come over once', () => {
  const s = newState('t', T0);
  const v4 = JSON.stringify({ hippocampus: {
    longterm_memory: [{ content: 'an old thought', salience: 0.9, encoded_at: T0 - DAY }], working_memory: [{ content: { a: 1 } }],
  } });
  assert.equal(migrateV4(s, v4, T0), 2);
  assert.equal(migrateV4(s, v4, T0), 0);
  assert.equal(s.hippocampus.working[0].born, T0 - DAY);
});

test('the daily rhythm runs each cycle once and catches up after time off', () => {
  const o = make(); // born at noon
  assert.deepEqual(due(o.state, T0 + HOUR), []);
  assert.deepEqual(due(o.state, T0 + 9 * HOUR), ['absence']);
  const later = T0 + 5 * DAY;
  const missed = due(o.state, later);
  assert.deepEqual([...missed].sort(), ['absence', 'dream', 'presence', 'pulse']);
  for (const c of missed) o.cycle(c, later);
  assert.deepEqual(due(o.state, later), []);
});

test('critical memories do not fade, are labelled, and are never refused', () => {
  const o = make();
  o.feed('Storm shelter is under the barn', T0);
  night(o, T0 + 900 * DAY);
  assert.equal(o.hippocampus.all().length, 1);
  assert.match(o.ask('barn', T0 + 900 * DAY).text, /^unverified AI: /);
  assert.doesNotMatch(o.ask('teapot', T0).text, /unverified/);
  for (let i = 0; i < 12; i++) assert.ok(o.feed('SOS', T0 + 901 * DAY + i * 1000).memoryId);
});
