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
| **Built with** | Vite, TypeScript, HTML Canvas, Web Audio API, CSS, Vitest, Vercel Serverless Functions, Groq, Google Gemini, Cerebras, OpenRouter, OmniRoute |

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
- **The adversarial AI:** tomorrow's notification *text* is written by an LLM from today's mistakes and weak spot. The code decides truth, category, scoring and win/lose **before** the AI is called — the AI only fills sender / text / why, and can never change what a ping is worth. Day 1 is always a handwritten fallback roster; the next day's AI plan is prefetched while you read the debrief and never blocks play. Groq → Gemini → OmniRoute → Cerebras → OpenRouter → fallback pool, 3s timeout, 1 retry, strict JSON validation (exact slot ids, key sets, length limits, slur/HTML filtering). If anything fails, the fallback roster for the same slots and the same weak spot is used instantly.
- **The AI mode is always visible:** the HUD shows `AI: LIVE` or `AI: FALLBACK`, the debrief says which provider wrote tomorrow, and the burial record is honest: the result screen's **Day-7 Autopsy** reads "written live by Groq · AI mode: live" or "handwritten fallback template · AI mode: fallback". With every key removed, the game plays 100% the same.
- End of run: **Lightly Toasted / Well Done / Remote-Ready**, or **Fully Cooked** when the oven wins. Score, near-miss line ("20% away from Remote-Ready"), stats, the Day-7 Autopsy, a 1080×1350 **share card** drawn on canvas (download PNG or Web Share), best score + day streak, one-button restart.
- **Daily COOKED** gives everyone the same seed for the day. WebAudio synth sounds (swipe, keep, mistake, combo, Mom ringtone, alarm), haptics, screen shake, embers, heat levels, mute, `prefers-reduced-motion`, and full keyboard play (`←`/`→` dismiss, `Enter` keep).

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

- **Frontend:** Vite + TypeScript (strict), plain DOM and CSS, zero UI frameworks, zero runtime dependencies. The whole game state is deterministic from a seed: mulberry32 RNG → slots → engine (`tick`, `act`) → scoring. The round loop is a `requestAnimationFrame` tick with pointer drag/swipe/tap and keyboard support. The share card is a single 1080×1350 `<canvas>` with no libraries. Sound is a tiny WebAudio synth — no audio files.
- **Server:** two Vercel serverless functions (`/api/notifications`, `/api/autopsy`) that share code with a Vite dev middleware, so `npm run dev` runs the real API locally. Keys live only in `process.env` on the server. The provider chain, per-call timeout (3s), one retry, total budget (9s), JSON extraction and strict validation are all plain TypeScript with no SDK dependencies.
- **Validation is the contract:** the model must return exactly one item per slot id, exact key sets, sender ≤ 24, text ≤ 80, why ≤ 140, weak-spot line ≤ 120, roast ≤ 160, autopsy 40–420 chars, no angle brackets or blocked words. Anything else → provider failed → retry / next provider / fallback.
- **Content:** 66 handwritten pings, 24 + 6 roasts, 5 + 4 autopsy templates, 6 weak-spot entries, 3 coping moves — all in JSON, with a content test that proves every fallback lookup the slot generator can ask for has a match for every weak spot.
- **Tests:** 132 Vitest tests covering RNG determinism, content invariants, slot generation and coping effects, engine timing/expiry/overflow/score/combo/win-lose, scoring and titles, weak-spot detection, request + response validation, the API layer (provider order, retry vs hard-fail, timeout, budget exhaustion, malformed JSON, schema violations, Gemini request shape, no key leakage) and the browser AI client (payload builders, live/fallback paths, timeout abort, local fallback). A **balance simulation** runs 240 seeded runs per player profile to tune day length, overnight carry and title thresholds.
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
- **Run locally:** `npm install && npm run dev` → http://localhost:5173. `npm test` (132 tests), `npm run sim` (balance table).
- **Optional:** copy `.env.example` to `.env` and add any of `GROQ_API_KEY`, `GEMINI_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY` (or `OMNIROUTE_BASE_URL` + `OMNIROUTE_API_KEY`); `npm run check:keys` confirms live mode without printing a key.

---

## 60–90 second video script

**Target length: ~82 seconds.** Screen recording of the real game at 1080p with voiceover; the game's own sound effects are enough for the audio bed. Record with OBS / Loom / GNOME Screencast. Keep the browser at ~1280×800 in a clean window (no bookmarks bar, no other tabs). If live AI keys are configured, record after the first debrief has loaded so the "AI wrote tomorrow's pings live" line is visible; if not, the fallback wording is fine — the script says so out loud.

