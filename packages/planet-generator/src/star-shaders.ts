/**
 * Pixel-art Star shaders ported from PixelPlanets by Deep-Fold (MIT, see THIRD_PARTY_NOTICES.md):
 * Planets/Star/Star.gdshader (core), StarBlobs.gdshader (corona, drawn 2x behind) and
 * StarFlares.gdshader (flares, drawn 2x in front). Godot canvas_item -> GLSL ES 1.0 (WebGL1):
 * constant loop bounds with early breaks, if-chains instead of dynamic uniform indexing,
 * floor(x + 0.5) for round(), and a uScale uniform so all three layers share one quad.
 */
import { namedVisualRandom } from './random.js';
import type { Hex } from './visual-types.js';

export type StarShaderClass = 'red-dwarf' | 'yellow' | 'white' | 'blue-giant';
export type StarShaderRarity = 'Common' | 'Uncommon' | 'Epic' | 'Legendary';
export type Rgb = readonly [number, number, number];

export type StarPalette = {
  /** Corona blob colour (StarBlobs colors[0]). */
  blob: Rgb;
  /** Core ramp, bright to dark (Star colors[0..3]). */
  core: readonly [Rgb, Rgb, Rgb, Rgb];
  /** Flare ramp (StarFlares colors[0..1]). */
  flares: readonly [Rgb, Rgb];
  /** Shader seed in [1, 10), like Star.gd set_seed(). */
  shaderSeed: number;
  /** Legendary stars get a second, offset flare layer. */
  flareLayers: 1 | 2;
  /** StarFlares storm_width; lower = more flare. */
  stormWidth: number;
  /** StarBlobs circle_size multiplier; grows with rarity. */
  coronaSize: number;
  /** Per-seed layer rotation, radians. */
  rotation: number;
  /** Name of the STAR_RAMPS entry the core uses. */
  ramp: string;
  /** Multiplies starScale(mass): same-mass stars differ by up to +-12%. */
  sizeJitter: number;
  /** Core granulation: cell count of the coarse layer (the fine layer is 2x). */
  coreCells: number;
  /** StarBlobs circle_amount. */
  coronaAmount: number;
  /** StarFlares circle_amount and size. */
  flareAmount: number;
  flareSize: number;
  /** Animation clock multiplier. */
  speed: number;
};

/** Star.tscn defaults. `timeScale` is Planet.gd get_multiplier() * Star.gd update_time() factor. */
export const STAR_LAYER_PARAMS = {
  blobs: {
    pixels: 200,
    timeSpeed: 0.05,
    size: 4.93,
    octaves: 4,
    circleAmount: 2,
    circleSize: 1,
    timeScale: 0.01,
  },
  core: { pixels: 100, timeSpeed: 0.05, size: 4.463, octaves: 4, tiles: 1, timeScale: 0.005 },
  flares: {
    pixels: 200,
    timeSpeed: 0.05,
    size: 1.6,
    octaves: 4,
    scale: 1,
    circleAmount: 2,
    circleScale: 1,
    stormDitherWidth: 0,
    timeScale: 0.015,
  },
} as const;

/** Planet.gd: time uniform = t * round(size) * 2 / time_speed * layer factor. */
export function starLayerTime(layer: keyof typeof STAR_LAYER_PARAMS, seconds: number): number {
  const params = STAR_LAYER_PARAMS[layer];
  return ((seconds * Math.round(params.size) * 2) / params.timeSpeed) * params.timeScale;
}

export const STAR_VERTEX_SHADER = /* glsl */ `
attribute vec2 uv;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const COMMON = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform float uScale;
uniform float pixels;
uniform float time_speed;
uniform float time;
uniform float rotation;
uniform float seed;
uniform float size;

float rand(vec2 co) {
  co = mod(co, vec2(1.0, 1.0) * floor(size + 0.5));
  return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 15.5453 * seed);
}

vec2 rotate(vec2 vec, float angle) {
  vec -= vec2(0.5);
  vec *= mat2(vec2(cos(angle), -sin(angle)), vec2(sin(angle), cos(angle)));
  vec += vec2(0.5);
  return vec;
}

vec2 spherify(vec2 uv) {
  vec2 centered = uv * 2.0 - 1.0;
  float z = sqrt(1.0 - dot(centered.xy, centered.xy));
  vec2 sphere = centered / (z + 1.0);
  return sphere * 0.5 + 0.5;
}

bool dither(vec2 uv1, vec2 uv2) {
  return mod(uv1.x + uv2.y, 2.0 / pixels) <= 1.0 / pixels;
}

// Godot UV has y pointing down; the layer quad is scaled around its centre.
vec2 layerUv() {
  return (vec2(vUv.x, 1.0 - vUv.y) - 0.5) * uScale + 0.5;
}
`;

