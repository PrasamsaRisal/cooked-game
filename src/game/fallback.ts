import pingsRaw from '../content/pings.json' with { type: 'json' };
import roastsRaw from '../content/roasts.json' with { type: 'json' };
import cleanRoastsRaw from '../content/roastsClean.json' with { type: 'json' };
import autopsiesRaw from '../content/autopsies.json' with { type: 'json' };
import winAutopsiesRaw from '../content/autopsiesWin.json' with { type: 'json' };
import weakspotsRaw from '../content/weakspots.json' with { type: 'json' };
import { createRng, type Rng } from './rng.js';
import type { AutopsyFacts, Bias, DayPlan, PoolPing, Slot, WeakSpotId } from './types.js';

export const PING_POOL = pingsRaw as unknown as PoolPing[];
export const ROASTS = roastsRaw as unknown as string[];
export const CLEAN_ROASTS = cleanRoastsRaw as unknown as string[];
export const AUTOPSIES = autopsiesRaw as unknown as string[];
export const WIN_AUTOPSIES = winAutopsiesRaw as unknown as string[];
export const WEAKSPOTS = weakspotsRaw as unknown as Record<
  WeakSpotId,
  { label: string; line: string; short: string }
>;

export interface FallbackStats {
  keptNoise?: number;
  swipedMatters?: number;
  expiredMatters?: number;
  mattersMissed?: number;
  keptUrgent?: number;
  keptReels?: number;
  noiseDismissed?: number;
  mattersKept?: number;
}

export function fillTemplate(template: string, vars: Record<string, string | number | boolean>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const v = vars[key];
    return v === undefined ? match : String(v);
  });
}


/**
 * Handwritten templates say "{n} noise pings" etc. When the number is exactly 1,
 * fix the noun so the fallback copy reads like a person wrote it.
 */
export function fixPlurals(text: string): string {
  return text
    .replace(/\b1 noise pings\b/g, '1 noise ping')
    .replace(/\b1 real ones\b/g, '1 real one')
    .replace(/\b1 real deadlines\b/g, '1 real deadline')
    .replace(/\b1 real messages\b/g, '1 real message')
    .replace(/\b1 people\b/g, '1 person')
    .replace(/\b1 reel replies\b/g, '1 reel reply')
    .replace(/\b1 minutes\b/g, '1 minute')
    .replace(/\b1 distractions\b/g, '1 distraction')
    .replace(/\b1 things\b/g, '1 thing');
}

/**
 * Picks a handwritten ping for a code-built slot. Tries an exact archetype match
 * first, then relaxes gracefully so every legal slot always resolves to content.
 */
export function pickPoolPing(pool: PoolPing[], slot: Slot, usedIds: Set<string>, rng: Rng): PoolPing {
  const bias = slot.bias ?? null;
  const tiers: Array<(p: PoolPing) => boolean> = [
    (p) => p.truth === slot.truth && p.sender_type === slot.sender_type && p.style === slot.style && (p.bias ?? null) === bias,
    (p) => p.truth === slot.truth && p.sender_type === slot.sender_type && p.style === slot.style && (p.bias ?? null) === null,
    (p) => p.truth === slot.truth && p.style === slot.style && (p.bias ?? null) === null,
    (p) => p.truth === slot.truth && p.sender_type === slot.sender_type && (p.bias ?? null) === (bias ?? null),
    (p) => p.truth === slot.truth && (p.bias ?? null) === null,
    (p) => p.truth === slot.truth,
    () => true,
  ];

  for (const test of tiers) {
    const all = pool.filter(test);
    if (all.length === 0) continue;
    const fresh = all.filter((p) => !usedIds.has(p.id));
    return rng.pick(fresh.length > 0 ? fresh : all);
  }
  return rng.pick(pool);
}

