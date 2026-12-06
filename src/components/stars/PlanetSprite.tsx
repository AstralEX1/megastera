import { derivePlanetPreviewForType, isPlanetType } from '@megaplanets/planet-generator';
import { useMemo } from 'react';
import { PLANET_CONFIG } from '@/config/planetConfig';
import { createBackendPlanetPreview } from '@/components/planets/BackendPlanetPreview';
import { PlanetThumbnail } from '@/components/planets/PlanetThumbnail';
import type { StarPlanet } from '@/lib/starSystems';

/** First-frame render of a Planet; demo Planets force their listed type. */
export function PlanetSprite({ planet, className = '' }: { planet: StarPlanet; className?: string }) {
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

  return (
    <div className={`overflow-hidden rounded-full ${className}`}>
      <PlanetThumbnail descriptor={descriptor} className="block aspect-square h-full w-full" />
    </div>
  );
}
