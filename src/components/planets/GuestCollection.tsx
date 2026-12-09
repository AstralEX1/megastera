import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Button } from '@/components/common/Button';
import { RARITY_COLOR } from '@/components/stars/starLabels';
import type { BackendPlanet } from '@/lib/backendApi';
import { loadDemoExplored } from '@/lib/demoExpedition';
import { BackendPlanetPreview } from './BackendPlanetPreview';

const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

function PlanetCard({ planet, demo }: { planet: BackendPlanet; demo: boolean }) {
  return (
    <article className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-raised)]">
      <div className="aspect-square bg-black/40">
        {demo || !planet.gifUrl ? (
          <BackendPlanetPreview planet={planet} />
        ) : (
          <img
            src={planet.gifUrl}
            alt={`${planet.name} planet`}
            loading="lazy"
            decoding="async"
            style={{ imageRendering: 'pixelated' }}
            className="h-full w-full object-cover"
          />
        )}
      </div>
      <div className="space-y-0.5 border-t border-[var(--border)] p-3">
        <p
          className="telemetry text-[10px]"
          style={{ color: RARITY_COLOR[planet.rarity as keyof typeof RARITY_COLOR] }}
        >
          {planet.planetType} · {planet.rarity}
        </p>
        <h3 className="truncate font-hud text-sm font-bold text-[var(--text-primary)]">{planet.name}</h3>
        <p className="font-mono text-[10px] text-[var(--text-secondary)]">
          {planet.baseMineralsPerDay}/day · {demo ? 'your demo' : shortAddress(planet.ownerAddress)}
        </p>
      </div>
    </article>
  );
}

/** My Planets without a wallet: the real Season 1 atlas, plus the Planets this browser explored in the demo. */
export function GuestCollection({ onNavigate }: { onNavigate: (key: 'play' | 'galaxy') => void }) {
  const demoPlanets = useMemo(() => loadDemoExplored(), []);
  const atlas = useQuery({
    queryKey: ['season1-atlas'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/data/season1-planets.json', { signal });
      if (!response.ok) throw new Error('The atlas did not load.');
      return (await response.json()) as BackendPlanet[];
    },
    staleTime: Number.POSITIVE_INFINITY,
  });
  const players = atlas.data ? new Set(atlas.data.map((planet) => planet.ownerAddress.toLowerCase())).size : 0;
  const grid = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6';

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-4 pb-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="telemetry text-[var(--success)]">No wallet needed</p>
          <h1 className="mt-1 font-hud text-3xl font-bold text-[var(--text-primary)]">Planet atlas</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            Every Megapot ticket bought through Megastera became one of these Planets. Explore your own in
            the free demo, then forge Stars from them on the Galaxy page.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => onNavigate('play')}>
            Try exploring
          </Button>
          <Button variant="secondary" onClick={() => onNavigate('galaxy')}>
            Galaxy
          </Button>
        </div>
      </header>

      {demoPlanets.length > 0 ? (
        <section aria-labelledby="demo-planets" className="space-y-3">
          <h2 id="demo-planets" className="font-hud text-lg font-bold text-[var(--text-primary)]">
            Your demo Planets · {demoPlanets.length}
          </h2>
          <div className={grid}>
            {demoPlanets.map((planet) => (
              <PlanetCard key={planet.planetId} planet={planet} demo />
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="season-one-atlas" className="space-y-3">
        <h2 id="season-one-atlas" className="font-hud text-lg font-bold text-[var(--text-primary)]">
          Season 1 · {atlas.data ? `${atlas.data.length} Planets by ${players} explorers` : 'real Planets'}
        </h2>
        {atlas.isError ? (
          <p role="alert" className="text-sm text-[var(--danger)]">
            Couldn't load the atlas.{' '}
            <button type="button" className="underline" onClick={() => void atlas.refetch()}>
              Retry
            </button>
          </p>
        ) : atlas.data ? (
          <div className={grid}>
            {atlas.data.map((planet) => (
              <PlanetCard key={planet.planetId} planet={planet} demo={false} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--text-secondary)]">Loading…</p>
        )}
      </section>
    </div>
  );
}
