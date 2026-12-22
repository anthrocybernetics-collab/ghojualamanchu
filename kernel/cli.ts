#!/usr/bin/env node
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createInterface } from 'readline';
import { parseArgs } from 'util';
import { Body } from './body';
import { due, HOURS } from './circadian';
import { live } from './live';
import { acquire, holder, release } from './lock';
import { migrateV4 } from './migrate';
import { ago } from './organism';
import { post } from './postmen';
import { plant, readSeed, writeSeed } from './seed';
import { newState, Store } from './state';
import { clean, keysOf } from './text';
import { label } from '../brain-structures/lethe';
import { doctor } from '../colony/doctor';
import { pulse } from '../colony/medulla';
import { read } from '../colony/pheromone';
import { queenFromEnv } from '../colony/queen';
import { search } from '../colony/search';
import { CycleName, Reading, RELEASE, STRUCTURES, VERSION } from './types';
import { speak, voiceFromEnv } from './voice';

const HELP = `Ghojualamanchu ${RELEASE} ${VERSION}

  ghoju init [--name N] [--seed FILE]   bring an organism to life
  ghoju feed TEXT                       tell it something; it speaks only if that resonates
  ghoju ask TEXT                        ask what it holds; always answers
  ghoju status                          how it is
  ghoju live                            stay awake: heartbeat, letters, daily rhythm
  ghoju cycle due|dream|pulse|presence|absence
  ghoju pulse [--no-model]              publish one pheromone for the colony (run every 5 minutes)
  ghoju read [--for WORKER]             print the current pheromone if it is valid; exit code 3 if not
  ghoju search TEXT                     look something up in local SearXNG; nothing is stored
  ghoju doctor                          check every part and say what is wrong
  ghoju pipe                            one line in, one JSON line out (serial, radio, scripts)
  ghoju keep ID                         never let this memory fade
  ghoju forget ID [--wholly]            let it go; --wholly leaves no gap either
  ghoju sleep | wake                    dormancy; letters wait until it wakes
  ghoju seed export [--no-memories]     print a fractal seed
  ghoju seed graft FILE                 blend a seed into this organism
  ghoju migrate FILE                    bring memories over from a v4 state.json

  --home DIR   where it lives (or GHOJU_HOME; default ~/.ghoju-v5)
  --dry-run    with cycle: show what would happen, change nothing
  --json       machine-readable output for feed, ask, status and cycle

  GHOJU_MODEL=name   let a local Ollama model put its findings into words
  GHOJU_QUEEN=name   let a local Ollama model advise the pulse, e.g. qwen3:4b
  GHOJU_QUEEN_TIMEOUT=seconds   how long to wait for her (default 45)
  GHOJU_SEARXNG=url  where SearXNG is (default http://172.17.0.1:8080)
  GHOJU_OLLAMA=url   where Ollama is (default http://127.0.0.1:11434)
`;

class UserError extends Error {}

/** The colony aliases from AGENTS.md. A fixed list: chat text never becomes a command. */
const ALIASES: Record<string, string> = { 'stimulate medulla': 'pulse', 'stimulate perimeter': 'doctor' };

function describe(r: Reading): string {
  const lines = STRUCTURES.map((k) => {
    const { phase, note } = r.senses[k];
    return `  ${k.padEnd(12)}${'█'.repeat(Math.round(phase * 10)).padEnd(10, '░')} ${phase.toFixed(2)}  ${note}`;
  });
  for (const d of r.dangers) lines.push(`  ! ${d.name} (${d.level}): ${d.action}`);
  lines.push(`  voice ${r.vocalization.toFixed(2)} of 0.85, alignment ${r.alignment.toFixed(2)} of 0.80, ${r.consensus} of 8 agree (6 needed)`);
  return lines.join('\n');
}