const NOISE = /* glsl */ `
uniform int OCTAVES;

float noise(vec2 coord) {
  vec2 i = floor(coord);
  vec2 f = fract(coord);
  float a = rand(i);
  float b = rand(i + vec2(1.0, 0.0));
  float c = rand(i + vec2(0.0, 1.0));
  float d = rand(i + vec2(1.0, 1.0));
  vec2 cubic = f * f * (3.0 - 2.0 * f);
  return mix(a, b, cubic.x) + (c - a) * cubic.y * (1.0 - cubic.x) + (d - b) * cubic.x * cubic.y;
}

float fbm(vec2 coord) {
  float value = 0.0;
  float scl = 0.5;
  for (int i = 0; i < 12; i++) {
    if (i >= OCTAVES) break;
    value += noise(coord) * scl;
    coord *= 2.0;
    scl *= 0.5;
  }
  return value;
}
`;

const CIRCLE = (scaleUniform: string) => /* glsl */ `
uniform float circle_amount;
uniform float ${scaleUniform};

float circle(vec2 uv) {
  float invert = 1.0 / circle_amount;
  if (mod(uv.y, invert * 2.0) < invert) {
    uv.x += invert * 0.5;
  }
  vec2 rand_co = floor(uv * circle_amount) / circle_amount;
  uv = mod(uv, invert) * circle_amount;
  float r = rand(rand_co);
  r = clamp(r, invert, 1.0 - invert);
  float circ = distance(uv, vec2(r));
  return smoothstep(circ, circ + 0.5, invert * ${scaleUniform} * rand(rand_co * 1.5));
}
`;

/** Star.gdshader: tileable cell noise on a sphere, quantised to a 4-colour ramp. */
export const STAR_CORE_FRAGMENT_SHADER = /* glsl */ `${COMMON}
uniform vec3 colors[4];
uniform int n_colors;
uniform float TILES;
uniform float core_cells;

vec2 Hash2(vec2 p) {
  float r = 523.0 * sin(dot(p, vec2(53.3158, 43.6143)));
  return vec2(fract(15.32354 * r), fract(17.25865 * r));
}

// Tileable cell noise by Dave_Hoskins: https://www.shadertoy.com/view/4djGRh
float Cells(vec2 p, float numCells) {
  p *= numCells;
  float d = 1.0e10;
  for (int xo = -1; xo <= 1; xo++) {
    for (int yo = -1; yo <= 1; yo++) {
      vec2 tp = floor(p) + vec2(float(xo), float(yo));
      tp = p - tp - Hash2(mod(tp, numCells / TILES) + vec2(seed * 7.13));
      d = min(d, dot(tp, tp));
    }
  }
  return sqrt(d);
}

vec3 pickColor(int index) {
  if (index <= 0) return colors[0];
  if (index == 1) return colors[1];
  if (index == 2) return colors[2];
  return colors[3];
}

void main() {
  vec2 UV = layerUv();
  vec2 pixelized = floor(UV * pixels) / pixels;
  float a = step(distance(pixelized, vec2(0.5)), 0.49999);
  if (a <= 0.0) discard;
  bool dith = dither(UV, pixelized);
  pixelized = rotate(pixelized, rotation);
  pixelized = spherify(pixelized);

  float n = Cells(pixelized - vec2(time * time_speed * 2.0, 0.0), core_cells);
  n *= Cells(pixelized - vec2(time * time_speed * 1.0, 0.0), core_cells * 2.0);
  n *= 2.0;
  n = clamp(n, 0.0, 1.0);
  if (dith) {
    n *= 1.3;
  }

  float steps = float(n_colors - 1);
  float interpolate = floor(n * steps) / steps;
  gl_FragColor = vec4(pickColor(int(interpolate * steps)), a);
}
`;

/** StarBlobs.gdshader: 15 rings of offset circles in polar space form the corona. */
export const STAR_BLOBS_FRAGMENT_SHADER = /* glsl */ `${COMMON}
uniform vec3 colors[1];
${CIRCLE('circle_size')}

void main() {
  vec2 UV = layerUv();
  vec2 pixelized = floor(UV * pixels) / pixels;
  vec2 uv = rotate(pixelized, rotation);
  float angle = atan(uv.x - 0.5, uv.y - 0.5);
  float d = distance(pixelized, vec2(0.5));

  float c = 0.0;
  for (int i = 0; i < 15; i++) {
    float r = rand(vec2(float(i)));
    vec2 circleUV = vec2(d, angle);
    c += circle(circleUV * size - time * time_speed - (1.0 / d) * 0.1 + r);
  }
  c *= 0.37 - d;
  c = step(0.07, c - d);
  if (c <= 0.0) discard;
  gl_FragColor = vec4(colors[0], c);
}
`;

