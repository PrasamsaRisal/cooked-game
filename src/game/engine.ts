import { RULES, dayConfig } from './config';
import { applyCoping, buildSpawnSchedule, ttlForSlot } from './slots';
import { comboMult } from './scoring';
import type {
  Action,
  LogEntry,
  PingState,
  ResolveAction,
  RoundEvent,
  RoundInput,
  RoundState,
} from './types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Creates a round from code-built slots + text notifications (AI live or fallback).
 * Pure and deterministic for a given input.
 */
export function createRound(input: RoundInput): RoundState {
  const cfg = dayConfig(input.day);
  const activeSlots = applyCoping(input.baseSlots, input.coping);
  const schedule = buildSpawnSchedule(activeSlots, input.day, input.coping);
  const textById = new Map(input.notifications.map((n) => [n.id, n]));

  const pings: PingState[] = activeSlots.map((slot, i) => {
    const text = textById.get(slot.id);
    if (!text) throw new Error(`Missing notification text for slot ${slot.id}`);
    return {
      ...slot,
      sender: text.sender,
      text: text.text,
      why: text.why,
      status: 'pending',
      scheduledAt: schedule[i],
      spawnedAt: 0,
      ttl: ttlForSlot(slot, input.day, input.coping, input.weakSpot),
      expiresAt: 0,
      resolvedAt: 0,
    };
  });

  return {
    day: input.day,
    seed: input.seed,
    coping: input.coping,
    weakSpot: input.weakSpot,
    isStorm: !!cfg.storm,
    elapsed: 0,
    status: 'running',
    pings,
    nextSpawn: 0,
    maxVisible: cfg.maxVisible,
    cooked: clamp(input.startCooked, 0, 95),
    sanity: clamp(input.startSanity, 0, 100),
    combo: 0,
    maxCombo: 0,
    score: 0,
    peakCooked: clamp(input.startCooked, 0, 95),
    startCooked: clamp(input.startCooked, 0, 95),
    alarmFired: input.startCooked >= RULES.alarmAt,
    log: [],
  };
}

export function activePings(state: RoundState): PingState[] {
  return state.pings.filter((p) => p.status === 'active');
}

/** Active pings, newest first (what the notification shade shows at the top). */
export function activePingsNewestFirst(state: RoundState): PingState[] {
  return state.pings.filter((p) => p.status === 'active').reverse();
}

function applyResolve(state: RoundState, ping: PingState, action: Action, events: RoundEvent[]): void {
  ping.status = action;
  ping.resolvedAt = state.elapsed;

  let correct: boolean | null;
  let points = 0;
  let cookedDelta = 0;
  let sanityDelta = 0;
  let mult = 1;

  const calmBonus =
    state.coping === 'night_plan' && state.elapsed <= RULES.nightPlanCalmMs ? RULES.nightPlanBonusMult : 1;

  if (ping.truth === 'noise') {
    if (action === 'swiped') {
      state.combo += 1;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      mult = comboMult(state.combo) * calmBonus;
      points = Math.round(RULES.noiseDismissPoints * mult);
      cookedDelta = -RULES.noiseDismissCooling;
      correct = true;
    } else if (action === 'kept') {
      state.combo = 0;
      cookedDelta = RULES.noiseKeptCooked;
      correct = false;
    } else {
      // noise expiring is neutral: you ignored it, which is fine
      correct = null;
    }
  } else {
    if (action === 'kept') {
      state.combo += 1;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      mult = comboMult(state.combo) * calmBonus;
      points = Math.round(RULES.mattersKeepPoints * mult);
      sanityDelta = RULES.mattersKeepSanity;
      correct = true;
    } else if (action === 'swiped') {
      state.combo = 0;
      cookedDelta = RULES.mattersSwipedCooked;
      sanityDelta = -RULES.mattersSwipedSanity;
      correct = false;
    } else {
      state.combo = 0;
      cookedDelta = RULES.mattersExpiredCooked;
      sanityDelta = -RULES.mattersExpiredSanity;
      correct = false;
    }
  }

  state.score += points;
  state.cooked = clamp(state.cooked + cookedDelta, 0, 100);
  state.peakCooked = Math.max(state.peakCooked, state.cooked);
  state.sanity = clamp(state.sanity + sanityDelta, 0, 100);

  const entry: LogEntry = {
    id: ping.id,
    day: state.day,
    category: ping.category,
    truth: ping.truth,
    style: ping.style,
    sender_type: ping.sender_type,
    sender: ping.sender,
    text: ping.text,
    why: ping.why,
    action,
    correct,
    points,
    cookedDelta,
    sanityDelta,
    spawnedAt: ping.spawnedAt,
    resolvedAt: ping.resolvedAt,
  };
  state.log.push(entry);

  events.push({
    type: 'resolved',
    id: ping.id,
    action,
    truth: ping.truth,
    category: ping.category,
    correct,
    points,
    cookedDelta,
    sanityDelta,
    combo: state.combo,
    mult: Number(mult.toFixed(2)),
  });

  if (!state.alarmFired && state.cooked >= RULES.alarmAt) {
    state.alarmFired = true;
    events.push({ type: 'alarm', cooked: state.cooked });
  }
}

