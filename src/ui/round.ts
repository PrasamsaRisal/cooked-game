// The triage round: renders the phone UI, drives the pure engine with rAF, and
// turns engine events into pixel cards, characters, particles, sound and heat.
import bubblesRaw from '../content/bubbles.json';
import bossRaw from '../content/boss.json';
import sendersRaw from '../content/senders.json';
import { sfx } from '../audio/sfx';
import { RULES, dayConfig } from '../game/config';
import { act, activePings, activePingsNewestFirst, tick } from '../game/engine';
import { comboMult } from '../game/scoring';
import type { CopingMove, EndStatus, PingState, ResolveAction, RoundEvent, RoundState } from '../game/types';
import { APP_META, COPE_HINTS, ICONS } from './meta';
import { avatarSpriteForSender, playerSpriteUrl, PLAYER_SPRITES, SENDER_TYPE_TO_ID, spriteUrl, type PlayerMood } from './sprites';

export interface RoundMountArgs {
  root: HTMLElement;
  state: RoundState;
  coping: CopingMove;
  aiSource: 'live' | 'fallback';
  aiProvider: string | null;
  onEnd: (state: RoundState, bonus: number) => void;
  /** Persists the new mute state; returns the new muted value. */
  onMuteToggle: () => boolean;
}

export interface RoundHandle {
  dispose(): void;
}

interface CardView {
  id: string;
  slotEl: HTMLDivElement;
  cardEl: HTMLDivElement;
  ttlBar: HTMLElement;
  ping: PingState;
}

interface SenderCard {
  id: string;
  name: string;
  trait: string;
  color: string;
  sprite: string;
}

const BUBBLES = bubblesRaw as unknown as Record<string, string[]>;
const BOSS = bossRaw as unknown as { name: string; title: string; taunts: string[] };
const SENDERS = sendersRaw as unknown as SenderCard[];

/** Per-sender blip pitch step (index into the WebAudio blip). Mom has her own ringtone. */
const BLIP_STEP: Record<string, number> = {
  mom: 2,
  sir: 0,
  friend: 3,
  discord: 4,
  reels: 5,
  youtube: 6,
  shopping: 2,
  spam: 1,
  teammate: 3,
  college: 1,
};

/** 5x5 pixel heart, rendered as crisp SVG rects. */
const HEART_ROWS = ['.XX.XX', 'XXXXX', 'XXXXX', '.XXX.', '..X..'];
const HEART_SVG = `<svg viewBox="0 0 5 5" class="pixel-heart" aria-hidden="true" shape-rendering="crispEdges">${HEART_ROWS.map((row, y) =>
  row
    .split('')
    .map((c, x) => (c === 'X' ? `<rect x="${x}" y="${y}" width="1" height="1"></rect>` : ''))
    .join(''),
).join('')}</svg>`;

/** Combo label thresholds → escalating text on the combo meter. */
export function comboLabel(combo: number): string {
  if (combo >= RULES.comboStep * 3) return 'UNSTOPPABLE';
  if (combo >= RULES.comboStep * 2) return 'FOCUSED';
  if (combo >= RULES.comboStep) return 'NICE';
  return '';
}

const CHAI_COOLDOWN_MS = 10_000;
const CHAI_SANITY = 5;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function pick<T>(list: T[]): T | undefined {
  return list.length ? list[Math.floor(Math.random() * list.length)] : undefined;
}

