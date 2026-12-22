import { describe, expect, it } from 'vitest';
import { handleAutopsy, handleNotifications } from '../api/_lib/core';
import { generateValidated, getConfiguredProviders, providerOrder } from '../api/_lib/ai';
import { buildDayPayload } from '../src/ai/client';
import { PING_POOL, WEAKSPOTS } from '../src/game/fallback';
import { buildBaseSlots } from '../src/game/slots';
import type { AutopsyFacts, Slot, WeakSpotId } from '../src/game/types';

const KEY = 'unit-test-not-a-real-key';
const ENV_GROQ = { GROQ_API_KEY: KEY };
const ENV_GROQ_GEMINI = { GROQ_API_KEY: KEY, GEMINI_API_KEY: 'unit-test-gemini-key' };

function slotsFor(day = 2, weakSpot: WeakSpotId = 'urgent_bait'): Slot[] {
  return buildBaseSlots(day, 77, weakSpot);
}

function payloadFor(day = 2, weakSpot: WeakSpotId = 'urgent_bait') {
  return buildDayPayload({
    day,
    seed: 77,
    weakSpot,
    slots: slotsFor(day, weakSpot),
    fullLog: [],
    lastLog: [],
    lastCooked: 25,
    coping: 'night_plan',
  });
}

function validAiBody(slots: Slot[]) {
  return {
    notifications: slots.map((s) => ({ id: s.id, sender: 'Sender', text: 'A short ping text', why: 'The code says so' })),
    weak_spot_line: 'Tomorrow the pings adapt to you.',
    roast: 'You opened three reels and called it research.',
  };
}

function chatResponse(content: string, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ choices: [{ message: { content } }] }),
  };
}

function geminiResponse(content: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: content }] } }] }),
  };
}

interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function mockFetch(resolver: (call: Call, index: number) => unknown) {
  const calls: Call[] = [];
  const impl = async (input: RequestInfo | URL, init?: RequestInit): Promise<unknown> => {
    const call: Call = {
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    };
    calls.push(call);
    return resolver(call, calls.length - 1);
  };
  return { fetchImpl: impl as unknown as typeof fetch, calls };
}

const fast = { timeoutMs: 60, totalBudgetMs: 3000, retries: 1 };

describe('provider config', () => {
  it('keeps the required fallback order', () => {
    expect(providerOrder()).toEqual(['groq', 'gemini', 'omniroute', 'cerebras', 'openrouter']);
  });
  it('skips providers without keys or with unusable base URLs', () => {
    expect(getConfiguredProviders({})).toEqual([]);
    expect(getConfiguredProviders({ GROQ_API_KEY: '  ' })).toEqual([]);
    expect(getConfiguredProviders({ OMNIROUTE_API_KEY: 'k' })).toEqual([]); // base url missing
    expect(getConfiguredProviders({ OMNIROUTE_API_KEY: 'k', OMNIROUTE_BASE_URL: 'not-a-url' })).toEqual([]);
    const list = getConfiguredProviders({
      OPENROUTER_API_KEY: 'k',
      GEMINI_API_KEY: 'g',
      GROQ_API_KEY: 'q',
      CEREBRAS_API_KEY: 'c',
      OMNIROUTE_API_KEY: 'o',
      OMNIROUTE_BASE_URL: 'http://localhost:4000/v1',
    });
    expect(list.map((p) => p.id)).toEqual(['groq', 'gemini', 'omniroute', 'cerebras', 'openrouter']);
    expect(list[0].model).toBe('openai/gpt-oss-20b');
  });
  it('respects model override env vars', () => {
    const [p] = getConfiguredProviders({ GROQ_API_KEY: 'q', GROQ_MODEL: 'custom/model' });
    expect(p.model).toBe('custom/model');
  });
});

