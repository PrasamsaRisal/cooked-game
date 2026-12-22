import { describe, expect, it } from 'vitest';
import { RULES } from '../src/game/config';
import {
  autopsyFacts,
  comboMult,
  extractDayResult,
  nearMissLine,
  remoteReadyThreshold,
  startCookedFor,
  startSanityFor,
  summarizeLog,
  titleFor,
} from '../src/game/scoring';
import { emptyStats, statsFromSummary } from '../src/game/payload';
import { logEntry, makeRound } from './helpers';

describe('titles', () => {
  it('winning runs get Lightly Toasted → Well Done → Remote-Ready by score', () => {
    const remote = remoteReadyThreshold();
    expect(remote).toBe(3000);
    expect(titleFor(remote, true)).toMatchObject({ label: 'Remote-Ready', win: true });
    expect(titleFor(remote + 500, true).label).toBe('Remote-Ready');
    expect(titleFor(remote - 1, true).label).toBe('Well Done');
    expect(titleFor(2300, true).label).toBe('Well Done');
    expect(titleFor(2299, true).label).toBe('Lightly Toasted');
    expect(titleFor(0, true).label).toBe('Lightly Toasted');
  });

  it('any loss is Fully Cooked, regardless of score', () => {
    expect(titleFor(9999, false)).toMatchObject({ label: 'Fully Cooked', win: false });
    expect(titleFor(0, false).label).toBe('Fully Cooked');
  });

  it('near-miss line gives a percentage short of Remote-Ready and celebrates Remote-Ready', () => {
    expect(nearMissLine(3000, true, 7)).toMatch(/Remote-Ready/);
    expect(nearMissLine(2400, true, 7)).toBe('20% away from Remote-Ready.');
    expect(nearMissLine(2550, false, 5)).toContain('15% away from Remote-Ready');
    expect(nearMissLine(2550, false, 5)).toContain('Day 5');
    expect(nearMissLine(300, false, 2)).toContain('Cooked on Day 2');
    expect(nearMissLine(0, false, 1)).toContain('100% short of Remote-Ready');
  });
});

describe('day-to-day carry', () => {
  it('day 1 always starts at 0 cooked', () => {
    expect(startCookedFor(null, 'night_plan')).toBe(0);
    expect(startCookedFor(null, 'phone_away')).toBe(0);
    expect(startCookedFor(null, 'study_partner')).toBe(RULES.studyPartnerStartCooked);
  });

  it('60% of yesterday end heat carries over, plus +5 for study partner', () => {
    expect(startCookedFor(40, 'night_plan')).toBe(24);
    expect(startCookedFor(41, 'night_plan')).toBe(25);
    expect(startCookedFor(80, 'phone_away')).toBe(48);
    expect(startCookedFor(80, 'study_partner')).toBe(48 + RULES.studyPartnerStartCooked);
    expect(startCookedFor(0, 'night_plan')).toBe(0);
  });

  it('morning sanity adds +10 and caps at 100', () => {
    expect(startSanityFor(50)).toBe(60);
    expect(startSanityFor(95)).toBe(100);
    expect(startSanityFor(100)).toBe(100);
  });
});

describe('summarizeLog', () => {
  it('counts mistakes, correct calls and the specific failure flavours', () => {
    const log = [
      logEntry({ id: '1', truth: 'noise', sender_type: 'reels', style: 'reels', action: 'kept', correct: false }),
      logEntry({ id: '2', truth: 'noise', sender_type: 'spam', style: 'urgent', category: 'trap', action: 'kept', correct: false }),
      logEntry({ id: '3', truth: 'noise', sender_type: 'youtube', style: 'youtube', action: 'kept', correct: false }),
      logEntry({ id: '4', truth: 'noise', sender_type: 'friend', style: 'chat', action: 'kept', correct: false }),
      logEntry({ id: '5', truth: 'noise', sender_type: 'reels', style: 'reels', action: 'swiped', correct: true }),
      logEntry({ id: '6', truth: 'noise', sender_type: 'reels', style: 'reels', action: 'expired', correct: null }),
      logEntry({ id: '7', truth: 'matters', sender_type: 'mom', style: 'sms', category: 'matters', action: 'kept', correct: true }),
      logEntry({ id: '8', truth: 'matters', sender_type: 'mom', style: 'discord', category: 'trap', action: 'swiped', correct: false }),
      logEntry({ id: '9', truth: 'matters', sender_type: 'sir', style: 'email', category: 'matters', action: 'expired', correct: false }),
    ];
    const s = summarizeLog(log);
    expect(s).toEqual({
      keptNoise: 4,
      noiseDismissed: 1,
      keptUrgent: 1,
      keptReels: 2, // reels + youtube, not discord (the friend chat is not a "reel" source)
      mattersKept: 1,
      swipedMatters: 1,
      expiredMatters: 1,
      mattersMissed: 2,
      mistakes: 6,
      correct: 2,
    });
    expect(s.keptNoise + s.noiseDismissed + s.keptUrgent > 0).toBe(true);
    const stats = statsFromSummary(s);
    expect(stats).toEqual({
      keptNoise: 4,
      swipedMatters: 1,
      expiredMatters: 1,
      mattersMissed: 2,
      keptUrgent: 1,
      keptReels: 2,
      noiseDismissed: 1,
      mattersKept: 1,
    });
    expect(emptyStats().keptNoise).toBe(0);
  });
});

describe('extractDayResult + autopsyFacts', () => {
  it('builds DayResult and AutopsyFacts from a finished round', () => {
    const st = makeRound({ day: 1 });
    st.score = 300;
    st.status = 'survived';
    st.maxCombo = 6;
    const res = extractDayResult(st, 130);
    expect(res).toMatchObject({ day: 1, survived: true, status: 'survived', scoreGained: 300, bonus: 130, maxCombo: 6 });
    const facts = autopsyFacts(st.log, {
      day: 1,
      cooked: 12,
      sanity: 80,
      score: 300,
      won: true,
      daysSurvived: 1,
      maxCombo: 6,
      weakSpot: 'none',
    });
    expect(facts).toMatchObject({ day: 1, cooked: 12, sanity: 80, score: 300, won: true, daysSurvived: 1, maxCombo: 6, weakSpot: 'none' });
    expect(typeof facts.keptNoise).toBe('number');
  });

  it('comboMultiplier is the single source of truth for combo scaling', () => {
    expect(comboMult(0)).toBe(1);
    expect(comboMult(12)).toBe(1.75);
    expect(comboMult(24)).toBe(2.5);
    expect(comboMult(100)).toBe(3);
  });
});
