import { describe, expect, it } from 'vitest';
import { GALAXY_SLOT_COUNT, galaxySlotPosition, isGalaxySlotIndex } from './galaxyMap';

const all = Array.from({ length: GALAXY_SLOT_COUNT }, (_, i) => galaxySlotPosition(i));
const dist = (p: { x: number; y: number }) => Math.hypot(p.x - 0.5, p.y - 0.5);

describe('galaxyMap', () => {
  it('has 256 slots', () => expect(GALAXY_SLOT_COUNT).toBe(256));

  it('keeps every slot inside the unit square', () => {
    for (const p of all) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(1);
    }
  });

  it('puts slot 0 nearer the center than slot 255', () => {
    expect(dist(all[0])).toBeLessThan(dist(all[255]));
  });

  it('gives all slots distinct positions', () => {
    expect(new Set(all.map((p) => `${p.x},${p.y}`)).size).toBe(GALAXY_SLOT_COUNT);
  });

  it('is deterministic', () => {
    expect(galaxySlotPosition(17)).toEqual(galaxySlotPosition(17));
  });

  it('throws RangeError outside the range', () => {
    for (const i of [-1, 256, 1.5]) expect(() => galaxySlotPosition(i)).toThrow(RangeError);
  });

  it('validates slot indexes', () => {
    for (const v of [0, 255]) expect(isGalaxySlotIndex(v)).toBe(true);
    for (const v of [-1, 256, 1.5, '3', NaN]) expect(isGalaxySlotIndex(v)).toBe(false);
  });
});
