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
import { type CSSProperties, type DragEvent, type ReactNode, useEffect, useState } from 'react';
import { Button } from '@/components/common/Button';
import { PlanetsIcon } from '@/components/icons/PlanetsIcon';
import { formatMinerals } from '@/lib/minerals';
import {
  orbitOccupancy,
  orbitPhase,
  type OwnedSystem,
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
  zoneBonusBps,
} from '../../../shared/stars';
import { PlanetSprite } from './PlanetSprite';
import { SpaceBackdrop } from './SpaceBackdrop';
import { StarCanvas } from './StarCanvas';
import { type FuseHandler, ForgePanel, useForgeSelection } from './StarForge';
import type { GalaxySlot } from '@/lib/starApi';
import { BonusChips, OccupancyDots, SpinIcon, Stat, ZoneIcon } from './StarUi';
import {
  CLASS_COLOR,
  CLASS_LABEL,
  formatBps,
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
const SERIF = "font-['Instrument_Serif',serif] font-normal";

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
}: Props) {
  const { star, system } = owned;
  const zones = STAR_ORBIT_ZONES[star.starClass];
  const [armedId, setArmedId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverOrbit, setHoverOrbit] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The side panel is the selected Planet or the forge; in the forge the tray picks fuse inputs. */
  const [tab, setTab] = useState<'planet' | 'forge'>('planet');
  const forge = useForgeSelection(free);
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
        target.closest('input, textarea, select, [contenteditable="true"]')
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

  const openTab = (next: 'planet' | 'forge') => {
    setArmedId(null);
    setTab(next);
  };

  const fuse: FuseHandler = (groups, slotIndex) => {
    onFuse(groups, slotIndex);
    forge.clear();
  };

  return (
    <section className="card overflow-hidden" aria-label="Star system">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-[var(--border)] px-4 py-3">
        <h2 className={`${SERIF} flex items-center gap-2 text-2xl text-[var(--text-primary)]`}>
          <Star
            className="h-5 w-5"
            style={{ color: CLASS_COLOR[star.starClass] }}
            aria-hidden="true"
          />
          {CLASS_LABEL[star.starClass]}
        </h2>
        {/* Star facts live with the Star's name, so the side panel is only about the selected Planet. */}
        <div className="order-last flex w-full flex-wrap items-center gap-x-5 gap-y-1 md:order-none md:mr-auto md:w-auto">
          <Stat icon={DiamondGem} label="Rarity" color={RARITY_COLOR[star.rarity]}>
            {star.rarity}
          </Stat>
          <Stat icon={Anchor} label="Mass">
            {star.mass}
          </Stat>
          <Stat icon={Sparkles} label="Affinity">
            {typeLabel(star.affinityType)}
          </Stat>
          <Stat icon={Zap} label="Core output per day">
            <strong>{formatMinerals(star.coreMineralsPerDayMicros)}</strong>/d
          </Stat>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            className="!px-2"
            onClick={onPrev}
            disabled={count <= 1}
            aria-label="Previous system"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <span className="telemetry min-w-10 text-center text-[var(--text-secondary)]">
            <span className="sr-only">
              System {index + 1} of {count}
            </span>
            <span aria-hidden="true">
              {index + 1}/{count}
            </span>
          </span>
          <Button
            variant="secondary"
            size="sm"
            className="!px-2"
            onClick={onNext}
            disabled={count <= 1}
            aria-label="Next system"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </header>

      <div className="relative isolate grid xl:grid-cols-[200px_minmax(0,1fr)_320px]">
        {/* -z-10: below xl the map column is order-first, which would otherwise paint it under the backdrop. */}
        <SpaceBackdrop seed={star.seed} glow={CLASS_COLOR[star.starClass]} className="-z-10" />

        <OrbitList owned={owned} now={now} selectedId={selected?.planet.id ?? null} onPick={pick} />

        <div className="relative order-first flex flex-col p-4 xl:order-none">
          {minimap && <div className="absolute right-3 top-3 z-10 w-36">{minimap}</div>}
          {/* The square plane is tilted; the box keeps only its foreshortened height. */}
          <div className="relative mx-auto aspect-[10/7] w-full max-w-[640px] [perspective:1300px]">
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
                const zoneBps =
                  armed && occupied < PLANETS_PER_ORBIT
                    ? zoneBonusBps(armed.planetType, zone)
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
                    title={`Orbit ${orbitIndex + 1}: ${zone}`}
                  >
                    <ZoneIcon zone={zone} className="h-3 w-3" />
                    <OccupancyDots
                      used={occupied}
                      total={PLANETS_PER_ORBIT}
                      color={ZONE_COLOR[zone]}
                    />
                    {zoneBps !== null && <span>{formatBps(zoneBps)}</span>}
                  </div>
                );
              })}

              <div
                className="pointer-events-none absolute left-[33%] top-[33%] w-[34%]"
                style={{ transform: UPRIGHT }}
              >
                <StarCanvas
                  seed={star.seed}
                  starClass={star.starClass}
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
                          className="group pointer-events-auto relative block w-full transition-transform duration-150 ease-out active:scale-95"
                          style={{ transform: UPRIGHT }}
                        >
                          <PlanetSprite planet={planet} animate className="w-full" />
                          {on && <span aria-hidden="true" className="star-select-ring" />}
                          <span
                            className={`pointer-events-none absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap text-[11px] transition-opacity duration-150 ease-out ${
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

          <div className="relative mt-auto flex items-center gap-3 rounded-full border border-[#7cc7ff]/15 bg-[#04050d]/70 px-3 py-1 backdrop-blur-sm">
            <p
              className="flex items-center gap-1 text-xs text-[var(--text-secondary)]"
              title="Free planets"
            >
              <PlanetsIcon className="h-4 w-4" />
              <span className="sr-only">Free planets: </span>
              {free.length}
            </p>
            {free.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {free.map((planet) => {
                  const on = forging ? forge.live.includes(planet.id) : armedId === planet.id;
                  return (
                    <li key={planet.id}>
                      <button
                        type="button"
                        draggable={!forging}
                        title={`${planet.name} · ${typeLabel(planet.planetType)}`}
                        aria-label={`${planet.name}, ${typeLabel(planet.planetType)}`}
                        aria-pressed={on}
                        disabled={forging && !on && forge.live.length >= PLANETS_PER_STAR}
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
                        className="relative grid h-12 w-12 place-items-center transition-transform duration-150 ease-out hover:-translate-y-0.5 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
                      >
                        <PlanetSprite planet={planet} animate={on} className="h-9 w-9" />
                        {on && (
                          <span
                            aria-hidden="true"
                            className="star-select-ring"
                            // Tight ring: tray slots sit close together.
                            style={{ inset: '-2px', ...(forging ? { borderColor: 'var(--accent)' } : {}) }}
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <aside className="relative space-y-4 border-t border-[var(--border)] bg-[#06070d]/55 p-4 backdrop-blur-sm xl:border-l xl:border-t-0">
          <div
            role="tablist"
            aria-label="Side panel"
            className="grid grid-cols-2 rounded-full border border-[var(--border)] p-0.5 text-sm"
          >
            {(['planet', 'forge'] as const).map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={tab === name}
                onClick={() => openTab(name)}
                className={`flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 transition-colors duration-150 ease-out ${
                  tab === name
                    ? 'bg-[var(--text-primary)] text-[#06070d]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {name === 'planet' ? (
                  <PlanetsIcon className="h-4 w-4" />
                ) : (
                  <GitMerge className="h-4 w-4" aria-hidden="true" />
                )}
                {name === 'planet' ? 'Planet' : 'Forge'}
              </button>
            ))}
          </div>

          {forging ? (
            <section role="tabpanel" aria-label="Star forge">
              <ForgePanel free={free} live={forge.live} onFuse={fuse} slots={slots} />
            </section>
          ) : armed ? (
            <PlacingPanel
              owned={owned}
              armed={armed}
              hoverOrbit={hoverOrbit}
              onHover={setHoverOrbit}
              onPlace={place}
            />
          ) : selected ? (
            <AtlasEntry
              owned={owned}
              planet={selected.planet}
              orbitIndex={selected.orbitIndex}
              zone={zones[selected.orbitIndex] as OrbitZone}
              now={now}
              onRecall={() => onRemove(selected.planet.id)}
            />
          ) : null}
          {error && (
            <p role="alert" className="text-sm text-[var(--danger)]">
              {error}
            </p>
          )}
        </aside>
      </div>
    </section>
  );
}

