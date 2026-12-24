import { MAX_SLOTS } from './config.js';
import type { AutopsyRequestPayload, DayRequestPayload, DayStats } from './payload.js';
import type {
  Bias,
  Category,
  CopingMove,
  NotificationText,
  SenderType,
  Slot,
  Style,
  Truth,
  WeakSpotId,
} from './types.js';

export const ALLOWED = {
  category: ['noise', 'matters', 'trap'] as Category[],
  truth: ['noise', 'matters'] as Truth[],
  style: ['reels', 'youtube', 'discord', 'chat', 'shopping', 'urgent', 'sms', 'call', 'email', 'portal'] as Style[],
  sender_type: ['reels', 'youtube', 'discord', 'friend', 'shopping', 'spam', 'mom', 'sir', 'teammate', 'college'] as SenderType[],
  bias: ['mom_avoider', 'urgent_bait', 'reel_addict', 'sir_avoider', 'deadline_ghoster'] as Bias[],
  weakSpot: ['none', 'mom_avoider', 'urgent_bait', 'reel_addict', 'sir_avoider', 'deadline_ghoster'] as WeakSpotId[],
  coping: ['phone_away', 'night_plan', 'study_partner'] as CopingMove[],
};

export const LIMITS = {
  sender: 24,
  text: 80,
  why: 140,
  weakSpotLine: 120,
  roast: 160,
  autopsyMin: 40,
  autopsyMax: 420,
  mistakeList: 40,
};

export interface ValidNotificationResponse {
  notifications: NotificationText[];
  weak_spot_line: string;
  roast: string;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

function fail<T>(error: string): ValidationResult<T> {
  return { ok: false, error };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const BAD_PATTERNS: RegExp[] = [
  /\bfuck\w*/i,
  /\bshit\w*/i,
  /\bbitch\w*/i,
  /\bbastard\w*/i,
  /\basshole\w*/i,
  /\bslut\w*/i,
  /\bwhore\w*/i,
  /\brap(e|ed|ist)\b/i,
  /\bnigg\w*/i,
  /\bfagg\w*/i,
  /\bchutiya\w*/i,
  /\bmadarchod\w*/i,
  /\bbhosdi\w*/i,
  /\brandi\b/i,
  /\bporn\w*/i,
  /\bnude\w*/i,
  /\bsex\b/i,
];

/** Lightweight safety + hygiene check for AI-written copy. */
export function hasBadContent(text: string): boolean {
  if (/[<>]/.test(text)) return true;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) return true;
  return BAD_PATTERNS.some((re) => re.test(text));
}

function cleanString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  return s.length > 0 ? s : null;
}

/** Parses JSON from a model reply that may be wrapped in prose or code fences. */
export function extractJson(text: string): unknown | null {
  const trimmed = text.trim();
  const attempts: string[] = [trimmed];
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) attempts.push(fence[1].trim());
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first >= 0 && last > first) attempts.push(trimmed.slice(first, last + 1));
  for (const candidate of attempts) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try next
    }
  }
  return null;
}

/**
 * Strict validation for the AI's notification response.
 * - exact top-level keys
 * - ids match the code-built slots exactly (no missing, no extra, no duplicates)
 * - per-field length limits, no slurs/NSFW/HTML
 */
export function validateNotificationResponse(raw: unknown, slots: Slot[]): ValidationResult<ValidNotificationResponse> {
  if (!isRecord(raw)) return fail('not_object');
  const keys = Object.keys(raw).sort();
  if (keys.join(',') !== 'notifications,roast,weak_spot_line') return fail('bad_top_level_keys');
  if (!Array.isArray(raw.notifications)) return fail('notifications_not_array');
  if (raw.notifications.length !== slots.length) return fail('wrong_notification_count');

  const expected = new Set(slots.map((s) => s.id));
  const seen = new Set<string>();
  const notifications: NotificationText[] = [];

  for (const item of raw.notifications) {
    if (!isRecord(item)) return fail('item_not_object');
    if (Object.keys(item).sort().join(',') !== 'id,sender,text,why') return fail('bad_item_keys');
    const id = cleanString(item.id);
    if (!id || !expected.has(id) || seen.has(id)) return fail('bad_id');
    const sender = cleanString(item.sender);
    const text = cleanString(item.text);
    const why = cleanString(item.why);
    if (!sender || sender.length > LIMITS.sender) return fail('bad_sender');
    if (!text || text.length > LIMITS.text) return fail('bad_text');
    if (!why || why.length > LIMITS.why) return fail('bad_why');
    if (hasBadContent(sender) || hasBadContent(text) || hasBadContent(why)) return fail('unsafe_text');
    seen.add(id);
    notifications.push({ id, sender, text, why });
  }
  if (seen.size !== expected.size) return fail('missing_id');

  const weak = cleanString(raw.weak_spot_line);
  const roast = cleanString(raw.roast);
  if (!weak || weak.length > LIMITS.weakSpotLine || hasBadContent(weak)) return fail('bad_weak_spot_line');
  if (!roast || roast.length > LIMITS.roast || hasBadContent(roast)) return fail('bad_roast');

  return { ok: true, value: { notifications, weak_spot_line: weak, roast } };
}

