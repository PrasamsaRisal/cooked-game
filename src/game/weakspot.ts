import type { Bias, LogEntry, WeakSpotId } from './types';

export const BIAS_IDS: Bias[] = ['mom_avoider', 'urgent_bait', 'reel_addict', 'sir_avoider', 'deadline_ghoster'];
export const WEAK_SPOT_IDS: WeakSpotId[] = ['none', ...BIAS_IDS];
export const WEAK_SPOT_THRESHOLD = 2.0;

export interface WeakSpotResult {
  id: WeakSpotId;
  scores: Record<Bias, number>;
  mistakes: number;
}

/**
 * Reads the whole run log and guesses which habit is costing you the most.
 * Pure code. Deterministic. AI never decides this.
 */
export function computeWeakSpot(log: LogEntry[]): WeakSpotResult {
  const scores: Record<Bias, number> = {
    mom_avoider: 0,
    urgent_bait: 0,
    reel_addict: 0,
    sir_avoider: 0,
    deadline_ghoster: 0,
  };
  let mistakes = 0;

  for (const e of log) {
    if (e.correct !== false) continue;
    mistakes += 1;

    if (e.truth === 'matters' && e.sender_type === 'mom') {
      scores.mom_avoider += e.action === 'swiped' ? 1.6 : 1.3;
    }
    if (e.truth === 'matters' && (e.sender_type === 'sir' || e.sender_type === 'college')) {
      scores.sir_avoider += e.action === 'swiped' ? 1.4 : 1.2;
    }
    if (e.truth === 'noise' && e.style === 'urgent' && e.action === 'kept') {
      scores.urgent_bait += 1.2;
    }
    if (
      e.truth === 'noise' &&
      (e.sender_type === 'reels' || e.sender_type === 'youtube' || e.sender_type === 'discord') &&
      e.action === 'kept'
    ) {
      scores.reel_addict += 1.0;
    }
    if (e.truth === 'matters' && e.action === 'expired' && e.sender_type !== 'mom') {
      scores.deadline_ghoster += 0.9;
    }
  }

  let best: Bias | null = null;
  let bestScore = 0;
  for (const id of BIAS_IDS) {
    if (scores[id] > bestScore) {
      best = id;
      bestScore = scores[id];
    }
  }
  const id: WeakSpotId = best !== null && bestScore >= WEAK_SPOT_THRESHOLD ? best : 'none';
  return { id, scores, mistakes };
}

/** Wrong entries that match a given weak spot — used for the "weak spot found" UI. */
export function mistakesForWeakSpot(log: LogEntry[], id: WeakSpotId): LogEntry[] {
  if (id === 'none') return [];
  return log.filter((e) => {
    if (e.correct !== false) return false;
    switch (id) {
      case 'mom_avoider':
        return e.truth === 'matters' && e.sender_type === 'mom';
      case 'urgent_bait':
        return e.truth === 'noise' && e.style === 'urgent' && e.action === 'kept';
      case 'reel_addict':
        return e.truth === 'noise' && ['reels', 'youtube', 'discord'].includes(e.sender_type) && e.action === 'kept';
      case 'sir_avoider':
        return e.truth === 'matters' && (e.sender_type === 'sir' || e.sender_type === 'college');
      case 'deadline_ghoster':
        return e.truth === 'matters' && e.action === 'expired';
    }
  });
}