/** Left column: placed Planets grouped by orbit zone, StarCraft-style planet select. */
function OrbitList({
  owned,
  now,
  selectedId,
  onPick,
}: {
  owned: OwnedSystem;
  now: Date;
  selectedId: string | null;
  onPick: (planetId: string) => void;
}) {
  const zones = STAR_ORBIT_ZONES[owned.star.starClass];
  return (
    <nav className="relative border-t border-[var(--border)] bg-[#06070d]/55 p-3 backdrop-blur-sm xl:border-r xl:border-t-0">
      <h3
        className="mb-1 flex items-center gap-1.5 px-2 text-xs text-[var(--text-secondary)]"
        title="In orbit"
      >
        <PlanetsIcon className="h-4 w-4" />
        <span className="sr-only">In orbit</span>
        {owned.placements.length}
      </h3>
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
              <p className="px-2 text-xs text-[var(--text-secondary)]/50">—</p>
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
                        className={`flex w-full items-center gap-2 border-l-2 px-2 py-1 text-left transition-colors duration-150 ease-out ${
                          on
                            ? 'border-[#7cc7ff] bg-[#7cc7ff]/10'
                            : 'border-transparent hover:bg-[#7cc7ff]/5'
                        }`}
                      >
                        <PlanetSprite planet={planet} className="h-6 w-6 shrink-0" />
                        <span
                          className={`${SERIF} min-w-0 flex-1 truncate text-lg leading-tight text-[var(--text-primary)]`}
                        >
                          {planet.name}
                        </span>
                        <span className="text-xs tabular-nums text-[var(--text-secondary)]">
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
}: {
  owned: OwnedSystem;
  planet: StarPlanet;
  orbitIndex: number;
  zone: OrbitZone;
  now: Date;
  onRecall: () => void;
}) {
  const bonus = placedBonus(owned, planet.id, now);
  const spin = planetSpin(planet.seed);
  const entry = owned.placements.findIndex((item) => item.planet.id === planet.id) + 1;
  return (
    <div key={planet.id} className="star-pop space-y-3">
      {/* No plate behind the Planet: it floats over a faint projector ellipse, like the orbit map. */}
      <div className="relative mx-auto w-36 pb-4">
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
        <h3 className={`${SERIF} text-4xl leading-tight text-[var(--text-primary)]`}>
          {planet.name}
        </h3>
        <p
          className={`${SERIF} flex items-center gap-2 text-lg italic text-[var(--text-secondary)]`}
        >
          {typeLabel(planet.planetType).toLowerCase()} world, {planet.rarity.toLowerCase()}
          <SpinIcon planet={planet} />
        </p>
      </div>
      <div>
        <Leader label="Orbit bonus">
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
                    <span key={kind} title={SYNERGY_LABEL[kind]} className="text-[var(--success)]">
                      <IconComponent
                        className="h-3 w-3"
                        aria-label={SYNERGY_LABEL[kind]}
                        role="img"
                      />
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
        <Leader label="Base">{planet.baseMineralsPerDay.toString()}/d</Leader>
      </div>
      <button
        type="button"
        onClick={onRecall}
        aria-label={`Recall ${planet.name}`}
        className="flex w-full items-center justify-center gap-2 rounded-full border border-[var(--text-primary)]/70 px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--text-primary)] hover:text-[#06070d] active:scale-[0.97]"
      >
        <Undo className="h-4 w-4" aria-hidden="true" />
        Recall
      </button>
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
}: {
  owned: OwnedSystem;
  armed: StarPlanet;
  hoverOrbit: number | null;
  onHover: (orbitIndex: number | null) => void;
  onPlace: (planetId: string, orbitIndex: number) => void;
}) {
  const { system } = owned;
  const zones = STAR_ORBIT_ZONES[owned.star.starClass];
  return (
    <div className="star-pop rounded-xl border border-[#7cc7ff]/40 bg-[var(--surface-raised)] p-3">
      <p className="mb-2 flex items-center gap-2 text-sm text-[var(--text-primary)]">
        <PlanetSprite planet={armed} animate className="h-8 w-8" />
        <strong className={`${SERIF} text-xl`}>
          <span className="sr-only">Placing </span>
          {armed.name}
        </strong>
        <span className="text-xs text-[var(--text-secondary)]">{typeLabel(armed.planetType)}</span>
        <SpinIcon planet={armed} />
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
                disabled={!preview}
                onClick={() => onPlace(armed.id, orbitIndex)}
                onPointerEnter={() => onHover(orbitIndex)}
                onPointerLeave={() => onHover(null)}
                onFocus={() => onHover(orbitIndex)}
                onBlur={() => onHover(null)}
                className={`w-full rounded-lg border px-2.5 py-1.5 text-left text-xs transition-[border-color,background-color] duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-40 ${
                  hoverOrbit === orbitIndex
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
                      <span
                        className="ml-1 text-[var(--success)]"
                        title={`Boosts ${preview.gainedByOthers} neighbour(s)`}
                      >
                        ↑{preview.gainedByOthers}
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
