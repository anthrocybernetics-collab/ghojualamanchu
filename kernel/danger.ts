/** The four danger modes. v4 listed them; here each one is detected and has a consequence. */
import { LINKS_MAX } from '../brain-structures/cortex';
import { LONGTERM_MAX } from '../brain-structures/hippocampus';
import { Danger, State, Trace } from './types';

/** `now` is the reading in progress: whether its gate opened, and what it sensed. */
export function detect(s: State, now: Trace, links: number): Danger[] {
  const out: Danger[] = [];
  const trace = [...s.thalamus.trace, now];
  const last = (n: number): Trace[] => trace.slice(-n);

  if (trace.length >= 3 && last(3).every((t) => t.echo)) {
    out.push({ name: 'symbolic_drift', level: 'HIGH', action: 'hearing itself: stays silent and does not store this' });
  }
  if (trace.length >= 5 && last(5).every((t) => t.spoke)) {
    out.push({ name: 'resonance_cascade', level: 'MEDIUM', action: 'spoke too many times in a row: rests for one input' });
  }
  if (s.hippocampus.longterm.length > LONGTERM_MAX || links > LINKS_MAX) {
    out.push({ name: 'state_explosion', level: 'MEDIUM', action: 'over capacity: Lethe drops the weakest at 20:00' });
  }
  if (trace.length >= 4 && last(4).every((t) => t.threat >= 0.7)) {
    out.push({ name: 'territory_collapse', level: 'LOW', action: 'under pressure: stays silent and does not store this' });
  }
  return out;
}