| Time | On screen (what to do) | Voiceover (what to say) |
|---|---|---|
| 0:00–0:07 | Title screen of COOKED. Cursor drifts over the wordmark. | "Every morning my phone decides who I am for the day." |
| 0:07–0:18 | Scroll slowly over the title copy: *A day-in-the-life game about studying in a college that gives you nothing.* | "I study computer engineering at a theory-only college with no placements. If I want a job, I have to teach myself — while Mom, Sir, group chats and the algorithm all fight for the same eight hours." |
| 0:18–0:26 | Click **START THE DAY**. The coping screen appears. Hover the three cards, then pick **Night-before plan**. | "COOKED turns that into a game. Before each day, you pick one coping move — phone in another room, a night-before plan, or a study partner. Each one helps, and each one costs you something." |
| 0:26–0:37 | Day 1 starts. Swipe away two Instagram / Discord pings with the mouse (drag, or arrow keys). Keep Mom's call with a tap. Let the combo counter tick up. | "Then the notifications start. Swipe the noise. Keep what matters. Sounds easy — until the pings stack up and the fuse runs out." |
| 0:37–0:50 | Show a **trap**: *College Admin (Official) — URGENT: your assignment has NOT been submitted!! bit.ly/…*. Pause a beat, swipe it away. Then a Discord-styled ping from **Mom** arrives and you tap to keep it. | "Some pings lie. That URGENT assignment alert is bait — the sender and the bit.ly link give it away. And this one looks like Discord, but it's Mom. The app is the costume. The sender is the clue. Swipe her and your sanity pays for it." |
| 0:50–1:02 | Finish Day 1. The debrief appears: stats, **Weak spot found** card, roast, **Why this ping?**. Hover the "tomorrow" strip showing AI live or fallback. | "After each day, the game reads your mistakes and finds your weak spot. I keep reels, so tomorrow the slots get biased toward reels — and then an AI writes tomorrow's notification text to hit that weak spot." |
| 1:02–1:13 | Press **Continue**. Brief flash of Day 2's HUD showing `AI: LIVE` / `AI: FALLBACK` and the HUD meters. Click **Continue** into later days (cut to Day 5–7 with more cards, hot meter, alarm colours). | "Here's the rule that keeps it fair: the code decides what every ping really is and what it's worth. The AI only writes the sender, the text and the insult — from the mistakes I actually made. If the model is slow or wrong, a handwritten roster takes over, and the game never waits. The AI mode is always on screen." |
| 1:13–1:22 | Day 7 storm: cards fly in fast. Let the oven hit 100% (or reach the win). Result screen scrolls to **Fully Cooked** / **Remote-Ready**, the autopsy, and the share card. | "By Exam Week the fuses are three seconds and everything is lying. Whether you finish Remote-Ready or Fully Cooked, you get an autopsy written from your run and a share card you can post." |
| 1:22–1:30 | Scroll to the bottom of the result: the canvas share card. Cut to the title screen or hold on the share card. End card text: **COOKED — swipe the noise. Keep what matters.** | "It runs in the browser, takes three minutes, and plays exactly the same with every AI key removed. Swipe the noise. Keep what matters. Link below — try to survive the week." |

**Recording notes**

- Speak at a normal pace; if you run over 90s, cut the second sentence at 1:13–1:22 and trim the 0:07–0:18 line to "I'm at a theory-only college with no placements, teaching myself while Mom, Sir and the algorithm fight for my attention."
- Let the game audio play under the voiceover (swipes, combos, the end stamp). Mute system notifications before recording.
- Upload to YouTube as **Public** (or Unlisted if you prefer), set the title `COOKED — 75-second demo (LARPATHON)`, and paste the link into Devpost + the table at the top of this file.

**Shot checklist (filmed in one take if possible)**

- [ ] Title screen (with the two example pings visible)
- [ ] Coping pick screen
- [ ] Day 1 swipe + keep + combo
- [ ] An URGENT bait ping being swiped
- [ ] A disguised Mom / Sir ping being kept
- [ ] Debrief with weak spot found + "Why this ping?"
- [ ] `AI: LIVE` or `AI: FALLBACK` visible in HUD and tomorrow strip
- [ ] Day 7 storm with hot meter
- [ ] Result title (Fully Cooked or Remote-Ready) + Day-7 Autopsy + share card

---

## Pre-submit checklist

- [ ] `.env` filled locally (if live mode wanted) and `npm run check:keys` shows `OK` for at least one provider
- [ ] `npm test` green (132 tests), `npm run sim` reviewed
- [ ] `npm run check:secrets` passes, `npm run build` succeeds
- [ ] `npm run check:live -- <deployed-url>` prints healthy page + notifications + autopsy
- [ ] `.env` NOT committed (`git ls-files | grep -c '^\.env$'` → 0)
- [ ] Public GitHub repo pushed with ≥15 commits, README visible on the repo page
- [ ] Vercel project deployed with the key env vars; live URL tested in a logged-out window
- [ ] Live URL HUD shows `AI: LIVE` on Day 2 (or intentionally shipping fallback-only, which is fine — say so in the video)
- [ ] Share card `PLAY:` URL matches the deployed URL (if different, edit `src/ui/shareCard.ts` and redeploy)
- [ ] 60–90s video uploaded public, link pasted in Devpost + this file
- [ ] Thumbnail 3:2 `<5MB` (`public/thumbnail.png`) uploaded to Devpost
- [ ] 4–6 screenshots uploaded (title, coping, round, debrief, result, share card)
- [ ] Devpost fields pasted: name, tagline, description, built with, links, "how it maps" table
- [ ] Logged-out check: open the live link in a private window, play a full day, confirm no login/console errors
- [ ] Submit before 6:00 PM IST
