// Balance simulation: runs scripted players with human-ish reaction times and mistake
// rates through all 7 days, so the difficulty ramp, day length and title thresholds are
// tuned against something measurable instead of vibes.
import { describe, expect, it } from 'vitest';
import { buildFallbackDay } from '../src/game/fallback';
import { act, activePings, createRound, tick } from '../src/game/engine';
import { createRng, mulberry32 } from '../src/game/rng';
import { startCookedFor, startSanityFor, titleFor } from '../src/game/scoring';
import { buildBaseSlots } from '../src/game/slots';
import { computeWeakSpot } from '../src/game/weakspot';
import type { CopingMove, RoundState, WeakSpotId } from '../src/game/types';

interface Profile {
  name: string;
  reactionMs: number;
  jitterMs: number;
  /** probabilities of a WRONG call */
  keepUrgentNoise: number;
  keepReelNoise: number;
  keepOtherNoise: number;
  swipeMatters: number;
  swipeHiddenMom: number;
  swipeHiddenSir: number;
  ignoreMatters: number;
  copingOffset: number;
}

const PROFILES: Profile[] = [
  {
    name: 'focused',
    reactionMs: 520,
    jitterMs: 180,
    keepUrgentNoise: 0.14,
    keepReelNoise: 0.12,
    keepOtherNoise: 0.08,
    swipeMatters: 0.04,
    swipeHiddenMom: 0.14,
    swipeHiddenSir: 0.1,
    ignoreMatters: 0.03,
    copingOffset: 0,
  },
  {
    name: 'average',
    reactionMs: 780,
    jitterMs: 260,
    keepUrgentNoise: 0.34,
    keepReelNoise: 0.28,
    keepOtherNoise: 0.2,
    swipeMatters: 0.09,
    swipeHiddenMom: 0.27,
    swipeHiddenSir: 0.2,
    ignoreMatters: 0.07,
    copingOffset: 0,
  },
  {
    name: 'distracted',
    reactionMs: 980,
    jitterMs: 320,
    keepUrgentNoise: 0.52,
    keepReelNoise: 0.5,
    keepOtherNoise: 0.4,
    swipeMatters: 0.15,
    swipeHiddenMom: 0.42,
    swipeHiddenSir: 0.34,
    ignoreMatters: 0.12,
    copingOffset: 1,
  },
  {
    name: 'perfect',
    reactionMs: 380,
    jitterMs: 80,
    keepUrgentNoise: 0,
    keepReelNoise: 0,
    keepOtherNoise: 0,
    swipeMatters: 0,
    swipeHiddenMom: 0,
    swipeHiddenSir: 0,
    ignoreMatters: 0,
    copingOffset: 0,
  },
];

const COPING_CYCLE: CopingMove[] = ['night_plan', 'phone_away', 'study_partner'];

type PlannedAction = 'swipe' | 'keep' | 'ignore';
interface Decision {
  at: number;
  action: PlannedAction;
}

function decideAction(state: RoundState, pingId: string, profile: Profile, rng: ReturnType<typeof createRng>): PlannedAction {
  const p = state.pings.find((x) => x.id === pingId)!;
  const roll = rng.next();
  if (p.truth === 'noise') {
    let keepProb: number;
    if (p.category === 'trap' && p.style === 'urgent') keepProb = profile.keepUrgentNoise;
    else if (['reels', 'youtube', 'discord'].includes(p.sender_type)) keepProb = profile.keepReelNoise;
    else keepProb = profile.keepOtherNoise;
    return roll < keepProb ? 'keep' : 'swipe';
  }
  // matters
  if (p.category === 'trap') {
    return roll < (p.sender_type === 'mom' ? profile.swipeHiddenMom : profile.swipeHiddenSir) ? 'swipe' : 'keep';
  }
  if (roll < profile.swipeMatters) return 'swipe';
  if (roll < profile.swipeMatters + profile.ignoreMatters) return 'ignore';
  return 'keep';
}

export interface RunOutcome {
  seed: number;
  won: boolean;
  dayReached: number;
  score: number;
  endCooked: number;
  endSanity: number;
  weakSpot: WeakSpotId;
  totalMs: number;
  dayMs: number[];
  dayStatuses: string[];
  dayCooked: number[];
  keptNoise: number;
  swipedNoise: number;
  missedMatters: number;
  keptMatters: number;
}

