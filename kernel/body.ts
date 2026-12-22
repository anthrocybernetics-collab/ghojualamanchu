/** An organism in its home folder: loading, saving, letters, the journal and dreams. */
import * as fs from 'fs';
import * as path from 'path';
import { due } from './circadian';
import { CycleReport, Organism } from './organism';
import { collect, discard } from './postmen';
import { Store, writeAtomic } from './state';
import { isCritical } from '../brain-structures/lethe';
import { CycleName, Reading, State } from './types';

const BACKUPS = 7;

function localDay(at: number): string {
  const d = new Date(at);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

export class Body {
  readonly store: Store;
  readonly organism: Organism;

  constructor(readonly home: string, state?: State) {
    this.store = new Store(home);
    this.organism = new Organism(state ?? this.store.load());
  }

  save(scrub = false): void {
    this.store.save(this.organism.state, scrub);
    if (!scrub) return;
    // Erased text must not survive in a side file. Old backups go, and a clean one replaces them.
    fs.rmSync(path.join(this.home, 'backups'), { recursive: true, force: true });
    this.backup(Date.now());
    this.writePriority(Date.now());
  }

  /** Saves before a letter is thrown away, so a crash cannot lose one. */
  readLetters(now: number, onReading: (r: Reading) => void): number {
    if (this.organism.state.status === 'DORMANT') return 0;
    let read = 0;
    for (const letter of collect(this.home)) {
      if (letter.text.trim()) {
        const reading = this.organism.feed(letter.text, now, 'postman');
        this.save();
        onReading(reading);
        read++;
      }
      discard(letter);
    }
    return read;
  }

  run(cycle: CycleName, now: number): CycleReport {
    if (cycle === 'absence') this.backup(now); // always before forgetting
    const report = this.organism.cycle(cycle, now);
    this.save();
    if (cycle === 'absence') this.writePriority(now);
    fs.appendFileSync(path.join(this.home, 'journal.ndjson'),
      JSON.stringify({ at: new Date(now).toISOString(), cycle, summary: report.summary }) + '\n', { mode: 0o600 });
    if (report.dream) this.writeDream(report);
    return report;
  }

  runDue(now: number): CycleReport[] {
    if (this.organism.state.status === 'DORMANT') return [];
    return due(this.organism.state, now).map((c) => this.run(c, now));
  }

  /** What a cycle would do, without doing it. */
  preview(cycle: CycleName, now: number): CycleReport {
    return new Organism(structuredClone(this.organism.state)).cycle(cycle, now);
  }

  private backup(now: number): void {
    const dir = path.join(this.home, 'backups');
    writeAtomic(path.join(dir, `state-${localDay(now)}.json`), JSON.stringify(this.organism.state));
    const old = fs.readdirSync(dir).filter((f) => /^state-.*\.json$/.test(f)).sort().slice(0, -BACKUPS);
    for (const f of old) fs.rmSync(path.join(dir, f));
  }

  /** The ten most pressing critical memories, by id and theme. Every critical memory is kept, listed here or not. */
  private writePriority(now: number): void {
    const all = this.organism.hippocampus.all().filter((m) => isCritical(m.keys))
      .sort((a, b) => b.salience - a.salience || b.touched - a.touched);
    writeAtomic(path.join(this.home, 'priority_buffer.json'), JSON.stringify({
      at: new Date(now).toISOString(), total: all.length, overflow: Math.max(0, all.length - 10),
      items: all.slice(0, 10).map((m) => ({ id: m.id, themes: m.keys.slice(0, 6), salience: Number(m.salience.toFixed(2)) })),
    }, null, 2));
  }

  /** Dreams name themes and never quote, so a forgotten memory does not live on in them. */
  private writeDream({ at, summary, dream }: CycleReport): void {
    const day = localDay(at);
    const lines = [`## ${day}`, '', summary, ''];
    for (const b of dream!.bridges) lines.push(`- ${b.from} reached ${b.to} through ${b.through}`);
    fs.mkdirSync(path.join(this.home, 'dreams'), { recursive: true, mode: 0o700 });
    fs.appendFileSync(path.join(this.home, 'dreams', `${day}.md`), lines.join('\n') + '\n\n', { mode: 0o600 });
  }
}
