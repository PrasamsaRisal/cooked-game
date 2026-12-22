# COOKED — Devpost submission

**LARPATHON · "Turn Your Real Problem Into a Playable Game" · 22 December 2026**

> Fill in the two links marked `TO ADD` after the repo is pushed and the video is uploaded. Everything else is ready to paste.

| Field | Value |
|---|---|
| **Project name** | COOKED |
| **Tagline** | A day-in-the-life game about studying in a college that gives you nothing. |
| **Live demo** | `TO ADD` — expected `https://cooked-game.vercel.app` |
| **Public repo** | `TO ADD` — expected `https://github.com/<your-username>/cooked-game` |
| **Video (60–90s)** | `TO ADD` — expected `https://youtu.be/<id>` (public or unlisted) |
| **Built with** | TypeScript, Vite, Playwright, HTML Canvas, Web Audio API, CSS, Google Fonts (Press Start 2P, VT323), Vitest, Vercel, Vercel Serverless Functions, Groq, Google Gemini, OpenRouter |

---

## Devpost description (paste-ready)

### The problem

I'm a computer engineering student at a theory-only college with no placements. If I want a job, I have to teach myself real skills — DSA, projects, shipping things — while my phone fights me for every hour. Mom sends a real message, Sir posts a deadline, the group chat posts nothing, the algorithm sends a reel about "locking in". Three of those look identical on a lock screen. The skill I actually need every day isn't coding. It's **triage**.

And the hard part isn't just ignoring distractions once. It's that my habits change, and the stuff competing for my attention adapts to me. That felt like a game already, so I turned it into one.

### What it does

**COOKED** is a ~3-minute browser game across 7 days, from Monday syllabus-PDFs to Exam Week.