export function simulateRun(seed: number, profile: Profile): RunOutcome {
  const rng = createRng((seed ^ 0x51f15eed) >>> 0);
  let day = 1;
  let score = 0;
  let sanity = 100;
  let lastEndCooked: number | null = null;
  let weakSpot: WeakSpotId = 'none';
  let maxCombo = 0;
  const log: import('../src/game/types').LogEntry[] = [];
  const dayMs: number[] = [];
  const dayStatuses: string[] = [];
  const dayCooked: number[] = [];
  let totalMs = 0;
  let won = false;

  while (day <= 7) {
    const coping = COPING_CYCLE[(day - 1 + profile.copingOffset) % COPING_CYCLE.length];
    const baseSlots = buildBaseSlots(day, seed, weakSpot);
    const plan = buildFallbackDay(baseSlots, { day, weakSpot, seed });
    const startSanity = day === 1 ? 100 : startSanityFor(sanity);
    const startCooked = startCookedFor(day === 1 ? null : lastEndCooked, coping);
    const state = createRound({
      day,
      seed,
      coping,
      weakSpot,
      baseSlots,
      notifications: plan.notifications,
      startSanity,
      startCooked,
    });

    const decisions = new Map<string, Decision>();
    let guard = 0;
    while (state.status === 'running' && guard < 5000) {
      guard += 1;
      tick(state, 50);
      for (const p of activePings(state)) {
        if (decisions.has(p.id)) continue;
        const action = decideAction(state, p.id, profile, rng);
        const at = state.elapsed + profile.reactionMs + rng.next() * profile.jitterMs;
        decisions.set(p.id, { at, action });
      }
      const ready = activePings(state)
        .filter((p) => {
          const d = decisions.get(p.id);
          return !!d && d.action !== 'ignore' && d.at <= state.elapsed;
        })
        .sort((a, b) => (decisions.get(a.id)!.at ?? 0) - (decisions.get(b.id)!.at ?? 0));
      if (ready.length > 0) act(state, ready[0].id, decisions.get(ready[0].id)!.action as 'swipe' | 'keep');
    }

    dayMs.push(Math.round(state.elapsed));
    dayCooked.push(Math.round(state.cooked));
    totalMs += state.elapsed;
    dayStatuses.push(state.status);
    log.push(...state.log);
    score += state.score;
    sanity = state.sanity;
    lastEndCooked = state.cooked;
    maxCombo = Math.max(maxCombo, state.maxCombo);
    weakSpot = computeWeakSpot(log).id;

    if (state.status !== 'survived') {
      return {
        seed,
        won: false,
        dayReached: day,
        score: Math.round(score),
        endCooked: state.cooked,
        endSanity: state.sanity,
        weakSpot,
        totalMs,
        dayMs,
        dayStatuses,
        dayCooked,
        keptNoise: log.filter((e) => e.correct === false && e.truth === 'noise').length,
        swipedNoise: log.filter((e) => e.correct === true && e.truth === 'noise').length,
        missedMatters: log.filter((e) => e.correct === false && e.truth === 'matters').length,
        keptMatters: log.filter((e) => e.correct === true && e.truth === 'matters').length,
      };
    }
    if (day === 7) {
      won = true;
      break;
    }
    day += 1;
  }

  return {
    seed,
    won,
    dayReached: 7,
    score: Math.round(score),
    endCooked: lastEndCooked ?? 0,
    endSanity: sanity,
    weakSpot,
    totalMs,
    dayMs,
    dayStatuses,
    dayCooked,
    keptNoise: log.filter((e) => e.correct === false && e.truth === 'noise').length,
    swipedNoise: log.filter((e) => e.correct === true && e.truth === 'noise').length,
    missedMatters: log.filter((e) => e.correct === false && e.truth === 'matters').length,
    keptMatters: log.filter((e) => e.correct === true && e.truth === 'matters').length,
  };
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}
function pct(x: number, n: number): string {
  return `${((x / n) * 100).toFixed(0)}%`;
}

const N = 240;
const seeds = Array.from({ length: N }, (_, i) => Math.floor(mulberry32(0xc0c0ed + i)() * 0xffffffff));

