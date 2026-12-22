import { dayConfig, RULES } from './config';
import { createRng, hashString, type Rng } from './rng';
import type { Bias, CopingMove, SenderType, Slot, Style, WeakSpotId } from './types';

type SlotDraft = Omit<Slot, 'id'>;

const NOISE_ARCHETYPES: Array<{ sender_type: SenderType; style: Style }> = [
  { sender_type: 'reels', style: 'reels' },
  { sender_type: 'reels', style: 'reels' },
  { sender_type: 'youtube', style: 'youtube' },
  { sender_type: 'youtube', style: 'youtube' },
  { sender_type: 'discord', style: 'discord' },
  { sender_type: 'discord', style: 'discord' },
  { sender_type: 'friend', style: 'chat' },
  { sender_type: 'friend', style: 'chat' },
  { sender_type: 'shopping', style: 'shopping' },
];

const MATTERS_ARCHETYPES: Array<{ sender_type: SenderType; style: Style }> = [
  { sender_type: 'mom', style: 'sms' },
  { sender_type: 'mom', style: 'sms' },
  { sender_type: 'mom', style: 'call' },
  { sender_type: 'sir', style: 'email' },
  { sender_type: 'sir', style: 'email' },
  { sender_type: 'sir', style: 'sms' },
  { sender_type: 'teammate', style: 'chat' },
  { sender_type: 'teammate', style: 'chat' },
  { sender_type: 'college', style: 'portal' },
];

function noiseSlots(slots: SlotDraft[]): SlotDraft[] {
  return slots.filter((s) => s.category === 'noise');
}
function trapSlots(slots: SlotDraft[]): SlotDraft[] {
  return slots.filter((s) => s.category === 'trap');
}

function randomNoiseIndex(slots: SlotDraft[], rng: Rng): number {
  const idx = slots.map((s, i) => (s.category === 'noise' ? i : -1)).filter((i) => i >= 0);
  return idx.length ? rng.pick(idx) : -1;
}

/**
 * Nudges the day's composition toward the player's weak spot.
 * The total slot count never changes here; only the flavour/truth of some slots.
 */
