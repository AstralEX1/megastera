import { ChevronLeft } from 'pixelarticons/react/ChevronLeft.js';
import { ChevronRight } from 'pixelarticons/react/ChevronRight.js';
import { DiamondGem } from 'pixelarticons/react/DiamondGem.js';
import { Hourglass } from 'pixelarticons/react/Hourglass.js';
import { Anchor } from 'pixelarticons/react/Anchor.js';
import { Sparkles } from 'pixelarticons/react/Sparkles.js';
import { Star } from 'pixelarticons/react/Star.js';
import { Undo } from 'pixelarticons/react/Undo.js';
import { Zap } from 'pixelarticons/react/Zap.js';
import { type CSSProperties, type DragEvent, useEffect, useState } from 'react';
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
import { PLANETS_PER_ORBIT, STAR_ORBIT_ZONES, zoneBonusBps } from '../../../shared/stars';
import { PlanetSprite } from './PlanetSprite';
import { SpaceBackdrop } from './SpaceBackdrop';
import { StarCanvas } from './StarCanvas';
import { BonusChips, OccupancyDots, Stat, ZoneIcon } from './StarUi';
import { CLASS_COLOR, CLASS_LABEL, formatBps, RARITY_COLOR, typeLabel, ZONE_COLOR } from './starLabels';

const INNER_R = 16;
const OUTER_R = 47;
/** Innermost orbit period; outer ones follow Kepler's third law (T ∝ r^1.5). */
const BASE_PERIOD_S = 28;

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
};

