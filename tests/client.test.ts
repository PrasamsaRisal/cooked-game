import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAutopsyPayload,
  buildDayPayload,
  localAutopsy,
  localDayPlan,
  requestAutopsy,
  requestDayPlan,
} from '../src/ai/client';
import { buildBaseSlots } from '../src/game/slots';
import { emptyStats, statsFromSummary } from '../src/game/payload';
import { summarizeLog } from '../src/game/scoring';
import type { DayRequestPayload } from '../src/game/payload';
import type { AutopsyFacts, LogEntry, Slot } from '../src/game/types';
import { logEntry } from './helpers';

const slots: Slot[] = buildBaseSlots(2, 99, 'urgent_bait');

function dayPayload(): DayRequestPayload {
  return buildDayPayload({
    day: 2,
    seed: 99,
    weakSpot: 'urgent_bait',
    slots,
    fullLog: [],
    lastLog: [],
    lastCooked: 30,
    coping: 'night_plan',
  });
}

function validServerBody(s: Slot[] = slots) {
  return {
    source: 'live',
    provider: 'Groq',
    notifications: s.map((slot) => ({ id: slot.id, sender: 'Sender', text: 'Short ping text', why: 'Clue goes here' })),
    weak_spot_line: 'Tomorrow adapts to you.',
    roast: 'You got cooked again.',
  };
}

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

const facts: AutopsyFacts = {
  day: 4,
  cooked: 100,
  sanity: 8,
  score: 900,
  won: false,
  daysSurvived: 3,
  maxCombo: 11,
  weakSpot: 'mom_avoider',
  keptNoise: 3,
  swipedMatters: 2,
  expiredMatters: 1,
  mattersMissed: 3,
  keptUrgent: 1,
  keptReels: 1,
  noiseDismissed: 14,
  mattersKept: 9,
};

const autopsyBody = {
  day: 4,
  cooked: 100,
  sanity: 8,
  score: 900,
  won: false,
  days_survived: 3,
  max_combo: 11,
  weak_spot: 'mom_avoider',
  mistakes: [],
  stats: emptyStats(),
  seed: 99,
};

function autopsyPayload() {
  return buildAutopsyPayload({ facts, log: [], seed: 99 });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('payload builders', () => {
  it('buildDayPayload summarises the full log and lists the last day mistakes', () => {
    const fullLog: LogEntry[] = [
      logEntry({ id: 'a', truth: 'noise', sender_type: 'reels', style: 'reels', action: 'swiped', correct: true }),
      logEntry({ id: 'b', truth: 'noise', sender_type: 'spam', style: 'urgent', category: 'trap', action: 'kept', correct: false }),
      logEntry({ id: 'c', truth: 'matters', sender_type: 'mom', style: 'sms', category: 'matters', action: 'kept', correct: true }),
    ];
    const lastLog: LogEntry[] = [fullLog[1], logEntry({ id: 'd', truth: 'matters', sender_type: 'sir', style: 'email', action: 'expired', correct: false })];
    const p = buildDayPayload({ day: 3, seed: 42.9, weakSpot: 'urgent_bait', slots, fullLog, lastLog, lastCooked: 55.6, coping: 'phone_away' });
    expect(p.day).toBe(3);
    expect(p.seed).toBe(42);
    expect(p.cooked).toBe(56);
    expect(p.coping_move).toBe('phone_away');
    expect(p.weak_spot).toBe('urgent_bait');
    expect(p.slots).toEqual(slots);
    expect(p.stats).toEqual(statsFromSummary(summarizeLog(fullLog)));
    expect(p.kept_noise_count).toBe(1);
    expect(p.swiped_matters_count).toBe(0);
    expect(p.mistakes.map((m) => `${m.truth}:${m.action}`)).toEqual(['noise:kept', 'matters:expired']);
    // mistakes never carry text or ids
    for (const m of p.mistakes) expect(Object.keys(m).sort()).toEqual(['action', 'category', 'sender_type', 'truth']);
  });

  it('defaults coping when missing and uses trap examples when the last day was flawless', () => {
    const lastLog: LogEntry[] = [
      logEntry({ id: 't1', truth: 'noise', sender_type: 'spam', style: 'urgent', category: 'trap', action: 'swiped', correct: true }),
      logEntry({ id: 't2', truth: 'matters', sender_type: 'mom', style: 'discord', category: 'trap', action: 'kept', correct: true }),
      logEntry({ id: 'n1', truth: 'noise', sender_type: 'reels', style: 'reels', action: 'swiped', correct: true }),
    ];
    const p = buildDayPayload({ day: 2, seed: 1, weakSpot: 'none', slots, fullLog: lastLog, lastLog, lastCooked: null, coping: null });
    expect(p.coping_move).toBe('night_plan');
    expect(p.cooked).toBe(0);
    expect(p.mistakes.map((m) => m.category)).toEqual(['trap', 'trap']);
    expect(p.kept_noise_count).toBe(0);
  });

  it('buildAutopsyPayload includes max_combo and rounds it', () => {
    const p = autopsyPayload();
    expect(p.max_combo).toBe(11);
    expect(p.days_survived).toBe(3);
    expect(p.seed).toBe(99);
    expect(p.stats.keptNoise).toBe(0);
    expect(buildAutopsyPayload({ facts: { ...facts, maxCombo: 7.6 }, log: [], seed: -3 }).max_combo).toBe(8);
    expect(buildAutopsyPayload({ facts: { ...facts, maxCombo: -2, }, log: [], seed: 1 }).seed).toBeGreaterThan(0);
  });
});

describe('requestDayPlan', () => {
  it('returns the live plan when the server responds with valid live data and calls our own API', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return jsonResponse(validServerBody());
    });
    const res = await requestDayPlan(dayPayload());
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/notifications');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>)['content-type']).toBe('application/json');
    expect(JSON.parse(String(calls[0].init.body)).day).toBe(2);
    expect(res.source).toBe('live');
    expect(res.provider).toBe('Groq');
    expect(res.notifications.map((n) => n.id).sort()).toEqual(slots.map((s) => s.id).sort());
  });

  it('surfaces the server fallback roster as fallback (never as live)', async () => {
    const fallbackText = localDayPlan(dayPayload());
    vi.stubGlobal('fetch', async () =>
      jsonResponse({ ...fallbackText, source: 'fallback', provider: 'Groq' }),
    );
    const res = await requestDayPlan(dayPayload());
    expect(res.source).toBe('fallback');
    expect(res.provider).toBeNull();
    expect(res.notifications).toEqual(fallbackText.notifications);
  });

  it('falls back locally on HTTP errors, network errors, non-JSON and invalid live data', async () => {
    const expected = localDayPlan(dayPayload());
    const bad: Array<() => Promise<unknown>> = [
      async () => jsonResponse({ error: 'server_error' }, 500),
      async () => {
        throw new TypeError('network down');
      },
      async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('not json');
        },
      }),
      async () => jsonResponse({ ...validServerBody(), notifications: [] }),
      async () => jsonResponse({ ...validServerBody(), roast: '' }),
      async () => jsonResponse({ ...validServerBody(), notifications: validServerBody().notifications.map((n) => ({ ...n, text: 'x'.repeat(81) })) }),
    ];
    for (const impl of bad) {
      vi.stubGlobal('fetch', impl);
      const res = await requestDayPlan(dayPayload());
      expect(res).toEqual(expected);
    }
  });

  it('aborts and falls back when the server hangs past the timeout', async () => {
    vi.useFakeTimers();
    const aborted: string[] = [];
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          aborted.push('aborted');
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });
    const pending = requestDayPlan(dayPayload(), 50);
    await vi.advanceTimersByTimeAsync(60);
    const res = await pending;
    expect(aborted).toEqual(['aborted']);
    expect(res).toEqual(localDayPlan(dayPayload()));
  });
});

