// Shared request handlers. Used by Vercel functions (api/*.ts) and by the Vite dev
// middleware, so local development and production run the exact same logic.
import { buildFallbackAutopsy, buildFallbackDay } from '../../src/game/fallback.js';
import type { AutopsyFacts, DayPlan } from '../../src/game/types.js';
import type { DayRequestPayload } from '../../src/game/payload.js';
import {
  extractJson,
  validateAutopsyRequest,
  validateAutopsyResponse,
  validateDayRequest,
  validateNotificationResponse,
} from '../../src/game/validate.js';
import { generateValidated, type AiDeps, type Env } from './ai.js';
import { buildAutopsyMessages, buildNotificationMessages } from './prompts.js';

export interface CoreResponse {
  status: number;
  body: unknown;
}

export type { AiDeps, Env };

function parseBody(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * POST /api/notifications
 * Validates the code-built slots, asks providers in order for JSON text, strictly
 * validates every response, and falls back to the handwritten pool on any failure.
 */
export async function handleNotifications(
  rawBody: unknown,
  env: Env,
  deps: AiDeps = {},
): Promise<CoreResponse> {
  const parsed = validateDayRequest(parseBody(rawBody));
  if (!parsed.ok) return { status: 400, body: { error: `bad_request:${parsed.error}` } };
  const p: DayRequestPayload = parsed.value;

  const fallback = (): DayPlan =>
    buildFallbackDay(p.slots, { day: p.day, weakSpot: p.weak_spot, seed: p.seed, stats: p.stats });

  const result = await generateValidated(
    buildNotificationMessages(p),
    env,
    (raw) => validateNotificationResponse(raw, p.slots),
    { maxTokens: 1800, parse: extractJson },
    deps,
  );

  if (result.ok) {
    return {
      status: 200,
      body: {
        source: 'live',
        provider: result.provider,
        notifications: result.value.notifications,
        weak_spot_line: result.value.weak_spot_line,
        roast: result.value.roast,
      },
    };
  }

  return { status: 200, body: fallback() };
}

function factsFromAutopsyPayload(p: {
  day: number;
  cooked: number;
  sanity: number;
  score: number;
  won: boolean;
  days_survived: number;
  max_combo: number;
  weak_spot: DayRequestPayload['weak_spot'];
  stats: DayRequestPayload['stats'];
}): AutopsyFacts {
  return {
    day: p.day,
    cooked: p.cooked,
    sanity: p.sanity,
    score: p.score,
    won: p.won,
    daysSurvived: p.days_survived,
    maxCombo: p.max_combo,
    weakSpot: p.weak_spot,
    keptNoise: p.stats.keptNoise,
    swipedMatters: p.stats.swipedMatters,
    expiredMatters: p.stats.expiredMatters,
    mattersMissed: p.stats.mattersMissed || p.stats.swipedMatters + p.stats.expiredMatters,
    keptUrgent: p.stats.keptUrgent,
    keptReels: p.stats.keptReels,
    noiseDismissed: p.stats.noiseDismissed,
    mattersKept: p.stats.mattersKept,
  };
}

/**
 * POST /api/autopsy
 * Returns {"autopsy": "..."} from the first provider that passes validation, or a
 * handwritten template filled with the run's real numbers.
 */
export async function handleAutopsy(rawBody: unknown, env: Env, deps: AiDeps = {}): Promise<CoreResponse> {
  const parsed = validateAutopsyRequest(parseBody(rawBody));
  if (!parsed.ok) return { status: 400, body: { error: `bad_request:${parsed.error}` } };
  const p = parsed.value;
  const facts = factsFromAutopsyPayload(p);

  const result = await generateValidated(
    buildAutopsyMessages(p),
    env,
    validateAutopsyResponse,
    { maxTokens: 600, parse: extractJson },
    deps,
  );

  if (result.ok) {
    return { status: 200, body: { source: 'live', provider: result.provider, autopsy: result.value.autopsy } };
  }

  return {
    status: 200,
    body: { source: 'fallback', provider: null, autopsy: buildFallbackAutopsy(facts, p.seed % 5) },
  };
}
