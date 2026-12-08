import {
  deriveStarPalette,
  RARITY_FX,
  type Rgb,
  STAR_BLOBS_FRAGMENT_SHADER,
  STAR_CORE_FRAGMENT_SHADER,
  STAR_FLARES_FRAGMENT_SHADER,
  STAR_LAYER_PARAMS,
  STAR_VERTEX_SHADER,
  starLayerTime,
  starScale,
} from '@megaplanets/planet-generator';
import { useReducedMotion } from 'motion/react';
import { Mesh, Program, Renderer, Triangle } from 'ogl';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Hex } from 'viem';
import type { StarClass, StarRarity } from '../../../shared/stars';

const css = ([r, g, b]: Rgb) =>
  `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;

/** Canvas is the 2x blob/flare square; one shader pixel of the corona = one canvas pixel. */
const CANVAS_PX = STAR_LAYER_PARAMS.blobs.pixels;

export function StarCanvas({
  seed,
  starClass,
  rarity,
  mass,
  className = '',
}: {
  seed: Hex;
  starClass: StarClass;
  rarity: StarRarity;
  /** When given, heavier stars draw bigger (0.70x to 1.20x, then +-12% per seed). */
  mass?: number;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [glReady, setGlReady] = useState(false);
  const palette = useMemo(
    () => deriveStarPalette(seed, starClass, rarity),
    [seed, starClass, rarity],
  );
  const glow = RARITY_FX[rarity].glow;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof WebGLRenderingContext === 'undefined') return;

    let renderer: Renderer;
    try {
      renderer = new Renderer({
        alpha: true,
        premultipliedAlpha: false,
        dpr: 1,
        width: CANVAS_PX,
        height: CANVAS_PX,
      });
    } catch {
      return;
    }
    const gl = renderer.gl;
    if (!gl) return;
    gl.clearColor(0, 0, 0, 0);

    const geometry = new Triangle(gl);
    const layer = (fragment: string, uniforms: Record<string, { value: unknown }>) =>
      new Mesh(gl, {
        geometry,
        program: new Program(gl, {
          vertex: STAR_VERTEX_SHADER,
          fragment,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          uniforms: {
            time: { value: 0 },
            rotation: { value: palette.rotation },
            seed: { value: palette.shaderSeed },
            ...uniforms,
          },
        }),
      });

    const { blobs: b, core: c, flares: f } = STAR_LAYER_PARAMS;
    const blobs = layer(STAR_BLOBS_FRAGMENT_SHADER, {
      uScale: { value: 1 },
      pixels: { value: b.pixels },
      time_speed: { value: b.timeSpeed },
      size: { value: b.size },
      circle_amount: { value: palette.coronaAmount },
      circle_size: { value: b.circleSize * palette.coronaSize },
      colors: { value: [[...palette.blob]] },
    });
    const core = layer(STAR_CORE_FRAGMENT_SHADER, {
      uScale: { value: 2 },
      pixels: { value: c.pixels },
      time_speed: { value: c.timeSpeed },
      size: { value: c.size },
      TILES: { value: c.tiles },
      core_cells: { value: palette.coreCells },
      n_colors: { value: 4 },
      colors: { value: palette.core.map((color) => [...color]) },
    });
    const flareLayer = (seedOffset: number, rotation: number) =>
      layer(STAR_FLARES_FRAGMENT_SHADER, {
        uScale: { value: 1 },
        pixels: { value: f.pixels },
        time_speed: { value: f.timeSpeed },
        size: { value: palette.flareSize },
        OCTAVES: { value: f.octaves },
        scale: { value: f.scale },
        circle_amount: { value: palette.flareAmount },
        circle_scale: { value: f.circleScale },
        storm_width: { value: palette.stormWidth },
        storm_dither_width: { value: f.stormDitherWidth },
        colors: { value: palette.flares.map((color) => [...color]) },
        seed: { value: palette.shaderSeed + seedOffset },
        rotation: { value: palette.rotation + rotation },
      });
    // Legendary: a second flare layer, offset in seed and angle.
    const flares =
      palette.flareLayers === 2 ? [flareLayer(0, 0), flareLayer(1.37, 1.9)] : [flareLayer(0, 0)];

    const canvas = gl.canvas as HTMLCanvasElement;
    Object.assign(canvas.style, {
      width: '100%',
      height: '100%',
      display: 'block',
      imageRendering: 'pixelated',
    });
    container.appendChild(canvas);
    setGlReady(true);

    let frame = 0;
    const start = performance.now();
    const draw = (now: number) => {
      // Planet.gd starts its clock at 1000s.
      const seconds = 1000 + ((now - start) / 1000) * palette.speed;
      blobs.program.uniforms.time.value = starLayerTime('blobs', seconds);
      core.program.uniforms.time.value = starLayerTime('core', seconds);
      for (const mesh of flares)
        mesh.program.uniforms.time.value = starLayerTime('flares', seconds);
      renderer.render({ scene: blobs, clear: true });
      renderer.render({ scene: core, clear: false });
      for (const mesh of flares) renderer.render({ scene: mesh, clear: false });
      if (!reduceMotion) frame = requestAnimationFrame(draw);
    };
    draw(start);

    return () => {
      cancelAnimationFrame(frame);
      if (canvas.parentNode === container) container.removeChild(canvas);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      setGlReady(false);
    };
  }, [palette, reduceMotion]);

  return (
    <div
      ref={containerRef}
      className={`relative aspect-square ${className}`}
      data-star-canvas={glReady ? 'webgl' : 'static'}
      style={{
        transform:
          mass === undefined ? undefined : `scale(${starScale(mass) * palette.sizeJitter})`,
      }}
    >
      {glow > 0 && (
        // Static halo behind the canvas: a CSS filter on the canvas would re-rasterise every frame.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[32%] rounded-full"
          style={{ boxShadow: `0 0 ${glow * 2}px ${glow}px ${css(palette.flares[1])}66` }}
        />
      )}
      {!glReady && (
        <div
          data-testid="star-fallback"
          aria-hidden="true"
          className="absolute inset-1/4 rounded-full"
          style={{
            background: `radial-gradient(circle at 40% 38%, ${css(palette.core[0])} 0 22%, ${css(palette.core[1])} 45%, ${css(palette.core[2])} 75%, ${css(palette.core[3])} 100%)`,
            boxShadow: `0 0 40px 8px ${css(palette.flares[0])}55`,
          }}
        />
      )}
    </div>
  );
}
