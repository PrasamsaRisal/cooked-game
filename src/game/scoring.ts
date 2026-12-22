import titlesRaw from '../content/titles.json';
import { RULES } from './config';
import type { CopingMove, DayResult, LogEntry, LogSummary, RoundState, WeakSpotId } from './types';

interface TitleEntry {
  id: string;
  min: number;
  label: string;
  blurb: string;
}
interface TitlesFile {
  win: TitleEntry[];
  loss: TitleEntry;
}
const TITLES = titlesRaw as unknown as TitlesFile;

export interface TitleInfo {
  id: string;
  label: string;
  blurb: string;
  win: boolean;
}

export function comboMult(combo: number): number {
  const steps = Math.min(RULES.comboMaxSteps, Math.floor(combo / RULES.comboStep));
  return 1 + steps * RULES.comboStepMult;
}

export function remoteReadyThreshold(): number {
  return TITLES.win[0].min;
}

export function titleFor(score: number, won: boolean): TitleInfo {
  if (!won) return { ...TITLES.loss, win: false };
  for (const t of TITLES.win) {
    if (score >= t.min) return { ...t, win: true };
  }
  const last = TITLES.win[TITLES.win.length - 1];
  return { ...last, win: true };
}

/** The "8% away from Remote-Ready" hook on the result card. */
export function nearMissLine(score: number, won: boolean, dayReached: number): string {
  const remote = remoteReadyThreshold();
  if (score >= remote && won) return 'Remote-Ready. Touch some grass.';
  const pct = Math.max(1, Math.ceil(((remote - score) / remote) * 100));
  if (won) return `${pct}% away from Remote-Ready.`;
  if (pct <= 45) return `${pct}% away from Remote-Ready — cooked on Day ${dayReached}.`;
  return `Cooked on Day ${dayReached}. ${pct}% short of Remote-Ready.`;
}

export function summarizeLog(log: LogEntry[]): LogSummary {
  const s: LogSummary = {
    keptNoise: 0,
    noiseDismissed: 0,
    keptUrgent: 0,
    keptReels: 0,
    mattersKept: 0,
    swipedMatters: 0,
    expiredMatters: 0,
    mattersMissed: 0,
    mistakes: 0,
    correct: 0,
  };
  for (const e of log) {
    if (e.correct === true) s.correct += 1;
    if (e.correct === false) s.mistakes += 1;
    if (e.correct === false && e.truth === 'noise' && e.action === 'kept') {
      s.keptNoise += 1;
      if (e.style === 'urgent') s.keptUrgent += 1;
      if (e.sender_type === 'reels' || e.sender_type === 'youtube' || e.sender_type === 'discord') s.keptReels += 1;
    }
    if (e.correct === true && e.truth === 'noise' && e.action === 'swiped') s.noiseDismissed += 1;
    if (e.correct === true && e.truth === 'matters' && e.action === 'kept') s.mattersKept += 1;
    if (e.correct === false && e.truth === 'matters' && e.action === 'swiped') s.swipedMatters += 1;
    if (e.correct === false && e.truth === 'matters' && e.action === 'expired') s.expiredMatters += 1;
  }
  s.mattersMissed = s.swipedMatters + s.expiredMatters;
  return s;
}

/**
 * Heat carries over overnight: you wake up with 60% of yesterday's end-of-day
 * cooked %. This is what makes a sloppy Tuesday show up in Friday's exam week.
 */
export function startCookedFor(prevEndCooked: number | null, coping: CopingMove): number {
  let start = prevEndCooked === null ? 0 : Math.round(Math.max(0, Math.min(100, prevEndCooked)) * RULES.overnightCookedKeep);
  if (coping === 'study_partner') start += RULES.studyPartnerStartCooked;
  return start;
}

export function startSanityFor(prevEndSanity: number): number {
  return Math.min(100, prevEndSanity + RULES.morningSanity);
}

export function extractDayResult(state: RoundState, bonus: number): DayResult {
  return {
    day: state.day,
    survived: state.status === 'survived',
    status: state.status === 'running' ? 'survived' : state.status,
    scoreGained: state.score,
    endCooked: state.cooked,
    peakCooked: state.peakCooked,
    endSanity: state.sanity,
    maxCombo: state.maxCombo,
    log: state.log,
    bonus,
  };
}

export interface RunFacts {
  day: number;
  cooked: number;
  sanity: number;
  score: number;
  won: boolean;
  daysSurvived: number;
  maxCombo: number;
  weakSpot: WeakSpotId;
}

export function autopsyFacts(log: LogEntry[], run: RunFacts) {
  const s = summarizeLog(log);
  return {
    day: run.day,
    cooked: Math.round(run.cooked),
    sanity: Math.round(run.sanity),
    score: Math.round(run.score),
    won: run.won,
    daysSurvived: run.daysSurvived,
    maxCombo: run.maxCombo,
    weakSpot: run.weakSpot,
    keptNoise: s.keptNoise,
    swipedMatters: s.swipedMatters,
    expiredMatters: s.expiredMatters,
    mattersMissed: s.mattersMissed,
    keptUrgent: s.keptUrgent,
    keptReels: s.keptReels,
    noiseDismissed: s.noiseDismissed,
    mattersKept: s.mattersKept,
  };
}
