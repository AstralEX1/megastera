import { Anchor } from 'pixelarticons/react/Anchor.js';
import { ChevronLeft } from 'pixelarticons/react/ChevronLeft.js';
import { ChevronRight } from 'pixelarticons/react/ChevronRight.js';
import { DiamondGem } from 'pixelarticons/react/DiamondGem.js';
import { GitMerge } from 'pixelarticons/react/GitMerge.js';
import { Hourglass } from 'pixelarticons/react/Hourglass.js';
import { Sparkles } from 'pixelarticons/react/Sparkles.js';
import { Star } from 'pixelarticons/react/Star.js';
import { Sun } from 'pixelarticons/react/Sun.js';
import { Undo } from 'pixelarticons/react/Undo.js';
import { Zap } from 'pixelarticons/react/Zap.js';
import {
  type CSSProperties,
  type DragEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Button } from '@/components/common/Button';
import { PlanetsIcon } from '@/components/icons/PlanetsIcon';
import type { GalaxySlot } from '@/lib/starApi';
import {
  type OwnedSystem,
  orbitOccupancy,
  orbitPhase,
  placedBonus,
  placementPreview,
  type StarPlanet,
} from '@/lib/starSystems';
import {
  type OrbitZone,
  PLANETS_PER_ORBIT,
  PLANETS_PER_STAR,
  planetSpin,
  STAR_ORBIT_ZONES,
} from '../../../shared/stars';
import { PlanetSprite } from './PlanetSprite';
import { SpaceBackdrop } from './SpaceBackdrop';
import { StarCanvas } from './StarCanvas';
import { ForgePanel, type FuseHandler, useForgeSelection } from './StarForge';
import { BonusChips, OccupancyDots, SpinIcon, Stat, ZoneIcon } from './StarUi';
import {
  CLASS_COLOR,
  CLASS_LABEL,
  formatBasePerDay,
  formatBps,
  formatPerDay,
  RARITY_COLOR,
  SPIN_LABEL,
  SYNERGY_ICON,
  SYNERGY_LABEL,
  typeLabel,
  ZONE_COLOR,
} from './starLabels';

const INNER_R = 16;
const OUTER_R = 47;
/** Innermost orbit period; outer ones follow Kepler's third law (T ∝ r^1.5). */
const BASE_PERIOD_S = 28;
/** Holographic map tilt (StarCraft II planet select); sprites counter-rotate to face the camera. */
const TILT = 'rotateX(56deg)';
const UPRIGHT = 'rotateX(-56deg)';
const HOLO = '#7cc7ff';
const TITLE_FONT = 'font-pixel font-normal';

function orbitRadius(index: number, count: number) {
  return count <= 1 ? INNER_R : INNER_R + (index * (OUTER_R - INNER_R)) / (count - 1);
}

type Props = {
  owned: OwnedSystem;
  free: readonly StarPlanet[];
  now: Date;
  index: number;
  count: number;
  onPrev: () => void;
  onNext: () => void;
  onPlace: (planetId: string, orbitIndex: number) => string | null;
  onRemove: (planetId: string) => void;
  onFuse: FuseHandler;
  /** Shared map slots when stars live on the server; the forge then asks where the Star goes. */
  slots?: readonly GalaxySlot[] | null;
  /** Galaxy minimap, docked in the map corner instead of a strip of its own. */
  minimap?: ReactNode;
  /** A server request (fuse, place, recall) is in flight: actions are disabled until it settles. */
  pending?: boolean;
  /** Planets with paid upgrades: they may orbit, but the server refuses to fuse them. */
  unfusable?: ReadonlySet<string>;
  /** Page title, folded into the start of the top HUD strip. */
  title?: ReactNode;
  /** Page actions (demo badge, full screen), at the end of the top HUD strip. */
  actions?: ReactNode;
};

