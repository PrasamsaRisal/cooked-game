import { describe, expect, it } from 'vitest';
import { DAYS, RULES, dayConfig } from '../src/game/config';
import { applyCoping, buildBaseSlots, buildSpawnSchedule, ttlForSlot } from '../src/game/slots';
import type { CopingMove, WeakSpotId } from '../src/game/types';

describe('buildBaseSlots', () => {
  it('builds exactly the configured number of slots for each day', () => {
    for (const d of DAYS) {
      const slots = buildBaseSlots(d.day, 42, 'none');
      expect(slots, `day ${d.day}`).toHaveLength(d.noise + d.matters + d.traps);
      expect(slots.length).toBeLessThanOrEqual(20);
      const noise = slots.filter((s) => s.category === 'noise').length;
      const matters = slots.filter((s) => s.category === 'matters').length;
      expect(noise).toBe(d.noise);
      expect(matters).toBe(d.matters);
      expect(slots.filter((s) => s.category === 'trap')).toHaveLength(d.traps);
      expect(slots.filter((s) => s.truth === 'matters' && s.category === 'trap')).toHaveLength(d.trapMatters);
    }
  });

  it('is deterministic for the same day + seed and gives unique ids', () => {
    const a = buildBaseSlots(3, 1001, 'none');
    const b = buildBaseSlots(3, 1001, 'none');
    expect(a).toEqual(b);
    expect(new Set(a.map((s) => s.id)).size).toBe(a.length);
    const c = buildBaseSlots(3, 1002, 'none');
    expect(c.map((s) => `${s.category}:${s.truth}:${s.sender_type}:${s.style}`).join()).not.toBe(
      a.map((s) => `${s.category}:${s.truth}:${s.sender_type}:${s.style}`).join(),
    );
  });

  it('every normal slot respects category/truth/bias invariants', () => {
    for (const weak of ['none', 'mom_avoider', 'urgent_bait', 'reel_addict', 'sir_avoider', 'deadline_ghoster'] as WeakSpotId[]) {
      for (const d of DAYS) {
        const slots = buildBaseSlots(d.day, 777, weak);
        for (const s of slots) {
          if (s.category === 'noise') {
            expect(s.truth).toBe('noise');
            expect(s.bias).toBeNull();
          } else if (s.category === 'matters') {
            expect(s.truth).toBe('matters');
            expect(s.bias).toBeNull();
          } else {
            expect(s.bias).not.toBeNull();
            if (s.bias === 'urgent_bait') expect(s.truth).toBe('noise');
            if (s.bias === 'mom_avoider' || s.bias === 'sir_avoider') {
              expect(s.truth).toBe('matters');
              expect(['discord', 'reels', 'shopping']).toContain(s.style);
            }
          }
        }
      }
    }
  });

  it('biases composition toward the weak spot', () => {
    // mom_avoider: hidden Mom matters pings disguised as apps, at least 1 per day
    for (const d of DAYS) {
      const slots = buildBaseSlots(d.day, 5, 'mom_avoider');
      const hiddenMom = slots.filter((s) => s.bias === 'mom_avoider' && s.truth === 'matters');
      expect(hiddenMom.length, `day ${d.day}`).toBeGreaterThanOrEqual(1);
      for (const s of hiddenMom) {
        expect(s.sender_type).toBe('mom');
        expect(['discord', 'reels']).toContain(s.style);
        expect(s.category).toBe('trap');
      }
    }

    // urgent_bait: more fake urgent pings than the base day
    const day2 = buildBaseSlots(2, 5, 'urgent_bait');
    const urgent = day2.filter((s) => s.bias === 'urgent_bait');
    expect(urgent.length).toBeGreaterThanOrEqual(3);
    expect(urgent.length).toBeLessThanOrEqual(5);
    for (const s of urgent) {
      expect(s.style).toBe('urgent');
      expect(s.truth).toBe('noise');
      expect(s.category).toBe('trap');
    }

    // sir_avoider: hidden Sir/college matters
    const day7 = buildBaseSlots(7, 5, 'sir_avoider');
    expect(day7.filter((s) => s.bias === 'sir_avoider' && s.truth === 'matters').length).toBeGreaterThanOrEqual(2);

    // reel_addict: noise shifted to reels/youtube/discord
    const day1 = buildBaseSlots(1, 5, 'reel_addict');
    const noise = day1.filter((s) => s.category === 'noise');
    expect(noise.filter((s) => ['reels', 'youtube', 'discord'].includes(s.sender_type)).length).toBeGreaterThanOrEqual(
      Math.ceil(noise.length * 0.5),
    );

    // deadline_ghoster: two noise slots become real deadline pings
    const base1 = buildBaseSlots(1, 5, 'none');
    const ghost1 = buildBaseSlots(1, 5, 'deadline_ghoster');
    expect(ghost1.filter((s) => s.category === 'matters').length).toBe(
      base1.filter((s) => s.category === 'matters').length + 2,
    );
    expect(ghost1.filter((s) => s.category === 'noise').length).toBe(
      base1.filter((s) => s.category === 'noise').length - 2,
    );
  });
});