function checkEnd(state: RoundState, events: RoundEvent[]): void {
  if (state.status !== 'running') return;

  if (state.cooked >= 100) {
    state.status = 'cooked';
    events.push({ type: 'end', status: 'cooked', bonus: 0 });
    return;
  }
  if (state.sanity <= 0) {
    state.status = 'sanity';
    events.push({ type: 'end', status: 'sanity', bonus: 0 });
    return;
  }
  if (state.nextSpawn >= state.pings.length && state.pings.every((p) => p.status !== 'active')) {
    state.status = 'survived';
    const bonus = RULES.surviveBonus + RULES.surviveComboBonus * state.maxCombo;
    state.score += bonus;
    events.push({ type: 'end', status: 'survived', bonus });
  }
}

/**
 * Advances the round clock. Mutates state and returns what happened so the UI can
 * animate it. Callers should clamp dtMs (e.g. 60ms) so a background tab does not
 * fast-forward the day when it returns.
 */
export function tick(state: RoundState, dtMs: number): RoundEvent[] {
  const events: RoundEvent[] = [];
  if (state.status !== 'running') return events;

  state.elapsed += Math.max(0, dtMs);

  // expire active pings
  for (const p of state.pings) {
    if (p.status === 'active' && state.elapsed >= p.expiresAt) {
      applyResolve(state, p, 'expired', events);
    }
  }
  checkEnd(state, events);
  if (state.status !== 'running') return events;

  // spawn every ping whose time has come
  while (state.nextSpawn < state.pings.length && state.elapsed >= state.pings[state.nextSpawn].scheduledAt) {
    if (state.status !== 'running') break;

    const active = activePings(state);
    if (active.length >= state.maxVisible) {
      // shade is full — the oldest notification falls off the bottom unanswered
      applyResolve(state, active[0], 'expired', events);
      checkEnd(state, events);
      if (state.status !== 'running') break;
    }

    const p = state.pings[state.nextSpawn];
    state.nextSpawn += 1;
    p.status = 'active';
    p.spawnedAt = state.elapsed;
    p.expiresAt = state.elapsed + p.ttl;
    events.push({ type: 'spawn', id: p.id });
  }

  checkEnd(state, events);
  return events;
}

/** Player input: swipe = dismiss, keep = open/keep. */
export function act(state: RoundState, id: string, action: ResolveAction): RoundEvent[] {
  const events: RoundEvent[] = [];
  if (state.status !== 'running') return events;
  const ping = state.pings.find((p) => p.id === id && p.status === 'active');
  if (!ping) return events;

  applyResolve(state, ping, action === 'swipe' ? 'swiped' : 'kept', events);
  checkEnd(state, events);
  return events;
}