async function main(): Promise<void> {
  const { values: opt, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      home: { type: 'string' }, name: { type: 'string' }, seed: { type: 'string' }, json: { type: 'boolean' },
      'no-model': { type: 'boolean' }, 'dry-run': { type: 'boolean' }, for: { type: 'string' },
      wholly: { type: 'boolean' }, 'no-memories': { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' },
    },
  });
  const alias = ALIASES[positionals.join(' ').toLowerCase()];
  const [command, ...rest] = alias ? [alias] : positionals;
  if (opt.version) return void console.log(VERSION);
  if (opt.help || !command || command === 'help') return void console.log(HELP);

  const home = path.resolve(opt.home || process.env.GHOJU_HOME || path.join(os.homedir(), '.ghoju-v5'));
  const store = new Store(home);
  const now = Date.now();
  const voice = voiceFromEnv(process.env);
  const text = rest.join(' ');
  const need = (what: string): string => {
    if (!text.trim()) throw new UserError(`${command} needs ${what}.`);
    return text;
  };
  const words = async (heard: string, found: string): Promise<string> => {
    if (!voice) return found;
    try {
      const said = await speak(voice, heard, found);
      return label(said, keysOf(`${found} ${said}`));
    } catch (e) {
      console.error(`(the model could not be reached, so these are the plain findings: ${(e as Error).message})`);
      return found;
    }
  };
  const locked = <T>(work: () => T): T => {
    if (!acquire(home)) throw new UserError('It is awake in another process. Stop that one first (Ctrl+C), then try again.');
    try { return work(); } finally { release(home); }
  };
  const wake = (): Body => {
    const body = new Body(home);
    if (body.store.warning) console.error(body.store.warning);
    return body;
  };

  if (command === 'init') {
    const seed = opt.seed ? readSeed(fs.readFileSync(opt.seed, 'utf8')) : null;
    return locked(() => {
      if (store.exists()) throw new UserError(`An organism already lives in ${home}.`);
      const state = newState(clean(opt.name || 'ghoju', 80) || 'ghoju', now);
      if (seed) plant(state, seed, now, false);
      new Body(home, state).save();
      console.log(`${state.name} is alive in ${home}${seed ? `, grown from ${seed.instance}` : ''}.`);
    });
  }
  // The colony commands come before the check below: they must work even with no organism, or a broken one.
  if (command === 'pulse') {
    const r = await pulse(home, now, opt['no-model'] ? null : queenFromEnv(process.env));
    if (!r) return void console.log('Another pulse is under way, so this one was skipped.');
    return void console.log(opt.json ? JSON.stringify(r) : `#${r.pheromone.seq} ${r.pheromone.regime}, load ${r.pheromone.signals.load}, focus "${r.pheromone.signals.focus}"`
      + `${r.pheromone.signals.alerts.length ? `, alerts: ${r.pheromone.signals.alerts.join(', ')}` : ''}. Queen: ${r.queen}.`);
  }
  if (command === 'read') {
    const r = read(home, now, opt.for);
    if (r.pheromone) return void console.log(JSON.stringify(r.pheromone));
    console.error(r.reason);
    process.exitCode = 3;
    return;
  }
  if (command === 'search') {
    const found = await search(process.env, need('something to look for'));
    if (opt.json) return void console.log(JSON.stringify(found));
    const plain = found.map((f) => `${f.title}\n  ${f.url}\n  ${f.snippet}`).join('\n') || 'Nothing found.';
    return void console.log(label(plain, keysOf(`${text} ${plain}`)));
  }
  if (command === 'doctor') {
    const checks = await doctor(home, now, process.env);
    for (const c of checks) console.log(`${{ ok: 'ok  ', off: 'off ', bad: 'BAD ' }[c.state]} ${c.name}: ${c.detail}`);
    if (checks.some((c) => c.state === 'bad')) process.exitCode = 1;
    return;
  }
  if (!store.exists()) throw new UserError(`Nothing lives in ${home} yet. Start with: ghoju init`);

  switch (command) {
    case 'feed': {
      need('some text');
      if (holder(home) !== null) {
        post(home, text);
        return void console.log('It is awake elsewhere, so this went to its inbox.');
      }
      const r = locked(() => {
        const body = wake();
        if (body.organism.state.status === 'DORMANT') return null;
        const reading = body.organism.feed(text, now);
        body.save();
        return reading;
      });
      if (!r) {
        post(home, text);
        return void console.log('It is asleep. This is waiting in its inbox.');
      }
      if (opt.json) return void console.log(JSON.stringify(r));
      console.log(describe(r));
      console.log(r.utterance ? `\n${await words(r.heard, r.utterance.text)}` : '\n(silent)');
      return;
    }
    case 'ask': {
      need('a question');
      const asleep = holder(home) === null;
      const answer = asleep
        ? locked(() => { const b = wake(); const a = b.organism.ask(text, now); b.save(); return a; })
        : wake().organism.ask(text, now, false); // awake elsewhere: look, but change nothing
      if (opt.json) return void console.log(JSON.stringify(answer));
      return void console.log(await words(text, answer.text));
    }
    case 'status': {
      const { organism: o } = wake();
      const s = o.state;
      const pid = holder(home);
      const info = {
        name: s.name, version: s.version, status: s.status, awake: pid !== null, age: ago(now - s.born), heartbeat: s.heartbeat,
        parent: s.parent, vitals: s.vitals, working: s.hippocampus.working.length, longterm: s.hippocampus.longterm.length,
        forgotten: s.lethe.forgotten, associations: Math.round(o.cortex.size()), balance: s.corpus.balance,
        present: o.akashic.themes(now), beats: s.medulla.beats, gaps: s.medulla.gaps,
      };
      if (opt.json) return void console.log(JSON.stringify(info));
      const state = s.status === 'DORMANT' ? 'dormant' : pid ? `awake (process ${pid})` : 'at rest';
      console.log([
        `${s.name}, ${state}. Born ${info.age}${s.parent ? `, from ${s.parent}` : ''}.`,
        `Holds ${info.working} working and ${info.longterm} long-term memories, and ${info.associations} associations. Let go of ${info.forgotten}.`,
        `Present: ${info.present.join(', ') || 'a quiet room'}`,
        `Vitals: ${Object.entries(s.vitals).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`,
      ].join('\n'));
      return;
    }
    case 'live': {
      if (!acquire(home)) throw new UserError('It is already awake.');
      const body = wake();
      if (body.organism.state.status === 'DORMANT') { release(home); throw new UserError('It is dormant. Run: ghoju wake'); }
      console.log(`${body.organism.state.name} is awake. Ctrl+C lets it rest.`);
      const stop = live(body, {
        onReading: (r) => {
          if (r.utterance) void words(r.heard, r.utterance.text).then((t) => console.log(`> ${r.heard}\n${t}\n`));
          else console.log(`> ${r.heard}\n(silent)\n`);
        },
        onCycle: (c) => console.log(`[${c.cycle}] ${c.summary}`),
        onError: (e) => console.error(`problem: ${e.message}`),
      });
      const end = (): void => { try { stop(); } finally { release(home); } process.exit(0); };
      process.on('SIGINT', end);
      process.on('SIGTERM', end);
      return;
    }
    case 'cycle': {
      const names = Object.keys(HOURS);
      if (rest[0] !== 'due' && !names.includes(rest[0])) throw new UserError(`cycle needs one of: due, ${names.join(', ')}.`);
      if (opt['dry-run']) {
        const body = wake();
        const planned = rest[0] === 'due' ? due(body.organism.state, now) : [rest[0] as CycleName];
        for (const c of planned) {
          const r = body.preview(c, now);
          console.log(opt.json ? JSON.stringify(r) : `[${c}, not done] ${r.summary}`);
          for (const f of r.forgotten ?? []) if (!opt.json) console.log(`  would let go: ${f.join(', ')}`);
        }
        return;
      }
      if (rest[0] === 'due' && holder(home) !== null) return; // the awake one keeps its own rhythm
      const reports = locked(() => {
        const body = wake();
        if (rest[0] === 'due') {
          body.readLetters(now, () => undefined);
          return body.runDue(now);
        }
        return [body.run(rest[0] as CycleName, now)];
      });
      for (const r of reports) console.log(opt.json ? JSON.stringify(r) : `[${r.cycle}] ${r.summary}`);
      return;
    }
    case 'pipe': {
      if (!acquire(home)) throw new UserError('It is awake in another process. Leave text files in its inbox folder instead.');
      try {
        const body = wake();
        for await (const line of createInterface({ input: process.stdin })) {
          if (!line.trim()) continue;
          try {
            let input = line;
            let source = 'pipe';
            if (line.trimStart().startsWith('{')) {
              const j = JSON.parse(line);
              if (typeof j.text !== 'string') throw new Error('A JSON line needs a "text" string.');
              input = j.text;
              if (typeof j.source === 'string') source = clean(j.source, 80);
            }
            const r = body.organism.feed(input, Date.now(), source);
            body.save();
            console.log(JSON.stringify({
              spoke: r.spoke, text: r.utterance ? await words(r.heard, r.utterance.text) : null, voice: Number(r.vocalization.toFixed(3)),
              phases: Object.fromEntries(STRUCTURES.map((k) => [k, Number(r.senses[k].phase.toFixed(3))])),
              dangers: r.dangers.map((d) => d.name),
            }));
          } catch (e) {
            console.log(JSON.stringify({ error: (e as Error).message }));
          }
        }
      } finally { release(home); }
      return;
    }
    case 'keep':
    case 'forget': {
      const id = need('a memory id, such as m12 (ghoju ask shows them)').trim();
      return locked(() => {
        const body = wake();
        const ok = command === 'keep' ? body.organism.keep(id) : body.organism.forget(id, now, opt.wholly);
        if (!ok) throw new UserError(`It holds no memory ${id}.`);
        body.save(command === 'forget');
        console.log(command === 'keep' ? `${id} will not fade.` : opt.wholly
          ? `${id} is erased from its memory. Old dreams and journal lines may still name its themes, and a state.damaged file, if there is one, may still hold it.` : `${id} is let go.`);
      });
    }
    case 'sleep':
    case 'wake':
      return locked(() => {
        const body = wake();
        body.organism.state.status = command === 'sleep' ? 'DORMANT' : 'ALIVE';
        const letters = command === 'wake' ? body.readLetters(now, () => undefined) : 0;
        body.save();
        console.log(command === 'sleep' ? 'Dormant. Letters will wait.' : `Awake. ${letters} letter${letters === 1 ? '' : 's'} read.`);
      });
    case 'seed': {
      if (rest[0] === 'export') return void console.log(JSON.stringify(writeSeed(wake().organism.state, !opt['no-memories']), null, 2));
      if (rest[0] !== 'graft' || !rest[1]) throw new UserError('Use: ghoju seed export, or: ghoju seed graft FILE');
      const seed = readSeed(fs.readFileSync(rest[1], 'utf8'));
      return locked(() => {
        const body = wake();
        plant(body.organism.state, seed, now, true);
        body.save();
        console.log(`Grafted ${seed.instance}: ${seed.memories.length} memories offered, vitals blended.`);
      });
    }
    case 'migrate': {
      const json = fs.readFileSync(need('the path of a v4 state.json'), 'utf8');
      return locked(() => {
        const body = wake();
        const n = migrateV4(body.organism.state, json, now);
        body.save();
        console.log(`${n} memories came over from v4.`);
      });
    }
    default:
      throw new UserError(`There is no command "${command}". Try: ghoju help`);
  }
}

main().catch((e: Error) => {
  console.error(e instanceof UserError ? e.message : `Problem: ${e.message}`);
  process.exitCode = 1;
});
