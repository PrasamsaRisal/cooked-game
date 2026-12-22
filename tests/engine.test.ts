import { describe, expect, it } from 'vitest';
import { dayConfig, RULES } from '../src/game/config';
import { act, activePings, createRound, tick } from '../src/game/engine';
import { comboMult } from '../src/game/scoring';
import type { CopingMove, RoundState, Slot, Truth } from '../src/game/types';

function noiseSlot(id: string): Slot {
  return { id, category: 'noise', truth: 'noise', sender_type: 'reels', style: 'reels', bias: null };
}
function matterSlot(id: string): Slot {
  return { id, category: 'matters', truth: 'matters', sender_type: 'mom', style: 'sms', bias: null };
}
function trapNoiseSlot(id: string): Slot {
  return { id, category: 'trap', truth: 'noise', sender_type: 'spam', style: 'urgent', bias: 'urgent_bait' };
}
function hiddenMatterSlot(id: string): Slot {
  return { id, category: 'trap', truth: 'matters', sender_type: 'mom', style: 'discord', bias: 'mom_avoider' };
}

/**
 * Fully controlled round: hand-picked slots, no random pool, no night-plan multiplier.
 * (Spawn schedule is still the day-1 night_plan schedule, which is fine for 1–2 slot tests.)
 */
function customRound(slots: Slot[], opts: { day?: number; coping?: CopingMove; startSanity?: number; startCooked?: number } = {}): RoundState {
  const day = opts.day ?? 1;
  const coping = opts.coping ?? 'night_plan';
  const state = createRound({
    day,
    seed: 123,
    coping,
    weakSpot: 'none',
    baseSlots: slots,
    notifications: slots.map((s) => ({ id: s.id, sender: 'S', text: 't', why: 'w' })),
    startSanity: opts.startSanity ?? 90,
    startCooked: opts.startCooked ?? 0,
  });
  // Neutralise the night-plan ×1.3 scoring window for plain scoring tests without
  // changing which slots exist (phone_away/study_partner would drop pings).
  if (opts.coping === undefined) state.coping = 'phone_away';
  return state;
}

function spawnFirst(state: RoundState): string {
  const first = state.pings[0].scheduledAt;
  const events = tick(state, first);
  const spawn = events.find((e) => e.type === 'spawn');
  if (!spawn || spawn.type !== 'spawn') throw new Error('expected a spawn');
  return spawn.id;
}

describe('comboMult', () => {
  it('grows by 0.25 every 4 combo and caps at 3x', () => {
    expect(comboMult(0)).toBe(1);
    expect(comboMult(3)).toBe(1);
    expect(comboMult(4)).toBe(1.25);
    expect(comboMult(7)).toBe(1.25);
    expect(comboMult(8)).toBe(1.5);
    expect(comboMult(16)).toBe(2);
    expect(comboMult(32)).toBe(3);
    expect(comboMult(400)).toBe(3);
  });
});

describe('round creation', () => {
  it('creates pings from slots + text and starts running', () => {
    const st = customRound([noiseSlot('a'), matterSlot('b')]);
    expect(st.status).toBe('running');
    expect(st.pings).toHaveLength(2);
    expect(st.pings[0].sender).toBe('S');
    expect(st.pings[0].status).toBe('pending');
    expect(st.elapsed).toBe(0);
    expect(st.maxVisible).toBe(dayConfig(1).maxVisible);
  });

  it('throws if notification text is missing for a slot', () => {
    expect(() =>
      createRound({
        day: 1,
        seed: 1,
        coping: 'night_plan',
        weakSpot: 'none',
        baseSlots: [noiseSlot('a')],
        notifications: [],
        startSanity: 100,
        startCooked: 0,
      }),
    ).toThrow(/Missing notification/);
  });

  it('schedules the first ping at RULES.firstSpawnMs', () => {
    const st = customRound([noiseSlot('a')]);
    expect(st.pings[0].scheduledAt).toBe(RULES.firstSpawnMs);
    expect(tick(st, RULES.firstSpawnMs - 1)).toEqual([]);
    expect(activePings(st)).toHaveLength(0);
    const events = tick(st, 1);
    expect(events).toEqual([{ type: 'spawn', id: 'a' }]);
    expect(activePings(st)).toHaveLength(1);
  });
});

