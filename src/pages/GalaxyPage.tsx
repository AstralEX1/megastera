import { Collapse } from 'pixelarticons/react/Collapse.js';
import { Expand } from 'pixelarticons/react/Expand.js';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAccount } from 'wagmi';
import { Button } from '@/components/common/Button';
import { GalaxyMap } from '@/components/stars/GalaxyMap';
import { SeasonStanding } from '@/components/stars/SeasonStanding';
import { StarForge } from '@/components/stars/StarForge';
import { StarSystemView } from '@/components/stars/StarSystemView';
import { useBackendPlanets } from '@/hooks/useBackendPlanets';
import { useServerStars } from '@/hooks/useServerStars';
import { useWalletMining } from '@/hooks/useWalletMining';
import { loadDemoExplored } from '@/lib/demoExpedition';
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
// v2: the demo moved from made-up Planets to real Season 1 ones, so old saved systems are dropped.
const DEMO_OWNER = 'demo-v2';

/** Demo mode only (no wallet): star state kept in this browser. A real wallet never uses it. */
function useDemoStarState() {
  const [state, setState] = useState(() => loadStarState(DEMO_OWNER) ?? demoStarState());
  useEffect(() => saveStarState(DEMO_OWNER, state), [state]);
  return [state, setState] as const;
}

function LoadError({
  what,
  error,
  onRetry,
}: {
  what: string;
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="card-pad space-y-3">
      <p className="text-sm text-[var(--danger)]">Couldn't load your {what}.</p>
      <p className="text-xs text-[var(--text-secondary)]">
        {error instanceof Error ? error.message : 'The server did not answer.'} Nothing was changed.
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

/** Fullscreen API on the galaxy stage: `f` toggles, Esc leaves (browser default). Absent on iOS Safari. */
function useFullscreen() {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const supported = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
  const toggle = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void ref.current?.requestFullscreen().catch(() => {});
  }, []);

  useEffect(() => {
    if (!supported) return;
    const onChange = () => setActive(document.fullscreenElement === ref.current);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'f' || event.metaKey || event.ctrlKey || event.altKey) return;
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, select, [contenteditable="true"]')
      )
        return;
      toggle();
    };
    document.addEventListener('fullscreenchange', onChange);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      window.removeEventListener('keydown', onKey);
    };
  }, [supported, toggle]);

  return { ref, active, supported, toggle };
}