describe('POST /api/notifications — fallback', () => {
  it('returns the handwritten fallback with no providers configured, never calling fetch', async () => {
    const m = mockFetch(() => {
      throw new Error('should not be called');
    });
    const payload = payloadFor();
    const res = await handleNotifications(JSON.stringify(payload), {}, { fetchImpl: m.fetchImpl });
    expect(res.status).toBe(200);
    expect(m.calls).toHaveLength(0);
    const body = res.body as Record<string, unknown>;
    expect(body.source).toBe('fallback');
    expect(body.provider).toBeNull();
    const notes = body.notifications as Array<{ id: string; sender: string; text: string; why: string }>;
    expect(notes.map((n) => n.id).sort()).toEqual(payload.slots.map((s) => s.id).sort());
    for (const n of notes) {
      expect(n.sender.length).toBeLessThanOrEqual(24);
      expect(n.text.length).toBeLessThanOrEqual(80);
      expect(n.why.length).toBeLessThanOrEqual(140);
    }
    expect(typeof body.weak_spot_line).toBe('string');
    expect(typeof body.roast).toBe('string');
    // all fallback copy comes from the pool, no unresolved placeholders in roast
    expect(body.roast as string).not.toMatch(/\{\w+\}/);
  });

  it('fallback works for every day and every weak spot (including Day 7 storm with 20 slots)', async () => {
    for (const weak of Object.keys(WEAKSPOTS) as WeakSpotId[]) {
      for (const day of [1, 4, 7]) {
        const payload = payloadFor(day, weak);
        const res = await handleNotifications(payload, {});
        expect(res.status).toBe(200);
        const body = res.body as { source: string; notifications: Array<{ id: string; text: string }>; weak_spot_line: string; roast: string };
        expect(body.source).toBe('fallback');
        expect(body.notifications.map((n) => n.id).sort()).toEqual(payload.slots.map((s) => s.id).sort());
        expect(new Set(body.notifications.map((n) => n.id)).size).toBe(payload.slots.length);
        expect(body.weak_spot_line).toBe(WEAKSPOTS[weak].line);
        expect(body.roast).not.toMatch(/\{\w+\}/);
      }
    }
    // pool pings are safe to show
    for (const p of PING_POOL) expect(p.text.length).toBeLessThanOrEqual(80);
  });

  it('rejects malformed requests with 400', async () => {
    const bad = await handleNotifications({ day: 0 }, {});
    expect(bad.status).toBe(400);
    expect((bad.body as { error: string }).error).toMatch(/^bad_request:/);
    const badJson = await handleNotifications('{oops', {});
    expect(badJson.status).toBe(400);
  });
});

