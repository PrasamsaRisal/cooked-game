import { describe, expect, it } from 'vitest';
import { buildBaseSlots } from '../src/game/slots';
import { emptyStats } from '../src/game/payload';
import {
  extractJson,
  hasBadContent,
  validateAutopsyRequest,
  validateAutopsyResponse,
  validateDayRequest,
  validateNotificationResponse,
} from '../src/game/validate';
import type { Slot } from '../src/game/types';

const slots: Slot[] = buildBaseSlots(2, 10, 'urgent_bait');

function validResponse(s: Slot[] = slots) {
  return {
    notifications: s.map((slot) => ({ id: slot.id, sender: 'Sender', text: 'Short text', why: 'Because code says so' })),
    weak_spot_line: 'Tomorrow adapts.',
    roast: 'You got cooked.',
  };
}

describe('hasBadContent', () => {
  it('rejects slurs, NSFW and angle brackets', () => {
    expect(hasBadContent('you are a fucking idiot')).toBe(true);
    expect(hasBadContent('send nudes')).toBe(true);
    expect(hasBadContent('<script>alert(1)</script>')).toBe(true);
    expect(hasBadContent('cha\\u0007r')).toBe(false); // escaped literal, harmless
  });
  it('allows normal student banter', () => {
    expect(hasBadContent('Sir, the lab report is due tonight')).toBe(false);
    expect(hasBadContent('beta call me when free')).toBe(false);
  });
});

describe('extractJson', () => {
  it('parses raw JSON', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });
  it('parses fenced JSON', () => {
    expect(extractJson('Sure!\n```json\n{"a":2}\n```\nDone')).toEqual({ a: 2 });
  });
  it('parses JSON surrounded by prose', () => {
    expect(extractJson('Here you go: {"a":3} hope that helps')).toEqual({ a: 3 });
  });
  it('returns null for nonsense', () => {
    expect(extractJson('not json at all')).toBeNull();
    expect(extractJson('')).toBeNull();
  });
});

describe('validateNotificationResponse', () => {
  it('accepts a valid response (any order)', () => {
    const raw = validResponse();
    raw.notifications.reverse();
    const res = validateNotificationResponse(raw, slots);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.notifications.map((n) => n.id).sort()).toEqual(slots.map((s) => s.id).sort());
    }
  });

  it('rejects missing, extra, duplicate or wrong ids', () => {
    const missing = validResponse();
    missing.notifications.pop();
    expect(validateNotificationResponse(missing, slots)).toMatchObject({ ok: false, error: 'wrong_notification_count' });

    const extra = validResponse();
    extra.notifications.push({ id: 'zzz', sender: 'X', text: 'Y', why: 'Z' });
    expect(validateNotificationResponse(extra, slots)).toMatchObject({ ok: false, error: 'wrong_notification_count' });

    const dup = validResponse();
    dup.notifications[1].id = dup.notifications[0].id;
    expect(validateNotificationResponse(dup, slots)).toMatchObject({ ok: false, error: 'bad_id' });

    const wrongId = validResponse();
    wrongId.notifications[0].id = 'nope';
    expect(validateNotificationResponse(wrongId, slots)).toMatchObject({ ok: false, error: 'bad_id' });
  });

  it('rejects extra keys and bad shapes', () => {
    const withExtra = { ...validResponse(), extra: true };
    expect(validateNotificationResponse(withExtra, slots)).toMatchObject({ ok: false, error: 'bad_top_level_keys' });

    const itemExtra = validResponse();
    (itemExtra.notifications[0] as Record<string, unknown>).truth = 'noise';
    expect(validateNotificationResponse(itemExtra, slots)).toMatchObject({ ok: false, error: 'bad_item_keys' });

    expect(validateNotificationResponse([], slots)).toMatchObject({ ok: false });
    expect(validateNotificationResponse(null, slots)).toMatchObject({ ok: false, error: 'not_object' });
  });

  it('enforces text limits: text ≤ 80 chars, sender ≤ 24, why ≤ 140, weak line ≤ 120, roast ≤ 160', () => {
    const longText = validResponse();
    longText.notifications[0].text = 'x'.repeat(81);
    expect(validateNotificationResponse(longText, slots)).toMatchObject({ ok: false, error: 'bad_text' });

    const okText = validResponse();
    okText.notifications[0].text = 'x'.repeat(80);
    expect(validateNotificationResponse(okText, slots).ok).toBe(true);

    const longSender = validResponse();
    longSender.notifications[0].sender = 'x'.repeat(25);
    expect(validateNotificationResponse(longSender, slots)).toMatchObject({ ok: false, error: 'bad_sender' });

    const longWhy = validResponse();
    longWhy.notifications[0].why = 'x'.repeat(141);
    expect(validateNotificationResponse(longWhy, slots)).toMatchObject({ ok: false, error: 'bad_why' });

    const longWeak = validResponse();
    longWeak.weak_spot_line = 'x'.repeat(121);
    expect(validateNotificationResponse(longWeak, slots)).toMatchObject({ ok: false, error: 'bad_weak_spot_line' });

    const longRoast = validResponse();
    longRoast.roast = 'x'.repeat(161);
    expect(validateNotificationResponse(longRoast, slots)).toMatchObject({ ok: false, error: 'bad_roast' });

    const emptyText = validResponse();
    emptyText.notifications[0].text = '   ';
    expect(validateNotificationResponse(emptyText, slots)).toMatchObject({ ok: false, error: 'bad_text' });
  });

  it('rejects unsafe or HTML content anywhere', () => {
    const a = validResponse();
    a.notifications[0].text = '<b>free</b>';
    expect(validateNotificationResponse(a, slots)).toMatchObject({ ok: false, error: 'unsafe_text' });

    const b = validResponse();
    b.roast = 'you absolute bitch';
    expect(validateNotificationResponse(b, slots)).toMatchObject({ ok: false, error: 'bad_roast' });

    const c = validResponse();
    c.weak_spot_line = 'porn tomorrow';
    expect(validateNotificationResponse(c, slots)).toMatchObject({ ok: false, error: 'bad_weak_spot_line' });
  });

  it('normalises whitespace and trims', () => {
    const raw = validResponse();
    raw.notifications[0].text = '  beta   call\nme  ';
    const res = validateNotificationResponse(raw, slots);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.notifications[0].text).toBe('beta call me');
  });
});

