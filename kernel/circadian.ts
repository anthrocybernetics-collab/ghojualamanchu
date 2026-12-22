/** The daily rhythm, in local time. A cycle missed while the machine was off runs once when it is back. */
import { CycleName, State } from './types';

export const HOURS: Record<CycleName, number> = { dream: 2, pulse: 6, presence: 7, absence: 20 };

export function due(s: State, now: number): CycleName[] {
  const latest = (hour: number): number => {
    const d = new Date(now);
    d.setHours(hour, 0, 0, 0);
    if (d.getTime() > now) d.setDate(d.getDate() - 1);
    return d.getTime();
  };
  return (Object.keys(HOURS) as CycleName[])
    .filter((c) => s.cycles[c] < latest(HOURS[c]))
    .sort((a, b) => latest(HOURS[a]) - latest(HOURS[b]));
}
