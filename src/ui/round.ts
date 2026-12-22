// The triage round: renders the phone UI, drives the pure engine with rAF, and
// turns engine events into cards, sound, shake, popups and heat.
import { sfx } from '../audio/sfx';
import { RULES, dayConfig } from '../game/config';
import { act, activePings, activePingsNewestFirst, tick } from '../game/engine';
import { comboMult } from '../game/scoring';
import type { CopingMove, EndStatus, PingState, ResolveAction, RoundEvent, RoundState } from '../game/types';
import { APP_META, COPE_HINTS, ICONS } from './meta';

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

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountRound(args: RoundMountArgs): RoundHandle {
  const { root, state, coping } = args;
  const cfg = dayConfig(state.day);
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  const copeHint = COPE_HINTS[coping] ?? COPE_HINTS.night_plan;
  // Dev-only fast-forward for QA/E2E runs (?speed=3). Stripped from production builds.
  const speed = (() => {
    if (!import.meta.env.DEV) return 1;
    const v = Number(new URLSearchParams(window.location.search).get('speed'));
    return Number.isFinite(v) && v > 1 ? Math.min(6, v) : 1;
  })();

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
            <span class="cooked-label">COOKED</span>
            <div class="cooked-bar" role="progressbar" aria-label="Cooked-o-meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(
              state.cooked,
            )}"><div class="cooked-fill"></div><div class="cooked-ticks"></div></div>
            <span class="cooked-pct">${Math.round(state.cooked)}%</span>
          </div>
          <div class="hud-bottom">
            <div class="sanity-box"><span class="s-label">SANITY</span><div class="sanity-bar"><i></i></div><span class="s-pct">${Math.round(
              state.sanity,
            )}</span></div>
            <div class="combo-chip">COMBO ×1</div>
            <div class="score-chip"><b>0</b><span>pts</span></div>
          </div>
        </div>
        ${
          state.isStorm
            ? '<div class="storm-ribbon"><span>EXAM WEEK</span> everything is due · everyone is lying</div>'
            : ''
        }
        <div class="playfield" id="playfield">
          <div class="day-banner" aria-hidden="true"><span>DAY ${state.day}</span><b>${cfg.label}</b><em>${cfg.tag}</em></div>
          <div class="cope-banner" aria-hidden="true"><b>${copeHint.title}</b><span>${copeHint.hint}</span></div>
        </div>
        <div class="hints">
          <span><i class="h-ico">${ICONS.swipeLeft}</i> swipe = dismiss</span>
          <span><i class="h-ico">${ICONS.tap}</i> tap = keep</span>
          <span class="h-keys">← dismiss · Enter keep</span>
        </div>
        <div class="fx-fire" id="fx-fire" aria-hidden="true"></div>
        <div class="cooked-flash" id="cooked-flash" role="status" aria-live="assertive"></div>
      </div>
    </div>`;

  const $ = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
  const screen = $<HTMLDivElement>('.game-screen');
  const phone = $<HTMLDivElement>('#phone');
  const playfield = $<HTMLDivElement>('#playfield');
  const fxFire = $<HTMLDivElement>('#fx-fire');
  const flash = $<HTMLDivElement>('#cooked-flash');
  const fill = $<HTMLDivElement>('.cooked-fill');
  const pct = $<HTMLSpanElement>('.cooked-pct');
  const cookedBar = $<HTMLDivElement>('.cooked-bar');
  const sanityFill = $<HTMLElement>('.sanity-bar i');
  const sanityPct = $<HTMLSpanElement>('.s-pct');
  const comboEl = $<HTMLDivElement>('.combo-chip');
  const scoreEl = $<HTMLDivElement>('.score-chip b');
  const muteBtn = $<HTMLButtonElement>('.mute-btn');

  const cards = new Map<string, CardView>();
  const timers = new Set<number>();
  let disposed = false;
  let roundEnded = false;
  let raf = 0;
  let lastFrame = performance.now();
  let bonus = 0;
  let flameAcc = 0;
  let lastShakeAt = 0;

  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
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
  }

  function updateHud(): void {
    const cooked = Math.round(state.cooked);
    const heat = cooked >= 75 ? 3 : cooked >= 50 ? 2 : cooked >= 25 ? 1 : 0;
    fill.style.width = `${cooked}%`;
    pct.textContent = `${cooked}%`;
    cookedBar.setAttribute('aria-valuenow', String(cooked));
    screen.dataset.heat = String(heat);
    const sanity = Math.round(state.sanity);
    sanityFill.style.width = `${sanity}%`;
    sanityPct.textContent = String(sanity);
    sanityPct.classList.toggle('low', sanity <= 30);
    const mult = Number(comboMult(state.combo).toFixed(2));
    comboEl.textContent = `COMBO ×${mult}`;
    comboEl.classList.toggle('hot', state.combo >= RULES.comboStep);
    scoreEl.textContent = String(state.score);
  }

  function popup(text: string, kind: 'good' | 'bad' | 'combo'): void {
    if (!text.trim()) return;
    const node = el('div', `pop ${kind}`, text);
    node.style.left = `${16 + Math.random() * 34}%`;
    node.style.top = `${26 + Math.random() * 30}%`;
    node.setAttribute('aria-hidden', 'true');
    playfield.append(node);
    later(() => node.remove(), 820);
  }

  function shake(ms: number): void {
    if (reduceMotion) return;
    const now = performance.now();
    if (now - lastShakeAt < 120) return;
    lastShakeAt = now;
    phone.classList.remove('shake');
    // force reflow so the animation can restart immediately
    void phone.offsetWidth;
    phone.classList.add('shake');
    later(() => phone.classList.remove('shake'), Math.max(ms, 260));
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
    if (heat < 2) return;
    flameAcc += dt;
    const every = heat >= 3 ? 70 : 190;
    while (flameAcc >= every) {
      flameAcc -= every;
      spawnEmber();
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
    if (anim.kind === 'swipe') {
      const dir = anim.dx >= 0 ? 1 : -1;
      const tx = dir * Math.max(460, Math.abs(anim.dx) + 220);
      const clampDy = Math.max(-120, Math.min(120, anim.dy));
      cardEl.classList.add('leaving');
      cardEl.style.transform = `translate(${tx}px, ${clampDy}px) rotate(${dir * 20}deg)`;
      cardEl.style.opacity = '0';
      later(finish, 230);
    } else if (anim.kind === 'keep') {
      cardEl.classList.add('leaving', 'kept');
      cardEl.style.transform = 'scale(1.07)';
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

    cardEl.addEventListener('pointerdown', (e: PointerEvent) => {
      if (state.status !== 'running') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointerId = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      t0 = performance.now();
      dx = 0;
      dy = 0;
      try {
        cardEl.setPointerCapture(pointerId);
      } catch {
        /* ignore */
      }
      cardEl.classList.add('dragging');
      cardEl.classList.remove('will-dismiss');
      e.preventDefault();
    });

    cardEl.addEventListener('pointermove', (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      dx = e.clientX - x0;
      dy = e.clientY - y0;
      cardEl.style.transform = `translate(${dx}px, ${dy * 0.32}px) rotate(${dx * 0.035}deg)`;
      cardEl.classList.toggle('will-dismiss', Math.abs(dx) > 46);
    });

    const finish = (e: PointerEvent, cancelled: boolean): void => {
      if (e.pointerId !== pointerId) return;
      pointerId = -1;
      const dt = performance.now() - t0;
      cardEl.classList.remove('dragging', 'will-dismiss');
      try {
        cardEl.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (cancelled) {
        cardEl.style.transform = '';
        return;
      }
      if (Math.abs(dx) >= 46) {
        doAction(id, 'swipe', { dx, dy });
      } else if (Math.abs(dx) < 10 && dt < 650) {
        doAction(id, 'keep');
      } else {
        cardEl.style.transform = '';
      }
    };

    cardEl.addEventListener('pointerup', (e) => finish(e, false));
    cardEl.addEventListener('pointercancel', (e) => finish(e, true));
    cardEl.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function addCard(ping: PingState): void {
    const meta = APP_META[ping.style];
    const slotEl = el('div', 'ping-slot');
    slotEl.dataset.id = ping.id;
    const cardEl = el('div', 'ping');
    cardEl.dataset.style = ping.style;
    cardEl.dataset.id = ping.id;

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

    const ttl = el('div', 'ttl');
    const bar = el('i');
    bar.style.transform = 'scaleX(1)';
    ttl.append(bar);

    cardEl.append(head, body, ttl);
    slotEl.append(cardEl);
    playfield.append(slotEl);

    const view: CardView = { id: ping.id, slotEl, cardEl, ttlBar: bar, ping };
    cards.set(ping.id, view);
    attachDrag(view);
    layout();

    // Mom gets a distinct ringtone on her normal channels (not on hidden/disguised pings)
    if (ping.sender_type === 'mom' && (ping.style === 'sms' || ping.style === 'call')) {
      sfx.play('mom');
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
          sfx.play(ev.action === 'swiped' ? 'swipe' : 'keep');
          if (ev.combo > 0 && ev.combo % RULES.comboStep === 0) {
            sfx.play('combo', Math.floor(ev.combo / RULES.comboStep));
            popup(`COMBO ×${Number(comboMult(ev.combo).toFixed(2))}`, 'combo');
          }
          const multText = ev.mult > 1.01 ? `  ×${Number(ev.mult.toFixed(2))}` : '';
          popup(`+${ev.points}${multText}`, 'good');
        } else if (ev.correct === false) {
          sfx.play('mistake');
          shake(ev.truth === 'matters' ? 360 : 260);
          try {
            navigator.vibrate?.(ev.truth === 'matters' ? 70 : 40);
          } catch {
            /* ignore */
          }
          if (ev.truth === 'matters') {
            popup(
              ev.action === 'expired'
                ? `MISSED REAL PING  ${ev.sanityDelta} sanity`
                : `SWIPED REAL PING  ${ev.sanityDelta} sanity`,
              'bad',
            );
          } else {
            popup(`+${ev.cookedDelta}% COOKED`, 'bad');
          }
        }
        updateHud();
        continue;
      }

      if (ev.type === 'alarm') {
        sfx.play('alarm');
        popup('⚠ 70% COOKED', 'bad');
        shake(420);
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
      // clear any leftover popups quickly, then move on
      later(() => args.onEnd(state, bonus), 420);
      return;
    }
    // failure: wipe the shade and stamp the verdict
    for (const id of Array.from(cards.keys())) removeCard(id, { kind: 'over' });
    flash.textContent = status === 'cooked' ? 'FULLY COOKED' : 'SANITY LEFT THE CHAT';
    flash.classList.add('show');
    sfx.play('stamp');
    shake(520);
    try {
      navigator.vibrate?.([60, 50, 120]);
    } catch {
      /* ignore */
    }
    later(() => args.onEnd(state, bonus), 1050);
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

  function frame(now: number): void {
    if (disposed) return;
    const dt = Math.min(60, Math.max(0, now - lastFrame));
    lastFrame = now;
    if (!roundEnded && !document.hidden) {
      const simDt = dt * speed;
      const events = tick(state, simDt);
      processEvents(events);
      updateFuses();
      updateAtmosphere(simDt);
    }
    if (!roundEnded) raf = requestAnimationFrame(frame);
  }

  muteBtn.addEventListener('click', onMute);
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', layout);

  updateHud();
  raf = requestAnimationFrame(frame);

  return {
    dispose(): void {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', layout);
      muteBtn.removeEventListener('click', onMute);
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    },
  };
}
