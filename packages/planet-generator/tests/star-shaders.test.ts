import { describe, expect, it } from 'vitest';
import {
  deriveStarPalette,
  type Rgb,
  STAR_BLOBS_FRAGMENT_SHADER,
  STAR_CORE_FRAGMENT_SHADER,
  STAR_FLARES_FRAGMENT_SHADER,
  starLayerTime,
} from '../src/index.js';

const SEEDS = Array.from({ length: 24 }, (_, index) => `0x${index.toString(16).padStart(2, '0').repeat(32)}` as const);

function hue([r, g, b]: Rgb) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
}

describe('star palette', () => {
  it('is deterministic per seed and differs between seeds', () => {
    const a = deriveStarPalette(SEEDS[1], 'yellow', 'Common');
    expect(deriveStarPalette(SEEDS[1], 'yellow', 'Common')).toEqual(a);
    expect(deriveStarPalette(SEEDS[2], 'yellow', 'Common')).not.toEqual(a);
    for (const color of [a.blob, ...a.core, ...a.flares]) {
      for (const channel of color) expect(channel).toBeGreaterThanOrEqual(0);
      for (const channel of color) expect(channel).toBeLessThanOrEqual(1);
    }
    expect(a.shaderSeed).toBeGreaterThanOrEqual(1);
    expect(a.shaderSeed).toBeLessThan(10);
  });

  it('biases hue by class: red dwarfs warm, blue giants blue, white stars pale', () => {
    for (const seed of SEEDS) {
      const red = deriveStarPalette(seed, 'red-dwarf', 'Common').core[2];
      const blue = deriveStarPalette(seed, 'blue-giant', 'Common').core[2];
      const yellow = deriveStarPalette(seed, 'yellow', 'Common').core[2];
      expect(hue(red) <= 28 || hue(red) >= 359).toBe(true);
      expect(hue(blue)).toBeGreaterThanOrEqual(195);
      expect(hue(blue)).toBeLessThanOrEqual(229);
      expect(hue(yellow)).toBeGreaterThanOrEqual(36);
      expect(hue(yellow)).toBeLessThanOrEqual(56);
      const white = deriveStarPalette(seed, 'white', 'Common').core[1];
      expect(Math.max(...white) - Math.min(...white)).toBeLessThan(0.35);
    }
  });

  it('gives Legendary stars an extra, brighter flare layer', () => {
    const common = deriveStarPalette(SEEDS[3], 'white', 'Common');
    const legendary = deriveStarPalette(SEEDS[3], 'white', 'Legendary');
    expect(common.flareLayers).toBe(1);
    expect(legendary.flareLayers).toBe(2);
    expect(legendary.core).toEqual(common.core);
    const sum = (color: Rgb) => color[0] + color[1] + color[2];
    expect(sum(legendary.flares[0])).toBeGreaterThan(sum(common.flares[0]));
  });
});

describe('star shaders', () => {
  it('are WebGL1-safe: constant loop bounds, no Godot-only built-ins', () => {
    for (const source of [STAR_CORE_FRAGMENT_SHADER, STAR_BLOBS_FRAGMENT_SHADER, STAR_FLARES_FRAGMENT_SHADER]) {
      expect(source).toContain('gl_FragColor');
      expect(source).not.toMatch(/\bCOLOR\s*=|\bround\(|i < OCTAVES/);
      for (const [, bound] of source.matchAll(/for \(int \w+ = -?\d+; \w+ <=? ([^;]+);/g)) {
        expect(bound).toMatch(/^-?\d+$/);
      }
    }
  });

  it('ports the Godot time multipliers', () => {
    // Star: round(4.463)*2/0.05*0.005 = 0.8 per second.
    expect(starLayerTime('core', 10)).toBeCloseTo(8);
    expect(starLayerTime('blobs', 1)).toBeCloseTo(2);
    expect(starLayerTime('flares', 1)).toBeCloseTo(1.2);
  });
});