export function StarSystemView({
  owned,
  free,
  now,
  index,
  count,
  onPrev,
  onNext,
  onPlace,
  onRemove,
  onFuse,
  slots,
  minimap,
  pending = false,
  unfusable,
  title,
  actions,
}: Props) {
  const { star, system } = owned;
  const zones = STAR_ORBIT_ZONES[star.starClass];
  const [armedId, setArmedId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverOrbit, setHoverOrbit] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  /**
   * The side panel is the selected Planet or the forge; in the forge the tray picks fuse inputs.
   * 'orbits' is the stacked (below lg) tab for the orbit list, which is its own HUD panel on lg+.
   */
  const [tab, setTab] = useState<'orbits' | 'planet' | 'forge'>('planet');
  const [listOpen, setListOpen] = useState(true);
  const fusible = useMemo(
    () => free.filter((planet) => !unfusable?.has(planet.id)),
    [free, unfusable],
  );
  const forge = useForgeSelection(fusible);
  const forging = tab === 'forge';
  const armed = free.find((planet) => planet.id === armedId) ?? null;
  const selected =
    owned.placements.find((entry) => entry.planet.id === selectedId) ?? owned.placements[0] ?? null;

  useEffect(() => {
    if (count <= 1) return;
    const onKey = (event: KeyboardEvent) => {
      const { target } = event;
      if (
        target instanceof Element &&
        // Arrow keys inside tabs, fields or the slot picker belong to them, not to the system pager.
        target.closest(
          'input, textarea, select, [contenteditable="true"], [role="tablist"], [role="group"]',
        )
      )
        return;
      if (event.key === 'ArrowLeft') onPrev();
      if (event.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, onPrev, onNext]);

  useEffect(() => {
    if (!armedId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setArmedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [armedId]);

  const place = (planetId: string, orbitIndex: number) => {
    const message = onPlace(planetId, orbitIndex);
    setError(message);
    if (!message) {
      setArmedId(null);
      setHoverOrbit(null);
      setSelectedId(planetId);
    }
  };

  const onDrop = (event: DragEvent, orbitIndex: number) => {
    event.preventDefault();
    const planetId = event.dataTransfer.getData('text/plain') || armedId;
    if (planetId) place(planetId, orbitIndex);
  };

  const pick = (planetId: string) => {
    setArmedId(null);
    setSelectedId(planetId);
    setTab('planet');
  };

  const openTab = (next: typeof tab) => {
    setArmedId(null);
    setTab(next);
  };

  // overflow-clip, not hidden: focus and scrollIntoView must not shift the 3D orbit map sideways.
  // Below lg: a scene-first stack (the page scrolls). lg+: a full-viewport HUD grid over the backdrop.
  return (
    <section
      className="relative isolate flex flex-1 flex-col gap-3 overflow-clip px-[max(0.75rem,env(safe-area-inset-left))] py-3 lg:grid lg:min-h-0 lg:grid-cols-[auto_minmax(0,1fr)_minmax(340px,26vw)] lg:grid-rows-[auto_minmax(0,1fr)_auto] lg:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      aria-label="Star system"
    >
      <SpaceBackdrop seed={star.seed} glow={CLASS_COLOR[star.starClass]} className="-z-10" />

      {/* Top HUD strip: flex-wrap, so extra chips (e.g. a season bonus) slot in before the pager. */}
      <header className="hud-panel relative z-20 flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 lg:col-span-3">
        {title}
        {title && (
          <span aria-hidden="true" className="hidden h-6 w-px bg-[var(--border)] sm:block" />
        )}
        <h2
          className={`${TITLE_FONT} flex items-center gap-2 text-2xl leading-none text-[var(--text-primary)]`}
        >
          <Star
            className="h-5 w-5"
            style={{ color: CLASS_COLOR[star.starClass] }}
            aria-hidden="true"
          />
          {CLASS_LABEL[star.starClass]}
        </h2>
        {/* Star facts live with the Star's name, so the side panel is only about the selected Planet. */}
        <div
          data-hud-chips
          className="order-last flex w-full flex-wrap items-center gap-x-5 gap-y-1 md:order-none md:mr-auto md:w-auto"
        >
          <Stat icon={DiamondGem} label="Rarity" color={RARITY_COLOR[star.rarity]}>
            {star.rarity}
          </Stat>
          <Stat
            icon={Anchor}
            label="Mass: the fused planets' rarity weight; it sets the star class"
          >
            <span className="text-[var(--text-secondary)]">Mass</span> {star.mass}
          </Stat>
          <Stat icon={Sparkles} label="Affinity">
            {typeLabel(star.affinityType)}
          </Stat>
          <Stat icon={Zap} label="Core output per day">
            <strong>{formatPerDay(star.coreMineralsPerDayMicros)}</strong>
          </Stat>
        </div>
        <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
          <Button
            variant="secondary"
            size="sm"
            className="!px-2 min-h-11 min-w-11"
            onClick={onPrev}
            disabled={count <= 1}
            aria-label="Previous system"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          {/* Plain visible text: screen readers and the un-styled DOM read the same "System 1 of 2". */}
          <span className="telemetry whitespace-nowrap px-1 text-center text-[var(--text-secondary)]">
            System {index + 1} of {count}
          </span>
          <Button
            variant="secondary"
            size="sm"
            className="!px-2 min-h-11 min-w-11"
            onClick={onNext}
            disabled={count <= 1}
            aria-label="Next system"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <div className="ml-auto flex items-center gap-1.5 sm:ml-1.5">{actions}</div>
        </div>
      </header>

      <OrbitList
        owned={owned}
        now={now}
        selectedId={selected?.planet.id ?? null}
        onPick={pick}
        open={listOpen}
        onToggle={() => setListOpen((value) => !value)}
        // Below lg it is the 'Orbits' tab of the stacked panel, so it sits after the tab bar.
        className={`order-5 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:max-h-full ${
          tab === 'orbits' ? '' : 'hidden lg:flex'
        }`}
      />

      {/* The scene: on lg its cell is a size container and the map fits it in both directions. */}
      <div className="relative order-2 grid place-items-center lg:order-none lg:col-start-2 lg:row-start-2 lg:min-h-0 lg:[container-type:size]">
        {/* The square plane is tilted; the box keeps only its foreshortened height. */}
        <div className="relative aspect-[10/7] w-full max-w-[600px] [perspective:1300px] lg:w-[min(100cqw,calc(100cqh*10/7))] lg:max-w-none">
          <div
            className="absolute inset-x-0 top-1/2 aspect-square"
            style={{ transform: `translateY(-50%) ${TILT}`, transformStyle: 'preserve-3d' }}
          >
            <svg
              viewBox="0 0 100 100"
              className="absolute inset-0 h-full w-full"
              role="img"
              aria-label="Orbits"
            >
              {zones.map((zone, orbitIndex) => {
                const r = orbitRadius(orbitIndex, zones.length);
                const occupied = orbitOccupancy(system, orbitIndex);
                const full = occupied >= PLANETS_PER_ORBIT;
                const lit = hoverOrbit === orbitIndex && armed && !full;
                return (
                  // biome-ignore lint/a11y/noStaticElementInteractions: pointer/drag target; the side panel orbit list is the keyboard path
                  <g
                    key={`${zone}-${r}`}
                    data-orbit={orbitIndex}
                    onPointerEnter={() => setHoverOrbit(orbitIndex)}
                    onPointerLeave={() => setHoverOrbit(null)}
                    onDragOver={(event) => {
                      event.preventDefault();
                      setHoverOrbit(orbitIndex);
                    }}
                    onDrop={(event) => onDrop(event, orbitIndex)}
                    onClick={() => armed && place(armed.id, orbitIndex)}
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r={r}
                      fill="none"
                      stroke={lit ? ZONE_COLOR[zone] : HOLO}
                      strokeWidth={lit ? 0.7 : 0.22}
                      strokeOpacity={lit ? 1 : armed && full ? 0.12 : 0.4}
                      strokeDasharray={full || lit ? undefined : '0.8 0.8'}
                      // While a Planet is held, open orbits breathe so the valid targets read at a glance.
                      className={armed && !full && !lit ? 'orbit-pulse' : undefined}
                      style={{ transition: 'stroke-opacity 150ms ease, stroke-width 150ms ease' }}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r={r}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="4"
                      pointerEvents="stroke"
                      className={armed && !full ? 'cursor-pointer' : undefined}
                    />
                  </g>
                );
              })}
            </svg>

            {zones.map((zone, orbitIndex) => {
              const r = orbitRadius(orbitIndex, zones.length);
              const occupied = orbitOccupancy(system, orbitIndex);
              // Same total as the PlacingPanel row for this orbit, so the two never disagree.
              const totalBps = armed
                ? (placementPreview(system, armed, orbitIndex)?.bonus.totalBps ?? null)
                : null;
              return (
                <div
                  key={`label-${zone}-${r}`}
                  className="pointer-events-none absolute flex items-center gap-0.5 rounded-sm bg-[#04050d]/80 px-0.5 text-[10px] font-semibold"
                  style={{
                    // Alternate sides so neighbouring orbit labels never collide.
                    left: `${orbitIndex % 2 ? 50 - r : 50 + r}%`,
                    top: '50%',
                    color: ZONE_COLOR[zone],
                    transform: `translate(-50%, -50%) ${UPRIGHT}`,
                  }}
                  title={`Orbit ${orbitIndex + 1}: ${zone}${totalBps !== null ? `, total bonus ${formatBps(totalBps)}` : ''}`}
                >
                  <ZoneIcon zone={zone} className="h-3 w-3" />
                  <OccupancyDots
                    used={occupied}
                    total={PLANETS_PER_ORBIT}
                    color={ZONE_COLOR[zone]}
                  />
                  {totalBps !== null && (
                    <span className="hidden sm:inline">{formatBps(totalBps)}</span>
                  )}
                </div>
              );
            })}

            <div
              className="pointer-events-none absolute left-[35%] top-[35%] w-[30%]"
              style={{ transform: UPRIGHT }}
            >
              <StarCanvas
                seed={star.seed}
                starClass={star.starClass}
                mass={star.mass}
                rarity={star.rarity}
                className="w-full"
              />
            </div>

            {owned.placements.map(({ planet, orbitIndex }) => {
              const r = orbitRadius(orbitIndex, zones.length);
              const period = BASE_PERIOD_S * (r / INNER_R) ** 1.5;
              const timing = {
                '--orbit-period': `${period.toFixed(2)}s`,
                '--orbit-delay': `${(-orbitPhase(planet.id) * period).toFixed(2)}s`,
                transformStyle: 'preserve-3d',
              } as CSSProperties;
              const on = planet.id === selected?.planet.id;
              return (
                <div
                  key={planet.id}
                  className="star-orbit pointer-events-none absolute inset-0"
                  style={timing}
                >
                  <div
                    className="absolute w-[7%]"
                    style={{
                      left: '50%',
                      top: `${50 - r}%`,
                      transform: 'translate(-50%, -50%)',
                      transformStyle: 'preserve-3d',
                    }}
                  >
                    <div className="star-orbit-counter" style={timing}>
                      <button
                        type="button"
                        onClick={() => pick(planet.id)}
                        aria-label={`Select ${planet.name}`}
                        aria-pressed={on}
                        className="group pointer-events-auto relative block w-full transition-transform duration-150 ease-out before:absolute before:-inset-2.5 before:content-[''] active:scale-95"
                        style={{ transform: UPRIGHT, transformStyle: 'preserve-3d' }}
                      >
                        <PlanetSprite planet={planet} animate className="w-full" />
                        {on && <span aria-hidden="true" className="star-select-ring" />}
                        <span
                          // translateZ lifts the name off the tilted plane: flat on it, the orbit SVG occluded it.
                          style={{ transform: 'translateX(-50%) translateZ(20px)' }}
                          className={`pointer-events-none absolute bottom-full left-1/2 mb-0.5 max-w-40 truncate whitespace-nowrap rounded-sm bg-[#04050d]/70 px-1 text-[11px] transition-opacity duration-150 ease-out ${
                            on
                              ? 'text-[var(--text-primary)] opacity-100'
                              : 'text-[var(--text-secondary)] opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          {planet.name}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom-right corner on lg (RTS-style); its own strip below the panels when stacked. */}
      {minimap && (
        <div className="order-6 h-20 lg:order-none lg:col-start-3 lg:row-start-3 lg:h-24">
          {minimap}
        </div>
      )}

      {/* Bottom bar: free planets (the tray) or the all-in-use status. */}
      <div className="hud-panel order-3 flex min-h-14 items-center gap-3 px-3 py-1.5 lg:order-none lg:col-start-2 lg:row-start-3 lg:self-end">
        <p className="flex shrink-0 items-center gap-1 text-xs text-[var(--text-secondary)]">
          <PlanetsIcon className="h-4 w-4" />
          {free.length} free
        </p>
        {free.length > 0 ? (
          <ul className="flex min-w-0 snap-x gap-1 overflow-x-auto" aria-label="Free planets">
            {free.map((planet) => {
              const on = forging ? forge.live.includes(planet.id) : armedId === planet.id;
              return (
                <li key={planet.id} className="snap-start">
                  <button
                    type="button"
                    draggable={!forging}
                    aria-label={`${planet.name}, ${typeLabel(planet.planetType)}, ${planet.rarity}`}
                    aria-pressed={on}
                    disabled={
                      pending ||
                      (forging &&
                        (unfusable?.has(planet.id) ||
                          (!on && forge.live.length >= PLANETS_PER_STAR)))
                    }
                    onClick={() =>
                      forging
                        ? forge.toggle(planet.id)
                        : setArmedId((current) => (current === planet.id ? null : planet.id))
                    }
                    onDragStart={(event) => {
                      setArmedId(planet.id);
                      event.dataTransfer.setData('text/plain', planet.id);
                      event.dataTransfer.effectAllowed = 'move';
                    }}
                    className="flex w-16 flex-col items-center gap-0.5 rounded-md py-1 transition-transform duration-150 ease-out active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-40 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:disabled:hover:translate-y-0"
                  >
                    <span className="relative grid h-9 w-9 place-items-center">
                      <PlanetSprite planet={planet} animate={on} className="h-9 w-9" />
                      {on && (
                        <span
                          aria-hidden="true"
                          className="star-select-ring"
                          // Tight ring: tray slots sit close together.
                          style={{
                            inset: '-2px',
                            ...(forging ? { borderColor: 'var(--accent)' } : {}),
                          }}
                        />
                      )}
                    </span>
                    <span className="flex max-w-full items-center gap-0.5 text-[10px] leading-tight text-[var(--text-primary)]">
                      <DiamondGem
                        className="h-2.5 w-2.5 shrink-0"
                        style={{
                          color: RARITY_COLOR[planet.rarity as keyof typeof RARITY_COLOR],
                        }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{planet.name}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            Fused or placed: every planet is in use.
          </p>
        )}
      </div>

      <aside className="hud-panel order-4 space-y-4 p-3 lg:order-none lg:col-start-3 lg:row-start-2 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain">
        <div
          role="tablist"
          aria-label="Side panel"
          className="grid grid-cols-3 rounded-full border border-[var(--border)] p-0.5 text-sm lg:grid-cols-2"
        >
          {(['orbits', 'planet', 'forge'] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              onClick={() => openTab(name)}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 transition-colors duration-150 ease-out ${
                name === 'orbits' ? 'lg:hidden' : ''
              } ${
                tab === name
                  ? 'bg-[var(--text-primary)] text-[#06070d]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {name === 'orbits' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : name === 'planet' ? (
                <PlanetsIcon className="h-4 w-4" />
              ) : (
                <GitMerge className="h-4 w-4" aria-hidden="true" />
              )}
              {name === 'orbits' ? 'Orbits' : name === 'planet' ? 'Planet' : 'Forge'}
            </button>
          ))}
        </div>

        {forging ? (
          <section role="tabpanel" aria-label="Star forge">
            <ForgePanel
              free={fusible}
              live={forge.live}
              onFuse={onFuse}
              onToggle={forge.toggle}
              slots={slots}
              pending={pending}
            />
          </section>
        ) : (
          // On lg the orbit list is its own panel, so the 'orbits' tab falls back to the Planet.
          <section
            role="tabpanel"
            aria-label="Planet"
            className={tab === 'orbits' ? 'hidden lg:block' : undefined}
          >
            {armed ? (
              <PlacingPanel
                owned={owned}
                armed={armed}
                hoverOrbit={hoverOrbit}
                onHover={setHoverOrbit}
                onPlace={place}
                onCancel={() => setArmedId(null)}
                pending={pending}
              />
            ) : selected ? (
              <AtlasEntry
                owned={owned}
                planet={selected.planet}
                orbitIndex={selected.orbitIndex}
                zone={zones[selected.orbitIndex] as OrbitZone}
                now={now}
                onRecall={() => onRemove(selected.planet.id)}
                pending={pending}
              />
            ) : (
              <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
                No planets in orbit yet. Pick a free planet in the tray, then tap an orbit.
              </p>
            )}
          </section>
        )}
        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
      </aside>
    </section>
  );
}

/** Left HUD panel: placed Planets grouped by orbit zone, StarCraft-style planet select. */
function OrbitList({
  owned,
  now,
  selectedId,
  onPick,
  open,
  onToggle,
  className = '',
}: {
  owned: OwnedSystem;
  now: Date;
  selectedId: string | null;
  onPick: (planetId: string) => void;
  /** lg+ only: the panel collapses to a rail so the scene gets the width. */
  open: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const zones = STAR_ORBIT_ZONES[owned.star.starClass];
  return (
    <nav
      aria-label="Orbits"
      className={`hud-panel flex-col p-2 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain ${
        open ? 'lg:w-64 xl:w-72' : 'lg:w-auto'
      } ${className}`}
    >
      <div className="flex items-center gap-1">
        <h3
          className={`flex flex-1 items-center gap-1.5 px-2 text-xs text-[var(--text-secondary)] ${open ? '' : 'lg:sr-only'}`}
        >
          <PlanetsIcon className="h-4 w-4" />
          {owned.placements.length} in orbit
        </h3>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={open ? 'Collapse orbit list' : 'Expand orbit list'}
          title={open ? 'Collapse orbit list' : 'Expand orbit list'}
          className="hidden min-h-11 min-w-11 place-items-center rounded-lg text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:bg-[#7cc7ff]/10 hover:text-[var(--text-primary)] lg:grid"
        >
          {open ? (
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
      <div className={open ? undefined : 'lg:hidden'}>
        {zones.map((zone, orbitIndex) => {
          const here = owned.placements.filter((entry) => entry.orbitIndex === orbitIndex);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: zones repeat (two hot orbits); the index is the orbit
            <div key={orbitIndex}>
              <h4
                className="mb-1 mt-3 flex items-center gap-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.16em]"
                style={{ color: HOLO }}
              >
                <ZoneIcon zone={zone} className="h-3 w-3" />
                {zone} · {orbitIndex + 1}
              </h4>
              {here.length === 0 ? (
                <p className="px-2 pb-1 text-xs italic text-[var(--text-secondary)]/70">
                  Empty orbit
                </p>
              ) : (
                <ul>
                  {here.map(({ planet }) => {
                    const bonus = placedBonus(owned, planet.id, now);
                    const on = planet.id === selectedId;
                    return (
                      <li key={planet.id}>
                        <button
                          type="button"
                          onClick={() => onPick(planet.id)}
                          aria-current={on ? 'true' : undefined}
                          title={planet.name}
                          className={`flex min-h-11 w-full items-center gap-2 rounded-r-md border-l-2 px-2 py-1 text-left transition-colors duration-150 ease-out lg:min-h-9 ${
                            on
                              ? 'border-[#7cc7ff] bg-[#7cc7ff]/10'
                              : 'border-transparent hover:bg-[#7cc7ff]/5'
                          }`}
                        >
                          <PlanetSprite planet={planet} className="h-6 w-6 shrink-0" />
                          <span
                            className={`${TITLE_FONT} min-w-0 flex-1 truncate text-base leading-tight text-[var(--text-primary)]`}
                          >
                            {planet.name}
                          </span>
                          <span className="shrink-0 text-xs tabular-nums text-[var(--text-secondary)]">
                            {bonus.inTransfer ? (
                              <Hourglass className="h-3 w-3" aria-label="In transfer" role="img" />
                            ) : (
                              formatBps(bonus.totalBps)
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
}

function Leader({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-1.5 py-1 text-sm">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <i
        aria-hidden="true"
        className="flex-1 -translate-y-1 border-b border-dotted border-[#aac8ff]/25"
      />
      <span className="tabular-nums text-[var(--text-primary)]">{children}</span>
    </div>
  );
}

/** Right column: the selected Planet as an atlas entry. */
function AtlasEntry({
  owned,
  planet,
  orbitIndex,
  zone,
  now,
  onRecall,
  pending,
}: {
  owned: OwnedSystem;
  planet: StarPlanet;
  orbitIndex: number;
  zone: OrbitZone;
  now: Date;
  onRecall: () => void;
  pending: boolean;
}) {
  const bonus = placedBonus(owned, planet.id, now);
  const spin = planetSpin(planet.seed);
  const entry = owned.placements.findIndex((item) => item.planet.id === planet.id) + 1;
  return (
    <div key={planet.id} className="star-pop space-y-3">
      {/* No plate behind the Planet: it floats over a faint projector ellipse, like the orbit map. */}
      <div className="relative mx-auto w-36 pb-4 lg:w-[min(14rem,60%)]">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[8%] bottom-0 h-5 rounded-[50%]"
          style={{
            background: `radial-gradient(ellipse, ${HOLO}33, transparent 70%)`,
            boxShadow: `inset 0 0 0 1px ${HOLO}26`,
          }}
        />
        <PlanetSprite planet={planet} animate className="relative w-full" />
      </div>
      <div>
        <p
          className="text-[11px] font-semibold uppercase tracking-[0.12em]"
          style={{ color: HOLO }}
        >
          Entry {String(entry).padStart(3, '0')} · {zone} orbit {orbitIndex + 1}
        </p>
        <h3
          className={`${TITLE_FONT} line-clamp-2 break-words text-4xl leading-tight text-[var(--text-primary)]`}
        >
          {planet.name}
        </h3>
        <p
          className={`${TITLE_FONT} flex items-center gap-2 text-lg italic text-[var(--text-secondary)]`}
        >
          {typeLabel(planet.planetType).toLowerCase()} world, {planet.rarity.toLowerCase()}
          <SpinIcon planet={planet} />
        </p>
      </div>
      <div>
        <Leader label="Orbit bonus (to daily minerals)">
          {bonus.inTransfer ? (
            <span className="flex items-center gap-1" title="Hohmann transfer: no orbit bonus yet">
              <Hourglass className="h-3 w-3" aria-hidden="true" />
              In transfer
            </span>
          ) : (
            <strong>{formatBps(bonus.totalBps)}</strong>
          )}
        </Leader>
        {!bonus.inTransfer && (
          <>
            <Leader label="Starlight">
              <span className="flex items-center gap-1">
                <Sun className="h-3 w-3" aria-hidden="true" />
                {formatBps(bonus.luminosityBps)}
              </span>
            </Leader>
            <Leader label="Zone">
              <span className="flex items-center gap-1">
                <ZoneIcon zone={zone} className="h-3 w-3" />
                {formatBps(bonus.zoneBps)}
              </span>
            </Leader>
            <Leader label="Synergy">
              <span className="flex items-center gap-1">
                {bonus.synergies.map((kind) => {
                  const IconComponent = SYNERGY_ICON[kind];
                  return (
                    <span
                      key={kind}
                      className="flex items-center gap-0.5 text-xs text-[var(--success)]"
                    >
                      <IconComponent className="h-3 w-3" aria-hidden="true" />
                      {SYNERGY_LABEL[kind]}
                    </span>
                  );
                })}
                {formatBps(bonus.synergyBps)}
              </span>
            </Leader>
          </>
        )}
        <Leader label="Spin">
          <span title={SPIN_LABEL[spin]}>{spin}</span>
        </Leader>
        <Leader label="Base">{formatBasePerDay(planet.baseMineralsPerDay)}</Leader>
      </div>
      <Button
        variant="secondary"
        onClick={onRecall}
        disabled={pending}
        aria-label={`Recall ${planet.name}`}
        className="flex min-h-11 w-full items-center justify-center gap-2"
      >
        <Undo className="h-4 w-4" aria-hidden="true" />
        {pending ? 'Saving…' : 'Recall'}
      </Button>
    </div>
  );
}

/** Right column while a free Planet is picked: every orbit with its bonus preview. */
function PlacingPanel({
  owned,
  armed,
  hoverOrbit,
  onHover,
  onPlace,
  onCancel,
  pending,
}: {
  owned: OwnedSystem;
  armed: StarPlanet;
  hoverOrbit: number | null;
  onHover: (orbitIndex: number | null) => void;
  onPlace: (planetId: string, orbitIndex: number) => void;
  onCancel: () => void;
  pending: boolean;
}) {
  const { system } = owned;
  const zones = STAR_ORBIT_ZONES[owned.star.starClass];
  return (
    <div className="star-pop rounded-xl border border-[#7cc7ff]/40 bg-[var(--surface-raised)] p-3">
      <div className="mb-2 flex items-center gap-2 text-sm text-[var(--text-primary)]">
        <PlanetSprite planet={armed} animate className="h-8 w-8 shrink-0" />
        <p className="min-w-0 flex-1">
          <strong className={`${TITLE_FONT} block truncate text-xl`}>Placing {armed.name}</strong>
          <span className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
            {typeLabel(armed.planetType)} <SpinIcon planet={armed} />
          </span>
        </p>
        <Button variant="secondary" size="sm" onClick={onCancel} aria-label="Cancel placing">
          Cancel
        </Button>
      </div>
      <p className="mb-2 text-xs text-[var(--text-secondary)]">
        Tap an orbit, or drag the planet onto the map. The % is the total bonus to its daily
        minerals.
      </p>
      <ul className="space-y-1.5">
        {zones.map((zone, orbitIndex) => {
          const preview = placementPreview(system, armed, orbitIndex);
          const occupied = orbitOccupancy(system, orbitIndex);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: zones repeat (two hot orbits); the index is the orbit
            <li key={orbitIndex}>
              <button
                type="button"
                aria-label={`Orbit ${orbitIndex + 1}, ${zone}${preview ? `, ${formatBps(preview.bonus.totalBps)}` : ', full'}`}
                disabled={!preview || pending}
                onClick={() => onPlace(armed.id, orbitIndex)}
                onPointerEnter={() => onHover(orbitIndex)}
                onPointerLeave={() => onHover(null)}
                onFocus={() => onHover(orbitIndex)}
                onBlur={() => onHover(null)}
                className={`min-h-11 w-full rounded-lg border px-2.5 py-1.5 text-left text-xs transition-[border-color,background-color] duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-40 ${
                  hoverOrbit === orbitIndex && preview
                    ? 'border-[#7cc7ff] bg-[#7cc7ff]/10'
                    : 'border-[var(--border)]'
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5" style={{ color: ZONE_COLOR[zone] }}>
                    <span className="telemetry w-3 text-[var(--text-secondary)]">
                      {orbitIndex + 1}
                    </span>
                    <ZoneIcon zone={zone} />
                    <OccupancyDots
                      used={occupied}
                      total={PLANETS_PER_ORBIT}
                      color={ZONE_COLOR[zone]}
                    />
                  </span>
                  {preview && <BonusChips bonus={preview.bonus} zone={zone} />}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {preview ? formatBps(preview.bonus.totalBps) : '—'}
                    {preview && preview.gainedByOthers > 0 && (
                      <span className="ml-1 font-normal text-[var(--success)]">
                        +{preview.gainedByOthers} neighbour{preview.gainedByOthers === 1 ? '' : 's'}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