function applyWeakSpotBias(slots: SlotDraft[], weakSpot: WeakSpotId, rng: Rng): void {
  if (weakSpot === 'none') return;

  if (weakSpot === 'mom_avoider') {
    const traps = trapSlots(slots);
    const target = Math.max(1, Math.ceil(traps.length * 0.75));
    let hiddenMom = traps.filter((s) => s.truth === 'matters' && s.sender_type === 'mom').length;
    for (const s of rng.shuffle(traps)) {
      if (hiddenMom >= target) break;
      if (s.truth === 'matters' && s.sender_type === 'mom') continue;
      Object.assign(s, {
        category: 'trap',
        truth: 'matters',
        sender_type: 'mom',
        style: rng.chance(0.65) ? 'discord' : 'reels',
        bias: 'mom_avoider',
      } satisfies Partial<SlotDraft>);
      hiddenMom += 1;
    }
    if (noiseSlots(slots).length > 4) {
      const i = randomNoiseIndex(slots, rng);
      Object.assign(slots[i], {
        category: 'trap',
        truth: 'matters',
        sender_type: 'mom',
        style: 'discord',
        bias: 'mom_avoider',
      } satisfies Partial<SlotDraft>);
    }
    return;
  }

  if (weakSpot === 'urgent_bait') {
    let trapNoise = 0;
    for (const s of slots) {
      if (s.category === 'trap') {
        Object.assign(s, {
          truth: 'noise',
          sender_type: 'spam',
          style: 'urgent',
          bias: 'urgent_bait',
        } satisfies Partial<SlotDraft>);
        trapNoise += 1;
      }
    }
    const goal = Math.min(5, trapNoise + 2);
    let remainingNoise = noiseSlots(slots).length;
    const shuffledNoise = rng.shuffle(slots.map((s, i) => (s.category === 'noise' ? i : -1)).filter((i) => i >= 0));
    for (const i of shuffledNoise) {
      if (trapNoise >= goal || remainingNoise <= 4) break;
      Object.assign(slots[i], {
        category: 'trap',
        truth: 'noise',
        sender_type: 'spam',
        style: 'urgent',
        bias: 'urgent_bait',
      } satisfies Partial<SlotDraft>);
      trapNoise += 1;
      remainingNoise -= 1;
    }
    return;
  }

  if (weakSpot === 'reel_addict') {
    const reelArchetypes: Array<{ sender_type: SenderType; style: Style }> = [
      { sender_type: 'reels', style: 'reels' },
      { sender_type: 'reels', style: 'reels' },
      { sender_type: 'youtube', style: 'youtube' },
      { sender_type: 'discord', style: 'discord' },
    ];
    for (const s of noiseSlots(slots)) {
      if (rng.chance(0.7)) {
        const a = rng.pick(reelArchetypes);
        s.sender_type = a.sender_type;
        s.style = a.style;
      }
    }
    return;
  }

  if (weakSpot === 'sir_avoider') {
    const traps = trapSlots(slots);
    const target = Math.max(1, Math.ceil(traps.length * 0.75));
    let hiddenSir = traps.filter((s) => s.truth === 'matters' && s.sender_type === 'sir').length;
    for (const s of rng.shuffle(traps)) {
      if (hiddenSir >= target) break;
      if (s.truth === 'matters' && s.sender_type === 'sir') continue;
      Object.assign(s, {
        category: 'trap',
        truth: 'matters',
        sender_type: 'sir',
        style: rng.chance(0.6) ? 'discord' : 'shopping',
        bias: 'sir_avoider',
      } satisfies Partial<SlotDraft>);
      hiddenSir += 1;
    }
    if (noiseSlots(slots).length > 4) {
      const i = randomNoiseIndex(slots, rng);
      Object.assign(slots[i], {
        category: 'trap',
        truth: 'matters',
        sender_type: 'sir',
        style: 'discord',
        bias: 'sir_avoider',
      } satisfies Partial<SlotDraft>);
    }
    for (const s of slots) {
      if (s.category === 'matters' && rng.chance(0.5)) {
        s.sender_type = rng.chance(0.7) ? 'sir' : 'college';
        s.style = s.sender_type === 'sir' ? rng.pick(['email', 'sms'] as const) : 'portal';
      }
    }
    return;
  }

  if (weakSpot === 'deadline_ghoster') {
    let remainingNoise = noiseSlots(slots).length;
    const candidates = rng.shuffle(slots.map((s, i) => (s.category === 'noise' ? i : -1)).filter((i) => i >= 0));
    let converted = 0;
    for (const i of candidates) {
      if (converted >= 2 || remainingNoise <= 4) break;
      const sender_type: SenderType = rng.chance(0.6) ? 'teammate' : 'college';
      Object.assign(slots[i], {
        category: 'matters',
        truth: 'matters',
        sender_type,
        style: sender_type === 'teammate' ? 'chat' : 'portal',
        bias: null,
      } satisfies Partial<SlotDraft>);
      converted += 1;
      remainingNoise -= 1;
    }
  }
}

/**
 * Builds the day's base slot list (before the coping move removes any pings).
 * AI is asked to write text for these slots, so prefetching does not need to know
 * which coping move the player will pick.
 */
