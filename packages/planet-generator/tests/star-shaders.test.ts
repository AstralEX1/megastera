import { describe, expect, it } from 'vitest';
import {
  deriveStarPalette,
  RARITY_FX,
  type Rgb,
  STAR_BLOBS_FRAGMENT_SHADER,
  STAR_CORE_FRAGMENT_SHADER,
  STAR_FLARES_FRAGMENT_SHADER,
  STAR_RAMPS,
  STAR_VARIETY,
  type StarPalette,
  type StarShaderRarity,
  starLayerTime,
  starScale,
} from '../src/index.js';

const SEEDS = Array.from(
  { length: 24 },
  (_, index) => `0x${index.toString(16).padStart(2, '0').repeat(32)}` as const,
);

const MANY = Array.from(
  { length: 60 },
  (_, index) =>
    `0x${((index * 2654435761 + 1) >>> 0).toString(16).padStart(8, '0').repeat(8)}` as const,
);
const CLASSES = ['red-dwarf', 'yellow', 'white', 'blue-giant'] as const;
const RARITIES = ['Common', 'Uncommon', 'Epic', 'Legendary'] as const;

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function oklab([r, g, b]: Rgb) {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ] as const;
}
const chroma = (c: Rgb) => Math.hypot(oklab(c)[1], oklab(c)[2]);
/** Rough on-screen average: rendered area share of each core ramp step. */
const avg = (p: StarPalette): Rgb => {
  const weights = [0.15, 0.35, 0.3, 0.2];
  const channel = (k: 0 | 1 | 2) =>
    p.core.reduce((sum, colour, i) => sum + colour[k] * (weights[i] as number), 0);
  return [channel(0), channel(1), channel(2)];
};

function lab([r, g, b]: Rgb) {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))] as const;
}