describe('POST /api/notifications — live providers', () => {
  it('returns live text from Groq and sends a well-formed request', async () => {
    const payload = payloadFor();
    const m = mockFetch(() => chatResponse(JSON.stringify(validAiBody(payload.slots))));
    const res = await handleNotifications(payload, ENV_GROQ, { fetchImpl: m.fetchImpl, ...fast });
    expect(res.status).toBe(200);
    const body = res.body as Record<string, unknown>;
    expect(body).toMatchObject({ source: 'live', provider: 'Groq' });
    expect(body.notifications).toHaveLength(payload.slots.length);
    expect(m.calls).toHaveLength(1);
    const call = m.calls[0];
    expect(call.url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(call.body.model).toBe('openai/gpt-oss-20b');
    expect(call.body.max_completion_tokens).toBe(1800);
    expect(call.body.reasoning_effort).toBe('low');
    expect(Array.isArray(call.body.messages)).toBe(true);
    // the key travels only in the Authorization header, never in the body
    expect(call.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.stringify(call.body)).not.toContain(KEY);
    // the response body never leaks the key
    expect(JSON.stringify(body)).not.toContain(KEY);
  });

  it('retries a transient 500 once, then falls through to Gemini', async () => {
    const payload = payloadFor();
    const m = mockFetch((call, i) => {
      if (call.url.includes('groq')) return chatResponse('upstream sad', 500);
      return geminiResponse(JSON.stringify(validAiBody(payload.slots)));
    });
    const res = await handleNotifications(payload, ENV_GROQ_GEMINI, { fetchImpl: m.fetchImpl, ...fast });
    const body = res.body as Record<string, unknown>;
    expect(body).toMatchObject({ source: 'live', provider: 'Gemini' });
    expect(m.calls.map((c) => (c.url.includes('groq') ? 'groq' : 'gemini'))).toEqual(['groq', 'groq', 'gemini']);
    const gem = m.calls[2];
    expect(gem.url).toContain('generativelanguage.googleapis.com/v1beta/models/');
    expect(gem.url).toContain(':generateContent');
    expect(gem.headers['x-goog-api-key']).toBe('unit-test-gemini-key');
    expect(gem.body.systemInstruction).toBeTruthy();
    expect(gem.body.generationConfig).toMatchObject({ responseMimeType: 'application/json' });
    expect(JSON.stringify(body)).not.toContain('unit-test');
  });

  it('does not retry a hard 401 — moves straight to the next provider', async () => {
    const payload = payloadFor();
    const m = mockFetch((call) => {
      if (call.url.includes('groq')) return chatResponse('bad key', 401);
      return geminiResponse(JSON.stringify(validAiBody(payload.slots)));
    });
    const res = await handleNotifications(payload, ENV_GROQ_GEMINI, { fetchImpl: m.fetchImpl, ...fast });
    expect((res.body as Record<string, unknown>).provider).toBe('Gemini');
    expect(m.calls).toHaveLength(2);
  });

  it('retries once on invalid JSON, then falls back when no other provider is configured', async () => {
    const payload = payloadFor();
    const m = mockFetch(() => chatResponse('this is definitely not json'));
    const res = await handleNotifications(payload, ENV_GROQ, { fetchImpl: m.fetchImpl, ...fast });
    expect((res.body as Record<string, unknown>).source).toBe('fallback');
    expect(m.calls).toHaveLength(2);
  });

  it('recovers from invalid JSON on retry with the same provider', async () => {
    const payload = payloadFor();
    let n = 0;
    const m = mockFetch(() => {
      n += 1;
      return n === 1 ? chatResponse('```json\n{"broken": true}\n```') : chatResponse(JSON.stringify(validAiBody(payload.slots)));
    });
    const res = await handleNotifications(payload, ENV_GROQ, { fetchImpl: m.fetchImpl, ...fast });
    expect(res.body).toMatchObject({ source: 'live', provider: 'Groq' });
    expect(m.calls).toHaveLength(2);
  });

  it('rejects schema violations (extra keys, wrong ids, too-long text, missing id) and falls back', async () => {
    const payload = payloadFor();
    const cases: Array<(s: Slot[]) => unknown> = [
      (s) => ({ ...validAiBody(s), extra: 1 }),
      (s) => {
        const b = validAiBody(s);
        b.notifications[0].id = 'not-a-slot';
        return b;
      },
      (s) => {
        const b = validAiBody(s);
        b.notifications[0].text = 'x'.repeat(81);
        return b;
      },
      (s) => {
        const b = validAiBody(s);
        b.notifications.pop();
        return b;
      },
      (s) => {
        const b = validAiBody(s);
        b.notifications[0].why = 'you are a bitch';
        return b;
      },
      (s) => ({ ...validAiBody(s), roast: '' }),
    ];
    for (const make of cases) {
      const m = mockFetch(() => chatResponse(JSON.stringify(make(payload.slots))));
      const res = await handleNotifications(payload, ENV_GROQ, { fetchImpl: m.fetchImpl, ...fast });
      expect((res.body as Record<string, unknown>).source).toBe('fallback');
      expect(m.calls).toHaveLength(2);
    }
  });

  it('treats network errors and timeouts as transient, then tries the next provider', async () => {
    const payload = payloadFor();
    // network error on groq (2 attempts), valid gemini (1 attempt)
    const m = mockFetch((call) => {
      if (call.url.includes('groq')) throw new TypeError('fetch failed');
      return geminiResponse(JSON.stringify(validAiBody(payload.slots)));
    });
    const res = await handleNotifications(payload, ENV_GROQ_GEMINI, { fetchImpl: m.fetchImpl, ...fast });
    expect(res.body).toMatchObject({ source: 'live', provider: 'Gemini' });
    expect(m.calls).toHaveLength(3);

    // timeout: fetch never resolves until the abort signal fires
    const calls: string[] = [];
    const hangFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(input));
      return new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }) as unknown as typeof fetch;
    const res2 = await handleNotifications(payload, ENV_GROQ, { fetchImpl: hangFetch, timeoutMs: 15, retries: 1, totalBudgetMs: 500 });
    expect((res2.body as Record<string, unknown>).source).toBe('fallback');
    expect(calls).toHaveLength(2);
  });

  it('stops when the overall time budget is exhausted', async () => {
    const payload = payloadFor();
    let clock = 0;
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      clock += 100;
      throw new TypeError('network');
    }) as unknown as typeof fetch;
    const res = await handleNotifications(payload, ENV_GROQ_GEMINI, {
      fetchImpl,
      now: () => clock,
      timeoutMs: 3000,
      totalBudgetMs: 50,
      retries: 1,
    });
    expect((res.body as Record<string, unknown>).source).toBe('fallback');
    expect(calls).toHaveLength(1);
  });

  it('omits malformed provider output from the error list and never leaks headers', async () => {
    const res = await generateValidated(
      [{ role: 'user', content: 'hi' }],
      ENV_GROQ,
      () => ({ ok: false, error: 'nope' }),
      { maxTokens: 10, parse: (t) => ({ t }) },
      { fetchImpl: mockFetch(() => chatResponse('{}')).fetchImpl, ...fast },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors).toEqual(['groq:invalid:nope', 'groq:invalid:nope']);
      expect(res.errors.join(' ')).not.toContain(KEY);
    }
  });
});