export function buildBaseSlots(day: number, seed: number, weakSpot: WeakSpotId): Slot[] {
  const cfg = dayConfig(day);
  const rng = createRng((seed ^ Math.imul(day, 0x9e3779b1)) >>> 0);
  const drafts: SlotDraft[] = [];

  for (let i = 0; i < cfg.noise; i++) {
    const a = rng.pick(NOISE_ARCHETYPES);
    drafts.push({ category: 'noise', truth: 'noise', sender_type: a.sender_type, style: a.style, bias: null });
  }
  for (let i = 0; i < cfg.matters; i++) {
    const a = rng.pick(MATTERS_ARCHETYPES);
    drafts.push({ category: 'matters', truth: 'matters', sender_type: a.sender_type, style: a.style, bias: null });
  }
  const trapNoiseCount = Math.max(0, cfg.traps - cfg.trapMatters);
  for (let i = 0; i < trapNoiseCount; i++) {
    drafts.push({ category: 'trap', truth: 'noise', sender_type: 'spam', style: 'urgent', bias: 'urgent_bait' });
  }
  for (let i = 0; i < cfg.trapMatters; i++) {
    if (rng.chance(0.5)) {
      drafts.push({
        category: 'trap',
        truth: 'matters',
        sender_type: 'mom',
        style: rng.chance(0.6) ? 'discord' : 'reels',
        bias: 'mom_avoider',
      });
    } else {
      drafts.push({
        category: 'trap',
        truth: 'matters',
        sender_type: 'sir',
        style: rng.chance(0.6) ? 'discord' : 'shopping',
        bias: 'sir_avoider',
      });
    }
  }

  applyWeakSpotBias(drafts, weakSpot, rng);

  const shuffled = rng.shuffle(drafts);
  return shuffled.map((d, i) => ({ ...d, id: `d${day}-${String(i + 1).padStart(2, '0')}` }));
}

/**
 * Applies the chosen coping move. Deterministic from slot ids, so the prefetched
 * AI text (keyed by slot id) still lines up after pings are removed.
 */
export function applyCoping(slots: Slot[], coping: CopingMove): Slot[] {
  if (coping === 'night_plan') return slots.slice();

  const byHashDesc = (a: Slot, b: Slot) => hashString(b.id) - hashString(a.id);

  if (coping === 'phone_away') {
    const target = Math.max(1, Math.round(slots.length * RULES.phoneAwayKeep));
    let excess = slots.length - target;
    const drop = new Set<string>();
    const groups: Array<Slot['category']> = ['noise', 'trap', 'matters'];
    for (const category of groups) {
      for (const s of slots.filter((s) => s.category === category).sort(byHashDesc)) {
        if (excess <= 0) break;
        drop.add(s.id);
        excess -= 1;
      }
    }
    return slots.filter((s) => !drop.has(s.id));
  }

  // study_partner — noise pings halved
  const noise = slots.filter((s) => s.category === 'noise');
  const dropCount = Math.floor(noise.length / 2);
  const drop = new Set(
    noise
      .slice()
      .sort(byHashDesc)
      .slice(0, dropCount)
      .map((s) => s.id),
  );
  return slots.filter((s) => !drop.has(s.id));
}

/** Base fuse for a ping after coping / weak-spot modifiers. */
export function ttlForSlot(slot: Pick<Slot, 'truth'>, day: number, coping: CopingMove, weakSpot: WeakSpotId): number {
  let ttl = dayConfig(day).ttlMs;
  if (slot.truth === 'matters') {
    if (coping === 'phone_away') ttl -= RULES.phoneAwayMattersLateMs;
    if (weakSpot === 'deadline_ghoster') ttl -= RULES.deadlineGhostFuseMs;
  }
  return Math.max(RULES.minTtlMs, ttl);
}

/** Spawn schedule in ms. The night-before plan doubles the gap during the first 8s. */
export function buildSpawnSchedule(slots: Slot[], day: number, coping: CopingMove): number[] {
  const cfg = dayConfig(day);
  const times: number[] = [];
  let t = RULES.firstSpawnMs;
  for (let i = 0; i < slots.length; i++) {
    if (i > 0) {
      const calm = coping === 'night_plan' && t < RULES.nightPlanCalmMs;
      t += cfg.spawnMs * (calm ? RULES.nightPlanCalmFactor : 1);
    }
    times.push(t);
  }
  return times;
}

/** Draft helper exported for tests. */
export const _internal = { NOISE_ARCHETYPES, MATTERS_ARCHETYPES };
export type { Bias };
