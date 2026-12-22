import { describe, expect, it } from 'vitest';
import { computeWeakSpot, mistakesForWeakSpot, WEAK_SPOT_THRESHOLD } from '../src/game/weakspot';
import { logEntry } from './helpers';

describe('computeWeakSpot', () => {
  it('returns none with no mistakes', () => {
    const r = computeWeakSpot([]);
    expect(r.id).toBe('none');
    expect(r.mistakes).toBe(0);
  });

  it('returns none below the threshold', () => {
    const r = computeWeakSpot([logEntry({ truth: 'matters', sender_type: 'mom', category: 'matters', style: 'sms', action: 'swiped', correct: false })]);
    expect(r.scores.mom_avoider).toBeCloseTo(1.6);
    expect(r.scores.mom_avoider).toBeLessThan(WEAK_SPOT_THRESHOLD);
    expect(r.id).toBe('none');
  });

  it('identifies mom_avoider when Mom is swiped or missed twice', () => {
    const r = computeWeakSpot([
      logEntry({ truth: 'matters', sender_type: 'mom', category: 'trap', style: 'discord', action: 'swiped', correct: false }),
      logEntry({ truth: 'matters', sender_type: 'mom', category: 'matters', style: 'sms', action: 'expired', correct: false }),
    ]);
    expect(r.scores.mom_avoider).toBeCloseTo(1.6 + 1.3);
    expect(r.id).toBe('mom_avoider');
    expect(r.mistakes).toBe(2);
  });

  it('identifies urgent_bait when fake urgent noise is kept twice', () => {
    const r = computeWeakSpot([
      logEntry({ category: 'trap', truth: 'noise', sender_type: 'spam', style: 'urgent', action: 'kept', correct: false }),
      logEntry({ category: 'trap', truth: 'noise', sender_type: 'spam', style: 'urgent', action: 'kept', correct: false }),
    ]);
    expect(r.id).toBe('urgent_bait');
  });

  it('identifies reel_addict when reels/youtube/discord noise is kept twice', () => {
    const r = computeWeakSpot([
      logEntry({ truth: 'noise', sender_type: 'reels', style: 'reels', action: 'kept', correct: false }),
      logEntry({ truth: 'noise', sender_type: 'discord', style: 'discord', action: 'kept', correct: false }),
    ]);
    expect(r.id).toBe('reel_addict');
    expect(r.scores.reel_addict).toBeCloseTo(2);
  });

  it('identifies sir_avoider when Sir or college matters are missed twice', () => {
    const r = computeWeakSpot([
      logEntry({ truth: 'matters', category: 'matters', sender_type: 'sir', style: 'email', action: 'swiped', correct: false }),
      logEntry({ truth: 'matters', category: 'trap', sender_type: 'college', style: 'portal', action: 'expired', correct: false }),
    ]);
    expect(r.id).toBe('sir_avoider');
  });

  it('identifies deadline_ghoster when non-Mom matters quietly expire (expired Sir/college pings count here too)', () => {
    const r = computeWeakSpot([
      logEntry({ truth: 'matters', category: 'matters', sender_type: 'teammate', style: 'chat', action: 'expired', correct: false }),
      logEntry({ truth: 'matters', category: 'matters', sender_type: 'sir', style: 'email', action: 'expired', correct: false }),
      logEntry({ truth: 'matters', category: 'matters', sender_type: 'college', style: 'portal', action: 'expired', correct: false }),
    ]);
    // sir_avoider = 1.2 + 1.2 = 2.4 vs deadline_ghoster = 3 × 0.9 = 2.7
    expect(r.scores.sir_avoider).toBeCloseTo(2.4);
    expect(r.scores.deadline_ghoster).toBeCloseTo(2.7);
    expect(r.id).toBe('deadline_ghoster');
    const r2 = computeWeakSpot([
      logEntry({ truth: 'matters', category: 'matters', sender_type: 'teammate', style: 'chat', action: 'expired', correct: false }),
      logEntry({ truth: 'matters', category: 'matters', sender_type: 'teammate', style: 'chat', action: 'expired', correct: false }),
      logEntry({ truth: 'matters', category: 'matters', sender_type: 'teammate', style: 'chat', action: 'expired', correct: false }),
    ]);
    expect(r2.id).toBe('deadline_ghoster');
  });

  it('swiping Sir matters points to sir_avoider when nothing quietly expires', () => {
    const r = computeWeakSpot([
      logEntry({ truth: 'matters', category: 'matters', sender_type: 'sir', style: 'email', action: 'swiped', correct: false }),
      logEntry({ truth: 'matters', category: 'matters', sender_type: 'college', style: 'portal', action: 'swiped', correct: false }),
    ]);
    expect(r.id).toBe('sir_avoider');
  });

  it('correct calls never influence the weak spot', () => {
    const log = Array.from({ length: 20 }, (_, i) =>
      logEntry({ id: `g${i}`, truth: 'noise', sender_type: 'reels', style: 'reels', action: 'swiped', correct: true }),
    );
    expect(computeWeakSpot(log).id).toBe('none');
    expect(computeWeakSpot(log).mistakes).toBe(0);
  });

  it('picks the highest score when several habits tie', () => {
    const r = computeWeakSpot([
      logEntry({ truth: 'matters', sender_type: 'mom', style: 'sms', category: 'matters', action: 'swiped', correct: false }), // 1.6
      logEntry({ truth: 'matters', sender_type: 'mom', style: 'sms', category: 'matters', action: 'swiped', correct: false }), // 3.2
      logEntry({ truth: 'noise', sender_type: 'spam', style: 'urgent', category: 'trap', action: 'kept', correct: false }), // 1.2
      logEntry({ truth: 'noise', sender_type: 'spam', style: 'urgent', category: 'trap', action: 'kept', correct: false }), // 2.4
    ]);
    expect(r.id).toBe('mom_avoider');
  });
});

describe('mistakesForWeakSpot', () => {
  it('filters mistakes to those matching the given weak spot', () => {
    const log = [
      logEntry({ id: 'a', truth: 'matters', sender_type: 'mom', style: 'sms', category: 'matters', action: 'swiped', correct: false }),
      logEntry({ id: 'b', truth: 'noise', sender_type: 'spam', style: 'urgent', category: 'trap', action: 'kept', correct: false }),
      logEntry({ id: 'c', truth: 'noise', sender_type: 'reels', style: 'reels', category: 'noise', action: 'swiped', correct: true }),
    ];
    expect(mistakesForWeakSpot(log, 'mom_avoider').map((e) => e.id)).toEqual(['a']);
    expect(mistakesForWeakSpot(log, 'urgent_bait').map((e) => e.id)).toEqual(['b']);
    expect(mistakesForWeakSpot(log, 'none')).toEqual([]);
  });
});