describe('POST /api/autopsy', () => {
  const facts: AutopsyFacts = {
    day: 5,
    cooked: 100,
    sanity: 10,
    score: 1420,
    won: false,
    daysSurvived: 4,
    maxCombo: 9,
    weakSpot: 'mom_avoider',
    keptNoise: 5,
    swipedMatters: 3,
    expiredMatters: 2,
    mattersMissed: 5,
    keptUrgent: 1,
    keptReels: 2,
    noiseDismissed: 18,
    mattersKept: 11,
  };
  const autopsyPayload = {
    day: facts.day,
    cooked: facts.cooked,
    sanity: facts.sanity,
    score: facts.score,
    won: facts.won,
    days_survived: facts.daysSurvived,
    max_combo: facts.maxCombo,
    weak_spot: facts.weakSpot,
    mistakes: [{ sender_type: 'mom', category: 'trap', truth: 'matters', action: 'swiped' }],
    stats: {
      keptNoise: facts.keptNoise,
      swipedMatters: facts.swipedMatters,
      expiredMatters: facts.expiredMatters,
      mattersMissed: facts.mattersMissed,
      keptUrgent: facts.keptUrgent,
      keptReels: facts.keptReels,
      noiseDismissed: facts.noiseDismissed,
      mattersKept: facts.mattersKept,
    },
    seed: 77,
  };
  const liveText =
    'You kept 5 noise pings, swiped 3 real messages from Mom and Sir, and let 2 deadlines expire. The meter hit 100% on Day 5 because you never learned to read the sender.';

  it('falls back to a filled handwritten template when no provider is configured', async () => {
    const res = await handleAutopsy(autopsyPayload, {});
    expect(res.status).toBe(200);
    const body = res.body as { source: string; provider: null; autopsy: string };
    expect(body.source).toBe('fallback');
    expect(body.provider).toBeNull();
    expect(body.autopsy).not.toMatch(/\{\w+\}/);
    expect(body.autopsy.length).toBeGreaterThanOrEqual(40);
    expect(body.autopsy.length).toBeLessThanOrEqual(420);
  });

  it('uses the run real max combo in a winning fallback autopsy (never "×0")', async () => {
    const texts: string[] = [];
    for (let seed = 0; seed < 30; seed++) {
      const res = await handleAutopsy(
        { ...autopsyPayload, won: true, day: 7, cooked: 22, score: 3200, days_survived: 7, max_combo: 23, seed },
        {},
      );
      const text = (res.body as { source: string; autopsy: string }).autopsy;
      expect((res.body as { source: string }).source).toBe('fallback');
      expect(text).not.toContain('×0');
      expect(text).not.toMatch(/\{\w+\}/);
      expect(text.length).toBeLessThanOrEqual(420);
      texts.push(text);
    }
    expect(texts.some((t) => t.includes('×23'))).toBe(true);
  });

  it('returns live text when a provider passes validation', async () => {
    const m = mockFetch(() => chatResponse(JSON.stringify({ autopsy: liveText })));
    const res = await handleAutopsy(autopsyPayload, ENV_GROQ, { fetchImpl: m.fetchImpl, ...fast });
    expect(res.body).toEqual({ source: 'live', provider: 'Groq', autopsy: liveText });
    expect(m.calls).toHaveLength(1);
    expect(m.calls[0].body.max_completion_tokens).toBe(600);
  });

  it('retries a short/invalid autopsy once then falls back', async () => {
    const m = mockFetch(() => chatResponse(JSON.stringify({ autopsy: 'too short' })));
    const res = await handleAutopsy(autopsyPayload, ENV_GROQ, { fetchImpl: m.fetchImpl, ...fast });
    expect((res.body as { source: string }).source).toBe('fallback');
    expect(m.calls).toHaveLength(2);
  });

  it('rejects malformed autopsy requests', async () => {
    const res = await handleAutopsy({ day: 99 }, {});
    expect(res.status).toBe(400);
  });
});
