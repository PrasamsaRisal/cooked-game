import { describe, expect, it } from 'vitest';
import copings from '../src/content/copings.json';
import pings from '../src/content/pings.json';
import roasts from '../src/content/roasts.json';
import autopsies from '../src/content/autopsies.json';
import winAutopsies from '../src/content/autopsiesWin.json';
import weakspots from '../src/content/weakspots.json';
import titles from '../src/content/titles.json';
import { buildFallbackAutopsy, buildFallbackRoast, fillTemplate } from '../src/game/fallback';
import { ALLOWED, LIMITS, hasBadContent } from '../src/game/validate';
import type { PoolPing, WeakSpotId } from '../src/game/types';

const pool = pings as unknown as PoolPing[];

describe('fallback copy picks the right register', () => {
  it('a clean day never gets a "you opened 0 noise pings" roast', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const roast = buildFallbackRoast({ keptNoise: 0, swipedMatters: 0, expiredMatters: 0, mattersMissed: 0, keptUrgent: 0, keptReels: 0, noiseDismissed: 12, mattersKept: 10 }, seed);
      expect(roast).not.toMatch(/\b0 noise\b|\b0 real\b/);
    }
  });

  it('a day with mistakes only gets roasts whose numbers are non-zero', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const roast = buildFallbackRoast({ keptNoise: 0, swipedMatters: 2, expiredMatters: 0, mattersMissed: 2, keptUrgent: 0, keptReels: 0, noiseDismissed: 9, mattersKept: 4 }, seed);
      expect(roast).not.toMatch(/\b0 noise\b|\b0 real deadlines\b/);
    }
  });

  it('win autopsies read like a win and stay inside the validator length limits', () => {
    const win = winAutopsies as string[];
    expect(win.length).toBeGreaterThanOrEqual(3);
    const facts = {
      day: 7,
      cooked: 12,
      sanity: 70,
      score: 3100,
      won: true,
      daysSurvived: 7,
      maxCombo: 19,
      weakSpot: 'mom_avoider' as const,
      keptNoise: 4,
      swipedMatters: 1,
      expiredMatters: 0,
      mattersMissed: 1,
      keptUrgent: 2,
      keptReels: 2,
      noiseDismissed: 53,
      mattersKept: 41,
    };
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const text = buildFallbackAutopsy(facts, i);
      expect(text).not.toMatch(/\{\w+\}/);
      expect(text.length).toBeGreaterThanOrEqual(40);
      expect(text.length).toBeLessThanOrEqual(420);
      seen.add(text);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
    for (const t of seen) expect(t).not.toMatch(/meter hit|\{cooked\}% on Day/);
  });

  it('loss autopsies stay inside the validator length limits for every day', () => {
    for (let day = 1; day <= 7; day++) {
      for (let i = 0; i < 8; i++) {
        const text = buildFallbackAutopsy(
          { day, cooked: 100, sanity: 0, score: day * 240, won: false, daysSurvived: day - 1, maxCombo: day * 2, weakSpot: 'urgent_bait', keptNoise: 6, swipedMatters: 2, expiredMatters: 1, mattersMissed: 3, keptUrgent: 3, keptReels: 2, noiseDismissed: day * 5, mattersKept: day * 4 },
          i,
        );
        expect(text).not.toMatch(/\{\w+\}/);
        expect(text.length).toBeGreaterThanOrEqual(40);
        expect(text.length).toBeLessThanOrEqual(420);
      }
    }
  });
});

