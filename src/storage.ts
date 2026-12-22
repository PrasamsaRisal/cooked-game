// localStorage helpers: best score, daily streak, settings. All access is guarded
// so private mode / blocked storage never crashes the game.

import { DEFAULT_THEME, THEMES, type ThemeId } from './ui/theme';

const NS = 'cooked.v1.';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(NS + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(NS + key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

export interface BestData {
  score: number;
  title: string;
  day: number;
  at: string;
}

export interface Settings {
  muted: boolean;
  daily: boolean;
  theme: ThemeId;
  crt: boolean;
  /** True once the first-visit practice card was completed or skipped. */
  practiceDone: boolean;
}

export function getSettings(): Settings {
  const s = read<Partial<Settings>>('settings', {});
  const theme = typeof s.theme === 'string' && THEMES.some((t) => t.id === s.theme) ? (s.theme as ThemeId) : DEFAULT_THEME;
  return {
    muted: s.muted === true,
    daily: s.daily !== false,
    theme,
    crt: s.crt !== false,
    practiceDone: s.practiceDone === true,
  };
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch };
  write('settings', next);
  return next;
}

export function getBest(): BestData | null {
  const b = read<BestData | null>('best', null);
  if (!b || typeof b.score !== 'number') return null;
  return b;
}

export function saveBest(score: number, title: string, day: number): { best: BestData; isNewBest: boolean } {
  const prev = getBest();
  if (prev && prev.score >= score) return { best: prev, isNewBest: false };
  const best: BestData = { score: Math.round(score), title, day, at: new Date().toISOString() };
  write('best', best);
  return { best, isNewBest: true };
}

export interface StreakData {
  count: number;
  last: string | null;
}

/** Date string YYYY-MM-DD in IST (the game's "today"). */
export function todayIST(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function shortDateIST(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return dateStr;
  return `${d} ${months[m - 1]} ${y}`;
}

function prevDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function getStreak(): StreakData {
  const s = read<Partial<StreakData>>('streak', {});
  return { count: typeof s.count === 'number' ? s.count : 0, last: typeof s.last === 'string' ? s.last : null };
}

/** Call once when a run finishes. Counts consecutive IST calendar days played. */
export function touchStreak(today: string = todayIST()): StreakData {
  const cur = getStreak();
  if (cur.last === today) return cur;
  const next: StreakData = { count: cur.last === prevDay(today) ? cur.count + 1 : 1, last: today };
  write('streak', next);
  return next;
}

/** Streak to *display*: if the last play was before yesterday, the streak is stale. */
export function displayStreak(today: string = todayIST()): number {
  const cur = getStreak();
  if (!cur.last) return 0;
  if (cur.last === today || cur.last === prevDay(today)) return cur.count;
  return 0;
}