describe('validateAutopsyResponse', () => {
  const good = 'You kept 5 noise pings and let 2 real deadlines expire. The meter hit 100% on Day 4 because you never learned.';
  it('accepts a well-formed autopsy', () => {
    const res = validateAutopsyResponse({ autopsy: good });
    expect(res).toEqual({ ok: true, value: { autopsy: good } });
  });
  it('rejects wrong keys, too short, too long, unsafe', () => {
    expect(validateAutopsyResponse({ autopsy: good, extra: 1 }).ok).toBe(false);
    expect(validateAutopsyResponse({ text: good }).ok).toBe(false);
    expect(validateAutopsyResponse({ autopsy: 'too short' }).ok).toBe(false);
    expect(validateAutopsyResponse({ autopsy: 'x'.repeat(421) }).ok).toBe(false);
    expect(validateAutopsyResponse({ autopsy: `${good} <script>` }).ok).toBe(false);
    expect(validateAutopsyResponse({ autopsy: `${good} fuck` }).ok).toBe(false);
  });
});

function dayPayload(overrides: Record<string, unknown> = {}) {
  return {
    day: 3,
    cooked: 40,
    coping_move: 'night_plan',
    mistakes: [{ sender_type: 'mom', category: 'trap', truth: 'matters', action: 'swiped', evil: 'drop me' }],
    swiped_matters_count: 2,
    kept_noise_count: 3,
    weak_spot: 'mom_avoider',
    slots: buildBaseSlots(3, 5, 'mom_avoider'),
    seed: 12345,
    stats: emptyStats(),
    ...overrides,
  };
}

