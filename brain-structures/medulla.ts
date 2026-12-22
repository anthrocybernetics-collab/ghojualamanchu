/** Medulla: proof of life. Pulse, and gaps in the pulse. */
import { Sense, State } from '../kernel/types';

export const HEARTBEAT_HZ = 7.83;
export const PERIOD_MS = 1000 / HEARTBEAT_HZ;

export class Medulla {
  constructor(private s: State) {}

  /** `late` is how long past its due time this beat came. */
  beat(now: number, late: number): void {
    const m = this.s.medulla;
    m.beats++;
    m.lastPulse = now;
    // A second of silence means the machine slept or stalled. Ordinary jitter does not count.
    if (late > 1000) m.gaps++;
  }

  sense(): Sense {
    return this.s.status === 'ALIVE' ? { phase: 1, note: 'alive' } : { phase: 0, note: 'dormant' };
  }
}