describe('requestAutopsy', () => {
  it('returns live autopsy text, ignoring a mismatched provider type', async () => {
    const text = 'You opened three noise pings and swiped Mom twice. The oven hit 100% on Day 4 with 900 points, and it had help.';
    vi.stubGlobal('fetch', async () => jsonResponse({ source: 'live', provider: 'Gemini', autopsy: text }));
    const res = await requestAutopsy(autopsyPayload(), facts);
    expect(res).toEqual({ source: 'live', provider: 'Gemini', autopsy: text });

    vi.stubGlobal('fetch', async () => jsonResponse({ source: 'live', provider: 42, autopsy: text }));
    expect(await requestAutopsy(autopsyPayload(), facts)).toEqual({ source: 'live', provider: null, autopsy: text });
  });

  it('returns the local handwritten autopsy when the server fails or sends short text', async () => {
    const expected = localAutopsy(facts, 99);
    expect(expected.source).toBe('fallback');
    vi.stubGlobal('fetch', async () => jsonResponse({ source: 'live', provider: 'Groq', autopsy: 'too short' }));
    expect(await requestAutopsy(autopsyPayload(), facts)).toEqual(expected);

    vi.stubGlobal('fetch', async () => {
      throw new Error('offline');
    });
    expect(await requestAutopsy(autopsyPayload(), facts)).toEqual(expected);
  });

  it('posts the autopsy payload (including max_combo) to /api/autopsy', async () => {
    let seen: { url: string; body: Record<string, unknown> } | null = null;
    const text = 'You kept three noise pings and swiped Mom twice. The oven hit 100% on Day 4 with 900 points, and honestly it had help.';
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      seen = { url, body: JSON.parse(String(init.body)) as Record<string, unknown> };
      return jsonResponse({ source: 'live', provider: 'Groq', autopsy: text });
    });
    await requestAutopsy(autopsyPayload(), facts);
    expect(seen).not.toBeNull();
    expect(seen!.url).toBe('/api/autopsy');
    expect(seen!.body).toMatchObject({ day: 4, max_combo: 11, weak_spot: 'mom_avoider', seed: 99, days_survived: 3, score: 900 });
    expect(autopsyBody.max_combo).toBe(11);
  });
});
