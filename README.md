# COOKED

> **A day-in-the-life game about studying in a college that gives you nothing.**

Swipe the noise. Keep what matters. Some pings lie.
An AI reads how you actually got distracted today and writes **tomorrow's notifications** to beat you.

**Play:** [cooked.om-jha.com.np](https://cooked.om-jha.com.np) · **Developers:** Om Jha, Prasamsa Risal, and Rakhi Shah · **Stack:** Vite + TypeScript + plain DOM/CSS + one canvas + WebAudio · **Run time:** ~2.5–3 minutes for all 7 days.

A hand-drawn **pixel-art desktop** with code-generated sprites, four switchable themes (Terminal Neon, Game Boy, Synthwave Sunset, Paper Notebook), a reactive student-at-desk character, a chai mug that buys Sanity, and a very disappointed Sir on Day 7.

---

## The real problem → the mechanic

I'm a computer engineering student at a theory-only college with no placements. If I want a job, I have to teach myself real skills — while Mom, Sir, group chats, Discord and the algorithm fight for the same 24 hours. The hard part isn't laziness. It's **triage**: knowing which buzz is a distraction, which one is bait, and which one is a real person who needs an answer.

Every single mechanic in COOKED maps 1:1 to that problem:

| Real problem | What you do in the game | How the code models it |
|---|---|---|
| Notifications fight for my attention every day | **Triage round** — a stacked notification shade, ~13–25s per day | 15–20 slots per day. **Swipe** = dismiss, **tap / Enter** = keep. Every ping has a hidden `truth` (`noise` / `matters`) and `category` (`noise`, `matters`, `trap`) decided by the seed **in code** before the AI sees it. |
| Ignoring Mom because her message doesn't look important | **The Mom twist** — a real message wearing a noisy app costume | `trap` + `matters` pings are Mom / Sir / teammates sent through Discord, Reels, a shopping app or a group chat. The app chrome is the disguise; the **sender name** is the clue. Swipe one and Sanity drops hard. |
| "URGENT: your assignment is not submitted!!" | **Bait pings** | `trap` + `noise` + `urgent`: fake urgency from a sketchy sender with a `bit.ly` link. Keeping it raises the Cooked meter. |
| My habits change every day, and the internet adapts to me | **Adversarial AI** — tomorrow's pings are written from today's mistakes | After every survived day, the browser sends the day's slots + your mistakes + the weak spot the code detected to `/api/notifications`. An LLM (free tier) only fills **sender / text / why / roast** — it can never change truth, category or scores. Slots are biased toward your weak spot **before** the AI is called. |
| Coping is a skill, not a slogan | **3 coping moves before each day** | `phone_away` (35% fewer pings, matters lose 1.8s of fuse), `night_plan` (slow calm spawns for 8s, ×1.3 score on early calls), `study_partner` (noise halved, start the day +5% cooked). Pick one per day. |
| Getting "cooked" is gradual, then sudden | **Cooked-o-meter + Sanity + combo** | Two meters: **Cooked** (0–100, fail at 100) and **Sanity** (0–100, fail at 0). 60% of yesterday's end heat carries over overnight, so a sloppy Tuesday shows up in Friday's exam week. |
| Exam week is everything at once | **Day 7 storm** | Shortest fuses (3.4s), fastest spawns (950ms), up to 6 cards on screen, double the traps. |
| I want proof I survived the semester | **Result, Day-7 Autopsy, share card** | Title (Lightly Toasted / Well Done / Remote-Ready / Fully Cooked), score, near-miss line, AI-written autopsy, and a 1080×1350 canvas card you can download or share via the Web Share API. |
| I want to see the AI's reasoning, not trust it blindly | **"Weak spot found" + "Why this ping?"** | Every day's debrief names the weak spot the code detected and shows the 4 most instructive calls with their `why` line. The HUD always shows `AI: LIVE` or `AI: FALLBACK`. |
| I don't want to lose progress to a slow model | **AI never blocks the game** | Day 1 always uses the handwritten fallback pool. The next day's AI plan is **prefetched while you read the debrief**. If it isn't ready when you press Continue, the fallback roster is used instantly. |

---

## How a run works

1. **Title** — *Daily COOKED* toggle (same seed for everyone on the same IST date) or a random seed. Best score and day streak live in `localStorage`.
2. **Coping pick** — choose one of three coping moves for the day (each has a real, visible trade-off).
3. **Round** — notifications stack newest-first with a fuse bar. Swipe left/right (or `←` / `→`) to dismiss, tap (or `Enter` / `Space`) to keep. The oldest ping expires when it runs out of fuse; noise expiring is neutral, real messages expiring costs Sanity and Cooked.
4. **Debrief (after Days 1–6)** — right calls, cooked moments, best combo, day score, the weak spot the code found (or "No clear weak spot yet"), a roast, the 4 most instructive calls under **Why this ping?**, and the status of tomorrow's AI-written roster (live / fallback / waiting). Your coping hint tells you how tomorrow adapts.
5. **Day 7 → Result** — title, score, near-miss line, stats, weak-spot line, **The Day-7 Autopsy** (written live by the AI, or a filled handwritten template), the share card, best score + streak, one-button restart.

A run is 7 days × ~15–20 pings. With the balance below, the bot simulation averages **~13–25s of active play per day and ~129s of active play + debriefs for a winning run (~2.5–3 minutes end to end)**.

### Coping moves

| Move | Effect (applied in `src/game/slots.ts` + `src/game/engine.ts`) | Trade-off |
|---|---|---|
| **Phone in another room** `phone_away` | 35% fewer pings reach you; Matter pings lose 1.8s of fuse | Real messages are easier to miss on a short fuse |
| **Night-before plan** `night_plan` | First 8 seconds: slow calm spawns (×2.2 first gap); calls made in that window score ×1.3 | Only helps if you clear early pings fast |
| **Study partner** `study_partner` | Noise pings halved | Start the day at +5% Cooked (social energy has a cost) |

### Progression per day (`src/game/config.ts`)

| Day | Theme | Noise | Matters | Traps (real ones disguised) | Spawn gap | Fuse | Max on screen |
|---|---|---|---|---|---|---|---|
| 1 Monday | Syllabus PDFs and a dream | 9 | 5 | 1 (0) | 1350ms | 5.2s | 5 |
| 2 Tuesday | The group chat wakes up | 9 | 5 | 1 (0) | 1250ms | 5.0s | 5 |
| 3 Wednesday | "Sir wants to see you" | 8 | 5 | 2 (1) | 1250ms | 4.8s | 5 |
| 4 Thursday | Lab report due yesterday | 8 | 5 | 2 (1) | 1200ms | 4.6s | 5 |
| 5 Friday | Everyone is suddenly urgent | 8 | 5 | 4 (2) | 1200ms | 4.2s | 5 |
| 6 Saturday | Placement? Never heard of her | 8 | 5 | 4 (2) | 1150ms | 3.9s | 5 |
| 7 Exam Week | Everything is due. Everyone is lying. | 10 | 5 | 5 (3) | 950ms | 3.4s | 6 |

---

## The adversarial AI

### What the code decides vs what the AI writes

**The code decides truth.** For each run, `buildBaseSlots()` (seeded RNG) decides how many noise / matters / trap pings each day has and their `truth`, `category`, `sender_type`, `style` and `bias`. `engine.ts` decides scoring, meters, combo and win/lose. The AI **only writes copy** for slots that already exist:

```json
{ "id": "d3-07", "sender": "Mom", "text": "beta call me when you're free", "why": "Mom isn't a distraction. It's a person." }
```

plus `weak_spot_line` and `roast`. It cannot add a ping, remove one, flip a truth, or change a score. If its output isn't exactly right, the server throws it away and returns the handwritten fallback roster.

### The loop

```
Day N starts with slots whose truth is already fixed in code
        │
        ├─ Player swipes / keeps / misses pings → log entries (truth, category, action, correct)
        │
        ▼
computeWeakSpot(log)  ── pure code, weighted mistakes → mom_avoider | urgent_bait | reel_addict | sir_avoider | deadline_ghoster | none
        │
        ▼
buildBaseSlots(N+1, seed, weakSpot)  ── slot mix + sender types biased toward the weak spot
        │                                 (e.g. mom_avoider → more hidden-Mom traps; urgent_bait → more fake-URGENT noise)
        ▼
POST /api/notifications { day, weak_spot, slots, mistakes, stats, coping_move, seed }
        │
        ▼
Provider chain (Groq → Gemini → OpenRouter free → local fallback) → strict JSON validation
        │                                   │ fail / timeout / invalid
        │ live                              ▼
        ▼                          handwritten fallback roster for the same slots (same weak spot)
Debrief shows "AI wrote tomorrow's pings live (Groq)" or "Fallback roster ready…"
```

- **Prefetch, never block.** Day 1 is always the fallback roster. After each survived day the browser `POST`s the next day's payload immediately and renders the debrief. When the player hits *Continue*, the prefetched plan is used if it's ready; otherwise the local fallback is used instantly. The AI is never on the critical path.
- **Visible AI mode.** The round HUD shows `AI: LIVE` or `AI: FALLBACK`, the debrief's "tomorrow" strip shows `LIVE` / `FALLBACK` / `PENDING`, the autopsy card says *written live by Groq · AI mode: live* or *handwritten fallback template · AI mode: fallback*, and the share card footer records it.
- **Autopsy.** `POST /api/autopsy` writes the end-of-run autopsy. The handwritten template renders instantly and is replaced (and the share card redrawn) if live text arrives and passes validation.

### Provider chain (server-side only)

Configured in `config/providers.json`, overridable per provider with `*_MODEL` env vars:

| Order | Provider | Default model | Free tier | Endpoint |
|---|---|---|---|---|
| 1 | **Groq** | `openai/gpt-oss-20b` (`max_completion_tokens`, `reasoning_effort: low`) | free tier, very fast | `api.groq.com/openai/v1` |
| 2 | **Gemini** | `gemini-3.5-flash-lite` | free tier | `generativelanguage.googleapis.com/v1beta` |
| 3 | **OpenRouter** | `google/gemma-4-31b-it:free` | free models (`:free` suffix) | `openrouter.ai/api/v1` |
| 4 | **Built-in fallback** | handwritten JSON pools | always available | in-process |

`omniroute` and `cerebras` still exist in `config/providers.json`; add their ids to `order` if you want them in the chain. The default order is Groq → Gemini → OpenRouter → local fallback, and **the game never depends on any of them**.

- **3s timeout per call, 1 retry, 9s total budget.** Transient failures (network error, timeout, 429, 5xx, invalid JSON, schema violation) get one retry on the same provider; hard failures (400/401/403/404) skip straight to the next provider. Functions declare `maxDuration = 10`.
- **Providers without keys are skipped.** A provider is only called when its key variable is non-empty (and, for OmniRoute, its base URL is a valid URL).
- **Keys never leave the server.** The browser only ever talks to our own `/api/*` routes. Keys are read from `process.env` inside the Vercel functions, travel only in provider headers (`Authorization: Bearer …`, `x-goog-api-key`), and are never returned in responses or error strings. `tests/api.test.ts` asserts both. The secret scanner (`npm run check:secrets`) fails the build if a key-shaped string (`gsk_`, `AIza`, `sk-`, …) is ever in a file.

### Response validation (`src/game/validate.ts`)

Every live response must pass **all** of these or the provider is treated as failed:

| Field | Rule |
|---|---|
| Top-level keys | Exactly `notifications`, `roast`, `weak_spot_line` — no extras |
| `notifications` | Array with exactly one item per requested slot id; ids must match the request set, no missing / extra / duplicate ids |
| Item keys | Exactly `id`, `sender`, `text`, `why` |
| `sender` | Non-empty, ≤ 24 chars |
| `text` | Non-empty, ≤ 80 chars |
| `why` | Non-empty, ≤ 140 chars |
| `weak_spot_line` | Non-empty, ≤ 120 chars |
| `roast` | Non-empty, ≤ 160 chars |
| `autopsy` | Non-empty, 40–420 chars, exact key `autopsy` only |
| Safety | No angle brackets, no control characters, no slurs / NSFW terms (`hasBadContent`) |
| Whitespace | Collapsed and trimmed before saving |

Requests are validated too (`validateDayRequest`, `validateAutopsyRequest`): day 1–7, weak-spot and coping enums, 1–20 slots with unique `^[a-z0-9-]{1,16}$` ids and valid enums, numeric fields clamped, mistake lists capped at 40. Invalid bodies get `400 {"error":"bad_request:<reason>"}`.

### Fallback content (the game is 100% playable with AI off)

| Pool | File | Count |
|---|---|---|
| Pings (noise, matters, urgent bait, hidden-Mom / hidden-Sir traps) | `src/content/pings.json` | **66** |
| Roasts (+ clean-day roasts) | `src/content/roasts.json`, `roastsClean.json` | **24 + 6** |
| Autopsy templates (loss + win) | `src/content/autopsies.json`, `autopsiesWin.json` | **5 + 4** |
| Weak-spot lines | `src/content/weakspots.json` | **6** |
| Coping moves | `src/content/copings.json` | **3** |

`pickPoolPing()` looks up the best-matching pool ping for each slot's exact `(truth, sender_type, style, bias)`, relaxing step by step (drop bias → style → sender type → truth → any) and preferring unused pings, so the fallback roster still reflects the weak spot.

---

## Scoring & balance

All numbers live in `RULES` in `src/game/config.ts`.

| Event | Score | Cooked | Sanity | Combo |
|---|---|---|---|---|
| Dismiss noise (correct) | +10 × combo mult | −2 | — | +1 |
| Keep noise (wrong) | 0 | +12 | — | reset |
| Noise expires | 0 (neutral) | — | — | unchanged |
| Keep matters (correct) | +30 × combo mult | — | +4 | +1 |
| Swipe matters (wrong) | 0 | +10 | −14 | reset |
| Matters expires (missed) | 0 | +7 | −9 | reset |
| Survive the day | +100 + 5 × max combo | — | — | — |
| Next morning | — | 60% of yesterday's end Cooked + 5 if `study_partner` | +10 (cap 100) | reset |

- **Combo multiplier:** `1 + min(8, floor(combo / 4)) × 0.25` (max 3× at 32 combo). `night_plan` ×1.3 applies to score earned in the first 8 seconds.
- **Fail:** Cooked reaches 100 ("FULLY COOKED") or Sanity reaches 0 ("SANITY LEFT THE CHAT"). Either way the run ends as **Fully Cooked**.
- **Alarm:** the HUD enters alarm state from 70% Cooked (hot colours, pulse, embers, heartbeat).
- **Titles:** **Remote-Ready** ≥ 3000, **Well Done** ≥ 2300, **Lightly Toasted** ≥ 0; any loss is **Fully Cooked**. The near-miss line always states how far you were from Remote-Ready (or "Cooked on Day N").
- **Weak-spot weights** (`src/game/weakspot.ts`): e.g. swiping / missing Mom's real messages scores 1.6 + 1.3; keeping URGENT bait scores 1.2 each; keeping reels/YouTube/Discord noise 1.0; swiping Sir/college matters 1.2 + 1.2; letting non-Mom matters expire 0.9 each. Threshold 1.5 — one bad mistake isn't a pattern, two are. The top-scoring habit wins and biases tomorrow's slots: `mom_avoider` / `sir_avoider` turn traps into hidden real messages, `urgent_bait` converts traps into fake-urgent noise, `reel_addict` swaps 70% of noise toward reels/YouTube/Discord, `deadline_ghoster` adds more teammate/college matters with shorter fuses.

### Balance simulation (`npm run sim`)

`tests/balance.test.ts` runs four scripted players with human-ish reaction times and mistake rates through 240 seeds each and prints a table. Current numbers:

| Profile | Win rate | Titles | Avg winning score | Losses happen on |
|---|---|---|---|---|
| **perfect** (380ms, 0% mistakes) | 100% | Remote-Ready 240/240 | 3756 | — |
| **focused** (520ms, small mistake rates) | 100% | Remote-Ready 198, Well Done 41, Fully Cooked 1 | 3170 | Day 7 |
| **average** (780ms, medium mistake rates) | 75% | Well Done 167, Fully Cooked 61, Remote-Ready 9, Lightly Toasted 3 | 2680 | mostly Days 4, 6, 7 |
| **distracted** (980ms, high mistake rates) | 3% | Fully Cooked 233, Well Done 4, Lightly Toasted 3 | 2371 | Day 4 average |

The test suite asserts these properties (perfect always wins + Remote-Ready, distracted mostly loses, average has a real spread with losses late in the week, days stay within 11–28s, a winning run is 100–170s of active play) so future tuning can't silently flatten the difficulty curve.

Headless-Chrome QA runs (win path, loss path, stubbed live-AI path, mobile + desktop, production preview build) are written up in [`docs/QA.md`](docs/QA.md).

---

## Tech & project layout

- **Vite 6 + TypeScript (strict)**, plain DOM and CSS, no UI framework, no runtime dependencies. **Vitest** for pure logic. One `<canvas>` for the share card.
- No database, no accounts, no leaderboard: `localStorage` keys `cooked.v1.best`, `cooked.v1.settings`, `cooked.v1.streak` (IST date), daily toggle in memory.
- **Vercel serverless functions** at `api/notifications.ts` and `api/autopsy.ts` share handlers with the local Vite dev middleware, so `npm run dev` exercises the exact same `/api` code with `.env` loaded server-side only.

```
api/
  notifications.ts, autopsy.ts     Vercel handlers (POST only, maxDuration 10)
  _lib/ai.ts                       provider chain, timeout / retry / budget
  _lib/prompts.ts                  system prompts + user payloads
  _lib/core.ts                     request handlers, validation, fallback
config/providers.json              provider order, models, timeouts
scripts/
  load-env.mjs, check-keys.mjs     secret-safe .env loader + live provider check
  secrets-check.mjs                fails on gsk_ / AIza / sk- style strings
src/
  game/      types, rng, config, slots, engine, scoring, weakspot, fallback, validate, payload
  ai/client.ts                     browser requests, local fallback, payload builders
  ui/        app.ts (screens + flow), round.ts (cards, input, juice), shareCard.ts, meta.ts
  ui/sprites.ts                    code-drawn pixel sprites (string-grid maps → pixels → canvas)
  ui/theme.ts                      theme registry, applyTheme(), URL theme override
  audio/sfx.ts                     WebAudio synth (no audio files)
  storage.ts                       localStorage best / streak / settings
  content/                         pings, roasts, autopsies, weakspots, copings, titles
  content/senders.json             the 9 senders: name, one-line trait, colour, sprite id
  content/bubbles.json             speech-bubble lines per mood
  content/boss.json                Day-7 Sir boss: name, title, taunts
  content/themes.json              the 4 theme definitions + swatches
  styles.css                       pixel-art layer + 4 CSS-variable themes + legacy base
scripts/
  make-thumbnail.mjs               renders the 3:2 Devpost thumbnail from a screenshot
tests/       rng, content, slots, engine, scoring, weakspot, validate, api, client, balance (132 tests)
e2e/         Playwright specs: play.e2e.ts (winning + loss runs), mobile.e2e.ts,
             visual.e2e.ts (4 themes × mobile/desktop screenshots + design checks)
screenshots/ generated by `npm run test:visual` (committed as design evidence)
```

## Pixel identity, characters & juice (the revamp)

- **Pixel identity:** Press Start 2P (display) + VT323 (body) with local monospace fallbacks; hard pixel borders, **zero border-radius**, hard offset shadows and `image-rendering: pixelated` everywhere. A toggleable CRT scanline + vignette overlay (`CRT` button / `crt` setting) sits above the UI. No blur, no soft shadows, no image assets — every sprite, icon, mug, flame and particle is generated in code.
- **Four themes** (CSS custom properties on `<html data-theme>`, saved in `localStorage`, picker on the home screen + cycle button in every top bar):

  | Theme | Mood | `data-theme` |
  |---|---|---|
  | **Paper Notebook** (default) | cream paper, ink outline, exam-red pen and green highlighter (light) | `paper` |
  | **Cotton Candy** | pastel pink, lavender and sky (Coolors *Pastel Dreamland Adventure*) — light, girlish | `candy` |
  | **Berry Velvet** | deep wine, blush pink, peach and honey (Coolors *Bold Berry*) — dark, girlish | `berry` |
  | **Ocean Pop** | deep sea blue, aqua mint, sky and sunset peach (Coolors *Ocean Breeze*) — dark, fresh | `ocean` |

  `?theme=candy&crt=off` overrides both for screenshots/QA. The share card is redrawn in the active theme's palette.
- **Sprites (code-drawn):** `src/ui/sprites.ts` stores each sprite as a small string-grid pixel map (16×16 for senders, 24×24 for the student), paints it to an offscreen canvas and exposes data URLs. Sender avatars have 2-frame idle animation; the student has `focus`, `happy`, `startled`, `sweat`, `cooked` and `win` frames (cap + sunglasses).
- **The student at the desk** sits at the bottom of the round screen with a laptop, chai mug and speech bubble. Mood follows the run: `focus` while typing, `happy` on combos, `startled` on mistakes, `sweat` at ≥60% Cooked, `cooked` near 100%, `win` (cap + sunglasses) on the result screen.
- **Nine senders + the boss** (`senders.json`): Mom (warm pink, heart, rings/wobbles, own ringtone), Sir (stern, glasses, red pen, boss of Exam Week), Group-chat Bro, Discord Gremlin, Reel Goblin, YouTube Rabbit, Relative Auntie ("what after BE?"), Teammate, Spam Bot. Each has its own colour stripe, blip pitch and reaction: noise avatars look smug, matters pulse warm, traps glitch subtly. Bubbles (`bubbles.json`) are short (<20 chars) lines for idle / happy / startle / sweat / cooked / win.
- **Day-7 boss:** Sir appears as a large pixel sprite at the top of the storm with an animated health bar, taunts from `boss.json`, and a visual hit reaction — a pure visual layer over the same engine state.
- **Chai mug:** optional tappable mug on the desk strip — +5 Sanity, 10-second cooldown with visible steam, countdown and sound.
- **Juice:** spring drag with tilt + shadow + stamps (red **NOISE** on the left, green **KEEP** on the right, opacity follows drag distance), snap-back and flick detection, fly-off + dust, pop-in squash/stretch, 50ms hit-stop on big mistakes, pixel particles (confetti, smoke, dust, sparks), floating `+10` / `-SANITY` popups, three shake strengths, 50ms hit-stop, meter wobble/flash near 100%, background heating, combo labels `NICE` → `FOCUSED` → `UNSTOPPABLE` with rising-pitch chimes, per-sender WebAudio blips, Mom ringtone, alarm, UI clicks and persisted mute.
- **Homepage as onboarding:** animated pixel **COOKED** logo with flickering flames, student-at-desk scene with floating notification cards, tagline, big PLAY button, best score + streak, the **HOW TO PLAY** panel (3 pictogram steps: swipe left = Noise, tap/swipe right = Keep, watch out = Traps; goal line "Protect your Deep Work bar. Don't hit 100% COOKED."), theme picker, sound + CRT toggles, Daily COOKED toggle and a "Meet the senders" strip.
- **10-second practice card:** on a first visit, PLAY opens a single interactive demo ping (Reel Goblin) before Day 1. Swiping it left with a real pointer drag or `←` shows the NOISE stamp, confetti and *"Nice! Now survive 7 days."* — skippable, remembered via `practiceDone` in `localStorage`, forced with `?practice=1`.
- **Polish:** coping moves are 3 pixel cards with icons and hover/tap lift; between days is a **daily report card** with the student's mood sprite, stats, weak spot, roast, "Why this ping?" reveal rows and AI-tomorrow strip; the result screen has the matching student sprite, title banner, near-miss line, the Day-7 Autopsy in a pixel dialog box and a theme-aware share card.
- **HUD:** Cooked-o-meter with alarm wobble/flash, pixel-heart Sanity, a Deep Work bar with a segmented laptop-progress strip, combo counter with label, score, `AI: LIVE/FALLBACK` badge, day chip, mute and quit.
- **Accessibility:** `prefers-reduced-motion` removes shake, flicker, drift, glitch, scanline sweep and steam animation; every theme keeps text/background contrast; the game is fully keyboard-playable; focus rings are high-contrast.

### Juice & accessibility

- **WebAudio synth** (no asset files): swipe, keep, stamp, mistake, combo chime with rising pitch, per-sender spawn blips, Mom ringtone, alarm heartbeat, chai sip, UI click, end stamp. Mute toggle persists.
- Shake on mistakes (3 strengths + hit-stop), pixel particle bursts, 4 heat levels on the phone frame, combo pop-ups, Day-7 storm + boss layer, alarm pulse/wobble at ≥70% Cooked.
- **Keyboard:** `←` / `→` dismiss the oldest ping, `Enter` / `Space` keep it. Cards also support pointer drag (spring, tilt, stamps, flick) and tap; the practice card accepts `←` too.
- `prefers-reduced-motion` disables shake, flicker, embers and large animations. `navigator.vibrate` on mistakes where supported.
- Responsive phone-portrait-first from 320px to desktop (desktop shows a phone frame inside a themed page; ≤560px is full-bleed). Two Google Fonts families (Press Start 2P, VT323) load with `display=swap` and fall back to system monospace; every sprite, icon and particle is code-drawn so there are no image assets.
- Safety: every AI string is validated for length and blocked terms before it reaches the DOM, and is rendered as text (no HTML injection).

---

## Run it locally

```bash
git clone <your-repo-url> cooked-game
cd cooked-game
npm install
npm run dev            # http://localhost:5173 — game + local /api middleware
npm test               # 132 unit/integration tests (Vitest)
npm run sim            # balance table
npm run build          # tsc --noEmit && vite build
npm run preview        # serve dist/

npx playwright install chromium   # one-time browser download for the E2E suite
npm run test:e2e       # 3 Playwright tests, real UI: full 7-day win, loss run, mobile layout
npm run test:visual    # 4 themes × (390×844 + 1280×800): screenshots + design checks
npx playwright show-report        # HTML report after a failure (trace + screenshot attached)
```

### Playwright visual verification loop

`npm run test:visual` boots its own Vite dev server on port 5174 and, for **each of the 4 themes × 2 viewports (mobile 390×844, desktop 1280×800)**, drives the real UI and saves screenshots into `./screenshots/`:

- `<theme>-<viewport>-home.png`, `-practice.png`, `-practice-done.png`, `-round.png`, `-summary.png`, `-boss.png`, `-result.png` (+ `candy-mobile-theme-paper.png` / `candy-desktop-theme-paper.png` proving the live theme switch).

While capturing, it asserts: no console errors, no page errors and no failed requests (the AI endpoint is deliberately aborted to exercise the offline fallback; only that request is allowed to fail); PLAY opens the practice card; a real pointer drag to the left dismisses the demo ping ("Nice! Now survive 7 days."); a real pointer drag in the round resolves a ping as swiped/kept; the theme picker changes `<html data-theme>` and the computed `--bg/--lime/--cream` variables; the how-to-play panel is fully above the fold on the 390×844 home screen; and there is no horizontal overflow. The visual layer was then reviewed by eye over multiple rounds (stamp/avatar overlap, cramped practice card, clipped hint bar, centered text, heart colours, etc. — fixed in the second pass). `?startDay=7` is a dev-only hook used to reach the boss round quickly; it is stripped from production builds.

The Playwright suite starts its own Vite dev server on port **5174** (so it never collides with `npm run dev` on 5173), drives the game through title, coping picks, all rounds, debriefs and result with the real keyboard controls, and uses the dev-only `?speed=` fast-forward + `window.__cookedState` hooks. Those hooks are stripped from production builds. Use `npm run test:e2e -- --headed` to watch it play.

### AI keys (optional)

The game is fully playable with **zero keys** (fallback pool). To turn on live AI, put any subset of these in `~/Documents/cooked-game/.env` (copy `.env.example`). **Never commit `.env`** — it is git-ignored, and don't paste keys into chat, issues or PRs.

| Variable | Required for | Notes |
|---|---|---|
| `GROQ_API_KEY` | Groq (primary) | free at console.groq.com/keys |
| `GEMINI_API_KEY` | Gemini | free at aistudio.google.com/apikey |
| `OMNIROUTE_BASE_URL`, `OMNIROUTE_API_KEY` | OmniRoute | OpenAI-compatible base URL **including `/v1`**. A `localhost` URL only works in local dev — Vercel cannot reach your laptop. |
| `CEREBRAS_API_KEY` | Cerebras | cloud.cerebras.ai |
| `OPENROUTER_API_KEY` | OpenRouter | openrouter.ai/keys (default model is a `:free` model) |
| `GROQ_MODEL`, `GEMINI_MODEL`, `OMNIROUTE_MODEL`, `CEREBRAS_MODEL`, `OPENROUTER_MODEL` | optional overrides | defaults in `config/providers.json` |

Verify without ever printing a key:

```bash
npm run check:keys     # prints only "set / missing" per variable and "OK" or a status class per provider
npm run check:secrets  # scans the repo (and dist/) for key-shaped strings; fails if found
npm run check:live -- https://your-deployment.vercel.app   # after deploy: page + /api health, prints the active AI mode
```

`check:keys` sends one tiny request per configured provider and reports only `OK` / `FAILED(401)`-style status — never the key, headers or response body.

### Deploy to Vercel

1. Push this repo to GitHub (public).
2. Import it at vercel.com → framework preset **Vite** (build `npm run build`, output `dist`). `api/notifications.ts` and `api/autopsy.ts` are picked up automatically as serverless functions.
3. Add the key variables from the table above under **Project → Settings → Environment Variables** (Production + Preview). No `VITE_` prefix — nothing secret is ever shipped to the browser.
4. Deploy, then run `npm run check:live -- https://your-deployment.vercel.app` to confirm the page and both `/api` routes answer and which AI mode is active. Open the URL, play a day: the HUD should show `AI: LIVE` on Day 2's round and the debrief should say which provider wrote it. With no keys it shows `AI: FALLBACK` and plays identically.
5. If your Vercel URL is not `cooked-game.vercel.app`, update the `PLAY:` line in `src/ui/shareCard.ts` and the OpenRouter `HTTP-Referer` in `config/providers.json`.

### Security notes

- Keys are read from `process.env` only inside `api/_lib/ai.ts`; no `VITE_*` variables, no client bundle access.
- Responses and error strings never include keys, headers or raw provider bodies; unexpected errors become `500 {"error":"server_error"}`.
- `/api/*` only accepts `POST`, validates the body strictly, and has no CORS wildcard; the payloads carry no personal data (just game state).
- The secret scanner runs on the repo before every push; `.env` is ignored and never read or printed by any script except `load-env.mjs`, which parses it in-process without logging values.

---

## Limits & non-goals (honest list)

- **Single-player, no backend state.** No accounts, no global leaderboard, no cloud saves. Best score and streak are per-browser (`localStorage`); Daily COOKED gives everyone the same seed for the IST date, but scores aren't ranked.
- **AI availability is best-effort.** Free tiers can rate-limit (429) or be slow; the chain retries once per provider within a 9s budget and otherwise falls back. The game never shows a spinner or an error for AI trouble — just `AI: FALLBACK`.
- **Fallback copy is finite** (66 pings, 24+6 roasts, 5+4 autopsies). Repetition across runs is possible without live AI; the AI is what makes every night feel targeted.
- **OmniRoute** is a generic OpenAI-compatible slot for local/self-hosted routers; it only works on a deployed site if the base URL is publicly reachable.
- **Weak-spot detection is a heuristic** over the run's error log (5 habits + threshold), not a psychological profile. It's intentionally legible so players can see exactly why tomorrow got harder.
- **Balance is tuned on scripted bots**, not a large human playtest; the sim gives a sane difficulty curve but real players will vary. All numbers are in one config file for quick tuning.
- **No sound on some iOS browsers until the first tap**, and vibration is Android-only. Visual + keyboard feedback always works.
- **Not localized** — the humour is deliberately South Asian / Nepali engineering-student English.
- **Canvas share card** uses system fonts; rendering may shift slightly across OSes.

---

## Credits

Design, code, copy, prompts and balance by **Om Jha, Prasamsa Risal, and Rakhi Shah**. Built for the LARPATHON "Turn Your Real Problem Into a Playable Game" hackathon, 22 December 2026. No third-party art, fonts, sounds or UI kits — everything is CSS, WebAudio and canvas. MIT licensed; CI runs the secret scan, 132 tests and the production build on every push.