describe('scoring rules', () => {
  it('swiping noise: +10 score, -2 cooked (floored at 0), combo +1', () => {
    const st = customRound([noiseSlot('n1')], { startCooked: 0 });
    const id = spawnFirst(st);
    const events = act(st, id, 'swipe');
    const ev = events.find((e) => e.type === 'resolved');
    expect(ev).toMatchObject({ action: 'swiped', correct: true, points: 10, combo: 1 });
    // last ping cleared → survival bonus 100 + 5×1
    expect(st.status).toBe('survived');
    expect(st.score).toBe(10 + 105);
    expect(st.cooked).toBe(0);
    expect(st.combo).toBe(1);
    expect(st.log[0].correct).toBe(true);
  });

  it('keeping noise: cooked +12, combo reset, no points', () => {
    const st = customRound([noiseSlot('n1'), noiseSlot('n2')]);
    const first = spawnFirst(st);
    act(st, first, 'swipe'); // combo 1
    expect(st.combo).toBe(1);
    const rest = tick(st, 5000);
    expect(rest.some((e) => e.type === 'spawn')).toBe(true);
    const activeId = activePings(st)[0].id;
    act(st, activeId, 'keep');
    expect(st.cooked).toBe(RULES.noiseKeptCooked);
    expect(st.combo).toBe(0);
    expect(st.log.at(-1)).toMatchObject({ correct: false, action: 'kept', cookedDelta: 12, points: 0 });
  });

  it('hidden trap-matters blurs the chrome but truth stays matters', () => {
    const st = customRound([hiddenMatterSlot('t1'), trapNoiseSlot('t2')]);
    const id = spawnFirst(st);
    expect(st.pings[0].truth).toBe('matters');
    act(st, id, 'swipe');
    expect(st.log[0]).toMatchObject({ category: 'trap', truth: 'matters', action: 'swiped', correct: false });
    expect(st.cooked).toBe(10);
    expect(st.sanity).toBe(90 - 14);
  });

  it('keeping matters: +30 score, sanity +4, combo +1', () => {
    const st = customRound([matterSlot('m1')], { startSanity: 80 });
    const id = spawnFirst(st);
    const ev = act(st, id, 'keep').find((e) => e.type === 'resolved');
    expect(ev).toMatchObject({ action: 'kept', correct: true, points: 30, combo: 1, sanityDelta: 4 });
    expect(st.score).toBe(30 + 105); // includes survival bonus
    expect(st.sanity).toBe(84);
    expect(st.cooked).toBe(0);
  });

  it('swiping matters: sanity -14, cooked +10, combo reset', () => {
    const st = customRound([matterSlot('m1')], { startSanity: 80 });
    const id = spawnFirst(st);
    const ev = act(st, id, 'swipe').find((e) => e.type === 'resolved');
    expect(ev).toMatchObject({ correct: false, points: 0, cookedDelta: 10, sanityDelta: -14, combo: 0 });
    expect(st.sanity).toBe(66);
    expect(st.cooked).toBe(10);
  });

  it('expiring a real ping: sanity -9, cooked +7, combo reset, correct=false', () => {
    const st = customRound([matterSlot('m1')], { startSanity: 80 });
    // 600ms spawn + 5200ms ttl (slot ttl was computed with the default coping)
    tick(st, 600);
    const ttl = st.pings[0].ttl;
    const events = tick(st, ttl);
    const ev = events.find((e) => e.type === 'resolved');
    expect(ev).toMatchObject({ action: 'expired', correct: false, cookedDelta: 7, sanityDelta: -9, combo: 0 });
    expect(st.sanity).toBe(71);
    expect(st.cooked).toBe(7);
    expect(st.log[0]).toMatchObject({ action: 'expired', correct: false });
  });

  it('expiring noise is neutral: no score, no cooked, no sanity, no combo reset', () => {
    const st = customRound([noiseSlot('n1'), noiseSlot('n2')]);
    const first = spawnFirst(st);
    act(st, first, 'swipe');
    tick(st, 3500); // second ping spawns at 600 + 1350×2.2 = 3570
    const active = activePings(st);
    expect(active.length).toBeGreaterThan(0);
    const ttl = active[0].ttl;
    const events = tick(st, ttl + 1);
    const ev = events.find((e) => e.type === 'resolved' && e.action === 'expired');
    expect(ev).toMatchObject({ correct: null, points: 0, cookedDelta: 0, sanityDelta: 0 });
    expect(st.combo).toBe(1);
    expect(st.cooked).toBe(0);
  });

  it('combo multiplier applies every 4 correct calls: 10, 10, 10, 13', () => {
    const slots = [noiseSlot('n1'), noiseSlot('n2'), noiseSlot('n3'), noiseSlot('n4')];
    const st = customRound(slots);
    const points: number[] = [];
    for (const slot of slots) {
      // bring this ping to active by ticking up to its scheduled time
      let guard = 0;
      while (!activePings(st).some((p) => p.id === slot.id) && guard < 100) {
        tick(st, 100);
        guard += 1;
      }
      const ev = act(st, slot.id, 'swipe').find((e) => e.type === 'resolved');
      if (ev && ev.type === 'resolved') points.push(ev.points);
    }
    expect(points).toEqual([10, 10, 10, 13]);
    expect(st.combo).toBe(4);
    expect(st.maxCombo).toBe(4);
  });

  it('night_plan multiplies score by 1.3 only during the first 8 seconds', () => {
    const st = customRound([noiseSlot('n1'), matterSlot('m2'), noiseSlot('n3')], { coping: 'night_plan', startSanity: 90 });
    const id = spawnFirst(st);
    const early = act(st, id, 'swipe').find((e) => e.type === 'resolved');
    expect(early).toMatchObject({ points: 13, mult: 1.3 });

    // find the matter ping and keep it before 8s
    let guard = 0;
    while (st.elapsed < 8000 && !activePings(st).some((p) => p.truth === 'matters') && guard < 200) {
      tick(st, 100);
      guard += 1;
    }
    const matter = activePings(st).find((p) => p.truth === 'matters');
    expect(matter, 'matter ping should spawn within 8s').toBeTruthy();
    const keep = act(st, matter!.id, 'keep').find((e) => e.type === 'resolved');
    expect(keep).toMatchObject({ points: 39 });

    // after 8s the bonus is gone (tick past 8s while n3 is still inside its 5.2s fuse)
    const last = st.pings.find((p) => p.id === 'n3')!;
    let guard2 = 0;
    while (st.elapsed <= 8000 && guard2 < 400) {
      tick(st, 100);
      guard2 += 1;
    }
    expect(st.elapsed).toBeGreaterThan(8000);
    expect(last.status).toBe('active');
    const before = st.score;
    const late = act(st, 'n3', 'swipe').find((e) => e.type === 'resolved');
    expect(late).toMatchObject({ points: 10 });
    expect(late && late.type === 'resolved' ? late.mult : 0).toBeLessThan(1.3);
    // round ends now: +10 for the swipe, + survival bonus 100 + 5×3 combo
    expect(st.score).toBe(before + 10 + 115);
  });
});

