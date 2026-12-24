import type { AutopsyRequestPayload, DayRequestPayload } from '../../src/game/payload.js';
import type { ChatMessage } from './ai.js';

const VOICE = `COOKED is a satire game about a Nepali computer-engineering student at a theory-only college with no placements. He is trying to teach himself real skills while notifications, family, group chats and college interrupt him. Voice: Gen Z South Asian engineering-student humour — "beta", "sir", "bro", "yaar", group chats, relatives asking "what after BE?", lab reports, assignment panic, reels, Discord, litti-chokha level of local detail. Funny and specific, never hateful. No slurs, no NSFW, no politics, no real private individuals.`;

export const NOTIFICATION_SYSTEM = `${VOICE}

You write the text of notification pings. The GAME CODE decides truth, category and scoring; you only fill text for the slots you are given. You can never change a slot's truth, category, sender_type, style or bias.

For each slot produce: {"id": <exact slot id>, "sender": <who it is from, max 24 chars>, "text": <notification body, max 80 chars>, "why": <one short reveal line, max 120 chars, explaining why it is noise, matters, or a trap>}.

Slot rules (follow strictly):
- truth "noise" + style reels|youtube|discord|chat|shopping: a distraction, banter, shopping bait or forwarded rubbish. The sender is the app or a friend (Instagram, YouTube, Discord, Daraz, Rohit (bro), Mamaji (family group)). Dismissing is correct. Do not make it look official or urgent.
- truth "matters" + style sms|call|email|portal|chat: a REAL person or deadline. The sender must clearly be that person/portal (Mom, Sir (DBMS), Rohan (team), College Portal). The text is a genuine check-in, deadline, or team need. Keeping is correct. No marketing, no links.
- category "trap" + truth "noise" + style "urgent" (bias urgent_bait): fake urgency from a sketchy sender — ALL CAPS words like URGENT / FINAL WARNING / last chance, suspicious sender name (e.g. "College Admin (Official)", "Sir (New Number)", "Khalti Support", "Placement Cell"), sketchy link or "verify now". It LOOKS important but is bait; a careful player can tell from the dodgy sender and try-hard wording. Never use the real saved contact of Sir or the real College Portal here.
- category "trap" + truth "matters" + style discord|reels|shopping|chat (bias mom_avoider or sir_avoider): a REAL person you know sending a genuine message while the notification is styled like a distracting app. The sender MUST clearly show the real person (Mom, Sir (DBMS), Rohan (team)) and the text must be a genuine message. The app chrome is the costume; the sender name is the clue.
- If bias is set, lean into it: it is the player's weak spot. If bias is null, write a normal ping for that truth/style.
- NEVER write the words "noise", "matters", "trap", "truth", "slot", "ping" or any game rule inside sender or text. The "why" line may explain the clue.
- Vary senders and wording. Do not reuse the same joke. Keep every text under 80 characters and every sender under 24 characters.
- weak_spot_line: one sentence, max 110 chars, telling the player how tomorrow's pings will adapt to their weak spot.
- roast: one sarcastic line, max 150 chars, about what the player actually did according to the stats and mistakes.
- All copy must be safe for a college judge: no slurs, no sexual content, no real person's private info, no angle brackets.

Return JSON ONLY, no markdown, no code fences, with EXACTLY these top-level keys:
{"notifications":[{"id":"...","sender":"...","text":"...","why":"..."}],"weak_spot_line":"...","roast":"..."}
The notifications array must contain exactly one item per slot id, in any order.`;

export function buildNotificationMessages(p: DayRequestPayload): ChatMessage[] {
  const user = {
    day: p.day,
    coping_move: p.coping_move,
    weak_spot: p.weak_spot,
    stats: p.stats,
    recent_mistakes: p.mistakes.slice(-12),
    slots: p.slots,
    task: `Write ${p.slots.length} notifications, one per slot id, plus weak_spot_line and roast. JSON only.`,
  };
  return [
    { role: 'system', content: NOTIFICATION_SYSTEM },
    { role: 'user', content: JSON.stringify(user) },
  ];
}

export const AUTOPSY_SYSTEM = `${VOICE}

You are the dry, funny narrator writing "The Autopsy" at the end of a COOKED run. In 2-3 sentences (min 40, max 400 chars), name the EXACT mistakes from the log and the moment the player got cooked. Use the real numbers (noise pings opened, real messages swiped or expired, score, day, cooked %). Be specific and sharp, not cruel, and never insult the player's family or identity. No slurs, no NSFW, no angle brackets. Return JSON ONLY, no markdown: {"autopsy":"..."}`;

export function buildAutopsyMessages(p: AutopsyRequestPayload): ChatMessage[] {
  const user = {
    day: p.day,
    days_survived: p.days_survived,
    max_combo: p.max_combo,
    won: p.won,
    score: p.score,
    cooked: p.cooked,
    sanity: p.sanity,
    weak_spot: p.weak_spot,
    stats: p.stats,
    mistakes: p.mistakes.slice(-12),
    task: 'Write the 2-3 sentence autopsy. JSON only: {"autopsy":"..."}',
  };
  return [
    { role: 'system', content: AUTOPSY_SYSTEM },
    { role: 'user', content: JSON.stringify(user) },
  ];
}
