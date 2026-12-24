// App flow: title → (first-visit practice) → coping move → triage round → debrief → … → result + share card.
import copingsRaw from '../content/copings.json';
import sendersRaw from '../content/senders.json';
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
import { animateFrames, playerSpriteUrl, spriteUrl, PLAYER_SPRITES, type PlayerMood } from './sprites';
import { applyTheme, nextTheme, THEMES, themeLabel, themeShort, urlThemeOverride, type ThemeId } from './theme';

interface Cope {
  id: CopingMove;
  name: string;
  desc: string;
  effect: string;
  tag: string;
}

interface SenderCard {
  id: string;
  name: string;
  trait: string;
  color: string;
  sprite: string;
}

const COPINGS = copingsRaw as unknown as Cope[];
const SENDERS = sendersRaw as unknown as SenderCard[];

/** Pixel pictogram on each coping card (existing code-drawn sprites, no new art). */
const COPE_ICONS: Record<CopingMove, { key: string; alt: string }> = {
  phone_away: { key: 'sender:goblin:0', alt: 'Reel Goblin locked away' },
  night_plan: { key: 'player:focus:0', alt: 'Student with a plan' },
  study_partner: { key: 'sender:teammate:0', alt: 'Teammate' },
};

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

/** Summary-screen student mood: happy on a clean day, sweating when close to cooked. */
function summaryMood(result: DayResult): PlayerMood {
  const sum = summarizeLog(result.log);
  if (sum.mistakes === 0) return 'happy';
  if (result.endCooked >= 60) return 'sweat';
  return 'focus';
}