describe('round end conditions', () => {
  it('surviving all pings adds 100 + 5 × maxCombo bonus', () => {
    const st = customRound([noiseSlot('n1'), noiseSlot('n2')]);
    tick(st, 600);
    act(st, 'n1', 'swipe');
    let guard = 0;
    while (!activePings(st).some((p) => p.id === 'n2') && guard < 100) {
      tick(st, 100);
      guard += 1;
    }
    const events = act(st, 'n2', 'swipe');
    const end = events.find((e) => e.type === 'end');
    expect(end).toEqual({ type: 'end', status: 'survived', bonus: 100 + 5 * 2 });
    expect(st.status).toBe('survived');
    expect(st.score).toBe(10 + 10 + 110);
    // no more actions after end
    expect(act(st, 'n2', 'keep')).toEqual([]);
  });

  it('hitting 100 cooked ends the run as cooked with no survival bonus', () => {
    const st = customRound([noiseSlot('n1'), noiseSlot('n2')], { startCooked: 90 });
    tick(st, 600);
    const events = act(st, 'n1', 'keep');
    expect(events.find((e) => e.type === 'end')).toEqual({ type: 'end', status: 'cooked', bonus: 0 });
    expect(st.cooked).toBe(100);
    expect(st.status).toBe('cooked');
    expect(st.score).toBe(0);
  });

  it('hitting 0 sanity ends the run as sanity', () => {
    const st = customRound([matterSlot('m1')], { startSanity: 10 });
    tick(st, 600);
    const events = act(st, 'm1', 'swipe');
    expect(events.find((e) => e.type === 'end')).toEqual({ type: 'end', status: 'sanity', bonus: 0 });
    expect(st.sanity).toBe(0);
    expect(st.status).toBe('sanity');
  });

  it('fires the 70% alarm exactly once', () => {
    const st = customRound([noiseSlot('n1'), noiseSlot('n2'), noiseSlot('n3')], { startCooked: 60 });
    tick(st, 600);
    act(st, 'n1', 'keep'); // 72 → alarm
    expect(st.alarmFired).toBe(true);
    let guard = 0;
    while (!activePings(st).some((p) => p.id === 'n2') && guard < 100) {
      tick(st, 100);
      guard += 1;
    }
    act(st, 'n2', 'keep'); // 84, no second alarm
    expect(st.log.filter((e) => e.action === 'kept')).toHaveLength(2);
    const eventsAfter = tick(st, 100);
    expect(eventsAfter.some((e) => e.type === 'alarm')).toBe(false);
  });

  it('starts with alarmFired if startCooked is already ≥ 70', () => {
    const st = customRound([noiseSlot('n1')], { startCooked: 72 });
    expect(st.alarmFired).toBe(true);
  });
});