/** StarFlares.gdshader: fbm + circle noise in polar space gives outward-moving flare strips. */
export const STAR_FLARES_FRAGMENT_SHADER = /* glsl */ `${COMMON}
uniform vec3 colors[2];
uniform float storm_width;
uniform float storm_dither_width;
uniform float scale;
${CIRCLE('circle_scale')}
${NOISE}

void main() {
  vec2 UV = layerUv();
  vec2 pixelized = floor(UV * pixels) / pixels;
  bool dith = dither(UV, pixelized);
  pixelized = rotate(pixelized, rotation);
  vec2 uv = pixelized;

  float angle = atan(uv.x - 0.5, uv.y - 0.5) * 0.4;
  float d = distance(pixelized, vec2(0.5));
  vec2 circleUV = vec2(d, angle);

  float n = fbm(circleUV * size - time * time_speed);
  float nc = circle(circleUV * scale - time * time_speed + n);
  nc *= 1.5;
  float n2 = fbm(circleUV * size - time + vec2(100.0, 100.0));
  nc -= n2 * 0.1;

  float a = 0.0;
  if (1.0 - d > nc) {
    if (nc > storm_width - storm_dither_width + d && dith) {
      a = 1.0;
    } else if (nc > storm_width + d) {
      a = 1.0;
    }
  }

  float interpolate = floor(n2 + nc);
  vec3 col = interpolate >= 1.0 ? colors[1] : colors[0];
  a *= step(n2 * 0.25, d);
  if (a <= 0.0) discard;
  gl_FragColor = vec4(col, a);
}
`;

/** Rarity ladder: every step is visible (glow px is for the UI's CSS drop-shadow), Legendary adds a second, angle-offset flare layer. */
export const RARITY_FX: Readonly<
  Record<
    StarShaderRarity,
    { glow: number; stormWidth: number; flareLift: number; corona: number; layers: 1 | 2 }
  >
> = {
  Common: { glow: 0, stormWidth: 0.32, flareLift: 0, corona: 1, layers: 1 },
  Uncommon: { glow: 0, stormWidth: 0.28, flareLift: 0.1, corona: 1.1, layers: 1 },
  Epic: { glow: 6, stormWidth: 0.24, flareLift: 0.2, corona: 1.2, layers: 1 },
  Legendary: { glow: 14, stormWidth: 0.18, flareLift: 0.45, corona: 1.45, layers: 2 },
};

/** On-screen star scale by mass: 0.70 (mass 5) to 1.20 (mass 42), log so classes step evenly. */
export function starScale(mass: number): number {
  return 0.7 + (0.5 * Math.log(Math.min(42, Math.max(5, mass)) / 5)) / Math.log(42 / 5);
}

export type StarRamp = {
  name: string;
  /** Lospec palette the four colours are taken from, verbatim: https://lospec.com/palette-list */
  source: string;
  colors: readonly [string, string, string, string];
};

const ramp = (name: string, source: string, ...colors: string[]): StarRamp => ({
  name,
  source,
  colors: colors as unknown as StarRamp['colors'],
});