describe('applyCoping', () => {
  const allCoping: CopingMove[] = ['phone_away', 'night_plan', 'study_partner'];

  it('night_plan keeps every ping', () => {
    const slots = buildBaseSlots(5, 9, 'none');
    expect(applyCoping(slots, 'night_plan').map((s) => s.id)).toEqual(slots.map((s) => s.id));
  });

  it('phone_away removes about 35% of pings', () => {
    for (const d of DAYS) {
      const slots = buildBaseSlots(d.day, 9, 'none');
      const kept = applyCoping(slots, 'phone_away');
      const expected = Math.round(slots.length * RULES.phoneAwayKeep);
      expect(kept.length, `day ${d.day}`).toBeLessThanOrEqual(expected);
      expect(kept.length).toBeGreaterThanOrEqual(expected - 1);
      // deterministic and independent of input order
      expect(applyCoping(slots.slice().reverse(), 'phone_away').map((s) => s.id).sort()).toEqual(
        kept.map((s) => s.id).sort(),
      );
    }
  });

  it('phone_away prefers dropping noise first', () => {
    const slots = buildBaseSlots(7, 3, 'none');
    const kept = applyCoping(slots, 'phone_away');
    const baseNoise = slots.filter((s) => s.category === 'noise').length;
    const keptNoise = kept.filter((s) => s.category === 'noise').length;
    expect(keptNoise).toBeLessThan(baseNoise);
    expect(kept.filter((s) => s.category === 'matters').length).toBe(slots.filter((s) => s.category === 'matters').length);
  });

  it('study_partner halves noise pings only', () => {
    for (const d of DAYS) {
      const slots = buildBaseSlots(d.day, 11, 'none');
      const kept = applyCoping(slots, 'study_partner');
      const baseNoise = slots.filter((s) => s.category === 'noise');
      const keptNoise = kept.filter((s) => s.category === 'noise');
      expect(keptNoise.length, `day ${d.day}`).toBe(baseNoise.length - Math.floor(baseNoise.length / 2));
      expect(kept.filter((s) => s.category !== 'noise').length).toBe(slots.filter((s) => s.category !== 'noise').length);
    }
  });

  it('is deterministic for every coping/day seed', () => {
    for (const move of allCoping) {
      const slots = buildBaseSlots(4, 55, 'urgent_bait');
      expect(applyCoping(slots, move)).toEqual(applyCoping(slots, move));
      // does not mutate the base list
      expect(slots).toHaveLength(dayConfig(4).noise + dayConfig(4).matters + dayConfig(4).traps);
    }
  });
});

describe('fuses and spawn schedule', () => {
  const noise = { truth: 'noise' as const };
  const matters = { truth: 'matters' as const };

  it('phone_away shortens the fuse on real pings by 1.8s', () => {
    const base = ttlForSlot(matters, 3, 'night_plan', 'none');
    expect(base).toBe(dayConfig(3).ttlMs);
    expect(ttlForSlot(matters, 3, 'phone_away', 'none')).toBe(base - RULES.phoneAwayMattersLateMs);
    expect(ttlForSlot(noise, 3, 'phone_away', 'none')).toBe(base);
  });

  it('deadline_ghoster weak spot shortens the fuse on matters and never drops below minTtlMs', () => {
    expect(ttlForSlot(matters, 7, 'night_plan', 'deadline_ghoster')).toBe(dayConfig(7).ttlMs - RULES.deadlineGhostFuseMs);
    expect(ttlForSlot(matters, 7, 'phone_away', 'deadline_ghoster')).toBeGreaterThanOrEqual(RULES.minTtlMs);
  });

  it('spawn schedule starts at 600ms with configured intervals', () => {
    const slots = buildBaseSlots(1, 1, 'none');
    const times = buildSpawnSchedule(slots, 1, 'phone_away');
    expect(times[0]).toBe(RULES.firstSpawnMs);
    expect(times[1] - times[0]).toBe(dayConfig(1).spawnMs);
    expect(times.at(-1)).toBeGreaterThan(15000);
  });

  it('night_plan doubles the gap while spawning before 8s', () => {
    const slots = buildBaseSlots(1, 1, 'none');
    const normal = buildSpawnSchedule(slots, 1, 'phone_away');
    const calm = buildSpawnSchedule(slots, 1, 'night_plan');
    const firstGap = calm[1] - calm[0];
    expect(firstGap).toBeCloseTo(dayConfig(1).spawnMs * RULES.nightPlanCalmFactor, 6);
    // somewhere in the middle the calm plan is still ahead of the normal plan
    expect(calm[3]).toBeGreaterThan(normal[3]);
    // and the last ping still arrives (all gaps are positive)
    for (let i = 1; i < calm.length; i++) expect(calm[i]).toBeGreaterThan(calm[i - 1]);
  });
});
