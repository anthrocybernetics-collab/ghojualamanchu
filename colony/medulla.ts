/**
 * The colony pulse. Intelligence may fail; communication must persist.
 * So this publishes with no Queen, with no organism, and with an unreadable one.
 */
import { Akashic } from '../brain-structures/akashic';
import { acquire, release } from '../kernel/lock';
import { collect } from '../kernel/postmen';
import { Store } from '../kernel/state';
import { State } from '../kernel/types';
import { busDir, Load, Pheromone, publish, Regime } from './pheromone';
import { consult, QueenConfig, Summary } from './queen';

export interface PulseResult { pheromone: Pheromone; queen: string }

/** What the nine structures can say without any model. */
function observe(home: string, now: number): { summary: Summary; regime: Regime } {
  const store = new Store(home);
  const state: State | null = store.peek();
  const alerts: string[] = [];
  if (!state) alerts.push(store.exists() ? 'memory_unreadable' : 'no_organism');
  let waiting = 0;
  try { waiting = collect(home).length; } catch { alerts.push('inbox_unreadable'); }
  const trace = state?.thalamus.trace ?? [];
  if (trace.length >= 4 && trace.slice(-4).every((t) => t.threat >= 0.7)) alerts.push('territory_collapse');

  const load: Load = waiting >= 10 ? 'high' : waiting >= 3 ? 'medium' : 'low';
  const themes = state ? new Akashic(state).themes(now) : [];
  const hour = new Date(now).getHours();
  let regime: Regime = 'triage';
  if (alerts.includes('memory_unreadable') || alerts.includes('territory_collapse')) regime = 'alert';
  else if (state?.status === 'DORMANT' || hour === 2) regime = 'consolidate';
  else if (state?.thalamus.trace.at(-1)?.spoke && themes.length) regime = 'focus';
  return { summary: { waiting, load, themes, alerts }, regime };
}

/** Null when another pulse is already under way. */
export async function pulse(home: string, now: number, queen: QueenConfig | null): Promise<PulseResult | null> {
  if (!acquire(busDir(home))) return null;
  try {
    const { summary, regime } = observe(home, now);
    const signals = {
      load: summary.load, escalate_to: null as Pheromone['signals']['escalate_to'],
      focus: [...(summary.themes.slice(0, 3).join(', ') || 'local coordination')].slice(0, 120).join(''),
      alerts: summary.alerts,
    };
    if (!queen) return { pheromone: publish(home, now, regime, signals), queen: 'not in use' };

    const advice = await consult(home, now, queen, summary);
    const at = Math.max(now, Date.now()); // she may have taken a while
    if ('failure' in advice) {
      signals.alerts = [...signals.alerts, 'fallback_used', advice.failure];
      return { pheromone: publish(home, at, regime, signals), queen: advice.failure };
    }
    const { suggestion, ms } = advice;
    signals.focus = suggestion.focus;
    signals.escalate_to = suggestion.escalate_to;
    // An observed fault outranks her opinion.
    return { pheromone: publish(home, at, regime === 'alert' ? regime : suggestion.regime, signals), queen: `answered in ${(ms / 1000).toFixed(1)} s` };
  } finally {
    release(busDir(home));
  }
}