export function StarSystemView({ owned, free, now, index, count, onPrev, onNext, onPlace, onRemove }: Props) {
  const { star, system } = owned;
  const zones = STAR_ORBIT_ZONES[star.starClass];
  const [armedId, setArmedId] = useState<string | null>(null);
  const [hoverOrbit, setHoverOrbit] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const armed = free.find((planet) => planet.id === armedId) ?? null;

  useEffect(() => {
    if (count <= 1) return;
    const onKey = (event: KeyboardEvent) => {
      const { target } = event;
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowLeft') onPrev();
      if (event.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, onPrev, onNext]);

  const place = (planetId: string, orbitIndex: number) => {
    const message = onPlace(planetId, orbitIndex);
    setError(message);
    if (!message) {
      setArmedId(null);
      setHoverOrbit(null);
    }
  };

  const onDrop = (event: DragEvent, orbitIndex: number) => {
    event.preventDefault();
    const planetId = event.dataTransfer.getData('text/plain') || armedId;
    if (planetId) place(planetId, orbitIndex);
  };

  return (
    <section className="card overflow-hidden" aria-label="Star system">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <h2 className="flex items-center gap-2 font-hud text-lg font-semibold text-[var(--text-primary)]">
          <Star className="h-5 w-5" style={{ color: CLASS_COLOR[star.starClass] }} aria-hidden="true" />
          {CLASS_LABEL[star.starClass]}
          <DiamondGem className="h-4 w-4" style={{ color: RARITY_COLOR[star.rarity] }} aria-label={star.rarity} role="img" />
        </h2>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" className="!px-2" onClick={onPrev} disabled={count <= 1} aria-label="Previous system">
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
          <Button variant="secondary" size="sm" className="!px-2" onClick={onNext} disabled={count <= 1} aria-label="Next system">
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </header>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative overflow-hidden p-4">
          <SpaceBackdrop seed={star.seed} glow={CLASS_COLOR[star.starClass]} />
          <div className="relative mx-auto aspect-square w-full max-w-[560px]">
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" role="img" aria-label="Orbits">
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
                      stroke={ZONE_COLOR[zone]}
                      strokeWidth={lit ? 0.9 : 0.25}
                      strokeOpacity={lit ? 1 : armed && full ? 0.12 : 0.38}
                      strokeDasharray={full || lit ? undefined : '0.8 0.8'}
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
              const zoneBps = armed && occupied < PLANETS_PER_ORBIT ? zoneBonusBps(armed.planetType, zone) : null;
              return (
                <div
                  key={`label-${zone}-${r}`}
                  className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-sm bg-[#04050d]/80 px-1 py-0.5 text-[10px] font-semibold"
                  style={{ left: '50%', top: `${50 - r}%`, color: ZONE_COLOR[zone] }}
                  title={`Orbit ${orbitIndex + 1}: ${zone}`}
                >
                  <ZoneIcon zone={zone} className="h-3 w-3" />
                  <OccupancyDots used={occupied} total={PLANETS_PER_ORBIT} color={ZONE_COLOR[zone]} />
                  {zoneBps !== null && <span>{formatBps(zoneBps)}</span>}
                </div>
              );
            })}

            <div className="pointer-events-none absolute left-[31%] top-[31%] w-[38%]">
              <StarCanvas seed={star.seed} starClass={star.starClass} rarity={star.rarity} className="w-full" />
            </div>

            {owned.placements.map(({ planet, orbitIndex }) => {
              const r = orbitRadius(orbitIndex, zones.length);
              const period = BASE_PERIOD_S * (r / INNER_R) ** 1.5;
              const timing = {
                '--orbit-period': `${period.toFixed(2)}s`,
                '--orbit-delay': `${(-orbitPhase(planet.id) * period).toFixed(2)}s`,
              } as CSSProperties;
              return (
                <div key={planet.id} className="star-orbit pointer-events-none absolute inset-0" style={timing}>
                  <div
                    className="absolute w-[7%] -translate-x-1/2 -translate-y-1/2"
                    style={{ left: '50%', top: `${50 - r}%` }}
                  >
                    <div className="star-orbit-counter" style={timing}>
                      <PlanetSprite planet={planet} animate className="w-full" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="relative mt-4 flex items-start gap-3">
            <p className="flex items-center gap-1 pt-3 text-xs text-[var(--text-secondary)]" title="Free planets">
              <PlanetsIcon className="h-4 w-4" />
              <span className="sr-only">Free planets: </span>
              {free.length}
            </p>
            {free.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {free.map((planet) => (
                  <li key={planet.id}>
                    <button
                      type="button"
                      draggable
                      title={`${planet.name} · ${typeLabel(planet.planetType)}`}
                      aria-label={`${planet.name}, ${typeLabel(planet.planetType)}`}
                      aria-pressed={armedId === planet.id}
                      onClick={() => setArmedId((current) => (current === planet.id ? null : planet.id))}
                      onDragStart={(event) => {
                        setArmedId(planet.id);
                        event.dataTransfer.setData('text/plain', planet.id);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                      className={`grid h-12 w-12 place-items-center rounded-lg border transition-[border-color,background-color,transform] duration-150 ease-out active:scale-[0.94] ${
                        armedId === planet.id
                          ? 'border-[var(--accent)] bg-white/10'
                          : 'border-transparent hover:border-[var(--border-strong)] hover:bg-white/5'
                      }`}
                    >
                      <PlanetSprite planet={planet} animate={armedId === planet.id} className="h-8 w-8" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <aside className="space-y-4 border-t border-[var(--border)] p-4 lg:border-l lg:border-t-0">
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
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

          {armed ? (
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--surface-raised)] p-3">
              <p className="mb-2 flex items-center gap-2 text-sm text-[var(--text-primary)]">
                <PlanetSprite planet={armed} animate className="h-8 w-8" />
                <strong>
                  <span className="sr-only">Placing </span>
                  {armed.name}
                </strong>
                <span className="text-xs text-[var(--text-secondary)]">{typeLabel(armed.planetType)}</span>
              </p>
              <ul className="space-y-1.5">
                {zones.map((zone, orbitIndex) => {
                  const preview = placementPreview(system, armed, orbitIndex);
                  const occupied = orbitOccupancy(system, orbitIndex);
                  return (
                    <li key={`${zone}-${orbitRadius(orbitIndex, zones.length)}`}>
                      <button
                        type="button"
                        aria-label={`Orbit ${orbitIndex + 1}, ${zone}${preview ? `, ${formatBps(preview.bonus.totalBps)}` : ', full'}`}
                        disabled={!preview}
                        onClick={() => place(armed.id, orbitIndex)}
                        onPointerEnter={() => setHoverOrbit(orbitIndex)}
                        onPointerLeave={() => setHoverOrbit(null)}
                        onFocus={() => setHoverOrbit(orbitIndex)}
                        onBlur={() => setHoverOrbit(null)}
                        className={`w-full rounded-lg border px-2.5 py-1.5 text-left text-xs transition-[border-color,background-color] duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-40 ${
                          hoverOrbit === orbitIndex ? 'border-[var(--accent)] bg-[var(--surface-hover)]' : 'border-[var(--border)]'
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5" style={{ color: ZONE_COLOR[zone] }}>
                            <span className="telemetry w-3 text-[var(--text-secondary)]">{orbitIndex + 1}</span>
                            <ZoneIcon zone={zone} />
                            <OccupancyDots used={occupied} total={PLANETS_PER_ORBIT} color={ZONE_COLOR[zone]} />
                          </span>
                          {preview && <BonusChips bonus={preview.bonus} zone={zone} />}
                          <span className="font-semibold text-[var(--text-primary)]">
                            {preview ? formatBps(preview.bonus.totalBps) : '—'}
                            {preview && preview.gainedByOthers > 0 && (
                              <span className="ml-1 text-[var(--success)]" title={`Boosts ${preview.gainedByOthers} neighbour(s)`}>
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
          ) : null}
          {error && (
            <p role="alert" className="text-sm text-[var(--danger)]">
              {error}
            </p>
          )}

          <div>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]" title="In orbit">
              <PlanetsIcon className="h-4 w-4" />
              <span className="sr-only">In orbit</span>
              {owned.placements.length}
            </h3>
            <ul className="space-y-2">
              {owned.placements.map(({ planet, orbitIndex }) => {
                const bonus = placedBonus(owned, planet.id, now);
                const zone = zones[orbitIndex];
                return (
                  <li key={planet.id} className="flex items-center gap-2 rounded-lg border border-[var(--border)] p-1.5 text-xs">
                    <PlanetSprite planet={planet} className="h-9 w-9 shrink-0" />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-[var(--text-primary)]" title={typeLabel(planet.planetType)}>
                          {planet.name}
                        </span>
                        {zone && <ZoneIcon zone={zone} className="h-3 w-3 shrink-0" />}
                      </div>
                      {bonus.inTransfer ? (
                        <span className="flex items-center gap-1 text-[var(--text-secondary)]" title="Hohmann transfer: no orbit bonus yet">
                          <Hourglass className="h-3 w-3" aria-hidden="true" />
                          In transfer
                        </span>
                      ) : (
                        zone && <BonusChips bonus={bonus} zone={zone} />
                      )}
                    </div>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {bonus.inTransfer ? '—' : formatBps(bonus.totalBps)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemove(planet.id)}
                      title="Recall"
                      className="grid h-7 w-7 place-items-center rounded text-[var(--text-secondary)] transition-colors duration-150 hover:bg-white/5 hover:text-[var(--text-primary)]"
                      aria-label={`Recall ${planet.name}`}
                    >
                      <Undo className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>
    </section>
  );
}
