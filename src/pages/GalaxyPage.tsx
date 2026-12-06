import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAccount } from 'wagmi';
import { GalaxyMap } from '@/components/stars/GalaxyMap';
import { StarForge } from '@/components/stars/StarForge';
import { StarSystemView } from '@/components/stars/StarSystemView';
import { useBackendPlanets } from '@/hooks/useBackendPlanets';
import { useServerStars } from '@/hooks/useServerStars';
import {
  DEMO_PLANETS,
  demoStarState,
  loadStarState,
  placementError,
  resolveSystems,
  type StarState,
  saveStarState,
  serverStarState,
  toStarPlanet,
} from '@/lib/starSystems';

const EMPTY_STATE: StarState = { stars: [], placements: [] };

/** Demo and stars-off fallback: star state kept in this browser only. */
function useStarState(owner: string, demo: boolean) {
  const init = () => ({
    owner,
    state: loadStarState(owner) ?? (demo ? demoStarState() : EMPTY_STATE),
  });
  const [entry, setEntry] = useState(init);
  if (entry.owner !== owner) setEntry(init());
  useEffect(() => saveStarState(entry.owner, entry.state), [entry]);
  const update = useCallback(
    (change: (state: StarState) => StarState) =>
      setEntry((current) => ({ ...current, state: change(current.state) })),
    [],
  );
  return [entry.state, update] as const;
}

export function GalaxyPage() {
  const { address } = useAccount();
  const planetsQuery = useBackendPlanets(address);
  const walletPlanets = useMemo(
    () =>
      (planetsQuery.data ?? []).flatMap((row) =>
        row.planet && row.planet.status === 'READY' ? [toStarPlanet(row.planet)] : [],
      ),
    [planetsQuery.data],
  );
  const demo = walletPlanets.length === 0;
  const planets = demo ? DEMO_PLANETS : walletPlanets;
  const [localState, update] = useStarState(demo || !address ? 'demo' : address, demo);
  // Real wallet + stars on at the server: the server is the source of truth, localStorage is not used.
  const server = useServerStars(demo ? undefined : address);
  const serverStars = server.map ? server.stars : undefined;
  const state = useMemo(
    () => (serverStars ? serverStarState(serverStars) : localState),
    [serverStars, localState],
  );
  const { systems, free } = useMemo(() => resolveSystems(planets, state), [planets, state]);
  const serverError = (server.fuse.error ?? server.orbit.error)?.message;
  const [selected, setSelected] = useState(0);
  const current = Math.min(selected, Math.max(0, systems.length - 1));
  const owned = systems[current];
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const step = useCallback(
    (delta: number) =>
      setSelected((index) =>
        systems.length ? (index + delta + systems.length) % systems.length : 0,
      ),
    [systems.length],
  );
  const onPrev = useCallback(() => step(-1), [step]);
  const onNext = useCallback(() => step(1), [step]);

  const onPlace = (planetId: string, orbitIndex: number) => {
    if (!owned) return 'No star selected.';
    const planet = free.find((entry) => entry.id === planetId);
    if (!planet) return 'That planet is not free.';
    const error = placementError(owned.system, {
      planetId,
      planetType: planet.planetType,
      orbitIndex,
    });
    if (error) return error;
    if (serverStars) {
      const starId = serverStars.find((star) => star.seed.toLowerCase() === owned.star.seed.toLowerCase())?.id;
      if (!starId) return 'This star is not on the server yet.';
      server.orbit.mutate({ planetId, starId, orbitIndex });
      return null;
    }
    update((prev) => ({
      ...prev,
      placements: [
        ...prev.placements,
        { planetId, starSeed: owned.star.seed, orbitIndex, assignedAt: Date.now() },
      ],
    }));
    return null;
  };

  const onRemove = (planetId: string) =>
    serverStars
      ? server.orbit.mutate({ planetId, starId: null })
      : update((prev) => ({
      ...prev,
      placements: prev.placements.filter((entry) => entry.planetId !== planetId),
    }));

  const onFuse = (groups: string[][], slotIndex?: number) => {
    if (serverStars) {
      const [planetIds] = groups;
      // The forge sends one group and a slot in server mode (Fuse all is hidden there).
      if (!planetIds || slotIndex === undefined) return;
      server.fuse.mutate({ planetIds, slotIndex }, { onSuccess: () => setSelected(systems.length) });
      return;
    }
    update((prev) => ({
      ...prev,
      stars: [...prev.stars, ...groups.map((planetIds) => ({ planetIds }))],
    }));
    setSelected(systems.length + groups.length - 1);
  };

  if (address && (planetsQuery.isLoading || (!demo && server.loading))) {
    return (
      <div className="card-pad text-sm text-[var(--text-secondary)]">Loading your planets…</div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="telemetry text-[var(--text-secondary)]">Season 2 · Stars</p>
          <h1 className="font-['Instrument_Serif',serif] font-normal text-5xl leading-none text-[var(--text-primary)]">
            Galaxy
          </h1>
        </div>
        {demo && (
          <p
            className="rounded-full border border-[var(--border)] px-3 py-1 text-xs text-[var(--text-secondary)]"
            title={
              address ? 'No planets in this wallet yet' : 'Connect a wallet to use your planets'
            }
          >
            Demo
          </p>
        )}
      </header>

      {serverError && (
        <p role="alert" className="card-pad text-sm text-[var(--danger)]">
          {serverError}
        </p>
      )}

      {owned ? (
        <StarSystemView
          owned={owned}
          free={free}
          now={now}
          index={current}
          count={systems.length}
          onPrev={onPrev}
          onNext={onNext}
          onPlace={onPlace}
          onRemove={onRemove}
          onFuse={onFuse}
          slots={serverStars ? server.map : null}
          minimap={
            <GalaxyMap
              systems={systems}
              selected={current}
              onSelect={setSelected}
              className="h-20"
              slots={serverStars ? server.map : null}
            />
          }
        />
      ) : (
        <StarForge free={free} onFuse={onFuse} slots={serverStars ? server.map : null} />
      )}
    </div>
  );
}