describe('balance simulation', () => {
  const outcomes: Record<string, RunOutcome[]> = {};
  for (const profile of PROFILES) outcomes[profile.name] = seeds.map((s) => simulateRun(s, profile));

  it('prints the balance table', () => {
    console.log('\n=== COOKED balance simulation ===');
    for (const profile of PROFILES) {
      const runs = outcomes[profile.name];
      const wins = runs.filter((r) => r.won);
      const titles: Record<string, number> = {};
      for (const r of runs) {
        const t = titleFor(r.score, r.won).label;
        titles[t] = (titles[t] ?? 0) + 1;
      }
      const failDays = runs.filter((r) => !r.won).map((r) => r.dayReached);
      const dayAvg = Array.from({ length: 7 }, (_, d) => {
        const vals = runs.filter((r) => r.dayMs[d] !== undefined).map((r) => r.dayMs[d]);
        return `${(mean(vals) / 1000).toFixed(1)}s(n=${vals.length})`;
      });
      const winScores = wins.map((r) => r.score).sort((a, b) => a - b);
      const winTime = mean(wins.map((r) => r.totalMs)) / 1000;
      console.log(
        `${profile.name.padEnd(10)} win ${pct(wins.length, N)} | win score avg ${Math.round(mean(winScores))} p10 ${winScores[Math.floor(winScores.length * 0.1)] ?? '-'} p50 ${winScores[Math.floor(winScores.length * 0.5)] ?? '-'} p90 ${winScores[Math.floor(winScores.length * 0.9)] ?? '-'} | fail day avg ${mean(failDays).toFixed(1)} | round time (wins) ${winTime.toFixed(0)}s | titles ${JSON.stringify(titles)}`,
      );
      console.log(`           day ms: ${dayAvg.join(' ')}`);
      const r0 = runs[0];
      console.log(
        `           sample seed ${r0.seed}: keptNoise ${r0.keptNoise} swipedNoise ${r0.swipedNoise} missedMatters ${r0.missedMatters} keptMatters ${r0.keptMatters} | end cooked by day ${JSON.stringify(r0.dayCooked)} | status ${r0.dayStatuses.join(',')}`,
      );
      const lastDays = runs.filter((r) => !r.won).map((r) => r.dayReached);
      console.log(
        `           loss days: ${JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, lastDays.filter((x) => x === d).length])))}`,
      );
    }
  });

  it('perfect play wins every run and earns Remote-Ready', () => {
    const perfect = outcomes.perfect;
    expect(perfect.every((r) => r.won)).toBe(true);
    expect(perfect.every((r) => titleFor(r.score, true).label === 'Remote-Ready')).toBe(true);
    const avg = mean(perfect.map((r) => r.score));
    console.log(`perfect avg score: ${Math.round(avg)}, min ${Math.min(...perfect.map((r) => r.score))}, max ${Math.max(...perfect.map((r) => r.score))}`);
  });

  it('distracted play gets cooked more often than not', () => {
    const runs = outcomes.distracted;
    const losses = runs.filter((r) => !r.won).length;
    expect(losses / runs.length).toBeGreaterThan(0.6);
  });

  it('there is a real spread of outcomes for the average player', () => {
    const runs = outcomes.average;
    const winRate = runs.filter((r) => r.won).length / runs.length;
    console.log(`average win rate: ${pct(runs.filter((r) => r.won).length, runs.length)}`);
    expect(winRate).toBeGreaterThan(0.4);
    expect(winRate).toBeLessThan(0.95);
    // losing runs happen late in the week, not on day 1
    const earlyLosses = runs.filter((r) => !r.won && r.dayReached <= 2).length;
    expect(earlyLosses / runs.length).toBeLessThan(0.1);
  });

  it('focused players almost always survive, but Remote-Ready is not automatic', () => {
    const runs = outcomes.focused;
    const winRate = runs.filter((r) => r.won).length / runs.length;
    expect(winRate).toBeGreaterThan(0.9);
    const titles = new Set(runs.filter((r) => r.won).map((r) => titleFor(r.score, true).label));
    expect(titles.has('Remote-Ready')).toBe(true);
  });

  it('each day lasts roughly 12–28 seconds and a run is about 2.5 minutes', () => {
    for (const profileName of ['focused', 'average', 'distracted']) {
      const runs = outcomes[profileName];
      for (let d = 0; d < 7; d++) {
        const vals = runs.filter((r) => r.dayMs[d] !== undefined).map((r) => r.dayMs[d]);
        if (vals.length < 8) continue;
        const avg = mean(vals);
        expect(avg, `${profileName} day ${d + 1}`).toBeGreaterThan(11000);
        expect(avg, `${profileName} day ${d + 1}`).toBeLessThan(28000);
      }
    }
    const winTotals = outcomes.average.filter((r) => r.won).map((r) => r.totalMs);
    expect(mean(winTotals) / 1000).toBeGreaterThan(100);
    expect(mean(winTotals) / 1000).toBeLessThan(170);
    console.log(`average winning run active time: ${(mean(winTotals) / 1000).toFixed(0)}s (+ debrief screens)`);
  });

  it('is deterministic for a given seed + profile', () => {
    const a = simulateRun(seeds[0], PROFILES[1]);
    const b = simulateRun(seeds[0], PROFILES[1]);
    expect(a).toEqual(b);
  });
});