function statsVars(stats?: FallbackStats): Record<string, number> {
  return {
    keptNoise: stats?.keptNoise ?? 0,
    swipedMatters: stats?.swipedMatters ?? 0,
    expiredMatters: stats?.expiredMatters ?? 0,
    mattersMissed: stats?.mattersMissed ?? (stats?.swipedMatters ?? 0) + (stats?.expiredMatters ?? 0),
    keptUrgent: stats?.keptUrgent ?? 0,
    keptReels: stats?.keptReels ?? 0,
    noiseDismissed: stats?.noiseDismissed ?? 0,
    mattersKept: stats?.mattersKept ?? 0,
  };
}

export interface FallbackDayContext {
  day: number;
  weakSpot: WeakSpotId;
  seed: number;
  stats?: FallbackStats;
}

/** Handwritten fallback roster for a whole day. Same output shape as the live AI. */
export function buildFallbackDay(slots: Slot[], ctx: FallbackDayContext): DayPlan {
  const rng = createRng((ctx.seed ^ Math.imul(ctx.day, 0x85ebca6b) ^ 0x1f123bb5) >>> 0);
  const used = new Set<string>();
  const notifications = slots.map((slot) => {
    const p = pickPoolPing(PING_POOL, slot, used, rng);
    used.add(p.id);
    return { id: slot.id, sender: p.sender, text: p.text, why: p.why };
  });
  const weak = WEAKSPOTS[ctx.weakSpot] ?? WEAKSPOTS.none;
  const vars = statsVars(ctx.stats);
  const roast = fixPlurals(fillTemplate(pickRoastTemplate(vars, rng), vars));
  return {
    source: 'fallback',
    provider: null,
    notifications,
    weak_spot_line: weak.line,
    roast,
  };
}

export function buildFallbackRoast(stats: FallbackStats | undefined, seed: number): string {
  const rng = createRng((seed ^ 0x51ed270b) >>> 0);
  const vars = statsVars(stats);
  return fixPlurals(fillTemplate(pickRoastTemplate(vars, rng), vars));
}

/** Count placeholders that only make sense when the number is non-zero. */
const NONZERO_VARS = ['keptNoise', 'swipedMatters', 'expiredMatters', 'mattersKept', 'noiseDismissed'] as const;

/**
 * Picks a roast that does not read "You opened 0 noise pings" on a clean day.
 * The AI roast goes through validation only; the handwritten fallback stays honest.
 */
function pickRoastTemplate(vars: Record<string, string | number | boolean>, rng: Rng): string {
  const mistakes = Number(vars.keptNoise) + Number(vars.swipedMatters) + Number(vars.expiredMatters);
  if (mistakes === 0) return rng.pick(CLEAN_ROASTS);
  const eligible = ROASTS.filter((t) =>
    NONZERO_VARS.every((k) => !t.includes(`{${k}}`) || Number(vars[k]) > 0),
  );
  return rng.pick(eligible.length > 0 ? eligible : ROASTS);
}

export function autopsyVars(facts: AutopsyFacts): Record<string, string | number | boolean> {
  const weak = WEAKSPOTS[facts.weakSpot] ?? WEAKSPOTS.none;
  return {
    ...facts,
    weakSpotLabel: weak.label,
    weakSpotShort: weak.short,
  };
}

/** Handwritten autopsy template filled with the run's real numbers (win and loss pools differ). */
export function buildFallbackAutopsy(facts: AutopsyFacts, indexSeed = 0): string {
  const templates = facts.won ? WIN_AUTOPSIES : AUTOPSIES;
  const idx =
    Math.abs(facts.keptNoise + facts.day + facts.mattersMissed + facts.maxCombo + indexSeed) % templates.length;
  return fixPlurals(fillTemplate(templates[idx], autopsyVars(facts)));
}

export function weakSpotLabel(id: WeakSpotId): string {
  return (WEAKSPOTS[id] ?? WEAKSPOTS.none).label;
}

export const BIAS_KEYS: Bias[] = ['mom_avoider', 'urgent_bait', 'reel_addict', 'sir_avoider', 'deadline_ghoster'];