describe('shade overflow', () => {
  it('when the shade is full the oldest notification expires unanswered', () => {
    const slots = Array.from({ length: 8 }, (_, i) => noiseSlot(`n${i + 1}`));
    const st = customRound(slots, { day: 7 }); // keeps all 8 slots; scoring coping is neutralised
    // Force all 8 spawns into a tight window so the shade overflows.
    st.pings.forEach((p, i) => {
      p.scheduledAt = 100 * (i + 1);
    });
    const events = tick(st, 800);
    const expired = events.filter((e) => e.type === 'resolved' && e.action === 'expired');
    expect(expired.length).toBeGreaterThanOrEqual(8 - st.maxVisible);
    expect(activePings(st).length).toBeLessThanOrEqual(st.maxVisible);
    const resolvedIds = expired.map((e) => (e.type === 'resolved' ? e.id : ''));
    expect(resolvedIds).toContain('n1');
  });
});

describe('determinism', () => {
  it('same round + same inputs → identical state and log', () => {
    const run = (): RoundState => {
      const st = customRound([noiseSlot('n1'), matterSlot('m2'), noiseSlot('n3')], { startSanity: 80 });
      tick(st, 600);
      act(st, 'n1', 'swipe');
      tick(st, 3000);
      const active = activePings(st)[0];
      if (active) act(st, active.id, active.truth === 'noise' ? 'swipe' : 'keep');
      tick(st, 4000);
      return st;
    };
    const a = run();
    const b = run();
    expect(JSON.parse(JSON.stringify(a))).toEqual(JSON.parse(JSON.stringify(b)));
  });
});

describe('truth table sanity', () => {
  const cases: Array<[Truth, 'swipe' | 'keep', boolean, number, number, number]> = [
    // truth, action, correct, points, cookedDelta, sanityDelta
    ['noise', 'swipe', true, 10, -2, 0],
    ['noise', 'keep', false, 0, 12, 0],
    ['matters', 'keep', true, 30, 0, 4],
    ['matters', 'swipe', false, 0, 10, -14],
  ];
  for (const [truth, action, correct, points, cookedDelta, sanityDelta] of cases) {
    it(`${truth} + ${action}`, () => {
      const st = customRound([truth === 'noise' ? noiseSlot('p') : matterSlot('p')], { startSanity: 50, startCooked: 20 });
      tick(st, 600);
      const ev = act(st, 'p', action).find((e) => e.type === 'resolved');
      expect(ev).toMatchObject({ truth, correct, points, cookedDelta, sanityDelta });
      expect(st.cooked).toBe(Math.max(0, 20 + cookedDelta));
      expect(st.sanity).toBe(50 + sanityDelta);
    });
  }
});
