// App flow: title → coping move → triage round → debrief → … → result + share card.
import copingsRaw from '../content/copings.json';
import {
  buildAutopsyPayload,
  buildDayPayload,
  localAutopsy,
  localDayPlan,
  requestAutopsy,
  requestDayPlan,
  type AutopsyPlan,
} from '../ai/client';
import { sfx } from '../audio/sfx';
import { WEAKSPOTS } from '../game/fallback';
import { createRound } from '../game/engine';
import type { DayRequestPayload } from '../game/payload';
import { createRng, hashString, randomSeed } from '../game/rng';
import {
  autopsyFacts,
  extractDayResult,
  nearMissLine,
  startCookedFor,
  startSanityFor,
  summarizeLog,
  titleFor,
  type TitleInfo,
} from '../game/scoring';
import { buildBaseSlots } from '../game/slots';
import type {
  AutopsyFacts,
  CopingMove,
  DayPlan,
  DayResult,
  EndStatus,
  LogEntry,
  RoundState,
  Slot,
  WeakSpotId,
} from '../game/types';
import {
  displayStreak,
  getBest,
  getSettings,
  saveBest,
  saveSettings,
  shortDateIST,
  todayIST,
  touchStreak,
  type BestData,
  type Settings,
} from '../storage';
import { computeWeakSpot } from '../game/weakspot';
import { ICONS } from './meta';
import { mountRound, type RoundHandle } from './round';
import { drawShareCard, shareCardBlob, type ShareCardData } from './shareCard';

interface Cope {
  id: CopingMove;
  name: string;
  desc: string;
  effect: string;
  tag: string;
}

const COPINGS = copingsRaw as unknown as Cope[];

interface PendingPlan {
  day: number;
  baseSlots: Slot[];
  weakSpot: WeakSpotId;
  payload: DayRequestPayload;
  plan: DayPlan | null;
  promise: Promise<DayPlan>;
}

interface Run {
  seed: number;
  mode: 'daily' | 'random';
  day: number;
  score: number;
  sanity: number;
  lastEndCooked: number | null;
  lastCoping: CopingMove | null;
  log: LogEntry[];
  dayResults: DayResult[];
  weakSpot: WeakSpotId;
  maxCombo: number;
  lastPlan: DayPlan | null;
  pending: PendingPlan | null;
  activeRound: RoundHandle | null;
}

interface ResultView {
  data: ShareCardData;
  autopsy: AutopsyPlan;
  facts: AutopsyFacts;
  won: boolean;
  title: TitleInfo;
  dayReached: number;
}