describe('content pool', () => {
  it('has enough handwritten pings, roasts, autopsies and weak-spot lines', () => {
    expect(pool.length).toBeGreaterThanOrEqual(60);
    expect((roasts as string[]).length).toBeGreaterThanOrEqual(20);
    expect((autopsies as string[]).length).toBeGreaterThanOrEqual(5);
    const ids: WeakSpotId[] = ['none', 'mom_avoider', 'urgent_bait', 'reel_addict', 'sir_avoider', 'deadline_ghoster'];
    for (const id of ids) {
      const w = (weakspots as Record<string, { label: string; line: string; short: string }>)[id];
      expect(w, id).toBeTruthy();
      expect(w.label.length).toBeGreaterThan(4);
      expect(w.line.length).toBeGreaterThan(10);
      expect(w.short.length).toBeGreaterThan(4);
    }
  });

  it('every ping has valid enums, unique ids and safe copy inside limits', () => {
    const seen = new Set<string>();
    for (const p of pool) {
      expect(seen.has(p.id), `duplicate id ${p.id}`).toBe(false);
      seen.add(p.id);
      expect(ALLOWED.category).toContain(p.category);
      expect(ALLOWED.truth).toContain(p.truth);
      expect(ALLOWED.sender_type).toContain(p.sender_type);
      expect(ALLOWED.style).toContain(p.style);
      if (p.bias !== null) expect(ALLOWED.bias).toContain(p.bias);
      expect(p.sender.length).toBeGreaterThan(0);
      expect(p.sender.length).toBeLessThanOrEqual(LIMITS.sender);
      expect(p.text.length).toBeGreaterThan(0);
      expect(p.text.length).toBeLessThanOrEqual(LIMITS.text);
      expect(p.why.length).toBeGreaterThan(0);
      expect(p.why.length).toBeLessThanOrEqual(LIMITS.why);
      expect(hasBadContent(p.sender)).toBe(false);
      expect(hasBadContent(p.text)).toBe(false);
      expect(hasBadContent(p.why)).toBe(false);
    }
  });

  it('pings are consistent: category trap <-> bias set; truth is noise or matters', () => {
    for (const p of pool) {
      if (p.category === 'trap') {
        expect(p.bias, p.id).not.toBeNull();
      } else {
        expect(p.bias, p.id).toBeNull();
        expect(p.category, p.id).toBe(p.truth);
      }
    }
  });

  it('covers every basic pool lookup needed by the fallback chain', () => {
    const has = (truth: string, sender_type: string, style: string, bias: string | null = null) =>
      pool.some((p) => p.truth === truth && p.sender_type === sender_type && p.style === style && p.bias === bias);

    // noise archetypes
    for (const [sender, style] of [
      ['reels', 'reels'],
      ['youtube', 'youtube'],
      ['discord', 'discord'],
      ['friend', 'chat'],
      ['shopping', 'shopping'],
    ] as const) {
      expect(has('noise', sender, style), `${sender}/${style}`).toBe(true);
    }
    // matters archetypes
    for (const [sender, style] of [
      ['mom', 'sms'],
      ['mom', 'call'],
      ['sir', 'email'],
      ['sir', 'sms'],
      ['teammate', 'chat'],
      ['college', 'portal'],
    ] as const) {
      expect(has('matters', sender, style), `${sender}/${style}`).toBe(true);
    }
    // traps
    expect(has('noise', 'spam', 'urgent', 'urgent_bait')).toBe(true);
    expect(pool.filter((p) => p.bias === 'urgent_bait').length).toBeGreaterThanOrEqual(5);
    expect(pool.some((p) => p.bias === 'mom_avoider' && p.style === 'discord')).toBe(true);
    expect(pool.some((p) => p.bias === 'mom_avoider' && p.style === 'reels')).toBe(true);
    expect(pool.some((p) => p.bias === 'sir_avoider' && p.style === 'discord')).toBe(true);
    expect(pool.some((p) => p.bias === 'sir_avoider' && p.style === 'shopping')).toBe(true);
  });

  it('roasts and autopsies never leave unresolved placeholders when filled', () => {
    const vars = {
      keptNoise: 3,
      swipedMatters: 2,
      expiredMatters: 1,
      mattersMissed: 3,
      keptUrgent: 1,
      keptReels: 2,
      noiseDismissed: 14,
      mattersKept: 9,
      weakSpotLabel: 'You ignore Mom',
      weakSpotShort: 'you swipe Mom',
      day: 4,
      score: 1234,
      cooked: 100,
    };
    for (const r of roasts as string[]) {
      const filled = fillTemplate(r, vars);
      expect(filled).not.toMatch(/\{\w+\}/);
      expect(filled.length).toBeLessThanOrEqual(200);
      expect(hasBadContent(filled)).toBe(false);
    }
    for (let i = 0; i < 10; i++) {
      const a = buildFallbackAutopsy(
        {
          day: 5,
          cooked: 100,
          sanity: 0,
          score: 800,
          won: false,
          daysSurvived: 4,
          maxCombo: 7,
          weakSpot: 'mom_avoider',
          keptNoise: 6,
          swipedMatters: 3,
          expiredMatters: 2,
          mattersMissed: 5,
          keptUrgent: 2,
          keptReels: 3,
          noiseDismissed: 10,
          mattersKept: 7,
        },
        i,
      );
      expect(a).not.toMatch(/\{\w+\}/);
      expect(a.length).toBeGreaterThanOrEqual(LIMITS.autopsyMin);
      expect(a.length).toBeLessThanOrEqual(400);
      expect(hasBadContent(a)).toBe(false);
    }
  });

  it('has exactly 3 coping moves and sane title thresholds', () => {
    const ids = (copings as Array<{ id: string }>).map((c) => c.id).sort();
    expect(ids).toEqual(['night_plan', 'phone_away', 'study_partner']);
    const t = titles as { win: Array<{ min: number; label: string }>; loss: { label: string } };
    expect(t.win.map((w) => w.label)).toEqual(['Remote-Ready', 'Well Done', 'Lightly Toasted']);
    expect(t.win[0].min).toBeGreaterThan(t.win[1].min);
    expect(t.win[1].min).toBeGreaterThan(t.win[2].min);
    expect(t.loss.label).toBe('Fully Cooked');
  });
});
