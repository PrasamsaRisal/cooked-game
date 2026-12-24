import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import senders from '../src/content/senders.json';
import bubbles from '../src/content/bubbles.json';
import boss from '../src/content/boss.json';
import themes from '../src/content/themes.json';
import {
  PLAYER_SPRITES,
  SENDER_SPRITES,
  SENDER_TYPE_TO_ID,
  validateSpriteMaps,
  type PlayerMood,
} from '../src/ui/sprites';
import { DEFAULT_THEME, isThemeId, nextTheme, themeLabel, type ThemeId } from '../src/ui/theme';

interface Sender {
  id: string;
  name: string;
  trait: string;
  color: string;
  sprite: string;
}

const senderList = senders as Sender[];
const css = fs.readFileSync(path.resolve(__dirname, '../src/styles.css'), 'utf8');

describe('pixel sprites (drawn in code from string-grid maps)', () => {
  it('every sprite map is rectangular and only uses palette characters', () => {
    expect(validateSpriteMaps()).toEqual([]);
  });

  it('has a two-frame 16×16 sprite for every sender, including the boss', () => {
    for (const s of senderList) {
      const frames = SENDER_SPRITES[s.sprite];
      expect(frames, `sprite for sender ${s.id}`).toBeTruthy();
      expect(frames.length).toBe(2);
      for (const f of frames) {
        expect(f.length).toBe(16);
        for (const row of f) expect(row.length).toBe(16);
      }
    }
    expect(SENDER_SPRITES.boss.length).toBe(2);
    expect(SENDER_SPRITES.boss[0].length).toBe(16);
  });

  it('maps every sender_type the engine uses to a sprite key', () => {
    // SENDER_TYPE_TO_ID maps sender_type -> sender id in senders.json
    // SENDER_TYPE_TO_SPRITE maps sender_type -> sprite key in SENDER_SPRITES
    const typeToSprite = {
      mom: 'mom', sir: 'sir', friend: 'bro', discord: 'gremlin',
      reels: 'goblin', youtube: 'rabbit', teammate: 'teammate',
      college: 'auntie', shopping: 'spambot', spam: 'spambot',
    };
    for (const [type, spriteKey] of Object.entries(typeToSprite)) {
      expect(SENDER_TYPE_TO_ID[type], `SENDER_TYPE_TO_ID[${type}]`).toBeTruthy();
      expect(SENDER_SPRITES[spriteKey], `SENDER_SPRITES[${spriteKey}]`).toBeTruthy();
    }
    expect(SENDER_TYPE_TO_ID.sms).toBe('mom');
    expect(SENDER_TYPE_TO_ID.call).toBe('mom');
  });

  it('has all six student moods as animated 24×24 frames', () => {
    const moods: PlayerMood[] = ['focus', 'happy', 'startled', 'sweat', 'cooked', 'win'];
    for (const m of moods) {
      const frames = PLAYER_SPRITES[m];
      expect(frames, `mood ${m}`).toBeTruthy();
      expect(frames.length).toBeGreaterThanOrEqual(2);
      for (const f of frames) {
        expect(f.length).toBe(24);
        for (const row of f) expect(row.length).toBe(24);
      }
    }
  });
});

describe('sender / bubble / boss content', () => {
  it('nine senders with unique ids, names, traits, colours and sprites', () => {
    expect(senderList.length).toBe(9);
    expect(SENDER_SPRITES.boss).toBeTruthy();  // boss sprite exists
    expect(new Set(senderList.map((s) => s.id)).size).toBe(9);
    expect(new Set(senderList.map((s) => s.name)).size).toBe(9);
    for (const s of senderList) {
      expect(s.name.length).toBeGreaterThan(1);
      expect(s.trait.length).toBeGreaterThan(2);
      expect(s.trait.length).toBeLessThanOrEqual(24);
      expect(s.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    const mom = senderList.find((s) => s.id === 'mom')!;
    expect(mom.trait).toBe('always matters');
  });

  it('speech bubbles are short (<20 chars by design, every mood has lines)', () => {
    const kinds = ['idle', 'happy', 'startle', 'sweat', 'cooked', 'win', 'practice'] as const;
    for (const k of kinds) {
      const lines = (bubbles as Record<string, string[]>)[k];
      expect(lines.length, k).toBeGreaterThanOrEqual(3);
      for (const line of lines) {
        expect(line.length, `"${line}"`).toBeLessThanOrEqual(20);
        expect(line.length).toBeGreaterThan(1);
      }
    }
  });

  it('the Day-7 boss has a name, a title and taunts', () => {
    const b = boss as { name: string; title: string; taunts: string[] };
    expect(b.name).toBe('SIR');  // boss.json uses uppercase
    expect(b.title.length).toBeGreaterThan(3);
    expect(b.taunts.length).toBeGreaterThanOrEqual(3);
    for (const t of b.taunts) {
      expect(t.length).toBeGreaterThan(4);
      expect(t.length).toBeLessThanOrEqual(50);
    }
  });
});

describe('themes', () => {
  const ids = ['candy', 'berry', 'ocean', 'paper'] as const;

  it('registers the four required themes with swatches, with paper as the default', () => {
    expect(themes.map((t) => t.id)).toEqual([...ids]);
    expect(new Set(themes.map((t) => t.id)).size).toBe(4);
    for (const t of themes) {
      expect(t.label.length).toBeGreaterThan(3);
      expect(t.short.length).toBeLessThanOrEqual(6);
      expect(t.swatch.length).toBe(3);
      for (const c of t.swatch) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(DEFAULT_THEME).toBe('paper');
    expect(themeLabel('paper')).toBe('Paper Notebook');
    expect(themeLabel('candy')).toBe('Cotton Candy');
    expect(themeLabel('berry')).toBe('Berry Velvet');
    expect(themeLabel('ocean')).toBe('Ocean Pop');
  });

  it('validates ids and cycles through every theme', () => {
    expect(isThemeId('candy')).toBe(true);
    expect(isThemeId('berry')).toBe(true);
    expect(isThemeId('ocean')).toBe(true);
    expect(isThemeId('paper')).toBe(true);
    expect(isThemeId('neon')).toBe(false);
    expect(isThemeId('cooked')).toBe(false);
    expect(isThemeId(null)).toBe(false);
    let cur: ThemeId = DEFAULT_THEME;
    const seen: ThemeId[] = [cur];
    for (let i = 0; i < 3; i++) {
      cur = nextTheme(cur);
      seen.push(cur);
    }
    expect(new Set(seen)).toEqual(new Set(ids));
    expect(nextTheme(cur)).toBe(DEFAULT_THEME);
  });

  it('CSS defines variables for each theme, pixel rendering, CRT overlay and reduced motion', () => {
    for (const id of ids) {
      expect(css, `theme block for ${id}`).toContain(`html[data-theme='${id}']`);
    }
    expect(css).toContain('image-rendering: pixelated');
    expect(css).toContain('#crt-overlay');
    expect(css).toContain("html[data-crt='on'] #crt-overlay");
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('border-radius: 0 !important');
  });
});
