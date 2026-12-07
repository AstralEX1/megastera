export const GALAXY_SLOT_COUNT = 256;

const GOLDEN_ANGLE = 2.399963229728653;

export function isGalaxySlotIndex(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < GALAXY_SLOT_COUNT;
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** Vogel spiral position of a slot in the unit square. */
export function galaxySlotPosition(index: number): { x: number; y: number } {
  if (!isGalaxySlotIndex(index)) throw new RangeError(`Galaxy slot index out of range: ${index}`);
  const r = Math.sqrt((index + 0.5) / GALAXY_SLOT_COUNT);
  const theta = index * GOLDEN_ANGLE;
  return {
    x: round4(0.5 + 0.5 * r * Math.cos(theta)),
    y: round4(0.5 + 0.5 * r * Math.sin(theta)),
  };
}