describe('validateDayRequest', () => {
  it('accepts a valid payload and normalises it', () => {
    const res = validateDayRequest(dayPayload());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.day).toBe(3);
      expect(res.value.weak_spot).toBe('mom_avoider');
      expect(res.value.coping_move).toBe('night_plan');
      expect(res.value.slots).toHaveLength(15);
      expect(Object.keys(res.value.mistakes[0]).sort()).toEqual(['action', 'category', 'sender_type', 'truth']);
      expect(res.value.stats.keptNoise).toBe(0);
    }
  });

  it('rejects non-object bodies (the HTTP layer parses JSON strings first)', () => {
    expect(validateDayRequest(JSON.stringify(dayPayload())).ok).toBe(false);
    expect(validateDayRequest('{bad').ok).toBe(false);
    expect(validateDayRequest(null).ok).toBe(false);
  });

  it('rejects bad day, weak spot, coping move, seed', () => {
    expect(validateDayRequest(dayPayload({ day: 0 }))).toMatchObject({ ok: false, error: 'day' });
    expect(validateDayRequest(dayPayload({ day: 8 }))).toMatchObject({ ok: false, error: 'day' });
    expect(validateDayRequest(dayPayload({ day: 1.5 }))).toMatchObject({ ok: false, error: 'day' });
    expect(validateDayRequest(dayPayload({ weak_spot: 'lazy' }))).toMatchObject({ ok: false, error: 'weak_spot' });
    expect(validateDayRequest(dayPayload({ coping_move: 'nap' }))).toMatchObject({ ok: false, error: 'coping_move' });
    expect(validateDayRequest(dayPayload({ seed: 'abc' }))).toMatchObject({ ok: false, error: 'seed' });
  });

  it('rejects empty, oversized, duplicate or enum-invalid slots', () => {
    expect(validateDayRequest(dayPayload({ slots: [] }))).toMatchObject({ ok: false, error: 'slots' });
    const many = Array.from({ length: 21 }, (_, i) => ({ ...(slots[0] ?? {}), id: `s${i}` }));
    expect(validateDayRequest(dayPayload({ slots: many }))).toMatchObject({ ok: false, error: 'slots' });
    const dup = [slots[0], { ...slots[0] }];
    expect(validateDayRequest(dayPayload({ slots: dup }))).toMatchObject({ ok: false, error: 'slot_id' });
    const badId = [{ ...slots[0], id: 'bad id!' }];
    expect(validateDayRequest(dayPayload({ slots: badId }))).toMatchObject({ ok: false, error: 'slot_id' });
    expect(validateDayRequest(dayPayload({ slots: [{ ...slots[0], truth: 'maybe' }] }))).toMatchObject({ ok: false, error: 'slot_truth' });
    expect(validateDayRequest(dayPayload({ slots: [{ ...slots[0], style: 'tiktok' }] }))).toMatchObject({ ok: false, error: 'slot_style' });
    expect(validateDayRequest(dayPayload({ slots: [{ ...slots[0], sender_type: 'boss' }] }))).toMatchObject({ ok: false, error: 'slot_sender_type' });
    expect(validateDayRequest(dayPayload({ slots: [{ ...slots[0], bias: 'nope' }] }))).toMatchObject({ ok: false, error: 'slot_bias' });
    expect(validateDayRequest(dayPayload({ slots: [{ ...slots[0], category: 'spam' }] }))).toMatchObject({ ok: false, error: 'slot_category' });
  });

  it('bounds numeric fields and drops overlong mistake lists', () => {
    const mistakes = Array.from({ length: 100 }, () => ({ sender_type: 'mom', category: 'matters', truth: 'matters', action: 'swiped' }));
    const res = validateDayRequest(dayPayload({ cooked: 999, mistakes, stats: { keptNoise: -5, swipedMatters: 1e9 } }));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.cooked).toBe(100);
      expect(res.value.mistakes.length).toBeLessThanOrEqual(40);
      expect(res.value.stats.keptNoise).toBe(0);
      expect(res.value.stats.swipedMatters).toBeLessThanOrEqual(9999);
    }
  });
});

describe('validateAutopsyRequest', () => {
  it('accepts and clamps a valid payload', () => {
    const res = validateAutopsyRequest({
      day: 5,
      cooked: 100,
      sanity: 0,
      score: 1500,
      won: false,
      days_survived: 4,
      max_combo: 17,
      weak_spot: 'sir_avoider',
      mistakes: [],
      stats: { keptNoise: 3 },
      seed: 55,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toMatchObject({ day: 5, cooked: 100, score: 1500, won: false, days_survived: 4, max_combo: 17, weak_spot: 'sir_avoider' });
      const legacy = validateAutopsyRequest({ day: 2, weak_spot: 'none', seed: 1 });
      expect(legacy.ok && legacy.value.max_combo).toBe(0);
    }
  });
  it('rejects invalid payloads', () => {
    expect(validateAutopsyRequest({ day: 9, weak_spot: 'none', seed: 1 }).ok).toBe(false);
    expect(validateAutopsyRequest({ day: 2, weak_spot: 'x', seed: 1 }).ok).toBe(false);
    expect(validateAutopsyRequest('nope').ok).toBe(false);
  });
});