/** Ready-made core ramps (bright to dark), six per class; the star seed picks one. */
export const STAR_RAMPS: Readonly<Record<StarShaderClass, readonly StarRamp[]>> = {
  'red-dwarf': [
    ramp('Ember', 'Endesga 32', 'f77622', 'e43b44', 'a22633', '3e2731'),
    ramp('Coal', 'Resurrect 64', 'f57d4a', 'e83b3b', 'ae2334', '6e2727'),
    ramp('Garnet', 'Journey', 'ff9757', 'd41e3c', '9b0e3e', '450c28'),
    ramp('Brick', 'AAP-64', 'f5a097', 'df3e23', 'b4202a', '73172d'),
    ramp('Ruby', 'Apollo', 'cf573c', 'a53030', '752438', '341c27'),
    ramp('Dusk', 'Sweetie 16', 'ef7d57', 'b13e53', '5d275d', '1a1c2c'),
  ],
  yellow: [
    ramp('Sun', 'Endesga 32', 'fee761', 'feae34', 'f77622', 'be4a2f'),
    ramp('Amber', 'Resurrect 64', 'fbff86', 'f9c22b', 'f79617', 'cd683d'),
    ramp('Lemon', 'AAP-64', 'fffc40', 'ffd541', 'f9a31b', 'fa6a0a'),
    ramp('Peach', 'Journey', 'f8ffb8', 'ffb84a', 'ed7b39', '9c341a'),
    ramp('Honey', 'Apollo', 'e7d5b3', 'e8c170', 'de9e41', 'be772b'),
    ramp('Marigold', 'Sweetie 16', 'f4f4f4', 'ffcd75', 'ef7d57', 'b13e53'),
  ],
  white: [
    ramp('Frost', 'Endesga 32', 'ffffff', 'c0cbdc', '8b9bb4', '5a6988'),
    ramp('Pearl', 'AAP-64', 'e3e6ff', 'b9bffb', '849be4', '588dbe'),
    ramp('Silver', 'AAP-64', 'dae0ea', 'b3b9d1', '8b93af', '6d758d'),
    ramp('Ash', 'Apollo', 'ebede9', 'c7cfcc', 'a8b5b2', '819796'),
    ramp('Ice', 'Journey', 'faffff', 'c7d4e1', '928fb8', '5b537d'),
    ramp('Mist', 'Resurrect 64', 'ffffff', 'c7dcd0', '9babb2', '7f708a'),
  ],
  'blue-giant': [
    ramp('Azure', 'Endesga 32', '2ce8f5', '0099db', '124e89', '262b44'),
    ramp('Sky', 'Resurrect 64', '8fd3ff', '4d9be6', '4d65b4', '484a77'),
    ramp('Neon', 'Sweetie 16', '73eff7', '41a6f6', '3b5dc9', '29366f'),
    ramp('Abyss', 'Journey', '78d7ff', '488bd4', '144491', '032769'),
    ramp('Cobalt', 'AAP-64', 'b9bffb', '249fde', '285cc4', '143464'),
    ramp('Lagoon', 'Apollo', '73bed3', '4f8fba', '3c5e8b', '253a5e'),
  ],
};

/** Per-seed pattern choices; one draw each, independent of rarity. */
export const STAR_VARIETY = {
  coreCells: [6, 10, 16],
  coronaAmount: [2, 3, 4],
  coronaSize: [0.85, 1, 1.2],
  flareAmount: [2, 3],
  flareSize: [1.2, 1.6, 2.2],
  stormOffset: [-0.03, 0, 0.04],
} as const;

const hexToRgb = (hex: string): Rgb => [
  Number.parseInt(hex.slice(0, 2), 16) / 255,
  Number.parseInt(hex.slice(2, 4), 16) / 255,
  Number.parseInt(hex.slice(4, 6), 16) / 255,
];
const lightened = (color: Rgb, amount: number): Rgb => [
  color[0] + (1 - color[0]) * amount,
  color[1] + (1 - color[1]) * amount,
  color[2] + (1 - color[2]) * amount,
];

/** Seed picks a class ramp plus size and pattern variants; rarity only adds flare, corona and glow. */
export function deriveStarPalette(
  seed: Hex,
  starClass: StarShaderClass,
  rarity: StarShaderRarity,
): StarPalette {
  const rng = namedVisualRandom(seed, 'star-palette');
  const pick = <T>(items: readonly T[]): T => items[rng.int(0, items.length)] as T;
  const chosen = pick(STAR_RAMPS[starClass]);
  const core = chosen.colors.map(hexToRgb) as unknown as StarPalette['core'];
  const fx = RARITY_FX[rarity];
  return {
    ramp: chosen.name,
    // Corona keeps the class tint instead of the near-white hot spot.
    blob: lightened(core[1], 0.3),
    core,
    flares: [lightened(core[1], fx.flareLift), lightened(core[0], fx.flareLift)],
    shaderSeed: rng.int(100, 1000) / 100,
    flareLayers: fx.layers,
    stormWidth: fx.stormWidth + pick(STAR_VARIETY.stormOffset),
    coronaSize: fx.corona * pick(STAR_VARIETY.coronaSize),
    rotation: rng.float(0, Math.PI * 2),
    sizeJitter: rng.float(0.88, 1.12),
    coreCells: pick(STAR_VARIETY.coreCells),
    coronaAmount: pick(STAR_VARIETY.coronaAmount),
    flareAmount: pick(STAR_VARIETY.flareAmount),
    flareSize: pick(STAR_VARIETY.flareSize),
    speed: rng.float(0.6, 1.6),
  };
}