- You face a stacked notification shade. **Swipe** = dismiss, **tap / Enter** = keep. Every ping has a hidden truth decided by the game code: noise, something that matters, or a **trap** — fake "URGENT!!" bait, or a real message from Mom or Sir wearing a Discord / Reels / shopping-app costume. The app chrome is the lie. The sender name is the clue.
- Two meters: **Cooked** (0–100, fail at 100) and **Sanity** (0–100, fail at 0), plus a combo multiplier for clean streaks. 60% of yesterday's end heat carries overnight, so a sloppy Tuesday shows up in Friday's exam week.
- Before each day you pick one of three **coping moves** with real trade-offs: phone in another room (35% fewer pings, shorter fuses on real messages), night-before plan (calm first 8 seconds, ×1.3 score), or study partner (noise halved, start +5% cooked).
- After each day a debrief names the **weak spot the code found** in your mistakes (you keep reels, you open anything that says URGENT, you swipe Mom when she doesn't look like a notification, …), roasts you, and shows "Why this ping?" for the four most instructive calls.
- **The adversarial AI:** tomorrow's notification *text* is written by an LLM from today's mistakes and weak spot. The code decides truth, category, scoring and win/lose **before** the AI is called — the AI only fills sender / text / why, and can never change what a ping is worth. Day 1 is always a handwritten fallback roster; the next day's AI plan is prefetched while you read the debrief and never blocks play. Groq → Gemini → OpenRouter free model → local fallback pool, 3s timeout, 1 retry, strict JSON validation (exact slot ids, key sets, length limits, slur/HTML filtering). If anything fails, the fallback roster for the same slots and the same weak spot is used instantly.
- **The AI mode is always visible:** the HUD shows `AI: LIVE` or `AI: FALLBACK`, the debrief says which provider wrote tomorrow, and the burial record is honest: the result screen's **Day-7 Autopsy** reads "written live by Groq · AI mode: live" or "handwritten fallback template · AI mode: fallback". With every key removed, the game plays 100% the same.
- **Pixel-art identity:** the whole game is a hand-drawn pixel desktop — Press Start 2P + VT323, chunky borders, hard offset shadows, zero rounded corners, a toggleable CRT scanline/vignette overlay, and **four switchable themes** saved in `localStorage`: *Terminal Neon*, *Game Boy* (4-shade DMG green), *Synthwave Sunset* and *Paper Notebook*. Every sprite, icon, mug, flame and particle is drawn in code from small string-grid pixel maps on canvas — no image assets.
- **Characters that react to you:** the student sits at a desk with a laptop and chai mug at the bottom of the screen and visibly changes state — focused typing, happy on combos, startled on mistakes, sweating past 60% Cooked, on fire near 100%, cap-and-sunglasses on a win. Nine senders (Mom, Sir, Group-chat Bro, Discord Gremlin, Reel Goblin, YouTube Rabbit, Relative Auntie, Teammate, Spam Bot) each have a pixel avatar, colour stripe, own WebAudio blip and reaction: noise looks smug, real messages pulse warm, traps glitch subtly; Mom rings and wobbles. Short pixel speech bubbles come from a handwritten pool.
- **Tappable chai mug:** an optional +5 Sanity with a 10-second cooldown, visible steam and countdown. Risk/reward in one tap.
- **Day-7 boss:** Exam Week opens with Sir — stern, glasses, red pen — as a pixel boss sprite with an animated health bar, taunting speech and hit reactions over the same storm the engine already runs. Purely visual; the code still decides every truth and score.
- **Juice:** spring-drag with tilt and stamps (red **NOISE** left, green **KEEP** right, opacity following drag distance), snap-back, flick detection, fly-off + dust, pop-in squash/stretch, 50 ms hit-stop on big mistakes, pixel particles (confetti, smoke, dust, sparks), screen shake in three strengths, meter wobble/flash near 100%, background heating, combo labels `NICE → FOCUSED → UNSTOPPABLE` with rising chimes, per-sender blips, Mom ringtone, alarm, chai sip, clicks and persisted mute.
- **Homepage that teaches the game:** animated pixel **COOKED** logo with flickering flames, student-at-desk scene with floating notification cards, tagline, big PLAY button, best score + streak, a 3-step **HOW TO PLAY** panel (Swipe left = Noise, Tap / swipe right = Keep, Watch out = Traps) and a goal line, theme picker, sound + CRT toggles, Daily COOKED toggle and a "Meet the senders" strip. On a first visit, PLAY opens a **10-second interactive practice card** — one demo ping you actually swipe away, then "Nice! Now survive 7 days."
- End of run: **Lightly Toasted / Well Done / Remote-Ready**, or **Fully Cooked** when the oven wins. Score, near-miss line ("20% away from Remote-Ready"), stats, the student's mood sprite, the Day-7 Autopsy in a pixel dialog box, a 1080×1350 **share card** redrawn in the active theme (download PNG or Web Share), best score + day streak, one-button restart.
- **Daily COOKED** gives everyone the same seed for the day. WebAudio synth sounds (swipe, keep, stamp, mistake, combo, per-sender blips, Mom ringtone, alarm, chai), haptics, `prefers-reduced-motion`, and full keyboard play (`←`/`→` dismiss, `Enter` keep) alongside pointer drag and tap.

### How it maps to the real problem (1:1)

| Real thing | Game mechanic |
|---|---|
| Lock-screen triage every morning | 7 days of stacked notifications, 15–20 pings/day, 13–25s per day |
| Fake "URGENT" college/admin scams | Trap noise pings: ALL CAPS + sketchy sender + bit.ly link |
| Ignoring Mom because she doesn't look "important" | Hidden-Mom trap pings: a real message inside Discord / Reels / shopping chrome. Swiping them costs 14 Sanity |
| Sir's deadlines feel like spam | Sir / college messages disguised as other apps; more of them tomorrow if you swipe them |
| Reels and Discord eating study time | `reel_addict` weak spot: 70% of tomorrow's noise becomes reels / YouTube / Discord |
| Real deadlines slipping silently | Zero-tolerance expiry: real messages that time out cost Sanity and Cooked; `deadline_ghoster` gets shorter fuses tomorrow |
| Burnout accumulates | Cooked carries 60% overnight; alarm at 70%; Day 7 storm with 3.4s fuses and 6 cards on screen |
| Coping strategies actually help (and cost something) | Three coping moves per day with measurable effects |
| The internet adapts to me | Adversarial AI writes tomorrow's pings from your log; weak spot biases the slot mix in code |

### How I built it

- **Frontend:** Vite + TypeScript (strict), plain DOM and CSS, zero UI frameworks, zero runtime dependencies. The whole game state is deterministic from a seed: mulberry32 RNG → slots → engine (`tick`, `act`) → scoring. Logic and rendering stay separate: `src/game/*` is pure and unit-tested; `src/ui/*` only draws it. The round loop is a `requestAnimationFrame` tick with pointer drag/swipe/tap and keyboard support. The share card is a single 1080×1350 `<canvas>` with no libraries, recoloured from the active theme's CSS variables. Sound is a tiny WebAudio synth — no audio files.
- **Pixel art in code:** `src/ui/sprites.ts` holds 16×16 sender maps and 24×24 student maps as string arrays, paints them to offscreen canvases and emits data URLs; senders, boss, moods, how-to icons and coping icons all share that one pipeline. Themes live in `src/content/themes.json` + CSS custom properties on `<html data-theme>` (`src/ui/theme.ts`), so there is no flash and switching is instant. New content (senders, speech bubbles, boss taunts, theme palettes) is JSON.
- **Visual QA loop:** `e2e/visual.e2e.ts` (`npm run test:visual`) boots its own Vite server and walks the *real* UI for all 4 themes × mobile 390×844 + desktop 1280×800: homepage → practice card (real mouse drag) → round (real mouse drag swipe) → report card → boss round → result. It saves 7 screenshots per combination into `./screenshots/`, and fails on any console error, page error or failed request (only the deliberately aborted AI endpoint is excused), checks the theme switch really changes CSS variables, and checks the how-to-play panel is fully above the fold on the phone home screen. I inspected the captures and fixed what I saw over several rounds — a reaction text leaking over avatars, a centered practice card, a clipped hint bar, wrong heart colours, a cramped caption, a small desktop share card, AI-route consistency, and URL-theme overrides being reset on start.
- **Server:** two Vercel serverless functions (`/api/notifications`, `/api/autopsy`) that share code with a Vite dev middleware, so `npm run dev` runs the real API locally. Keys live only in `process.env` on the server. The provider chain, per-call timeout (3s), one retry, total budget (9s), JSON extraction and strict validation are all plain TypeScript with no SDK dependencies.
- **Validation is the contract:** the model must return exactly one item per slot id, exact key sets, sender ≤ 24, text ≤ 80, why ≤ 140, weak-spot line ≤ 120, roast ≤ 160, autopsy 40–420 chars, no angle brackets or blocked words. Anything else → provider failed → retry / next provider / fallback.
- **Content:** 66 handwritten pings, 24 + 6 roasts, 5 + 4 autopsy templates, 6 weak-spot entries, 3 coping moves — all in JSON, with a content test that proves every fallback lookup the slot generator can ask for has a match for every weak spot.
- **Tests:** 132 Vitest tests covering RNG determinism, content invariants, slot generation and coping effects, engine timing/expiry/overflow/score/combo/win-lose, scoring and titles, weak-spot detection, request + response validation, the API layer (provider order, retry vs hard-fail, timeout, budget exhaustion, malformed JSON, schema violations, Gemini request shape, no key leakage) and the browser AI client (payload builders, live/fallback paths, timeout abort, local fallback). A **balance simulation** runs 240 seeded runs per player profile to tune day length, overnight carry and title thresholds. Browser side: 3 Playwright E2E tests play a full 7-day winning run, a losing run and the mobile layout; `npm run test:visual` adds the 4-theme × 2-viewport screenshot + layout/behaviour audit.
- **Secrets hygiene:** a script prints only set/missing per env var and `OK`/`FAILED` per provider; another scans the repo and `dist/` for key-shaped strings before every push; `.env` is git-ignored and never read or logged.

### Challenges

- **Making the AI feel like an opponent without letting it cheat.** The model never decides what a ping *is*. The code fixes the slot mix and truth first (biased toward the weak spot it detected), then the AI writes the costume. That kept scoring fair and made validation simple: exact ids, exact keys, hard length limits.
- **Never blocking on a free-tier LLM.** Every model call is a prefetch during the debrief. If it's late or bad, the player sees the same day on the fallback roster. The AI is a garnish that happens to be the premise — the game never depends on it being up.
- **Balance.** My first tuning let an average bot win 99% of runs and days lasted 12–18s. I wrote a bot simulation and fixed both: longer days (15–20 pings), 60% overnight carry, and title thresholds tuned so a focused bot gets Remote-Ready ~80% of the time, an average bot survives ~75% and mostly gets Well Done, and a distracted bot gets Fully Cooked ~97% of the time.
- **Real recipes for fake notifications.** The Mom twist only works if players can *learn* the tell. The prompts and fallback pool were both written so the sender name and wording carry the clue, and the debrief's "Why this ping?" shows it after the fact.

### What's next

- Human playtest data to retune the weak-spot weights and difficulty curve.
- More weak spots and a visible "tomorrow's roster" teaser on the debrief.
- More locales/languages (the humour is currently very Nepali-engineering-student).
- A shareable seed so friends can play the same week and compare share cards.

### Try it

- **Play:** `TO ADD` (works with AI off; add keys on Vercel for live mode)
- **Code:** `TO ADD`
- **Run locally:** `npm install && npm run dev` → http://localhost:5173. `npm test` (132 tests), `npm run test:visual` (4 themes × mobile/desktop screenshots + checks), `npm run sim` (balance table).
- **Optional:** copy `.env.example` to `.env` and add any of `GROQ_API_KEY`, `GEMINI_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY` (or `OMNIROUTE_BASE_URL` + `OMNIROUTE_API_KEY`); `npm run check:keys` confirms live mode without printing a key.

---

## 60–90 second video script (pixel-revamp cut)

**Target length: ~84 seconds.** Screen recording of the real game at 1080p with voiceover; the game's own pixel sound effects are the audio bed. Record with OBS / Loom / GNOME Screencast in a clean window (no bookmarks bar, no other tabs). Use **Terminal Neon** for most of it and flash the theme picker once (Game Boy / Synthwave / Paper). If live AI keys are configured, record after the first debrief has loaded so the "written live by …" line is visible; if not, the fallback wording is fine and the script says so.

| Time | On screen (what to do) | Voiceover (what to say) |
|---|---|---|
| 0:00–0:08 | **Animated title screen.** Hold on the flickering COOKED logo, flames, the student at the desk and the floating pings. Let the camera sit still for a beat so the sprite animation reads. | "Every morning my phone decides who I am for the day." |
| 0:08–0:17 | Drift down the homepage: tagline, PLAY button, **HOW TO PLAY** (three steps), hover the theme picker (Neon → Game Boy → Synthwave → Paper), then back to Neon. Scroll the "Meet the senders" strip. | "I study computer engineering at a theory-only college with no placements. So COOKED turns that morning into a pixel-art game — swipe the noise, keep what matters, don't get cooked." |
| 0:17–0:26 | Press **PLAY**. The 10-second practice card appears; **drag the Reel Goblin ping left** with the mouse (stamp flashes NOISE, dust flies) → "Nice! Now survive 7 days." Click **Let's go**. | "It teaches you in one swipe. Reels, Discord, spam — kill it. Mom, Sir, deadlines — these matter. And some pings lie." |
| 0:26–0:39 | Coping pick (hover the three pixel cards, pick **Night-before plan**). Day 1 starts. Swipe a Reel / Discord ping left, **tap Mom's call** to keep it, build a combo (`NICE → FOCUSED`) — point the cursor at the student who lights up, and at the chai mug; sip it once for +5 Sanity. | "Before each day you pick one coping move — and each one costs something. Then the notifications start. Swipe the noise. Keep what matters. Combo up, sip chai, keep your sanity." |
| 0:39–0:52 | **The Mom twist.** Let a *Discord-styled* ping from **Mom** arrive — she rings and wobbles. Keep it. Then show a trap: *College Admin (Official) — URGENT: assignment NOT submitted!! bit.ly/…* — swipe it away. | "This one looks like Discord, but it's Mom. The app is the costume. The sender is the clue — swipe her and your sanity pays for it. This URGENT assignment alert is bait: look at the sender and the bit.ly link." |
| 0:52–1:04 | Finish Day 1. The **daily report card** appears: student mood sprite, weak spot, roast, **Why this ping?**. Highlight the HUD's `AI: LIVE` / `AI: FALLBACK` and the "tomorrow" strip. | "After each day the game reads my mistakes and finds my weak spot. I keep reels, so tomorrow's slots lean toward reels — and an AI writes tomorrow's notification text to hit that weak spot. The code decides what every ping is and what it's worth; the AI only writes the costume. If it's slow or wrong, a handwritten roster takes over." |
| 1:04–1:15 | Cut to **Day 7 — Exam Week**. The **Sir boss bar** drops in at the top with a taunt ("Where is your assignment?"). Cards fly fast, the oven meter wobbles and turns red, the student starts sweating and catches fire; boss bar drops as you swipe. | "By Exam Week everything is on fire — literally. Sir is here with a health bar and opinions. The fuses are three seconds and everything is lying. Whether I finish Remote-Ready or Fully Cooked, the game has receipts." |
| 1:15–1:26 | Result screen: student in cap and sunglasses (or charred), title banner, near-miss line, **Day-7 Autopsy** dialog, then scroll to the **share card** — redraw by switching theme so the card recolours live. | "Here's the autopsy — written from my actual run — and a share card in whichever theme I picked. It runs in the browser, takes three minutes, and plays exactly the same with every AI key removed." |
| 1:26–1:31 | Hold on the share card / title screen. End card text: **COOKED — swipe the noise. Keep what matters.** | "Swipe the noise. Keep what matters. Link below — try to survive the week." |

**Recording notes**

- Speak at a normal pace; if you run over 90s, trim the 0:08–0:17 line to "I'm at a theory-only college with no placements, teaching myself while Mom, Sir and the algorithm fight for my attention." and drop the second sentence at 0:26–0:39.
- Let game audio play under the voiceover (per-sender blips, Mom ringtone, combo chimes, chai sip, alarm, end stamp). Mute system notifications before recording.
- Upload to YouTube as **Public** (or Unlisted if you prefer), set the title `COOKED — 85-second demo (LARPATHON)`, and paste the link into Devpost + the table at the top of this file.

**Shot checklist (filmed in one take if possible)**

- [ ] Animated title screen: flickering COOKED logo + student at desk + floating pings + HOW TO PLAY
- [ ] Theme switch (Neon → Game Boy / Synthwave / Paper) on the home screen
- [ ] Practice card being swiped left → "Nice! Now survive 7 days."
- [ ] Coping pick screen (three pixel cards)
- [ ] Day 1 swipe + keep + combo label + student mood + chai sip
- [ ] Mom twist (her ring/wobble, kept)
- [ ] An URGENT bait ping being swiped (NOISE stamp visible)
- [ ] Daily report card with weak spot + "Why this ping?" + `AI: LIVE` or `AI: FALLBACK`
- [ ] Day 7 boss: Sir sprite + health bar + taunt over the storm, hot meter, student sweating/on fire
- [ ] Result: mood sprite, title, near-miss, autopsy dialog, theme-aware share card

---

## Pre-submit checklist

- [ ] `.env` filled locally (if live mode wanted) and `npm run check:keys` shows `OK` for at least one provider
- [ ] `npm test` green (132 tests), `npm run sim` reviewed
- [ ] `npm run test:e2e` green (3 specs: win, loss, mobile) and `npm run test:visual` green (4 themes × 2 viewports, screenshots in `./screenshots/`)
- [ ] `npm run check:secrets` passes, `npm run build` succeeds
- [ ] `npm run check:live -- <deployed-url>` prints healthy page + notifications + autopsy
- [ ] `.env` NOT committed (`git ls-files | grep -c '^\.env$'` → 0)
- [ ] Public GitHub repo pushed with ≥15 commits, README visible on the repo page
- [ ] Vercel project deployed with the key env vars; live URL tested in a logged-out window
- [ ] Live URL HUD shows `AI: LIVE` on Day 2 (or intentionally shipping fallback-only, which is fine — say so in the video)
- [ ] Share card `PLAY:` URL matches the deployed URL (if different, edit `src/ui/shareCard.ts` and redeploy)
- [ ] 60–90s video uploaded public, link pasted in Devpost + this file
- [ ] Thumbnail 3:2 `<5MB` (`public/thumbnail.png`, regenerated from the pixel title screen via `node scripts/make-thumbnail.mjs`) uploaded to Devpost
- [ ] 4–6 screenshots uploaded from `./screenshots/` (e.g. Neon desktop home, practice card, round with boss, report card, result; a Game Boy / Synthwave / Paper pair to show the themes)
- [ ] Devpost fields pasted: name, tagline, description, built with, links, "how it maps" table
- [ ] Logged-out check: open the live link in a private window, play a full day, confirm no login/console errors
- [ ] Submit before 6:00 PM IST