export function mountRound(args: RoundMountArgs): RoundHandle {
  const { root, state, coping } = args;
  const cfg = dayConfig(state.day);
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  const copeHint = COPE_HINTS[coping] ?? COPE_HINTS.night_plan;
  const isBoss = state.isStorm || state.day === 7;
  // Dev-only fast-forward for QA/E2E runs (?speed=3). Stripped from production builds.
  const speed = (() => {
    if (!import.meta.env.DEV) return 1;
    const v = Number(new URLSearchParams(window.location.search).get('speed'));
    return Number.isFinite(v) && v > 1 ? Math.min(12, v) : 1;
  })();
  const senderById = new Map(SENDERS.map((s) => [s.id, s]));

  const bossHtml = isBoss
    ? `<div class="boss-layer" id="boss-layer" aria-hidden="true">
        <img class="boss-sprite" id="boss-sprite" src="${spriteUrl('sender:boss:0')}" width="52" height="52" alt="" draggable="false" />
        <div class="boss-info">
          <div class="boss-name"><b>${BOSS.name}</b><span>${BOSS.title}</span></div>
          <div class="boss-bar"><i id="boss-fill"></i></div>
          <div class="boss-taunt" id="boss-taunt">"${BOSS.taunts[0]}"</div>
        </div>
      </div>`
    : '';

  root.innerHTML = `
    <div class="screen game-screen${state.isStorm ? ' storm' : ''}" data-heat="0">
      <div class="phone" id="phone">
        <div class="hud">
          <div class="hud-top">
            <div class="day-chip"><b>DAY ${state.day}/7</b><span>${cfg.label}</span></div>
            <div class="hud-actions">
              <span class="ai-badge" data-source="${args.aiSource}" title="${
                args.aiSource === 'live'
                  ? `Today's ping text written live by ${args.aiProvider ?? 'AI'} from your weak spot. Rules stay in code.`
                  : 'AI offline or not configured — using the handwritten fallback roster. Game rules are identical.'
              }">AI: ${args.aiSource}</span>
              <button class="icon-btn mute-btn" type="button" aria-label="Toggle sound">${
                sfx.muted ? ICONS.muted : ICONS.sound
              }</button>
            </div>
          </div>
          <div class="cooked-row">
            <div class="cooked-bar" role="progressbar" aria-label="Cooked-o-meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(
              state.cooked,
            )}"><div class="cooked-fill"></div></div>
            <div class="cooked-meta">
              <span class="cooked-label">COOKED</span>
              <span class="cooked-pct">${Math.round(state.cooked)}%</span>
            </div>
          </div>
          <div class="hud-bottom">
            <div class="sanity-box">
              <div class="hearts" id="sanity-hearts" aria-hidden="true"></div>
              <span class="s-pct">${Math.round(state.sanity)}% SANITY</span>
            </div>
            <div class="score-meta">
              <div class="combo-chip">COMBO ×1</div>
              <div class="score-chip"><b>0</b><span>pts</span></div>
            </div>
          </div>
          <div class="deepwork-row">
            <div class="deepwork">
              <div class="sanity-bar" role="progressbar" aria-label="Deep Work" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(
                state.sanity,
              )}"><i></i></div>
            </div>
            <span class="dw-label">DEEP WORK</span>
          </div>
        </div>
        ${
          state.isStorm
            ? '<div class="storm-ribbon"><span>EXAM WEEK</span> everything is due · everyone is lying</div>'
            : ''
        }
        <div class="playfield" id="playfield">
          ${bossHtml}
          <div class="field-note" id="field-note" aria-hidden="true">
            <span class="field-note-main">// inbox zero<span class="fn-cursor">▮</span></span>
            <span class="field-note-sub">don't jinx it.</span>
          </div>
          <div class="day-banner" aria-hidden="true"><span>DAY ${state.day}</span><b>${cfg.label}</b><em>${cfg.tag}</em></div>
          <div class="cope-banner" aria-hidden="true"><b>${copeHint.title}</b><span>${copeHint.hint}</span></div>
        </div>
        <div class="desk-strip" id="desk-strip">
          <div class="player-wrap">
            <img id="player-sprite" class="pix-player pix-player-sm" src="${playerSpriteUrl('focus', 0)}" width="76" height="76" alt="" draggable="false" />
            <div class="speech" id="speech" role="status" aria-live="polite"></div>
          </div>
          <div class="mug-wrap">
            <button class="chai-mug" id="chai-btn" type="button" title="Sip chai: +5 Sanity. 10s cooldown." aria-label="Sip chai: restores a little Sanity, 10 second cooldown">
              <span class="mug-steam" aria-hidden="true"><i></i><i></i><i></i></span>
              <span class="mug-body" aria-hidden="true"><i class="mug-handle"></i></span>
              <span class="mug-label">CHAI</span>
            </button>
            <span class="mug-cd" id="mug-cd" aria-hidden="true"></span>
          </div>
        </div>
        <div class="hints">
          <span><i class="h-ico">${ICONS.swipeLeft}</i> swipe left = dismiss</span>
          <span><i class="h-ico">${ICONS.tap}</i> tap = keep</span>
          <span class="h-keys">← dismiss · ↵ keep</span>
        </div>
        <div class="fx-particles" id="fx-particles" aria-hidden="true"></div>
        <div class="fx-fire" id="fx-fire" aria-hidden="true"></div>
        <div class="cooked-flash" id="cooked-flash" role="status" aria-live="assertive"></div>
      </div>
    </div>`;

  const $ = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
  const screen = $<HTMLDivElement>('.game-screen');
  const phone = $<HTMLDivElement>('#phone');
  const playfield = $<HTMLDivElement>('#playfield');
  const fieldNote = $<HTMLDivElement>('#field-note');
  const fxFire = $<HTMLDivElement>('#fx-fire');
  const fxParticles = $<HTMLDivElement>('#fx-particles');
  const flash = $<HTMLDivElement>('#cooked-flash');
  const fill = $<HTMLDivElement>('.cooked-fill');
  const pct = $<HTMLSpanElement>('.cooked-pct');
  const cookedBar = $<HTMLDivElement>('.cooked-bar');
  const sanityFill = $<HTMLElement>('.sanity-bar i');
  const sanityBar = $<HTMLDivElement>('.sanity-bar');
  const sanityPct = $<HTMLSpanElement>('.s-pct');
  const heartsEl = $<HTMLDivElement>('#sanity-hearts');
  const comboEl = $<HTMLDivElement>('.combo-chip');
  const scoreEl = $<HTMLDivElement>('.score-chip b');
  const muteBtn = $<HTMLButtonElement>('.mute-btn');
  const playerImg = $<HTMLImageElement>('#player-sprite');
  const speech = $<HTMLDivElement>('#speech');
  const chaiBtn = $<HTMLButtonElement>('#chai-btn');
  const mugCd = $<HTMLSpanElement>('#mug-cd');
  const bossSprite = root.querySelector<HTMLImageElement>('#boss-sprite');
  const bossFill = root.querySelector<HTMLElement>('#boss-fill');
  const bossLayer = root.querySelector<HTMLElement>('#boss-layer');
  const bossTaunt = root.querySelector<HTMLElement>('#boss-taunt');

  const cards = new Map<string, CardView>();
  const timers = new Set<number>();
  let disposed = false;
  let roundEnded = false;
  let raf = 0;
  let lastFrame = performance.now();
  let bonus = 0;
  let flameAcc = 0;
  let lastShakeAt = 0;
  let hitStopUntil = 0;
  let speechClearAt = 0;
  let speechHideTimer: number | null = null;
  let idleTalkAcc = 0;
  let playerFrame = 0;
  let overrideMood: PlayerMood | null = null;
  let overrideUntil = 0;
  let endMood: PlayerMood | null = null;
  let chaiReadyAt = 0;
  let lastChaiText = '';
  let bossFrame = 0;
  let bossHearts = 1;
  let tauntAt = 0;
  let tauntIndex = 0;
  // Don't let the empty-inbox note collide with the day banner that plays first.
  let noteReadyAt = performance.now() + 2000;

  const later = (fn: () => void, ms: number): number => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
    return id;
  };

  function metrics(): { cardH: number; gap: number } {
    const cs = getComputedStyle(playfield);
    const cardH = parseFloat(cs.getPropertyValue('--card-h')) || 88;
    const gap = parseFloat(cs.getPropertyValue('--card-gap')) || 8;
    return { cardH, gap };
  }

  function layout(): void {
    const { cardH, gap } = metrics();
    const ordered = activePingsNewestFirst(state);
    ordered.forEach((ping, i) => {
      const view = cards.get(ping.id);
      if (view) view.slotEl.style.transform = `translate3d(0, ${i * (cardH + gap)}px, 0)`;
    });
    fieldNote.classList.toggle(
      'show',
      state.status === 'running' && ordered.length === 0 && performance.now() >= noteReadyAt,
    );
  }

  // ---------- player character, speech bubble, boss art ----------

  function currentMood(): PlayerMood {
    if (endMood) return endMood;
    if (overrideMood && performance.now() < overrideUntil) return overrideMood;
    return state.cooked >= 60 ? 'sweat' : 'focus';
  }

  function paintPlayer(): void {
    const mood = currentMood();
    const frames = PLAYER_SPRITES[mood] ?? [];
    const frame = reduceMotion ? 0 : playerFrame % 2;
    const key = `${mood}:${frame}:${frames.length}`;
    if (playerImg.dataset.key === key) return;
    playerImg.dataset.key = key;
    playerImg.src = playerSpriteUrl(mood, frame);
    playerImg.dataset.mood = mood;
  }

  function setMood(mood: PlayerMood, ms: number): void {
    overrideMood = mood;
    overrideUntil = performance.now() + ms;
    paintPlayer();
    later(() => {
      overrideMood = null;
      paintPlayer();
    }, ms + 20);
  }

  function say(kind: string, text?: string): void {
    const line = (text ?? pick(BUBBLES[kind] ?? []) ?? '').slice(0, 20);
    if (!line) return;
    speech.textContent = line;
    speech.classList.add('show', 'pop-bubble');
    speechHideTimer && window.clearTimeout(speechHideTimer);
    speechHideTimer = window.setTimeout(() => {
      speechHideTimer = null;
      if (!disposed) speech.classList.remove('show', 'pop-bubble');
    }, 1700);
    speechClearAt = performance.now() + 1700;
  }

  // ---------- particles, popups, shake, embers ----------

  function phonePoint(clientX: number, clientY: number): { x: number; y: number } {
    const r = phone.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  }

  function playfieldPoint(fx: number, fy: number): { x: number; y: number } {
    const pr = playfield.getBoundingClientRect();
    const r = phone.getBoundingClientRect();
    return { x: pr.left - r.left + pr.width * fx, y: pr.top - r.top + pr.height * fy };
  }

  function burst(kind: 'confetti' | 'smoke' | 'dust' | 'spark', x: number, y: number, count?: number): void {
    if (reduceMotion) return;
    if (fxParticles.childElementCount > 80) return;
    const n = count ?? (kind === 'confetti' ? 16 : kind === 'smoke' ? 8 : kind === 'dust' ? 7 : 6);
    const colors = ['var(--lime)', 'var(--amber)', 'var(--orange)', 'var(--cyan)', 'var(--red)', '#ff7ad9'];
    for (let i = 0; i < n; i++) {
      const p = el('i', `pxp pxp-${kind}`);
      p.style.left = `${x.toFixed(0)}px`;
      p.style.top = `${y.toFixed(0)}px`;
      const ang = Math.random() * Math.PI * 2;
      const spread = kind === 'smoke' ? 22 : kind === 'confetti' ? 58 : 34;
      const dist = 14 + Math.random() * spread;
      let vx = Math.cos(ang) * dist;
      let vy = Math.sin(ang) * dist;
      if (kind === 'confetti') vy = -(24 + Math.random() * 62);
      else if (kind === 'smoke' || kind === 'spark') vy = -(10 + Math.random() * 38);
      else if (kind === 'dust') vy = (Math.random() - 0.5) * 22;
      p.style.setProperty('--vx', `${vx.toFixed(0)}px`);
      p.style.setProperty('--vy', `${vy.toFixed(0)}px`);
      p.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 360)}deg`);
      const dur = kind === 'smoke' ? 640 + Math.random() * 260 : 440 + Math.random() * 300;
      p.style.animationDuration = `${Math.round(dur)}ms`;
      const size = kind === 'smoke' ? 6 + Math.random() * 5 : kind === 'confetti' ? 4 + Math.random() * 3 : 3 + Math.random() * 3;
      p.style.width = p.style.height = `${Math.round(size)}px`;
      if (kind === 'confetti') p.style.background = colors[Math.floor(Math.random() * colors.length)];
      fxParticles.append(p);
      later(() => p.remove(), dur + 60);
    }
  }

  function updateHud(): void {
    const cooked = Math.round(state.cooked);
    const heat = cooked >= 75 ? 3 : cooked >= 50 ? 2 : cooked >= 25 ? 1 : 0;
    fill.style.width = `${cooked}%`;
    pct.textContent = `${cooked}%`;
    cookedBar.setAttribute('aria-valuenow', String(cooked));
    cookedBar.classList.toggle('alarm', cooked >= 70);
    cookedBar.classList.toggle('critical', cooked >= 88);
    screen.dataset.heat = String(heat);
    fill.classList.toggle('hot', cooked >= 60);

    const sanity = Math.round(state.sanity);
    sanityFill.style.width = `${sanity}%`;
    sanityPct.textContent = `${sanity}% SANITY`;
    sanityPct.classList.toggle('low', sanity <= 30);
    sanityBar.setAttribute('aria-valuenow', String(sanity));
    const fullHearts = Math.max(0, Math.ceil(sanity / 20));
    const heartsKey = `${fullHearts}:${sanity <= 30 ? 'low' : 'ok'}`;
    if (heartsEl.dataset.key !== heartsKey) {
      heartsEl.dataset.key = heartsKey;
      heartsEl.innerHTML = Array.from({ length: 5 }, (_, i) => `<span class="heart${i < fullHearts ? ' on' : ''}">${HEART_SVG}</span>`).join('');
    }

    const mult = Number(comboMult(state.combo).toFixed(2));
    const label = comboLabel(state.combo);
    comboEl.innerHTML = `COMBO ×${mult}${label ? ` <em>${label}</em>` : ''}`;
    comboEl.classList.toggle('hot', state.combo >= RULES.comboStep);
    comboEl.dataset.stage = label || 'none';
    scoreEl.textContent = String(state.score);

    if (bossFill) {
      const total = Math.max(1, state.pings.length);
      const resolved = state.pings.filter((p) => p.status !== 'pending' && p.status !== 'active').length;
      const hp = Math.max(0, Math.min(100, Math.round((1 - resolved / total) * 100)));
      bossFill.style.width = `${hp}%`;
      const seg = Math.ceil(hp / 25);
      if (seg !== bossHearts) bossHearts = seg;
    }
  }

  function popup(text: string, kind: 'good' | 'bad' | 'combo'): void {
    if (!text.trim()) return;
    const node = el('div', `pop ${kind}`, text);
    node.style.left = `${14 + Math.random() * 30}%`;
    node.style.top = `${24 + Math.random() * 26}%`;
    node.setAttribute('aria-hidden', 'true');
    playfield.append(node);
    later(() => node.remove(), 820);
  }

  function shake(ms: number, strong = false): void {
    if (reduceMotion) return;
    const now = performance.now();
    if (now - lastShakeAt < 90) return;
    lastShakeAt = now;
    phone.classList.remove('shake', 'shake-hard');
    // force reflow so the animation can restart immediately
    void phone.offsetWidth;
    phone.classList.add(strong ? 'shake-hard' : 'shake');
    later(() => phone.classList.remove('shake', 'shake-hard'), Math.max(ms, 260));
  }

  function spawnEmber(): void {
    if (reduceMotion) return;
    if (fxFire.childElementCount > 26) return;
    const ember = el('span', 'ember');
    ember.style.left = `${8 + Math.random() * 84}%`;
    ember.style.setProperty('--drift', `${(Math.random() - 0.5) * 46}px`);
    ember.style.animationDuration = `${0.8 + Math.random() * 0.7}s`;
    ember.style.width = ember.style.height = `${3 + Math.random() * 5}px`;
    fxFire.append(ember);
    later(() => ember.remove(), 1600);
  }

  function updateAtmosphere(dt: number): void {
    const heat = Number(screen.dataset.heat || 0);
    if (heat >= 2) {
      flameAcc += dt;
      const every = heat >= 3 ? 70 : 190;
      while (flameAcc >= every) {
        flameAcc -= every;
        spawnEmber();
      }
    }
    // idle chatter from the student when nothing else is being said
    idleTalkAcc += dt;
    if (idleTalkAcc >= 4800) {
      idleTalkAcc = 0;
      if (!roundEnded && performance.now() > speechClearAt) {
        if (state.cooked >= 60) say('sweat');
        else if (state.combo >= RULES.comboStep * 2) say('happy');
        else say('idle');
      }
    }
    // boss taunts on rotation
    if (isBoss && bossTaunt) {
      tauntAt += dt;
      if (tauntAt >= 3600) {
        tauntAt = 0;
        tauntIndex = (tauntIndex + 1) % BOSS.taunts.length;
        bossTaunt.textContent = `"${BOSS.taunts[tauntIndex]}"`;
        bossLayer?.classList.remove('boss-hurl');
        void bossLayer?.offsetWidth;
        bossLayer?.classList.add('boss-hurl');
      }
    }
  }

  function updateFuses(): void {
    for (const ping of state.pings) {
      if (ping.status !== 'active') continue;
      const view = cards.get(ping.id);
      if (!view) continue;
      const remain = Math.max(0, Math.min(1, (ping.expiresAt - state.elapsed) / ping.ttl));
      view.ttlBar.style.transform = `scaleX(${remain})`;
      view.cardEl.classList.toggle('fuse-low', remain < 0.3);
    }
  }

  function updateChai(force = false): void {
    const left = Math.ceil(Math.max(0, chaiReadyAt - performance.now()) / 1000);
    const text = left > 0 ? `${left}s` : '';
    if (!force && text === lastChaiText) return;
    lastChaiText = text;
    chaiBtn.disabled = left > 0;
    chaiBtn.classList.toggle('cooling', left > 0);
    chaiBtn.classList.toggle('ready', left === 0);
    mugCd.textContent = text;
  }

  function removeCard(
    id: string,
    anim: { kind: 'swipe'; dx: number; dy: number } | { kind: 'keep' } | { kind: 'expire' } | { kind: 'over' },
  ): void {
    const view = cards.get(id);
    if (!view) return;
    cards.delete(id);
    layout();
    const { slotEl, cardEl } = view;
    const finish = () => slotEl.remove();
    cardEl.classList.remove('dragging', 'drag-left', 'drag-right', 'snap');
    if (anim.kind === 'swipe') {
      const dir = anim.dx >= 0 ? 1 : -1;
      const tx = dir * Math.max(480, Math.abs(anim.dx) + 240);
      const clampDy = Math.max(-120, Math.min(120, anim.dy));
      const rot = dir * 22 + Math.max(-10, Math.min(10, anim.dx * 0.03));
      const r = cardEl.getBoundingClientRect();
      const pt = phonePoint(dir < 0 ? r.left : r.right, r.top + r.height / 2);
      burst('dust', pt.x, pt.y, 7);
      cardEl.classList.add('leaving');
      cardEl.style.transition = 'transform 220ms cubic-bezier(.2,.7,.3,1), opacity 220ms ease-in';
      cardEl.style.transform = `translate(${tx}px, ${clampDy}px) rotate(${rot}deg) scale(.92)`;
      cardEl.style.opacity = '0';
      later(finish, 230);
    } else if (anim.kind === 'keep') {
      const r = cardEl.getBoundingClientRect();
      const pt = phonePoint(r.left + r.width / 2, r.top + r.height / 2);
      burst('spark', pt.x, pt.y, 6);
      cardEl.classList.add('leaving', 'kept');
      cardEl.style.transition = 'transform 200ms ease-out, opacity 200ms ease-out';
      cardEl.style.transform = 'scale(1.08)';
      cardEl.style.opacity = '0';
      later(finish, 200);
    } else if (anim.kind === 'expire') {
      cardEl.classList.add('leaving', 'expired');
      cardEl.style.opacity = '0';
      later(finish, 230);
    } else {
      cardEl.classList.add('leaving');
      cardEl.style.opacity = '0';
      cardEl.style.transform = 'scale(.92)';
      later(finish, 140);
    }
  }

  function doAction(id: string, action: ResolveAction, gesture?: { dx: number; dy: number }): void {
    if (disposed || state.status !== 'running') return;
    const ping = state.pings.find((p) => p.id === id);
    if (!ping || ping.status !== 'active') return;
    const g = gesture ?? { dx: -1, dy: 0 };
    const events = act(state, id, action);
    processEvents(events, { id, action, gesture: g });
  }

  function attachDrag(view: CardView): void {
    const { cardEl, id } = view;
    let pointerId = -1;
    let x0 = 0;
    let y0 = 0;
    let t0 = 0;
    let dx = 0;
    let dy = 0;
    // spring overshoot: velocity estimate for the release flick + snap-back easing
    let movedAt = 0;
    let lastDx = 0;

    cardEl.addEventListener('pointerdown', (e: PointerEvent) => {
      if (state.status !== 'running') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointerId = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      t0 = performance.now();
      movedAt = t0;
      dx = 0;
      dy = 0;
      lastDx = 0;
      try {
        cardEl.setPointerCapture(pointerId);
      } catch {
        /* ignore */
      }
      cardEl.classList.remove('snap');
      cardEl.classList.add('dragging');
      cardEl.style.transition = 'none';
      e.preventDefault();
    });

    cardEl.addEventListener('pointermove', (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      dx = e.clientX - x0;
      dy = e.clientY - y0;
      const now = performance.now();
      if (now - movedAt > 30) {
        lastDx = dx;
        movedAt = now;
      }
      const stretch = 1 + Math.min(0.05, Math.abs(dx) / 1800);
      cardEl.style.transform = `translate(${dx}px, ${dy * 0.3}px) rotate(${dx * 0.045}deg) scale(${stretch.toFixed(3)})`;
      cardEl.style.setProperty('--drag', String(Math.min(1, Math.abs(dx) / 90)));
      cardEl.classList.toggle('drag-left', dx < -8);
      cardEl.classList.toggle('drag-right', dx > 8);
      cardEl.classList.toggle('will-dismiss', Math.abs(dx) > 46);
    });

    const finish = (e: PointerEvent, cancelled: boolean): void => {
      if (e.pointerId !== pointerId) return;
      pointerId = -1;
      const dt = performance.now() - t0;
      cardEl.classList.remove('dragging', 'drag-left', 'drag-right', 'will-dismiss');
      try {
        cardEl.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (cancelled) {
        cardEl.style.transition = '';
        cardEl.style.transform = '';
        return;
      }
      if (Math.abs(dx) >= 46 || (Math.abs(dx) >= 24 && Math.abs(lastDx - dx) < 30 && dt < 220)) {
        doAction(id, 'swipe', { dx, dy });
      } else if (Math.abs(dx) < 10 && dt < 650) {
        doAction(id, 'keep');
      } else {
        // snap back with a springy overshoot
        cardEl.classList.add('snap');
        cardEl.style.transition = 'transform 260ms cubic-bezier(.2,1.55,.4,1)';
        cardEl.style.transform = '';
        later(() => {
          cardEl.classList.remove('snap');
          if (!cardEl.classList.contains('dragging')) cardEl.style.transition = '';
        }, 280);
      }
    };

    cardEl.addEventListener('pointerup', (e) => finish(e, false));
    cardEl.addEventListener('pointercancel', (e) => finish(e, true));
    cardEl.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function addCard(ping: PingState): void {
    const meta = APP_META[ping.style];
    const senderId = SENDER_TYPE_TO_ID[ping.sender_type] ?? 'spam';
    const look = senderById.get(senderId);
    const accent = look?.color ?? meta.color;
    const slotEl = el('div', 'ping-slot');
    slotEl.dataset.id = ping.id;
    slotEl.dataset.sender = ping.sender_type;
    const cardEl = el('div', 'ping pop');
    cardEl.dataset.style = ping.style;
    cardEl.dataset.id = ping.id;
    cardEl.dataset.cat = ping.category;
    cardEl.dataset.sender = ping.sender_type;
    cardEl.style.setProperty('--sc', accent);

    // sender avatar with a reaction face: smug (noise) / warm pulse (matters) / glitch (trap)
    const avatar = el('div', 'ping-avatar-wrap');
    const img = el('img', 'ping-avatar');
    img.src = spriteUrl(`sender:${avatarSpriteForSender(ping.sender_type)}:0`);
    img.alt = '';
    img.draggable = false;
    img.width = 44;
    img.height = 44;
    const faceKind = ping.category === 'noise' ? 'smug' : ping.category === 'trap' ? 'glitch' : 'warm';
    const face = el('span', `ping-face ${faceKind}`);
    face.setAttribute('aria-hidden', 'true');
    avatar.append(img, face);

    const main = el('div', 'ping-main');
    const head = el('div', 'ping-app');
    const badge = el('span', 'app-badge', meta.short);
    badge.style.setProperty('--app', meta.color);
    const appName = el('span', 'app-name', meta.label);
    const time = el('span', 'ping-time', ping.style === 'urgent' ? 'now · urgent' : 'now');
    head.append(badge, appName, time);

    const body = el('div', 'ping-body');
    const sender = el('div', 'ping-sender', ping.sender);
    const text = el('div', 'ping-text', ping.text);
    body.append(sender, text);
    main.append(head, body);

    const ttl = el('div', 'ttl');
    const bar = el('i');
    bar.style.transform = 'scaleX(1)';
    ttl.append(bar);

    const stampNoise = el('span', 'stamp stamp-noise', 'NOISE');
    const stampKeep = el('span', 'stamp stamp-keep', 'KEEP');
    stampNoise.setAttribute('aria-hidden', 'true');
    stampKeep.setAttribute('aria-hidden', 'true');

    cardEl.append(avatar, main, ttl, stampNoise, stampKeep);
    slotEl.append(cardEl);
    playfield.append(slotEl);

    const view: CardView = { id: ping.id, slotEl, cardEl, ttlBar: bar, ping };
    cards.set(ping.id, view);
    attachDrag(view);
    layout();
    later(() => cardEl.classList.remove('pop'), 300);

    // Each sender gets a voice: Mom has a ringtone, everyone else a short blip.
    if (ping.sender_type === 'mom' && (ping.style === 'sms' || ping.style === 'call')) {
      sfx.play('mom');
    } else {
      sfx.play('blip', BLIP_STEP[ping.sender_type] ?? 3);
    }
  }

  function processEvents(
    events: RoundEvent[],
    ctx?: { id: string; action: ResolveAction; gesture: { dx: number; dy: number } },
  ): void {
    for (const ev of events) {
      if (ev.type === 'spawn') {
        const p = state.pings.find((x) => x.id === ev.id);
        if (p) addCard(p);
        continue;
      }

      if (ev.type === 'resolved') {
        const isPlayer = !!ctx && ctx.id === ev.id;
        const resolvedPing = state.pings.find((x) => x.id === ev.id);
        if (cards.has(ev.id)) {
          if (ev.action === 'swiped') {
            const g = isPlayer && ctx ? ctx.gesture : { dx: -1, dy: 0 };
            removeCard(ev.id, { kind: 'swipe', dx: g.dx, dy: g.dy });
          } else if (ev.action === 'kept') {
            removeCard(ev.id, { kind: 'keep' });
          } else {
            removeCard(ev.id, { kind: 'expire' });
          }
        }

        if (ev.correct === true) {
          if (ev.combo > 0 && ev.combo % RULES.comboStep === 0) {
            const step = Math.floor(ev.combo / RULES.comboStep);
            sfx.play('combo', step);
            popup(`COMBO ×${Number(comboMult(ev.combo).toFixed(2))}`, 'combo');
            const label = comboLabel(ev.combo);
            if (label) popup(label + '!', 'combo');
            const pt = playfieldPoint(0.25 + Math.random() * 0.5, 0.3 + Math.random() * 0.2);
            burst('confetti', pt.x, pt.y, 16);
            setMood('happy', 900);
            say('happy', label === 'UNSTOPPABLE' ? 'UNSTOPPABLE!' : label === 'FOCUSED' ? 'FOCUSED!' : 'NICE!');
          } else {
            sfx.play(ev.action === 'swiped' ? 'swipe' : 'keep');
            if (ev.truth === 'matters') {
              setMood('happy', 550);
              if (state.combo >= 2) say('happy');
            }
          }
          const multText = ev.mult > 1.01 ? `  ×${Number(ev.mult.toFixed(2))}` : '';
          popup(`+${ev.points}${multText}`, 'good');
        } else if (ev.correct === false) {
          sfx.play('mistake');
          const bigMistake = ev.truth === 'matters';
          shake(bigMistake ? 420 : 260, bigMistake);
          if (bigMistake) hitStopUntil = performance.now() + 60;
          bossLayer?.classList.remove('boss-hit');
          void bossLayer?.offsetWidth;
          bossLayer?.classList.add('boss-hit');
          try {
            navigator.vibrate?.(bigMistake ? 70 : 40);
          } catch {
            /* ignore */
          }
          const pt = playfieldPoint(0.35 + Math.random() * 0.3, 0.32);
          burst('smoke', pt.x, pt.y, 8);
          setMood('startled', 800);
          say('startle', bigMistake ? (ev.action === 'expired' ? 'missed it...' : 'NOT MOM!') : 'bro...');
          if (bigMistake) {
            popup(
              ev.action === 'expired'
                ? `MISSED REAL PING  ${ev.sanityDelta} sanity`
                : `SWIPED REAL PING  ${ev.sanityDelta} sanity`,
              'bad',
            );
          } else {
            popup(`+${ev.cookedDelta}% COOKED`, 'bad');
          }
          void resolvedPing;
        }
        updateHud();
        continue;
      }

      if (ev.type === 'alarm') {
        sfx.play('alarm');
        popup('⚠ 70% COOKED', 'bad');
        shake(420);
        say('sweat');
        updateHud();
        continue;
      }

      if (ev.type === 'end') {
        bonus = ev.bonus;
        updateHud();
        handleEnd(ev.status);
      }
    }
  }

  function handleEnd(status: EndStatus): void {
    if (roundEnded) return;
    roundEnded = true;
    updateFuses();
    if (status === 'survived') {
      endMood = 'happy';
      paintPlayer();
      say('happy');
      // clear any leftover popups quickly, then move on
      later(() => args.onEnd(state, bonus), 520);
      return;
    }
    // failure: wipe the shade and stamp the verdict
    endMood = status === 'cooked' ? 'cooked' : 'startled';
    paintPlayer();
    say('cooked', status === 'cooked' ? undefined : 'sanity left');
    for (const id of Array.from(cards.keys())) removeCard(id, { kind: 'over' });
    flash.textContent = status === 'cooked' ? 'FULLY COOKED' : 'SANITY LEFT THE CHAT';
    flash.classList.add('show');
    sfx.play('stamp');
    shake(560, true);
    try {
      navigator.vibrate?.([60, 50, 120]);
    } catch {
      /* ignore */
    }
    later(() => args.onEnd(state, bonus), 1100);
  }

  function onKey(e: KeyboardEvent): void {
    if (disposed || e.repeat || state.status !== 'running') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const oldest = activePings(state)[0];
      if (!oldest) return;
      e.preventDefault();
      doAction(oldest.id, 'swipe');
    } else if (e.key === 'Enter' || e.key === ' ') {
      const oldest = activePings(state)[0];
      if (!oldest) return;
      e.preventDefault();
      doAction(oldest.id, 'keep');
    }
  }

  function onMute(): void {
    const muted = args.onMuteToggle();
    muteBtn.innerHTML = muted ? ICONS.muted : ICONS.sound;
    sfx.play('click');
  }

  function onChai(): void {
    if (disposed || state.status !== 'running') return;
    const now = performance.now();
    if (chaiReadyAt > now) {
      sfx.play('click');
      say('sweat', 'chai... later');
      return;
    }
    chaiReadyAt = now + CHAI_COOLDOWN_MS;
    const before = state.sanity;
    state.sanity = Math.min(100, state.sanity + CHAI_SANITY);
    updateHud();
    updateChai(true);
    sfx.play('chai');
    say('happy', 'ahh. chai.');
    const gained = Math.round(state.sanity - before);
    if (gained > 0) popup(`+${gained} SANITY`, 'good');
    const pt = phonePoint(chaiBtn.getBoundingClientRect().left + 14, chaiBtn.getBoundingClientRect().top);
    burst('spark', pt.x, pt.y, 6);
    setMood('happy', 600);
  }

  function frame(now: number): void {
    if (disposed) return;
    const dt = Math.min(60, Math.max(0, now - lastFrame));
    lastFrame = now;
    if (!roundEnded && !document.hidden) {
      if (now < hitStopUntil) {
        // hit-stop: brief freeze on big mistakes so the error lands
        raf = requestAnimationFrame(frame);
        return;
      }
      const simDt = dt * speed;
      const events = tick(state, simDt);
      processEvents(events);
      updateFuses();
      updateAtmosphere(simDt);
      updateChai();
    }
    if (!roundEnded) raf = requestAnimationFrame(frame);
  }

  // sprite animation: player mood frames + boss idle frames, both at pixel-art cadence
  const frameInterval = window.setInterval(() => {
    if (disposed) return;
    playerFrame ^= 1;
    paintPlayer();
    if (bossSprite) {
      bossFrame ^= 1;
      bossSprite.src = spriteUrl(`sender:boss:${bossFrame}`);
    }
  }, 390);

  muteBtn.addEventListener('click', onMute);
  chaiBtn.addEventListener('click', onChai);
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', layout);

  updateHud();
  updateChai(true);
  paintPlayer();
  // reveal the idle-inbox note once the day banner has faded (if nothing is queued).
  later(() => {
    noteReadyAt = 0;
    layout();
  }, 2050);
  later(() => {
    if (!roundEnded) say('idle');
  }, 1100);
  raf = requestAnimationFrame(frame);

  return {
    dispose(): void {
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearInterval(frameInterval);
      if (speechHideTimer) window.clearTimeout(speechHideTimer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', layout);
      muteBtn.removeEventListener('click', onMute);
      chaiBtn.removeEventListener('click', onChai);
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    },
  };
}