function esc(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function muteButtonHtml(): string {
  return `<button class="icon-btn mute-btn" type="button" aria-label="Toggle sound" title="Mute / unmute">${
    sfx.muted ? ICONS.muted : ICONS.sound
  }</button>`;
}

function actionLabel(action: LogEntry['action']): string {
  return action === 'swiped' ? 'SWIPED' : action === 'kept' ? 'KEPT' : 'EXPIRED';
}

/** Picks 3–4 telling pings from today's log for the "Why this ping?" reveal. */
function pickReveals(log: LogEntry[]): LogEntry[] {
  const picked: LogEntry[] = [];
  const seen = new Set<string>();
  const add = (e: LogEntry | undefined): void => {
    if (e && !seen.has(e.id) && picked.length < 4) {
      seen.add(e.id);
      picked.push(e);
    }
  };
  const wrong = log.filter((e) => e.correct === false);
  const trapsRight = log.filter((e) => e.category === 'trap' && e.correct === true);
  const trapsAny = log.filter((e) => e.category === 'trap');
  const right = log.filter((e) => e.correct === true);
  wrong.slice(-2).forEach(add);
  trapsRight.slice(-2).forEach(add);
  trapsAny.slice(-1).forEach(add);
  right.slice(-2).forEach(add);
  [...log].reverse().forEach(add);
  return picked;
}

export class App {
  private root: HTMLElement;
  private run: Run | null = null;
  private settings: Settings = getSettings();
  private cleanup: (() => void) | null = null;
  private lastMode: 'daily' | 'random' = 'daily';
  private resultApply: ((plan: AutopsyPlan) => void) | null = null;
  private resultView: ResultView | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    sfx.setMuted(this.settings.muted);
  }

  start(): void {
    this.showTitle();
  }

  // ---------- shared helpers ----------

  private cleanupCurrent(): void {
    if (this.cleanup) {
      try {
        this.cleanup();
      } catch {
        /* ignore */
      }
      this.cleanup = null;
    }
    this.resultApply = null;
  }

  private toggleMute = (): boolean => {
    this.settings = saveSettings({ muted: !this.settings.muted });
    sfx.setMuted(this.settings.muted);
    this.root.querySelectorAll<HTMLButtonElement>('.mute-btn').forEach((btn) => {
      btn.innerHTML = sfx.muted ? ICONS.muted : ICONS.sound;
    });
    if (!sfx.muted) sfx.play('click');
    return sfx.muted;
  };

  private wireMuteButtons(): void {
    this.root.querySelectorAll<HTMLButtonElement>('.mute-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.toggleMute();
      });
    });
  }

  // ---------- title ----------

  showTitle(): void {
    this.cleanupCurrent();
    this.run = null;
    const best: BestData | null = getBest();
    const streak = displayStreak();
    const today = todayIST();
    const daily = this.settings.daily;
    const bestLine = best
      ? `Best <b>${esc(best.score)}</b> · ${esc(best.title)}`
      : 'No best yet — get cooked once.';
    const streakLine = streak > 0 ? `${streak}-day streak` : '0-day streak';

    this.root.innerHTML = `
      <div class="screen title-screen">
        <div class="frame title-frame">
          <header class="topbar">
            <span class="term">cooked@ubuntu:~$ <b>./today</b></span>
            <div class="top-actions">
              <span class="date-chip">${esc(shortDateIST(today))}</span>
              ${muteButtonHtml()}
            </div>
          </header>
          <main class="title-main">
            <div class="hero">
              <p class="eyebrow">A DAY-IN-THE-LIFE GAME</p>
              <h1 class="logo">COOKED<span class="logo-dot">.</span></h1>
              <p class="tagline">A day-in-the-life game about studying in a college that gives you nothing.</p>
            </div>

            <div class="demo" aria-hidden="true">
              <div class="demo-card demo-noise">
                <span class="app-badge" style="--app:#ff4d8d">IG</span>
                <div class="demo-copy"><b>Instagram · Reels</b><p>7 videos of people coding at 4am</p></div>
                <em class="demo-act">← swipe</em>
              </div>
              <div class="demo-card demo-matter">
                <span class="app-badge" style="--app:#3ddc84">☎</span>
                <div class="demo-copy"><b>Mom</b><p>beta call me when free</p></div>
                <em class="demo-act">tap</em>
              </div>
            </div>

            <p class="how"><b>Swipe the noise.</b> Keep what matters. <span>Some pings lie.</span></p>

            <div class="mode-row">
              <button class="toggle ${daily ? 'on' : ''}" id="daily-toggle" type="button" role="switch" aria-checked="${daily}">
                <i></i><span>Daily Cooked</span>
              </button>
              <span class="mode-note">${daily ? `Same seed for everyone · ${esc(shortDateIST(today))}` : 'Random seed · every run is different'}</span>
            </div>

            <button class="btn primary" id="start-btn" type="button">Start the day <span aria-hidden="true">→</span></button>
            <div class="best-line">${bestLine} <span class="dot">·</span> ${esc(streakLine)}</div>
          </main>
          <footer class="foot">
            <span class="pulse-dot"></span>
            AI reads your mistakes and writes tomorrow's pings. <b>Code decides truth &amp; score.</b>
          </footer>
        </div>
      </div>`;

    this.wireMuteButtons();
    this.root.querySelector<HTMLButtonElement>('#start-btn')?.addEventListener('click', () => {
      sfx.unlock();
      sfx.play('click');
      this.startRun(this.settings.daily ? 'daily' : 'random');
    });
    this.root.querySelector<HTMLButtonElement>('#daily-toggle')?.addEventListener('click', () => {
      sfx.unlock();
      sfx.play('click');
      this.settings = saveSettings({ daily: !this.settings.daily });
      this.showTitle();
    });
  }

  // ---------- run lifecycle ----------

  private startRun(mode: 'daily' | 'random'): void {
    this.cleanupCurrent();
    this.lastMode = mode;
    const seed = mode === 'daily' ? hashString(`cooked-daily-${todayIST()}`) : randomSeed();
    this.run = {
      seed,
      mode,
      day: 1,
      score: 0,
      sanity: 100,
      lastEndCooked: null,
      lastCoping: null,
      log: [],
      dayResults: [],
      weakSpot: 'none',
      maxCombo: 0,
      lastPlan: null,
      pending: null,
      activeRound: null,
    };
    this.showCoping();
  }

  private showCoping(): void {
    this.cleanupCurrent();
    if (this.run) this.run.activeRound = null;
    const run = this.run;
    if (!run) return this.showTitle();
    const day = run.day;
    if (day > 7) return this.finishRun(true);
    const weakInfo = WEAKSPOTS[run.weakSpot] ?? WEAKSPOTS.none;

    this.root.innerHTML = `
      <div class="screen cope-screen">
        <div class="frame">
          <header class="topbar">
            <span class="term">day ${day}/7 · before you start</span>
            <div class="top-actions">
              <span class="score-total">${run.score} pts</span>
              ${muteButtonHtml()}
            </div>
          </header>
          <main class="cope-main">
            <p class="eyebrow">${run.weakSpot === 'none' ? 'NO WEAK SPOT YET' : `WEAK SPOT: ${esc(weakInfo.label.toUpperCase())}`}</p>
            <h2>Pick one coping move.</h2>
            <p class="sub">Every crutch has a cost. Choose how you face today.</p>
            <div class="cope-list">
              ${COPINGS.map(
                (c) => `
                <button class="cope-card" type="button" data-move="${c.id}">
                  <span class="cope-tag">${esc(c.tag)}</span>
                  <span class="cope-name">${esc(c.name)}</span>
                  <span class="cope-desc">${esc(c.desc)}</span>
                  <span class="cope-effect">${esc(c.effect)}</span>
                  <span class="cope-go">Use this <i aria-hidden="true">→</i></span>
                </button>`,
              ).join('')}
            </div>
            <button class="link-btn" id="quit-btn" type="button">← back to title</button>
          </main>
        </div>
      </div>`;

    this.wireMuteButtons();
    this.root.querySelectorAll<HTMLButtonElement>('[data-move]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.unlock();
        sfx.play('click');
        this.beginDay(btn.dataset.move as CopingMove);
      });
    });
    this.root.querySelector<HTMLButtonElement>('#quit-btn')?.addEventListener('click', () => {
      sfx.play('click');
      this.showTitle();
    });
  }

  private beginDay(move: CopingMove): void {
    const run = this.run;
    if (!run) return;
    const day = run.day;
    const pending = run.pending;
    let plan: DayPlan;
    let baseSlots: Slot[];
    let planWeak: WeakSpotId;

    if (pending && pending.day === day) {
      baseSlots = pending.baseSlots;
      planWeak = pending.weakSpot;
      plan = pending.plan ?? localDayPlan(pending.payload); // never wait for AI
      run.pending = null;
    } else {
      planWeak = run.weakSpot;
      baseSlots = buildBaseSlots(day, run.seed, planWeak);
      const payload = buildDayPayload({
        day,
        seed: run.seed,
        weakSpot: planWeak,
        slots: baseSlots,
        fullLog: run.log,
        lastLog: run.dayResults.at(-1)?.log ?? [],
        lastCooked: run.lastEndCooked,
        coping: run.lastCoping,
      });
      plan = localDayPlan(payload); // day 1 always starts instantly on the fallback roster
    }

    run.lastCoping = move;
    run.lastPlan = plan;
    const startSanity = day === 1 ? 100 : startSanityFor(run.sanity);
    const startCooked = startCookedFor(day === 1 ? null : run.lastEndCooked, move);
    const state = createRound({
      day,
      seed: run.seed,
      coping: move,
      weakSpot: planWeak,
      baseSlots,
      notifications: plan.notifications,
      startSanity,
      startCooked,
    });

    // Dev-only QA hook: lets the screenshot/E2E script read the round state. Stripped from production builds.
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__cookedState = state;

    this.cleanupCurrent();
    const handle = mountRound({
      root: this.root,
      state,
      coping: move,
      aiSource: plan.source,
      aiProvider: plan.provider,
      onEnd: (s, bonus) => this.onRoundEnd(s, bonus),
      onMuteToggle: () => this.toggleMute(),
    });
    run.activeRound = handle;
    this.cleanup = () => handle.dispose();
  }

  private onRoundEnd(state: RoundState, bonus: number): void {
    const run = this.run;
    if (!run) return;
    run.activeRound = null;
    this.cleanupCurrent();

    const day = state.day;
    const result = extractDayResult(state, bonus);
    const survived = result.survived;
    run.log.push(...result.log);
    run.score += result.scoreGained;
    run.sanity = result.endSanity;
    run.lastEndCooked = result.endCooked;
    run.maxCombo = Math.max(run.maxCombo, result.maxCombo);
    run.dayResults.push(result);
    run.weakSpot = computeWeakSpotSafe(run.log);
    if (survived) run.day = day + 1;

    if (!survived) {
      this.finishRun(false, result);
      return;
    }
    if (day >= 7) {
      this.finishRun(true, result);
      return;
    }
    this.prefetchNext(result);
    this.showSummary(result);
  }

  private prefetchNext(result: DayResult): void {
    const run = this.run;
    if (!run) return;
    const nextDay = run.day;
    const baseSlots = buildBaseSlots(nextDay, run.seed, run.weakSpot);
    const payload = buildDayPayload({
      day: nextDay,
      seed: run.seed,
      weakSpot: run.weakSpot,
      slots: baseSlots,
      fullLog: run.log,
      lastLog: result.log,
      lastCooked: result.endCooked,
      coping: run.lastCoping,
    });
    const pending: PendingPlan = {
      day: nextDay,
      baseSlots,
      weakSpot: run.weakSpot,
      payload,
      plan: null,
      promise: Promise.resolve(localDayPlan(payload)),
    };
    // prefetch while the player reads the debrief — the player never waits on AI
    pending.promise = requestDayPlan(payload)
      .catch(() => localDayPlan(payload))
      .then((plan) => {
        pending.plan = plan;
        if (this.run === run && run.pending === pending) this.onPlanReady(pending, plan);
        return plan;
      });
    run.pending = pending;
  }

  private onPlanReady(pending: PendingPlan, plan: DayPlan): void {
    const el = this.root.querySelector<HTMLElement>('#ai-tomorrow');
    if (!el) return;
    el.dataset.source = plan.source;
    el.innerHTML =
      plan.source === 'live'
        ? `<span class="ai-dot live"></span><span><b>AI wrote tomorrow's pings live${
            plan.provider ? ` via ${esc(plan.provider)}` : ''
          }.</b> ${esc(plan.weak_spot_line)}</span>`
        : `<span class="ai-dot"></span><span><b>Fallback roster ready.</b> AI is offline or slow, so tomorrow uses handwritten pings for the same weak spot. Rules are identical.</span>`;
    void pending;
  }

  private showSummary(result: DayResult): void {
    this.cleanupCurrent();
    const run = this.run;
    if (!run) return;
    const weak = run.weakSpot;
    const weakInfo = WEAKSPOTS[weak] ?? WEAKSPOTS.none;
    const sum = summarizeLog(result.log);
    const reveals = pickReveals(result.log);
    const roast = run.lastPlan?.roast ?? '';
    const pending = run.pending && run.pending.day === run.day ? run.pending : null;

    const revealRows = reveals
      .map((e) => {
        const callClass = e.correct === true ? 'good' : e.correct === false ? 'bad' : 'neutral';
        const mark = e.correct === true ? '✓' : e.correct === false ? '✗' : '–';
        const trap = e.category === 'trap' ? ' · TRAP' : '';
        return `
          <div class="reveal-row ${callClass}">
            <div class="reveal-head">
              <span class="truth-badge ${e.truth}">${e.truth === 'matters' ? 'MATTERS' : 'NOISE'}${trap}</span>
              <span class="call-badge ${callClass}">${actionLabel(e.action)} <b>${mark}</b></span>
            </div>
            <div class="reveal-ping"><b>${esc(e.sender)}</b><span>${esc(e.text)}</span></div>
            <p class="reveal-why">${esc(e.why)}</p>
          </div>`;
      })
      .join('');

    const aiBlock = pending
      ? `<div class="ai-tomorrow" id="ai-tomorrow" data-source="pending"><span class="ai-spin"></span><span>AI is writing tomorrow's pings for your weak spot… <em>fallback roster is ready if it's slow.</em></span></div>`
      : '';

    this.root.innerHTML = `
      <div class="screen summary-screen">
        <div class="frame">
          <header class="topbar">
            <span class="term">day ${result.day}/7 · debrief</span>
            <div class="top-actions">
              <span class="score-total">${run.score} pts</span>
              ${muteButtonHtml()}
            </div>
          </header>
          <main class="summary-main">
            <p class="eyebrow">${result.day === 7 ? 'EXAM WEEK SURVIVED' : `DAY ${result.day} SURVIVED`}</p>
            <h2 class="summary-title">You didn't get cooked.<br><span>Today.</span></h2>

            <div class="stat-row">
              <div><b>${sum.correct}</b><span>right calls</span></div>
              <div><b>${sum.mistakes}</b><span>cooked moments</span></div>
              <div><b>×${result.maxCombo}</b><span>best combo</span></div>
              <div><b>+${result.scoreGained}</b><span>day score</span></div>
            </div>

            <section class="weak-card ${weak !== 'none' ? 'found' : ''}">
              <span class="tag">${weak !== 'none' ? 'WEAK SPOT FOUND' : 'NO WEAK SPOT YET'}</span>
              <h3>${weak !== 'none' ? `Weak spot found: ${esc(weakInfo.label)}` : esc(weakInfo.label)}</h3>
              <p>${weak !== 'none' ? `Next: ${esc(weakInfo.line)}` : 'Play with your usual habits and the engine will find it.'}</p>
            </section>

            ${roast ? `<div class="roast-line"><span class="tag">${run.lastPlan?.source === 'live' ? 'AI ROAST' : 'ROAST'}</span>“${esc(roast)}”</div>` : ''}

            <section class="reveal">
              <h3 class="section-title">Why this ping? <span>${reveals.length} key calls from today</span></h3>
              ${revealRows}
            </section>

            ${aiBlock}

            <button class="btn primary" id="continue-btn" type="button">${
              run.day === 7 ? 'Face Exam Week <span aria-hidden="true">→</span>' : `Continue to Day ${run.day} <span aria-hidden="true">→</span>`
            }</button>
            <button class="link-btn" id="home-btn" type="button">give up · back to title</button>
          </main>
        </div>
      </div>`;

    this.wireMuteButtons();
    if (pending?.plan) this.onPlanReady(pending, pending.plan);
    this.root.querySelector<HTMLButtonElement>('#continue-btn')?.addEventListener('click', () => {
      sfx.play('click');
      this.showCoping();
    });
    this.root.querySelector<HTMLButtonElement>('#home-btn')?.addEventListener('click', () => {
      sfx.play('click');
      this.showTitle();
    });
  }

  // ---------- result ----------

  private finishRun(won: boolean, finalResult: DayResult | null = null): void {
    const run = this.run;
    if (!run) return;
    const dayReached = finalResult?.day ?? run.dayResults.at(-1)?.day ?? 1;
    const last = run.dayResults.at(-1) ?? finalResult;
    const title = titleFor(run.score, won);
    const nearMiss = nearMissLine(run.score, won, dayReached);
    const facts = autopsyFacts(run.log, {
      day: dayReached,
      cooked: last?.endCooked ?? 0,
      sanity: run.sanity,
      score: run.score,
      won,
      daysSurvived: run.dayResults.filter((r) => r.survived).length,
      maxCombo: run.maxCombo,
      weakSpot: run.weakSpot,
    });
    const fallbackAutopsy = localAutopsy(facts, run.seed);
    const { best, isNewBest } = saveBest(run.score, title.label, dayReached);
    const today = todayIST();
    touchStreak(today);
    const streak = displayStreak(today);
    const sum = summarizeLog(run.log);

    const data: ShareCardData = {
      title: title.label,
      won,
      score: Math.round(run.score),
      nearMiss,
      dayReached,
      daysSurvived: facts.daysSurvived,
      weakSpotLabel: (WEAKSPOTS[run.weakSpot] ?? WEAKSPOTS.none).label,
      weakSpotFound: run.weakSpot !== 'none',
      autopsy: fallbackAutopsy.autopsy,
      best: best.score,
      isNewBest,
      streak,
      date: shortDateIST(today),
      dismissed: sum.noiseDismissed,
      kept: sum.mattersKept,
      maxCombo: facts.maxCombo,
      aiLabel:
        run.lastPlan?.source === 'live'
          ? `live (${run.lastPlan.provider ?? 'AI'})`
          : 'fallback roster',
    };

    this.renderResult({
      data,
      autopsy: fallbackAutopsy,
      facts,
      won,
      title,
      dayReached,
    });

    const payload = buildAutopsyPayload({ facts, log: run.log, seed: run.seed });
    requestAutopsy(payload, facts)
      .catch(() => localAutopsy(facts, run.seed))
      .then((plan) => {
        if (this.run === run) this.applyAutopsy(plan);
      });
  }

  private renderResult(view: ResultView): void {
    this.cleanupCurrent();
    const run = this.run;
    if (!run) return;
    this.resultView = view;
    const { data, autopsy, facts, won, title, dayReached } = view;
    const weakInfo = WEAKSPOTS[facts.weakSpot] ?? WEAKSPOTS.none;
    const shareSupported =
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function';

    this.root.innerHTML = `
      <div class="screen result-screen ${won ? 'win' : 'loss'}">
        <div class="frame">
          <header class="topbar">
            <span class="term">cooked@ubuntu:~$ <b>./result --share</b></span>
            <div class="top-actions">${muteButtonHtml()}</div>
          </header>
          <main class="result-main">
            <section class="verdict">
              <p class="eyebrow">${won ? 'SEMESTER SURVIVED · DAY 7/7' : `COOKED ON DAY ${dayReached}/7`}</p>
              <h2 class="verdict-title">${esc(title.label)}</h2>
              <p class="verdict-blurb">${esc(title.blurb)}</p>
              <div class="final-score"><b>${Math.round(run.score)}</b><span>pts</span>${data.isNewBest ? '<em>NEW BEST</em>' : ''}</div>
              <p class="near-miss">${esc(data.nearMiss)}</p>
            </section>

            <div class="result-stats">
              <div><b>${facts.noiseDismissed}</b><span>noise swiped</span></div>
              <div><b>${facts.mattersKept}</b><span>real kept</span></div>
              <div><b>${facts.keptNoise}</b><span>noise opened</span></div>
              <div><b>×${facts.maxCombo}</b><span>best combo</span></div>
            </div>

            <div class="weak-line"><span class="tag">WEAK SPOT</span> ${esc(weakInfo.label)}</div>

            <section class="autopsy-card">
              <span class="tag">${dayReached === 7 ? 'THE DAY-7 AUTOPSY' : `THE DAY-${dayReached} AUTOPSY`}</span>
              <p id="autopsy-text">${esc(autopsy.autopsy)}</p>
              <div class="autopsy-meta" id="autopsy-meta">${
                autopsy.source === 'live'
                  ? `written live by ${esc(autopsy.provider ?? 'AI')} · AI mode: live`
                  : 'handwritten fallback template · AI mode: fallback'
              }</div>
            </section>

            <section class="share-card-wrap">
              <canvas id="share-canvas" width="1080" height="1350" aria-label="Shareable result card"></canvas>
              <div class="share-actions">
                <button class="btn secondary" id="download-btn" type="button">Download card</button>
                <button class="btn secondary" id="share-btn" type="button" ${shareSupported ? '' : 'hidden'}>Share</button>
              </div>
            </section>

            <button class="btn primary big" id="again-btn" type="button">One more run <span aria-hidden="true">↻</span></button>
            <button class="link-btn" id="home-btn" type="button">back to title</button>
            <p class="best-foot">Best ${esc(data.best)} · ${esc(data.title)} <span class="dot">·</span> ${data.streak}-day streak</p>
          </main>
        </div>
      </div>`;

    this.wireMuteButtons();
    this.drawCard();

    const applyAutopsy = (plan: AutopsyPlan): void => {
      this.resultView = { ...view, autopsy: plan, data: { ...view.data, autopsy: plan.autopsy, aiLabel: plan.source === 'live' ? `live (${plan.provider ?? 'AI'})` : 'fallback roster' } };
      const text = this.root.querySelector<HTMLElement>('#autopsy-text');
      const meta = this.root.querySelector<HTMLElement>('#autopsy-meta');
      if (text) text.textContent = plan.autopsy;
      if (meta) {
        meta.textContent =
          plan.source === 'live'
            ? `written live by ${plan.provider ?? 'AI'} · AI mode: live`
            : 'handwritten fallback template · AI mode: fallback';
      }
      this.drawCard();
    };
    this.resultApply = applyAutopsy;

    this.root.querySelector<HTMLButtonElement>('#download-btn')?.addEventListener('click', async () => {
      sfx.play('click');
      const canvas = this.root.querySelector<HTMLCanvasElement>('#share-canvas');
      if (!canvas) return;
      const blob = await shareCardBlob(canvas);
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cooked-${data.date.replace(/\s+/g, '-').toLowerCase()}.png`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    });

    this.root.querySelector<HTMLButtonElement>('#share-btn')?.addEventListener('click', async () => {
      sfx.play('click');
      const canvas = this.root.querySelector<HTMLCanvasElement>('#share-canvas');
      if (!canvas || !navigator.share || !navigator.canShare) return;
      const blob = await shareCardBlob(canvas);
      if (!blob) return;
      const file = new File([blob], 'cooked-result.png', { type: 'image/png' });
      if (!navigator.canShare({ files: [file] })) return;
      try {
        await navigator.share({ files: [file], title: 'COOKED', text: `${data.title} — ${data.score} pts. ${data.nearMiss}` });
      } catch {
        /* user cancelled share */
      }
    });

    this.root.querySelector<HTMLButtonElement>('#again-btn')?.addEventListener('click', () => {
      sfx.play('click');
      this.startRun(this.lastMode);
    });
    this.root.querySelector<HTMLButtonElement>('#home-btn')?.addEventListener('click', () => {
      sfx.play('click');
      this.showTitle();
    });
  }

  private drawCard(): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#share-canvas');
    const view = this.resultView;
    if (!canvas || !view) return;
    drawShareCard(canvas, view.data);
  }

  private applyAutopsy(plan: AutopsyPlan): void {
    if (this.resultApply) {
      this.resultApply(plan);
      this.resultApply = null;
    }
  }
}

function computeWeakSpotSafe(log: LogEntry[]): WeakSpotId {
  try {
    return computeWeakSpot(log).id;
  } catch {
    return 'none';
  }
}