/** Strict validation for POST /api/autopsy → {"autopsy": "..."} */
export function validateAutopsyResponse(raw: unknown): ValidationResult<{ autopsy: string }> {
  if (!isRecord(raw)) return fail('not_object');
  if (Object.keys(raw).sort().join(',') !== 'autopsy') return fail('bad_top_level_keys');
  const autopsy = cleanString(raw.autopsy);
  if (!autopsy || autopsy.length < LIMITS.autopsyMin || autopsy.length > LIMITS.autopsyMax) return fail('bad_autopsy');
  if (hasBadContent(autopsy)) return fail('unsafe_text');
  return { ok: true, value: { autopsy } };
}

function sanitizeToken(v: unknown, max = 30): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[^a-zA-Z0-9_:-]/g, '').slice(0, max);
  return s.length > 0 ? s : null;
}

function num(v: unknown, lo: number, hi: number, fallback = 0): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(lo, Math.min(hi, v));
}

function normalizeStats(v: unknown): DayStats {
  const r = isRecord(v) ? v : {};
  const keys: Array<keyof DayStats> = [
    'keptNoise',
    'swipedMatters',
    'expiredMatters',
    'mattersMissed',
    'keptUrgent',
    'keptReels',
    'noiseDismissed',
    'mattersKept',
  ];
  const out = {} as DayStats;
  for (const k of keys) out[k] = Math.round(num(r[k], 0, 9999, 0));
  return out;
}

function normalizeMistakes(v: unknown): DayRequestPayload['mistakes'] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, LIMITS.mistakeList).flatMap((item) => {
    if (!isRecord(item)) return [];
    const sender_type = sanitizeToken(item.sender_type, 30);
    const category = sanitizeToken(item.category, 30);
    const truth = sanitizeToken(item.truth, 30);
    const action = sanitizeToken(item.action, 30);
    if (!sender_type || !category || !truth || !action) return [];
    return [{ sender_type, category, truth, action }];
  });
}

/** Server-side validation of the client's day request (also used by tests). */
export function validateDayRequest(raw: unknown): ValidationResult<DayRequestPayload> {
  if (!isRecord(raw)) return fail('body');
  const day = raw.day;
  if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 7) return fail('day');
  const weak_spot = raw.weak_spot;
  if (typeof weak_spot !== 'string' || !ALLOWED.weakSpot.includes(weak_spot as WeakSpotId)) return fail('weak_spot');
  const seed = raw.seed;
  if (typeof seed !== 'number' || !Number.isFinite(seed)) return fail('seed');
  const coping_move = raw.coping_move ?? 'night_plan';
  if (typeof coping_move !== 'string' || !ALLOWED.coping.includes(coping_move as CopingMove)) return fail('coping_move');
  if (!Array.isArray(raw.slots) || raw.slots.length < 1 || raw.slots.length > MAX_SLOTS) return fail('slots');

  const slots: Slot[] = [];
  const seen = new Set<string>();
  for (const s of raw.slots) {
    if (!isRecord(s)) return fail('slot');
    const id = s.id;
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,16}$/i.test(id) || seen.has(id)) return fail('slot_id');
    if (!ALLOWED.category.includes(s.category as Category)) return fail('slot_category');
    if (!ALLOWED.truth.includes(s.truth as Truth)) return fail('slot_truth');
    if (!ALLOWED.sender_type.includes(s.sender_type as SenderType)) return fail('slot_sender_type');
    if (!ALLOWED.style.includes(s.style as Style)) return fail('slot_style');
    const bias = s.bias ?? null;
    if (bias !== null && !ALLOWED.bias.includes(bias as Bias)) return fail('slot_bias');
    seen.add(id);
    slots.push({
      id,
      category: s.category as Category,
      truth: s.truth as Truth,
      sender_type: s.sender_type as SenderType,
      style: s.style as Style,
      bias: bias as Bias | null,
    });
  }

  const stats = normalizeStats(raw.stats);
  return {
    ok: true,
    value: {
      day,
      cooked: Math.round(num(raw.cooked, 0, 100, 0)),
      coping_move: coping_move as CopingMove,
      mistakes: normalizeMistakes(raw.mistakes),
      swiped_matters_count: stats.swipedMatters,
      kept_noise_count: stats.keptNoise,
      weak_spot: weak_spot as WeakSpotId,
      slots,
      seed: Math.floor(seed) >>> 0,
      stats,
    },
  };
}

export function validateAutopsyRequest(raw: unknown): ValidationResult<AutopsyRequestPayload> {
  if (!isRecord(raw)) return fail('body');
  const day = raw.day;
  if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 7) return fail('day');
  const weak_spot = raw.weak_spot;
  if (typeof weak_spot !== 'string' || !ALLOWED.weakSpot.includes(weak_spot as WeakSpotId)) return fail('weak_spot');
  const seed = raw.seed;
  if (typeof seed !== 'number' || !Number.isFinite(seed)) return fail('seed');
  return {
    ok: true,
    value: {
      day,
      cooked: Math.round(num(raw.cooked, 0, 100, 100)),
      sanity: Math.round(num(raw.sanity, 0, 100, 0)),
      score: Math.round(num(raw.score, 0, 99999, 0)),
      won: raw.won === true,
      days_survived: Math.round(num(raw.days_survived, 0, 7, 0)),
      max_combo: Math.round(num(raw.max_combo, 0, 999, 0)),
      weak_spot: weak_spot as WeakSpotId,
      mistakes: normalizeMistakes(raw.mistakes),
      stats: normalizeStats(raw.stats),
      seed: Math.floor(seed) >>> 0,
    },
  };
}
