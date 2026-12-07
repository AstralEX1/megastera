import { type PlanetRenderDescriptor, renderPlanetFrame } from '@megaplanets/planet-generator';
import { useEffect, useRef } from 'react';

export function PlanetThumbnail({
  descriptor,
  className = 'aspect-square h-auto w-full bg-[#050610]',
}: {
  descriptor: PlanetRenderDescriptor;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const frame = renderPlanetFrame(descriptor, 0);
    canvas.width = frame.width;
    canvas.height = frame.height;
    canvas
      .getContext('2d')
      ?.putImageData(new ImageData(frame.data, frame.width, frame.height), 0, 0);
  }, [descriptor]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ imageRendering: 'pixelated' }}
      aria-label={`Deterministic preview for ticket ${descriptor.input.ticketId.toString()}`}
    />
  );
}
