# QA log — 22 December 2026

Everything below was executed against this repo on the hackathon day. Screenshots referenced here are in `public/screenshots/`.

## Automated checks

| Check | Command | Result |
|---|---|---|
| Typecheck + production build | `npm run build` | passes; bundle ~80 kB JS / 30 kB CSS (≈26 kB + 7 kB gzip), no dev hooks in `dist/` |
| Unit + integration tests | `npm test` | **132 passed** in 10 files |
| Playwright E2E (headless Chromium) | `npm run test:e2e` | **3 passed** (~1.5 min): full winning run (7 days → Remote-Ready / Well Done, debrief weak-spot card and AI status strip, share canvas 1080×1350 drawn, best score + streak persisted, restart → coping → title), loss run (Day-1 sloppy play → **WEAK SPOT FOUND** debrief, then keep-everything → Fully Cooked with `COOKED ON DAY n/7`, real autopsy numbers, no placeholders), mobile Pixel 7 (title → coping → Day 1 round, keyboard hint hidden, no horizontal overflow). Zero page errors / console errors in all three. |
| Balance simulation | `npm run sim` | perfect 100% Remote-Ready, focused 82% Remote-Ready, average 75% win (mostly Well Done, 4% Remote-Ready), distracted 3% win; days 12–25s; winning run ≈129s active |
| Secret scan | `npm run check:secrets` | passes, scans repo + `dist/` for key-shaped strings |
| Key check (no keys) | `npm run check:keys` | prints only `missing` per variable and `skipped` per provider; no values printed |

## Headless Chrome end-to-end (dev server, real UI, real timing, `?speed=2/3` fast-forward)

| Scenario | What was checked | Result |
|---|---|---|
| **Win path** (7 days, correct calls via keyboard) | title → 3 coping cards → all 7 rounds → 6 debriefs → result | `Remote-Ready`, 3785 pts, share card 1080×1350 drawn, `#share-btn` enabled, best score + streak stored (`cooked.v1.best`, `cooked.v1.streak`), restart returns to coping, back to title shows best line, 0 exceptions, 0 console errors |
| **Loss path** (keep everything) | weak spot detection, reveals, loss result | debrief after Day 1 shows **WEAK SPOT FOUND** + 4 "Why this ping?" rows with `why` lines; run ends Day 3 with `Fully Cooked`, "COOKED ON DAY 3/7", "Cooked on Day 3. 80% short of Remote-Ready.", loss-pool autopsy, 0 exceptions |
| **Live AI UI path** (`window.fetch` stubbed to return valid `source: "live", provider: "Groq"` responses) | every "live" affordance | debrief strip: *"AI wrote tomorrow's pings live via Groq. …"* (`data-source="live"`); Day 2 HUD badge: `AI: live`; result: *"written live by Groq · AI mode: live"* with the live autopsy text; `/api/autopsy` request carried `max_combo: 15`; 0 exceptions |
| **Mobile** 390×844 @2x | title, round, result | no horizontal overflow (`scrollWidth === 390`), layout intact |
| **Desktop** 1280×860 | title, coping, round, debrief, result | no horizontal overflow (`scrollWidth === 1280`), layout intact |
| **Mute + daily toggles** | click + persistence | `localStorage["cooked.v1.settings"]` = `{"muted":true,"daily":false}` after toggling both; `aria-checked` flips |

## Production build smoke (`vite preview`, no `/api` functions)

- Title renders (`COOKED.`), Daily toggle present, **no** `window.__cookedState` QA hook in the bundle.
- Start → coping (3 cards) → Day 1 round with `AI: fallback`; keyboard `←`/`Enter` resolves cards and updates HUD score/cooked.
- 0 runtime exceptions, 0 console errors. `/api` 404s in preview are caught by the client and fall back to the local roster/autopsy by design.

## Local `/api` middleware (same handlers as the Vercel functions)

| Request | Response |
|---|---|
| `POST /api/notifications` with a valid 15-slot Day 3 payload, no keys | `200` in ~1ms, `source: "fallback"`, `provider: null`, 15/15 slot ids filled, weak-spot line + roast present |
| `POST /api/autopsy` with a valid payload, no keys | `200`, `source: "fallback"`, filled template |
| `POST /api/notifications` with `{"day":0}` | `400 {"error":"bad_request:day"}` |
| `GET /api/notifications` | `405 {"error":"method_not_allowed"}` |

## Provider chain (unit-tested with mocked fetch, `tests/api.test.ts`)

- Required provider order; providers without keys (or with a missing/invalid OmniRoute base URL) are skipped; `*_MODEL` overrides respected.
- Groq request shape (`max_completion_tokens: 1800`, `reasoning_effort: "low"`, key only in `Authorization` header, never in the body or response).
- Transient 500 → retried once → next provider (Gemini); 401 → no retry, straight to Gemini; Gemini uses `x-goog-api-key` and `responseMimeType: "application/json"`.
- Invalid JSON → retried once; invalid JSON on retry recovers; schema violations (extra keys, wrong ids, long text, missing id, unsafe words, empty roast) → retried then fallback.
- Timeout aborts the fetch and counts as transient; total budget exhaustion stops the chain; error strings never contain keys.
- Autopsy: fallback template, live text, invalid/short text retried then fallback, `max_combo` preserved in win fallback templates, malformed request → 400.

## Not verified in this environment (needs account access / keys)

- Real provider calls with live keys (`npm run check:keys` once `.env` is filled) — no keys were present in this session.
- Public GitHub push, Vercel deployment, custom domain / final URL, `npm run check:live` against production.
- Recorded 60–90s video (script and shot list are in `SUBMISSION.md`).
- Human playtest of difficulty; balance is tuned on the scripted bots in `tests/balance.test.ts`.
