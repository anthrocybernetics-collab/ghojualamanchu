/** Stay awake: beat at 7.83 Hz, read letters, keep the daily rhythm. */
import { PERIOD_MS } from '../brain-structures/medulla';
import { Body } from './body';
import { CycleReport } from './organism';
import { Reading } from './types';

export interface LiveHooks { onReading: (r: Reading) => void; onCycle: (r: CycleReport) => void; onError: (e: Error) => void }

/** Returns a function that stops the organism and saves it. */
export function live(body: Body, hooks: LiveHooks): () => void {
  const medulla = body.organism.medulla;
  body.organism.state.medulla.boots++;
  let next = performance.now() + PERIOD_MS;
  let timer: NodeJS.Timeout;

  const beat = (): void => {
    const clock = performance.now();
    medulla.beat(Date.now(), clock - next);
    // Aim at the original schedule so timer error does not add up; after a stall, start afresh.
    next = clock - next > 1000 ? clock + PERIOD_MS : next + PERIOD_MS;
    timer = setTimeout(beat, Math.max(0, next - performance.now()));
  };
  timer = setTimeout(beat, PERIOD_MS);

  const every = (ms: number, work: () => void): NodeJS.Timeout => setInterval(() => {
    try { work(); } catch (e) { hooks.onError(e as Error); }
  }, ms);
  const timers = [
    every(1000, () => body.readLetters(Date.now(), hooks.onReading)),
    every(60_000, () => body.runDue(Date.now()).forEach(hooks.onCycle)),
    // Letters and cycles save themselves. This only keeps the beat count, so it is rare: SD cards wear out.
    every(10 * 60_000, () => body.save()),
  ];
  try { body.runDue(Date.now()).forEach(hooks.onCycle); } catch (e) { hooks.onError(e as Error); }

  return () => {
    clearTimeout(timer);
    timers.forEach(clearInterval);
    body.save();
  };
}
