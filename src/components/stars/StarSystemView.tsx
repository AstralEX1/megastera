import { type CSSProperties, type DragEvent, useEffect, useState } from 'react';
import { Button } from '@/components/common/Button';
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
import { StarCanvas } from './StarCanvas';
import {
  CLASS_LABEL,
  formatBps,
  RARITY_COLOR,
  SYNERGY_LABEL,
  typeLabel,
  ZONE_COLOR,
} from './starLabels';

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
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <div>
          <p className="telemetry text-[var(--text-secondary)]">
            System {index + 1} of {count}
          </p>
          <h2 className="font-hud text-lg font-semibold text-[var(--text-primary)]">
            {CLASS_LABEL[star.starClass]}{' '}
            <span style={{ color: RARITY_COLOR[star.rarity] }}>· {star.rarity}</span>
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onPrev} disabled={count <= 1} aria-label="Previous system">
            ←
          </Button>
          <Button variant="secondary" size="sm" onClick={onNext} disabled={count <= 1} aria-label="Next system">
            →
          </Button>
        </div>
      </header>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="p-4">
          <div className="relative mx-auto aspect-square w-full max-w-[560px]">
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" role="img" aria-label="Orbits">
              {zones.map((zone, orbitIndex) => {
                const r = orbitRadius(orbitIndex, zones.length);
                const occupied = orbitOccupancy(system, orbitIndex);
                const full = occupied >= PLANETS_PER_ORBIT;
                const zoneBps = armed ? zoneBonusBps(armed.planetType, zone) : null;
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
                    <text
                      x="50"
                      y={50 - r - 0.9}
                      textAnchor="middle"
                      fontSize="2.1"
                      fill={ZONE_COLOR[zone]}
                      fillOpacity={lit ? 1 : 0.75}
                      className="select-none"
                      style={{ fontFamily: '"JetBrains Mono", ui-monospace, monospace', letterSpacing: '0.08em' }}
                    >
                      {zone.toUpperCase()} {occupied}/{PLANETS_PER_ORBIT}
                      {zoneBps !== null && !full ? ` ${formatBps(zoneBps)}` : ''}
                    </text>
                  </g>
                );
              })}
            </svg>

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
                      <PlanetSprite planet={planet} className="ring-1 ring-white/10" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4">
            <p className="telemetry mb-2 text-[var(--text-secondary)]">
              Free planets ({free.length}) · drag onto an orbit or tap to pick
            </p>
            {free.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">Every planet is fused or already in orbit.</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {free.map((planet) => (
                  <li key={planet.id}>
                    <button
                      type="button"
                      draggable
                      aria-pressed={armedId === planet.id}
                      onClick={() => setArmedId((current) => (current === planet.id ? null : planet.id))}
                      onDragStart={(event) => {
                        setArmedId(planet.id);
                        event.dataTransfer.setData('text/plain', planet.id);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs transition-[border-color,background-color,transform] duration-150 ease-out active:scale-[0.97] ${
                        armedId === planet.id
                          ? 'border-[var(--accent)] bg-[var(--surface-hover)]'
                          : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <PlanetSprite planet={planet} className="h-7 w-7 shrink-0" />
                      <span>
                        <span className="block font-semibold text-[var(--text-primary)]">{planet.name}</span>
                        <span className="text-[var(--text-secondary)]">{typeLabel(planet.planetType)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <aside className="space-y-4 border-t border-[var(--border)] p-4 lg:border-l lg:border-t-0">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <dt className="text-[var(--text-secondary)]">Class</dt>
            <dd className="text-right text-[var(--text-primary)]">{CLASS_LABEL[star.starClass]}</dd>
            <dt className="text-[var(--text-secondary)]">Rarity</dt>
            <dd className="text-right" style={{ color: RARITY_COLOR[star.rarity] }}>{star.rarity}</dd>
            <dt className="text-[var(--text-secondary)]">Mass</dt>
            <dd className="text-right text-[var(--text-primary)]">{star.mass}</dd>
            <dt className="text-[var(--text-secondary)]">Affinity</dt>
            <dd className="text-right text-[var(--text-primary)]">{typeLabel(star.affinityType)}</dd>
            <dt className="text-[var(--text-secondary)]">Core output</dt>
            <dd className="text-right font-semibold text-[var(--text-primary)]">
              {formatMinerals(star.coreMineralsPerDayMicros)}/day
            </dd>
          </dl>

          {armed ? (
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--surface-raised)] p-3">
              <p className="mb-2 text-sm text-[var(--text-primary)]">
                Placing <strong>{armed.name}</strong> ({typeLabel(armed.planetType)})
              </p>
              <ul className="space-y-1.5">
                {zones.map((zone, orbitIndex) => {
                  const preview = placementPreview(system, armed, orbitIndex);
                  const occupied = orbitOccupancy(system, orbitIndex);
                  return (
                    <li key={`${zone}-${orbitRadius(orbitIndex, zones.length)}`}>
                      <button
                        type="button"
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
                        <span className="flex justify-between gap-2">
                          <span style={{ color: ZONE_COLOR[zone] }}>
                            Orbit {orbitIndex + 1} · {zone} · {occupied}/{PLANETS_PER_ORBIT}
                          </span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {preview ? formatBps(preview.bonus.totalBps) : 'Full'}
                          </span>
                        </span>
                        {preview && (
                          <span className="mt-0.5 block text-[var(--text-secondary)]">
                            Zone {formatBps(preview.bonus.zoneBps)} · Light {formatBps(preview.bonus.luminosityBps)}
                            {preview.bonus.synergies.length > 0 &&
                              ` · ${preview.bonus.synergies.map((kind) => SYNERGY_LABEL[kind]).join(', ')}`}
                            {preview.gainedByOthers > 0 && ` · boosts ${preview.gainedByOthers} neighbour(s)`}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">
              Pick a free planet to see the zone bonus and synergies on each orbit.
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-[var(--danger)]">
              {error}
            </p>
          )}

          <div>
            <h3 className="telemetry mb-2 text-[var(--text-secondary)]">In orbit ({owned.placements.length})</h3>
            <ul className="space-y-2">
              {owned.placements.map(({ planet, orbitIndex }) => {
                const bonus = placedBonus(owned, planet.id, now);
                const zone = zones[orbitIndex];
                return (
                  <li key={planet.id} className="flex gap-2 rounded-lg border border-[var(--border)] p-2 text-xs">
                    <PlanetSprite planet={planet} className="h-8 w-8 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-semibold text-[var(--text-primary)]">{planet.name}</span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {bonus.inTransfer ? 'In transfer' : formatBps(bonus.totalBps)}
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)]">
                        {typeLabel(planet.planetType)} · orbit {orbitIndex + 1}{' '}
                        <span style={{ color: zone ? ZONE_COLOR[zone] : undefined }}>{zone}</span>
                      </p>
                      {!bonus.inTransfer && (
                        <p className="text-[var(--text-secondary)]">
                          Light {formatBps(bonus.luminosityBps)} · Zone {formatBps(bonus.zoneBps)} · Synergy{' '}
                          {formatBps(bonus.synergyBps)}
                          {bonus.synergies.length > 0 &&
                            ` (${bonus.synergies.map((kind) => SYNERGY_LABEL[kind]).join(', ')})`}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(planet.id)}
                      className="self-start rounded px-1.5 py-0.5 text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--text-primary)]"
                      aria-label={`Recall ${planet.name}`}
                    >
                      Recall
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
