import { describe, expect, it } from 'vitest';
import { createRng, hashString, mulberry32, randomSeed } from '../src/game/rng';

describe('rng', () => {
  it('mulberry32 is deterministic for the same seed', () => {
    const a = mulberry32(123);
    const b = mulberry32(123);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });

  it('mulberry32 output stays in [0, 1)', () => {
    const r = mulberry32(99);
    for (let i = 0; i < 500; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('hashString is stable and differs for different strings', () => {
    expect(hashString('cooked-daily-2026-12-22')).toBe(hashString('cooked-daily-2026-12-22'));
    expect(hashString('a')).not.toBe(hashString('b'));
    expect(hashString('')).toBeGreaterThanOrEqual(0);
  });

  it('int(a,b) is inclusive and within bounds', () => {
    const rng = createRng(42);
    for (let i = 0; i < 200; i++) {
      const v = rng.int(3, 7);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
    }
  });

  it('pick returns an item from the list and shuffle keeps the same multiset', () => {
    const rng = createRng(5);
    const list = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(list).toContain(rng.pick(list));
    const shuffled = rng.shuffle(list);
    expect(shuffled).toHaveLength(list.length);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(list);
    expect(list).toEqual([1, 2, 3, 4, 5, 6, 7, 8]); // does not mutate input
  });

  it('chance is deterministic and hits both ends', () => {
    const rng = createRng(11);
    let hits = 0;
    for (let i = 0; i < 400; i++) if (rng.chance(0.5)) hits += 1;
    expect(hits).toBeGreaterThan(120);
    expect(hits).toBeLessThan(280);
    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(1)).toBe(true);
  });

  it('randomSeed returns a uint32', () => {
    const s = randomSeed();
    expect(Number.isInteger(s)).toBe(true);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThan(2 ** 32);
  });
});