export class App {
  private root: HTMLElement;
  private run: Run | null = null;
  private settings: Settings = getSettings();
  private cleanup: (() => void) | null = null;
  private chromeCleanup: (() => void) | null = null;
  private timers = new Set<number>();
  private lastMode: 'daily' | 'random' = 'daily';
  private resultApply: ((plan: AutopsyPlan) => void) | null = null;
  private resultView: ResultView | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    // Dev-only QA hook: lets the E2E/visual scripts inspect mode + settings. Stripped from production builds.
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__cookedApp = {
        theme: () => this.settings.theme,
        crt: () => this.settings.crt,
        practiceDone: () => this.settings.practiceDone,
        day: () => this.run?.day ?? 0,
      };
    }
    sfx.setMuted(this.settings.muted);
    // `?theme=` / `?crt=` are demo/screenshot overrides: kept in memory only, so
    // they survive the title render without overwriting the player's saved choice.
    const override = urlThemeOverride();
    if (override.theme) this.settings = { ...this.settings, theme: override.theme };
    if (override.crt !== undefined) this.settings = { ...this.settings, crt: override.crt };
  }

  start(): void {
    const d = document.documentElement;
    d.dataset.theme = this.settings.theme;
    d.dataset.crt = this.settings.crt ? 'on' : 'off';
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
    if (this.chromeCleanup) {
      try {
        this.chromeCleanup();
      } catch {
        /* ignore */
      }
      this.chromeCleanup = null;
    }
    this.timers.forEach((t) => window.clearTimeout(t));
    this.timers.clear();
    this.resultApply = null;
  }

  private later(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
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

  private setTheme(id: ThemeId, playSound = true): void {
    this.settings = saveSettings({ theme: id });
    applyTheme(id, this.settings.crt);
    // Brief palette flash so the swap reads as a deliberate change, not a repaint.
    const html = document.documentElement;
    html.classList.remove('theme-swap');
    void html.offsetWidth;
    html.classList.add('theme-swap');
    window.setTimeout(() => html.classList.remove('theme-swap'), 400);
    this.root.querySelectorAll<HTMLButtonElement>('[data-theme-btn]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.themeBtn === id));
    });
    this.root.querySelectorAll<HTMLButtonElement>('.theme-cycle').forEach((btn) => {
      btn.textContent = themeShort(id);
      btn.setAttribute('aria-label', `Theme: ${themeLabel(id)}. Click to cycle.`);
    });
    if (playSound) sfx.play('click');
    if (this.resultView) this.drawCard();
  }

  private toggleCrt(): void {
    this.settings = saveSettings({ crt: !this.settings.crt });
    applyTheme(this.settings.theme, this.settings.crt);
    const on = this.settings.crt;
    this.root.querySelectorAll<HTMLButtonElement>('.crt-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(on));
      btn.classList.toggle('off', !on);
    });
    sfx.play('click');
  }

  private chromeHtml(includeTheme = true): string {
    const theme = this.settings.theme;
    const short = themeShort(theme);
    return `${
      includeTheme
        ? `<button class="icon-btn theme-cycle" type="button" title="Cycle colour theme" aria-label="Theme: ${esc(
            themeLabel(theme),
          )}. Click to cycle.">${short}</button>`
        : ''
    }<button class="icon-btn crt-btn${this.settings.crt ? '' : ' off'}" type="button" aria-pressed="${
      this.settings.crt
    }" title="Toggle CRT scanlines" aria-label="Toggle CRT scanlines">CRT</button>${muteButtonHtml()}`;
  }

  /** Wires mute, CRT, settings-corner theme cycle and the home-screen theme picker. */
  private wireChrome(): void {
    this.root.querySelectorAll<HTMLButtonElement>('.mute-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.toggleMute();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('.crt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.unlock();
        this.toggleCrt();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('.theme-cycle').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.unlock();
        this.setTheme(nextTheme(this.settings.theme));
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-theme-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.unlock();
        const id = btn.dataset.themeBtn as ThemeId;
        if (id === this.settings.theme) {
          sfx.play('click');
          return;
        }
        this.setTheme(id);
      });
    });
  }

  // ---------- title ----------

  private themePickerHtml(): string {
    return `<div class="theme-picker" role="group" aria-label="Colour theme">${THEMES.map(
      (t) => `<button class="theme-btn" type="button" data-theme-btn="${esc(t.id)}" aria-pressed="${this.settings.theme === t.id}" title="${esc(t.label)}">
        <span class="swatch" aria-hidden="true"><i style="background:${esc(t.swatch[0])}"></i><i style="background:${esc(t.swatch[1])}"></i><i style="background:${esc(t.swatch[2])}"></i></span>
        <span class="theme-name">${esc(t.short)}</span>
      </button>`,
    ).join('')}</div>`;
  }

  private sendersStripHtml(): string {
    return `<div class="senders-strip" aria-label="Meet the senders">${SENDERS.map(
      (s) => `<div class="sender-chip" style="--sc:${esc(s.color)}" title="${esc(s.name)}: ${esc(s.trait)}">
        <img class="pix-sprite sender-avatar" src="${spriteUrl(`sender:${s.sprite}:0`)}" alt="" draggable="false" width="40" height="40" />
        <span class="sender-meta"><b>${esc(s.name)}</b><em>${esc(s.trait)}</em></span>
      </div>`,
    ).join('')}</div>`;
  }

  private floatPingHtml(sprite: string, name: string, text: string, cls: string): string {
    return `<span class="float-ping ${cls}"><img src="${spriteUrl(`sender:${sprite}:0`)}" alt="" draggable="false" /><span><b>${esc(
      name,
    )}</b><em>${esc(text)}</em></span></span>`;
  }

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
    const focusFrames = PLAYER_SPRITES.focus;
    const player0 = playerSpriteUrl('focus', 0);
    const player1 = playerSpriteUrl('focus', 1);

    this.root.innerHTML = `
      <div class="screen title-screen">
        <div class="frame title-frame">
          <header class="topbar">
            <span class="term">cooked@ubuntu:~$ <b>./today</b></span>
            <div class="top-actions">
              <span class="date-chip">${esc(shortDateIST(today))}</span>
              ${this.chromeHtml(true)}
            </div>
          </header>
          <main class="title-main">
            <div class="title-grid">
              <div class="hero title-col">
                <p class="eyebrow">A DAY-IN-THE-LIFE GAME</p>
                <h1 class="logo" aria-label="COOKED">
                  <span class="logo-word">COOKED</span><span class="logo-flames" aria-hidden="true"><i></i><i></i><i></i></span>
                </h1>
                <p class="tagline">A day-in-the-life game about studying in a college that gives you nothing.</p>
                <div class="title-cta">
                  <button class="btn primary big" id="start-btn" type="button"><span aria-hidden="true">▶</span> PLAY <span class="btn-sub">7 days · ~3 min</span></button>
                </div>
                <div class="best-line">${bestLine} <span class="dot">·</span> ${esc(streakLine)}</div>
              </div>

              <div class="title-scene" aria-hidden="true">
                <div class="float-pings">
                  ${this.floatPingHtml('goblin', 'Reel Goblin', 'new reel', 'fp1')}
                  ${this.floatPingHtml('mom', 'Mom', 'beta call me', 'fp2')}
                  ${this.floatPingHtml('sir', 'Sir', 'assignment?', 'fp3')}
                  ${this.floatPingHtml('gremlin', 'Gremlin', '@everyone', 'fp4')}
                </div>
                <div class="scene-desk">
                  <img id="title-player" class="pix-player pix-player-lg" src="${player0}" width="192" height="192" alt="" draggable="false" />
                  <div class="desk-top"></div>
                  <div class="desk-chai"><i class="steam s1"></i><i class="steam s2"></i><b>CHAI</b></div>
                </div>
                <p class="scene-caption">// 11:58 pm. 47 unread. one assignment due.</p>
              </div>
            </div>

            <section class="howto" aria-labelledby="howto-title">
              <div class="howto-head">
                <h2 id="howto-title" class="howto-title">HOW TO PLAY</h2>
                <p class="howto-goal">Protect your <b>Deep Work</b> bar. Don't hit <b>100% COOKED</b>.</p>
              </div>
              <div class="howto-steps">
                <div class="howto-step step-noise">
                  <span class="howto-ico"><img src="${spriteUrl('sender:goblin:0')}" alt="" draggable="false" /><i class="howto-arrow">←</i></span>
                  <div class="howto-copy"><b>SWIPE LEFT = NOISE</b><p>Reels, Discord, spam. <em>Kill it.</em></p></div>
                </div>
                <div class="howto-step step-keep">
                  <span class="howto-ico warm"><img src="${spriteUrl('sender:mom:1')}" alt="" draggable="false" /><i class="howto-tap">TAP</i></span>
                  <div class="howto-copy"><b>TAP / SWIPE RIGHT = KEEP</b><p>Mom, sir, deadlines. <em>These matter.</em></p></div>
                </div>
                <div class="howto-step step-trap">
                  <span class="howto-ico glitch"><img src="${spriteUrl('sender:spambot:0')}" alt="" draggable="false" /><i class="howto-warn">!</i></span>
                  <div class="howto-copy"><b>WATCH OUT = TRAPS</b><p>Fake URGENT messages. <em>Real ones in disguise.</em></p></div>
                </div>
              </div>
            </section>

            <div class="title-controls">
              <span class="controls-label">THEME</span>
              ${this.themePickerHtml()}
              <div class="mode-row">
                <button class="toggle ${daily ? 'on' : ''}" id="daily-toggle" type="button" role="switch" aria-checked="${daily}">
                  <i></i><span>Daily Cooked</span>
                </button>
                <span class="mode-note">${daily ? `Same seed for everyone · ${esc(shortDateIST(today))}` : 'Random seed · every run is different'}</span>
              </div>
            </div>

            <section class="senders" aria-labelledby="senders-title">
              <h2 id="senders-title" class="senders-title">MEET THE SENDERS</h2>
              ${this.sendersStripHtml()}
            </section>

            <footer class="foot">
              <div>
                <span class="pulse-dot"></span>
                AI reads your mistakes and writes tomorrow's pings. <b>Code decides truth &amp; score.</b>
              </div>
              <p class="foot-about">
                <b>Developed by Om Jha, Prasamsa Risal, and Rakhi Shah</b> — COOKED (The Cooked Game) at
                <b>cooked.om-jha.com.np</b> is a free 3-minute pixel-art browser game about surviving 7 days of
                college notifications, disguised traps from Mom and Sir, daily coping moves, a Day-7 boss storm,
                and an adaptive AI autopsy. Built for the LARPATHON hackathon with Vite, TypeScript, Canvas, and WebAudio.
              </p>
            </footer>
          </main>
        </div>
      </div>`;

    this.wireChrome();

    // idle "typing" animation on the home-screen student
    const player = this.root.querySelector<HTMLImageElement>('#title-player');
    if (player && focusFrames.length) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
      if (!reduce) {
        let f = 0;
        const id = window.setInterval(() => {
          f = (f + 1) % 2;
          player.src = f === 0 ? player0 : player1;
        }, 420);
        this.chromeCleanup = () => window.clearInterval(id);
      } else {
        player.src = player0;
      }
    }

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

  // ---------- first-visit practice card ----------

  private practiceForced(): boolean {
    return new URLSearchParams(window.location.search).get('practice') === '1';
  }

  private showPractice(): void {
    this.cleanupCurrent();
    this.run && (this.run.activeRound = null);
    const goblin = spriteUrl('sender:goblin:0');

    this.root.innerHTML = `
      <div class="screen practice-screen">
        <div class="frame">
          <header class="topbar">
            <span class="term">tutorial · 10 seconds</span>
            <div class="top-actions">${this.chromeHtml(true)}</div>
          </header>
          <main class="practice-main">
            <p class="eyebrow">YOUR FIRST PING</p>
            <h2 class="practice-title">One real ping. What do you do?</h2>
            <div class="practice-stage" id="practice-stage">
              <div class="practice-arrows" aria-hidden="true"><i>←</i><i>←</i><i>←</i></div>
              <div class="ping practice-ping" id="practice-ping" data-cat="noise" data-sender="reels" style="--sc:#ff4d8d" tabindex="0" role="button" aria-label="Demo ping from Reel Goblin. Swipe left or press the left arrow key to dismiss it.">
                <div class="ping-avatar-wrap">
                  <img class="ping-avatar" src="${goblin}" alt="" draggable="false" />
                  <span class="ping-face smug" aria-hidden="true"></span>
                </div>
                <div class="ping-main">
                  <div class="ping-app">
                    <span class="app-badge" style="--app:#ff4d8d">IG</span>
                    <span class="app-name">Instagram · Reels</span>
                    <span class="ping-time">now</span>
                  </div>
                  <div class="ping-body">
                    <div class="ping-sender">Reel Goblin</div>
                    <div class="ping-text">7 videos of people coding at 4am. "you're already behind."</div>
                  </div>
                </div>
                <div class="ttl"><i></i></div>
                <span class="stamp stamp-noise" id="practice-stamp">NOISE</span>
              </div>
            </div>
            <p class="practice-hint" id="practice-hint">Drag the card <b>LEFT</b> to kill it. <span>or press <kbd>←</kbd></span></p>
            <div class="practice-result" id="practice-result" role="status" aria-live="polite"></div>
            <div class="practice-actions">
              <button class="btn primary" id="practice-go" type="button" hidden>Let's go <span aria-hidden="true">→</span></button>
              <button class="link-btn" id="practice-skip" type="button">skip practice →</button>
            </div>
          </main>
        </div>
      </div>`;

    this.wireChrome();
    const card = this.root.querySelector<HTMLDivElement>('#practice-ping');
    const stamp = this.root.querySelector<HTMLSpanElement>('#practice-stamp');
    const hint = this.root.querySelector<HTMLParagraphElement>('#practice-hint');
    const result = this.root.querySelector<HTMLDivElement>('#practice-result');
    const goBtn = this.root.querySelector<HTMLButtonElement>('#practice-go');
    const skipBtn = this.root.querySelector<HTMLButtonElement>('#practice-skip');
    if (!card || !stamp || !hint || !result || !goBtn || !skipBtn) return;

    let done = false;
    let pointerId = -1;
    let x0 = 0;
    let dx = 0;

    const finishPractice = (): void => {
      this.settings = saveSettings({ practiceDone: true });
      this.showCoping();
    };

    const succeed = (): void => {
      if (done) return;
      done = true;
      card.classList.add('practice-done');
      card.style.transform = 'translate(-560px, 46px) rotate(-20deg)';
      card.style.opacity = '0';
      stamp.classList.add('show');
      sfx.unlock();
      sfx.play('swipe');
      hint.hidden = true;
      result.innerHTML = `<span class="pix-star" aria-hidden="true">★</span> Nice! Now survive 7 days.`;
      result.classList.add('show');
      goBtn.hidden = false;
      skipBtn.hidden = true;
      this.later(finishPractice, 1900);
    };

    const miss = (why: string): void => {
      card.classList.remove('practice-wrong');
      void card.offsetWidth;
      card.classList.add('practice-wrong');
      card.style.transform = '';
      stamp.classList.remove('show');
      hint.innerHTML = why;
      sfx.unlock();
      sfx.play('mistake');
      this.later(() => card.classList.remove('practice-wrong'), 420);
    };

    card.addEventListener('pointerdown', (e: PointerEvent) => {
      if (done) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointerId = e.pointerId;
      x0 = e.clientX;
      dx = 0;
      try {
        card.setPointerCapture(pointerId);
      } catch {
        /* ignore */
      }
      card.classList.add('dragging');
      e.preventDefault();
    });
    card.addEventListener('pointermove', (e: PointerEvent) => {
      if (e.pointerId !== pointerId || done) return;
      dx = e.clientX - x0;
      card.style.transform = `translate(${dx}px, ${Math.abs(dx) * 0.08}px) rotate(${dx * 0.035}deg)`;
      stamp.style.opacity = String(Math.min(1, Math.max(0, -dx / 80)));
    });
    const release = (e: PointerEvent, cancelled: boolean): void => {
      if (e.pointerId !== pointerId) return;
      pointerId = -1;
      card.classList.remove('dragging');
      try {
        card.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (cancelled || done) {
        card.style.transform = '';
        stamp.style.opacity = '';
        return;
      }
      if (dx <= -48) {
        succeed();
      } else if (Math.abs(dx) < 10) {
        miss('That one rings like a friend… but it\'s <b>NOISE</b>. Swipe <b>LEFT</b> to kill it.');
      } else if (dx >= 48) {
        miss('Nope! Nobody needs to <b>KEEP</b> a Reel Goblin. Swipe <b>LEFT</b>.');
      } else {
        card.style.transform = '';
        stamp.style.opacity = '';
      }
    };
    card.addEventListener('pointerup', (e) => release(e, false));
    card.addEventListener('pointercancel', (e) => release(e, true));
    card.addEventListener('contextmenu', (e) => e.preventDefault());
    card.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        succeed();
      }
    });
    const onKey = (e: KeyboardEvent): void => {
      if (done || e.key !== 'ArrowLeft') return;
      if (document.activeElement === skipBtn || document.activeElement === goBtn) return;
      e.preventDefault();
      succeed();
    };
    window.addEventListener('keydown', onKey);
    const prevCleanup = this.chromeCleanup;
    this.chromeCleanup = () => {
      window.removeEventListener('keydown', onKey);
      prevCleanup?.();
    };

    goBtn.addEventListener('click', () => {
      if (!done) return;
      sfx.play('click');
      finishPractice();
    });
    skipBtn.addEventListener('click', () => {
      sfx.play('click');
      this.settings = saveSettings({ practiceDone: true });
      this.showCoping();
    });
  }

  // ---------- run lifecycle ----------

  private startRun(mode: 'daily' | 'random'): void {
    this.cleanupCurrent();
    this.lastMode = mode;
    const seed = mode === 'daily' ? hashString(`cooked-daily-${todayIST()}`) : randomSeed();
    // Dev-only QA hook: ?startDay=7 jumps straight to the boss day for screenshots/E2E. Stripped from production builds.
    let startDay = 1;
    if (import.meta.env.DEV) {
      const v = Number(new URLSearchParams(window.location.search).get('startDay'));
      if (Number.isFinite(v) && v >= 2 && v <= 7) startDay = Math.floor(v);
    }
    this.run = {
      seed: seed + (startDay - 1) * 7919,
      mode,
      day: startDay,
      score: 0,
      sanity: 100,
      lastEndCooked: startDay > 1 ? 22 + startDay * 3 : null,
      lastCoping: null,
      log: [],
      dayResults: [],
      weakSpot: 'none',
      maxCombo: 0,
      lastPlan: null,
      pending: null,
      activeRound: null,
    };
    if (!this.settings.practiceDone || this.practiceForced()) this.showPractice();
    else this.showCoping();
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
              ${this.chromeHtml(true)}
            </div>
          </header>
          <main class="cope-main">
            <p class="eyebrow">${run.weakSpot === 'none' ? 'NO WEAK SPOT YET' : `WEAK SPOT: ${esc(weakInfo.label.toUpperCase())}`}</p>
            <h2>Pick one coping move.</h2>
            <p class="sub">Every crutch has a cost. Choose how you face today.</p>
            <div class="cope-list">
              ${COPINGS.map((c, i) => {
                const icon = COPE_ICONS[c.id] ?? COPE_ICONS.night_plan;
                return `
                <button class="cope-card" type="button" data-move="${c.id}" style="--i:${i}">
                  <span class="cope-top">
                    <span class="cope-ico"><img src="${spriteUrl(icon.key)}" alt="" draggable="false" width="64" height="64" /></span>
                    <span class="cope-tag">${esc(c.tag)}</span>
                  </span>
                  <span class="cope-name">${esc(c.name)}</span>
                  <span class="cope-desc">${esc(c.desc)}</span>
                  <span class="cope-effect">${esc(c.effect)}</span>
                  <span class="cope-go">Use this <i aria-hidden="true">→</i></span>
                </button>`;
              }).join('')}
            </div>
            <button class="link-btn" id="quit-btn" type="button">← back to title</button>
          </main>
        </div>
      </div>`;

    this.wireChrome();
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
    // Dev hook: ?startDay=7 jumps in on the boss day; after surviving it, finish as a win.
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
    const mood = summaryMood(result);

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
              ${this.chromeHtml(true)}
            </div>
          </header>
          <main class="summary-main">
            <section class="report-card">
              <div class="report-head">
                <span class="report-dots" aria-hidden="true"><i></i><i></i><i></i></span>
                <span class="tag">DAILY REPORT CARD · DAY ${result.day}/7</span>
              </div>
              <div class="report-top">
                <div class="report-portrait">
                  <img class="pix-player report-mood" src="${playerSpriteUrl(mood, 0)}" width="120" height="120" alt="" draggable="false" />
                  <span class="report-mood-label">${
                    mood === 'happy' ? 'LOCKED IN' : mood === 'sweat' ? 'SWEATING' : 'FOCUSED'
                  }</span>
                </div>
                <div class="report-verdict">
                  <p class="eyebrow">${result.day === 7 ? 'EXAM WEEK SURVIVED' : `DAY ${result.day} SURVIVED`}</p>
                  <h2 class="summary-title">You didn't get cooked.<br><span>Today.</span></h2>
                </div>
              </div>

              <div class="stat-row">
                <div><b>${sum.correct}</b><span>right calls</span></div>
                <div><b>${sum.mistakes}</b><span>cooked moments</span></div>
                <div><b>×${result.maxCombo}</b><span>best combo</span></div>
                <div><b>+${result.scoreGained}</b><span>day score</span></div>
              </div>
            </section>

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

    this.wireChrome();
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
    const mood: PlayerMood = won ? 'win' : 'cooked';
    const moodLabel = won ? 'CAP ON · REMOTE-READY' : 'WELL DONE · SEND HELP';

    this.root.innerHTML = `
      <div class="screen result-screen ${won ? 'win' : 'loss'}">
        <div class="frame">
          <header class="topbar">
            <span class="term">cooked@ubuntu:~$ <b>./result --share</b></span>
            <div class="top-actions">${this.chromeHtml(true)}</div>
          </header>
          <main class="result-main">
            <section class="verdict">
              <div class="verdict-player">
                <div class="verdict-portrait">
                  <img id="result-player" class="pix-player pix-player-lg" src="${playerSpriteUrl(mood, 0)}" width="168" height="168" alt="" draggable="false" />
                </div>
                <span class="verdict-mood-tag">${moodLabel}</span>
              </div>
              <div class="verdict-copy">
                <p class="eyebrow">${won ? 'SEMESTER SURVIVED · DAY 7/7' : `COOKED ON DAY ${dayReached}/7`}</p>
                <h2 class="verdict-title">${esc(title.label)}</h2>
                <p class="verdict-blurb">${esc(title.blurb)}</p>
                <div class="final-score"><b>${Math.round(run.score)}</b><span>pts</span>${data.isNewBest ? '<em>NEW BEST</em>' : ''}</div>
                <p class="near-miss">${esc(data.nearMiss)}</p>
              </div>
            </section>

            <div class="result-stats">
              <div><b>${facts.noiseDismissed}</b><span>noise swiped</span></div>
              <div><b>${facts.mattersKept}</b><span>real kept</span></div>
              <div><b>${facts.keptNoise}</b><span>noise opened</span></div>
              <div><b>×${facts.maxCombo}</b><span>best combo</span></div>
            </div>

            <div class="weak-line"><span class="tag">WEAK SPOT</span> ${esc(weakInfo.label)}</div>

            <section class="autopsy-card">
              <div class="autopsy-head" aria-hidden="true">
                <span class="autopsy-dots"><i></i><i></i><i></i></span>
                <span class="autopsy-file">${dayReached === 7 ? 'DAY7_AUTOPSY.EXE' : `DAY${dayReached}_AUTOPSY.EXE`}</span>
              </div>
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

    this.wireChrome();
    this.drawCard();

    const moodSprite = this.root.querySelector<HTMLImageElement>('#result-player');
    const moodFrames = PLAYER_SPRITES[mood];
    if (moodSprite && moodFrames?.length) {
      this.chromeCleanup = animateFrames(moodSprite, [playerSpriteUrl(mood, 0), playerSpriteUrl(mood, 1)], 380);
    }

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
