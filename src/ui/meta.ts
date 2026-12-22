import type { SenderType, Style, Truth } from '../game/types';

export interface AppMeta {
  label: string;
  short: string;
  color: string;
}

/** Chrome shown on each notification card — decided by style, never by truth. */
export const APP_META: Record<Style, AppMeta> = {
  reels: { label: 'Instagram · Reels', short: 'IG', color: '#ff4d8d' },
  youtube: { label: 'YouTube', short: '▶', color: '#ff3b30' },
  discord: { label: 'Discord', short: 'DC', color: '#8b96ff' },
  chat: { label: 'WhatsApp', short: 'WA', color: '#3ddc84' },
  shopping: { label: 'Daraz', short: 'DZ', color: '#ff9f1c' },
  urgent: { label: 'ALERT · URGENT', short: '!', color: '#ff3b30' },
  sms: { label: 'Messages', short: 'SMS', color: '#9fb4d8' },
  call: { label: 'Incoming call', short: '☎', color: '#3ddc84' },
  email: { label: 'Email', short: '@', color: '#a8b3c7' },
  portal: { label: 'College Portal', short: 'CP', color: '#b388ff' },
};

export const SENDER_LABEL: Record<SenderType, string> = {
  reels: 'Instagram',
  youtube: 'YouTube',
  discord: 'Discord',
  friend: 'friend',
  shopping: 'Daraz',
  spam: 'scam',
  mom: 'Mom',
  sir: 'Sir',
  teammate: 'teammate',
  college: 'college',
};

export const TRUTH_META: Record<Truth, { label: string; hint: string }> = {
  noise: { label: 'NOISE', hint: 'correct call: swipe' },
  matters: { label: 'MATTERS', hint: 'correct call: keep' },
};

export const COPE_HINTS: Record<string, { title: string; hint: string }> = {
  phone_away: {
    title: 'PHONE IN ANOTHER ROOM',
    hint: 'Fewer pings. Real ones arrive with 2s less fuse.',
  },
  night_plan: {
    title: 'NIGHT-BEFORE PLAN',
    hint: 'Calm start: slower spawns + ×1.3 score for the first 8s.',
  },
  study_partner: {
    title: 'STUDY PARTNER',
    hint: 'Noise halved. You start at +5% cooked.',
  },
};

/** Compact SVG icons (no external assets). */
export const ICONS = {
  muted:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  sound:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>',
  flame:
    '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6c3 10 14 14 13 28-1 9-7 14-13 16-6-2-12-7-13-16-1-9 5-13 7-18 1 5 4 7 6 9 2-6 1-12 0-19z" fill="#ff7a1a"/><path d="M32 28c2 5 7 7 5 15-1 4-3 6-5 7-2-1-5-3-6-7-1-5 2-8 6-15z" fill="#ffd84d"/></svg>',
  swipeLeft:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H6M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tap:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 3"/></svg>',
  alert:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2L12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v5M12 17.5v.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
} as const;