export function GalaxyPage() {
  const { address } = useAccount();
  // Demo means no wallet. A connected wallet only ever sees its own server data, or an error.
  const demo = !address;
  const planetsQuery = useBackendPlanets(address);
  const walletPlanets = useMemo(
    () =>
      (planetsQuery.data ?? []).flatMap((row) =>
        row.planet && row.planet.status === 'READY' ? [toStarPlanet(row.planet)] : [],
      ),
    [planetsQuery.data],
  );
  // Guests play with real Season 1 Planets plus any they explored in the Play demo.
  const guestPlanets = useMemo(
    () => [...DEMO_PLANETS, ...loadDemoExplored().map((planet) => toStarPlanet(planet, true))],
    [],
  );
  const planets = demo ? guestPlanets : walletPlanets;
  const [demoState, update] = useDemoStarState();
  const server = useServerStars(address);
  const serverStars = !demo && server.map ? (server.stars ?? []) : undefined;
  const state = useMemo(
    () => (demo ? demoState : serverStars ? serverStarState(serverStars) : EMPTY_STATE),
    [demo, demoState, serverStars],
  );
  const { systems, free } = useMemo(() => resolveSystems(planets, state), [planets, state]);
  const mining = useWalletMining(address);
  const unfusable = useMemo(
    () =>
      new Set(
        (mining.data?.planets ?? []).filter((p) => p.upgradeLevel > 0).map((p) => p.planetId),
      ),
    [mining.data],
  );
  const serverError = (server.fuse.error ?? server.orbit.error)?.message;
  const pending = Boolean(server.fuse.isPending || server.orbit.isPending);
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
    if (pending) return 'Still saving the last change.';
    const planet = free.find((entry) => entry.id === planetId);
    if (!planet) return 'That planet is not free.';
    const error = placementError(owned.system, {
      planetId,
      planetType: planet.planetType,
      orbitIndex,
    });
    if (error) return error;
    if (serverStars) {
      const starId = serverStars.find(
        (star) => star.seed.toLowerCase() === owned.star.seed.toLowerCase(),
      )?.id;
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

  const onRemove = (planetId: string) => {
    if (pending) return;
    if (serverStars) server.orbit.mutate({ planetId, starId: null });
    else
      update((prev) => ({
        ...prev,
        placements: prev.placements.filter((entry) => entry.planetId !== planetId),
      }));
  };

  const onFuse = (groups: string[][], slotIndex?: number) => {
    if (pending) return;
    if (serverStars) {
      const [planetIds] = groups;
      // The forge sends one group and a slot in server mode (Fuse all is hidden there).
      if (!planetIds || slotIndex === undefined) return;
      server.fuse.mutate(
        { planetIds, slotIndex },
        { onSuccess: () => setSelected(systems.length) },
      );
      return;
    }
    update((prev) => ({
      ...prev,
      stars: [...prev.stars, ...groups.map((planetIds) => ({ planetIds }))],
    }));
    setSelected(systems.length + groups.length - 1);
  };

  const fullscreen = useFullscreen();
  const title = (
    <div className="flex min-w-0 items-baseline gap-2">
      <h1 className="font-pixel font-normal text-2xl leading-none text-[var(--text-primary)]">
        Galaxy
      </h1>
      <p className="telemetry hidden text-[var(--text-secondary)] sm:block">Season 2 · Stars</p>
    </div>
  );
  const actions = (
    <>
      <SeasonStanding address={address} />
      {demo && (
        <p
          className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--text-secondary)]"
          title="Real Season 1 Planets and your demo finds; changes stay in this browser"
        >
          <strong className="font-semibold text-[var(--text-primary)]">Demo</strong>
          <span className="hidden xl:inline"> · real Season 1 Planets, saved in this browser</span>
        </p>
      )}
      {fullscreen.supported && (
        <Button
          variant="secondary"
          size="sm"
          className="!px-2 min-h-11 min-w-11"
          onClick={fullscreen.toggle}
          aria-label={fullscreen.active ? 'Exit full screen' : 'Full screen'}
          aria-keyshortcuts="f"
          title={fullscreen.active ? 'Exit full screen (F or Esc)' : 'Full screen (F)'}
        >
          {fullscreen.active ? (
            <Collapse className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Expand className="h-4 w-4" aria-hidden="true" />
          )}
        </Button>
      )}
    </>
  );

  let body: ReactNode;
  /** The system view brings its own HUD (title + actions); other states get a plain header. */
  let hud = false;
  if (!demo && (planetsQuery.isLoading || server.loading)) {
    body = (
      <div className="card grid h-[560px] animate-pulse place-items-center text-sm text-[var(--text-secondary)] lg:h-full">
        Loading your planets…
      </div>
    );
  } else if (!demo && planetsQuery.isError) {
    body = (
      <LoadError what="planets" error={planetsQuery.error} onRetry={() => planetsQuery.refetch()} />
    );
  } else if (!demo && server.error) {
    body = <LoadError what="stars" error={server.error} onRetry={() => server.retry()} />;
  } else if (!serverStars && !demo) {
    body = (
      <p className="card-pad text-sm text-[var(--text-secondary)]">
        Stars are not open for wallets yet. Disconnect your wallet to try the demo galaxy.
      </p>
    );
  } else if (owned) {
    const slots = serverStars ? server.map : null;
    hud = true;
    body = (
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
        slots={slots}
        pending={pending}
        unfusable={unfusable}
        title={title}
        actions={actions}
        minimap={
          <GalaxyMap
            systems={systems}
            selected={current}
            onSelect={setSelected}
            className="h-full"
            slots={slots}
          />
        }
      />
    );
  } else {
    body = (
      <StarForge
        free={free.filter((planet) => !unfusable.has(planet.id))}
        onFuse={onFuse}
        slots={serverStars ? server.map : null}
        pending={pending}
      />
    );
  }

  return (
    <div
      ref={fullscreen.ref}
      className="galaxy-stage relative flex min-h-0 w-full flex-1 flex-col bg-[var(--background)]"
    >
      {serverError && (
        <div
          role="alert"
          className="card-pad absolute inset-x-3 top-16 z-40 mx-auto flex max-w-xl items-start justify-between gap-3 text-sm text-[var(--danger)] shadow-2xl"
        >
          <p>{serverError}</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              server.fuse.reset();
              server.orbit.reset();
            }}
          >
            Dismiss
          </Button>
        </div>
      )}

      {hud ? (
        body
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-[max(1rem,env(safe-area-inset-left))] py-4">
          <header className="flex flex-wrap items-center justify-between gap-2">
            {title}
            <div className="flex items-center gap-2">{actions}</div>
          </header>
          {body}
        </div>
      )}
    </div>
  );
}
