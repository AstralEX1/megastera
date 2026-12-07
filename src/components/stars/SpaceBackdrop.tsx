import { useEffect, useRef } from 'react';

const SIZE = 300;

/** Deterministic pixel starfield with a soft glow, painted once; the scene Planets and Stars float on. */
export function SpaceBackdrop({
  seed,
  glow,
  className = '',
}: {
  seed: string;
  glow?: string;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    // mulberry32: cosmetic only, so a tiny PRNG keyed by the seed is enough.
    let state = Number.parseInt(seed.replace(/^0x/, '').slice(0, 8), 16) || 1;
    const random = () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    context.clearRect(0, 0, SIZE, SIZE);
    for (let index = 0; index < 420; index += 1) {
      const x = Math.floor(random() * SIZE);
      const y = Math.floor(random() * SIZE);
      const bright = random();
      const tint = random() < 0.15 ? '255 214 170' : random() < 0.3 ? '170 196 255' : '255 255 255';
      context.fillStyle = `rgb(${tint} / ${(0.15 + bright * 0.6).toFixed(2)})`;
      context.fillRect(x, y, 1, 1);
      if (bright > 0.97) {
        // A few cross-shaped bright stars, PixelPlanets style.
        context.fillStyle = `rgb(${tint} / 0.35)`;
        context.fillRect(x - 1, y, 3, 1);
        context.fillRect(x, y - 1, 1, 3);
      }
    }
  }, [seed]);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${className}`}
      style={{
        background: `radial-gradient(circle at 50% 50%, ${glow ?? '#2a2f6b'}2e 0%, transparent 55%), radial-gradient(ellipse at 20% 0%, #1b1440 0%, transparent 60%), #04050d`,
      }}
    >
      <canvas
        ref={canvasRef}
        width={SIZE}
        height={SIZE}
        className="h-full w-full object-cover"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
}