/** CIEDE2000 colour difference (Sharma, Wu, Dalal 2005). */
function deltaE2000(c1: Rgb, c2: Rgb) {
  const [L1, a1, b1] = lab(c1);
  const [L2, a2, b2] = lab(c2);
  const rad = Math.PI / 180;
  const Cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const ap1 = a1 * (1 + G);
  const ap2 = a2 * (1 + G);
  const Cp1 = Math.hypot(ap1, b1);
  const Cp2 = Math.hypot(ap2, b2);
  const hp = (a: number, b: number) =>
    a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360;
  const h1 = hp(ap1, b1);
  const h2 = hp(ap2, b2);
  let dh = 0;
  if (Cp1 * Cp2 !== 0)
    dh = h2 - h1 > 180 ? h2 - h1 - 360 : h2 - h1 < -180 ? h2 - h1 + 360 : h2 - h1;
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dh / 2) * rad);
  const Lb = (L1 + L2) / 2;
  const Cpb = (Cp1 + Cp2) / 2;
  const hb =
    Cp1 * Cp2 === 0 ? h1 + h2 : Math.abs(h1 - h2) > 180 ? (h1 + h2 + 360) / 2 : (h1 + h2) / 2;
  const T =
    1 -
    0.17 * Math.cos((hb - 30) * rad) +
    0.24 * Math.cos(2 * hb * rad) +
    0.32 * Math.cos((3 * hb + 6) * rad) -
    0.2 * Math.cos((4 * hb - 63) * rad);
  const RC = 2 * Math.sqrt(Cpb ** 7 / (Cpb ** 7 + 25 ** 7));
  const SL = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2);
  const SC = 1 + 0.045 * Cpb;
  const SH = 1 + 0.015 * Cpb * T;
  const RT = -Math.sin(2 * 30 * Math.exp(-(((hb - 275) / 25) ** 2)) * rad) * RC;
  const dL = (L2 - L1) / SL;
  const dC = (Cp2 - Cp1) / SC;
  return Math.sqrt(dL ** 2 + dC ** 2 + (dH / SH) ** 2 + RT * dC * (dH / SH));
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

  it('keeps classes apart: no confusable core, corona or average colours (CIEDE2000)', () => {
    const colours = (p: StarPalette) => [p.core[1], p.core[2], p.blob, avg(p)];
    const byClass = CLASSES.map((c) =>
      MANY.map((seed) => colours(deriveStarPalette(seed, c, 'Common'))),
    );
    for (let a = 0; a < CLASSES.length; a += 1) {
      for (let b = a + 1; b < CLASSES.length; b += 1) {
        let min = Number.POSITIVE_INFINITY;
        for (const x of byClass[a] ?? []) {
          for (const y of byClass[b] ?? []) {
            x.forEach((colour, k) => {
              min = Math.min(min, deltaE2000(colour, y[k] as Rgb));
            });
          }
        }
        const floor = CLASSES[a] === 'red-dwarf' && CLASSES[b] === 'yellow' ? 15 : 12;
        expect(min, `${CLASSES[a]} vs ${CLASSES[b]}`).toBeGreaterThanOrEqual(floor);
      }
    }
  });

  it('tints the corona by class and keeps white stars bright, not grey', () => {
    for (const seed of SEEDS) {
      for (const c of ['red-dwarf', 'yellow', 'blue-giant'] as const) {
        expect(chroma(deriveStarPalette(seed, c, 'Common').blob)).toBeGreaterThan(0.06);
      }
      for (const colour of deriveStarPalette(seed, 'white', 'Common').core.slice(0, 3)) {
        expect(oklab(colour)[0]).toBeGreaterThan(0.65);
      }
    }
  });

  it('varies same-class stars: distinct rotation, shader seed and ramp', () => {
    for (const c of CLASSES) {
      const ps = MANY.map((seed) => deriveStarPalette(seed, c, 'Common'));
      expect(new Set(ps.map((p) => p.rotation)).size).toBe(ps.length);
      expect(new Set(ps.map((p) => p.shaderSeed)).size).toBeGreaterThan(ps.length * 0.8);
      const dists = ps
        .slice(1)
        .map(
          (p, i) =>
            p.core.reduce(
              (sum, col, k) => sum + deltaE2000(col, (ps[i] as StarPalette).core[k] as Rgb),
              0,
            ) / 4,
        )
        .sort((x, y) => x - y);
      expect(dists[Math.floor(dists.length / 2)], c).toBeGreaterThan(3);
    }
  });

  it('makes every rarity step visible and Legendary the strongest', () => {
    const ps = RARITIES.map((r) => deriveStarPalette(SEEDS[3], 'white', r));
    for (let i = 1; i < ps.length; i += 1) {
      const prev = ps[i - 1] as StarPalette;
      const next = ps[i] as StarPalette;
      expect(next.core).toEqual(prev.core);
      expect(next.stormWidth).toBeLessThan(prev.stormWidth);
      expect(next.coronaSize).toBeGreaterThan(prev.coronaSize);
      expect(RARITY_FX[RARITIES[i] as StarShaderRarity].glow).toBeGreaterThanOrEqual(
        RARITY_FX[RARITIES[i - 1] as StarShaderRarity].glow,
      );
    }
    expect(ps.map((p) => p.flareLayers)).toEqual([1, 1, 1, 2]);
    const sum = (color: Rgb) => color[0] + color[1] + color[2];
    expect(sum((ps[3] as StarPalette).flares[0])).toBeGreaterThan(
      sum((ps[0] as StarPalette).flares[0]),
    );
  });

  it('uses ready ramps of its own class and spreads size and pattern by seed', () => {
    for (const c of CLASSES) {
      const ps = MANY.map((seed) => deriveStarPalette(seed, c, 'Common'));
      const names = STAR_RAMPS[c].map((r) => r.name);
      for (const p of ps) {
        expect(names).toContain(p.ramp);
        expect(p.sizeJitter).toBeGreaterThanOrEqual(0.88);
        expect(p.sizeJitter).toBeLessThan(1.12);
        expect(p.speed).toBeGreaterThanOrEqual(0.6);
        expect(p.speed).toBeLessThan(1.6);
        expect(STAR_VARIETY.coreCells).toContain(p.coreCells);
        expect(STAR_VARIETY.coronaAmount).toContain(p.coronaAmount);
        expect(STAR_VARIETY.flareAmount).toContain(p.flareAmount);
        expect(STAR_VARIETY.flareSize).toContain(p.flareSize);
      }
      // 60 seeds hit most ramps and every grain size.
      expect(new Set(ps.map((p) => p.ramp)).size).toBeGreaterThanOrEqual(5);
      expect(new Set(ps.map((p) => p.coreCells)).size).toBe(STAR_VARIETY.coreCells.length);
    }
  });

  it('scales stars by mass, monotone from red dwarf to blue giant', () => {
    expect(starScale(5)).toBeCloseTo(0.7);
    expect(starScale(42)).toBeCloseTo(1.2);
    expect(starScale(1)).toBeCloseTo(0.7);
    for (let m = 5; m < 42; m += 1) expect(starScale(m + 1)).toBeGreaterThan(starScale(m));
  });
});

describe('star shaders', () => {
  it('seeds the core cell pattern', () => {
    expect(STAR_CORE_FRAGMENT_SHADER).toMatch(/Hash2\([^;]*seed/);
    expect(STAR_CORE_FRAGMENT_SHADER).toContain('core_cells * 2.0');
  });

  it('are WebGL1-safe: constant loop bounds, no Godot-only built-ins', () => {
    for (const source of [
      STAR_CORE_FRAGMENT_SHADER,
      STAR_BLOBS_FRAGMENT_SHADER,
      STAR_FLARES_FRAGMENT_SHADER,
    ]) {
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
