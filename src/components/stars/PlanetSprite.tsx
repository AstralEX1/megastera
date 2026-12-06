import {
  createPlanetScene,
  derivePlanetPreviewForType,
  GENERATOR_CONFIG,
  isPlanetType,
  renderPlanetSceneFrame,
} from '@megaplanets/planet-generator';
import { useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef } from 'react';
import { createBackendPlanetPreview } from '@/components/planets/BackendPlanetPreview';
import { PLANET_CONFIG } from '@/config/planetConfig';
import type { StarPlanet } from '@/lib/starSystems';
import { planetSpin, SPIN_SPEED } from '../../../shared/stars';

/** The GIF's own cadence; faster only burns CPU on pixel art. */
const FRAME_MS = GENERATOR_CONFIG.durationMs / GENERATOR_CONFIG.frameCount;

/** The Planet alone on a transparent canvas, so it sits on the space scene; `animate` spins it like the GIF. */
export function PlanetSprite({
  planet,
  animate = false,
  className = '',
}: {
  planet: StarPlanet;
  animate?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduceMotion = useReducedMotion();
  const descriptor = useMemo(() => {
    if (!planet.demo) return createBackendPlanetPreview(planet.planet).visual;
    const { ticket } = planet.planet;
    const input = {
      ticketId: BigInt(ticket.ticketId),
      drawingId: BigInt(ticket.drawingId),
      normals: ticket.normals,
      bonusBall: ticket.bonusBall,
      originTxHash: ticket.originTxHash,
    };
    const type = isPlanetType(planet.planetType) ? planet.planetType : 'rocky';
    return derivePlanetPreviewForType(input, PLANET_CONFIG, type).visual;
  }, [planet]);
  const speed = SPIN_SPEED[planetSpin(planet.seed)];

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const scene = createPlanetScene(descriptor);
    canvas.width = GENERATOR_CONFIG.outputSize;
    canvas.height = GENERATOR_CONFIG.outputSize;
    const draw = (timeMs: number) => {
      const frame = renderPlanetSceneFrame(scene, timeMs, undefined, { transparent: true });
      context.putImageData(new ImageData(frame.data, frame.width, frame.height), 0, 0);
    };
    draw(0);
    if (!animate || reduceMotion) return;

    let id = 0;
    let last = 0;
    const start = performance.now();
    const tick = (now: number) => {
      if (now - last >= FRAME_MS) {
        last = now;
        draw((now - start) * speed);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [descriptor, animate, reduceMotion, speed]);

  // The 128px frame leaves room for satellites; zoom so the disk (plus cloud rim) fills the box.
  const zoom = GENERATOR_CONFIG.outputSize / (descriptor.traits.diameter + 6);
  return (
    <span
      role="img"
      aria-label={planet.name}
      className={`relative block aspect-square ${className}`}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        style={{ imageRendering: 'pixelated', transform: `scale(${zoom.toFixed(3)})` }}
      />
    </span>
  );
}
