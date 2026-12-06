import { Sun } from 'pixelarticons/react/Sun.js';
import type { ReactNode } from 'react';
import type { StarPlanet } from '@/lib/starSystems';
import { type OrbitZone, type PlanetStarBonus, planetSpin } from '../../../shared/stars';
import {
  formatBps,
  type Icon,
  SPIN_ICON,
  SPIN_LABEL,
  SYNERGY_ICON,
  SYNERGY_LABEL,
  ZONE_COLOR,
  ZONE_ICON,
} from './starLabels';

/** Icon + value; the label lives in the tooltip and for screen readers. */
export function Stat({
  icon: IconComponent,
  label,
  color,
  children,
}: {
  icon: Icon;
  label: string;
  color?: string;
  children: ReactNode;
}) {
  return (
    <div title={label} className="flex items-center gap-2 text-sm text-[var(--text-primary)]">
      <IconComponent
        className="h-4 w-4 shrink-0"
        style={{ color: color ?? 'var(--text-secondary)' }}
        aria-hidden="true"
      />
      <span className="sr-only">{label}: </span>
      <span className="truncate" style={color ? { color } : undefined}>
        {children}
      </span>
    </div>
  );
}

export function ZoneIcon({
  zone,
  className = 'h-3.5 w-3.5',
}: {
  zone: OrbitZone;
  className?: string;
}) {
  const IconComponent = ZONE_ICON[zone];
  return (
    <IconComponent
      className={className}
      style={{ color: ZONE_COLOR[zone] }}
      aria-label={zone}
      role="img"
    />
  );
}

/** Spin gauge for a Planet; the effect is in the tooltip. */
export function SpinIcon({
  planet,
  className = 'h-3.5 w-3.5',
}: {
  planet: StarPlanet;
  className?: string;
}) {
  const spin = planetSpin(planet.seed);
  const IconComponent = SPIN_ICON[spin];
  return (
    <span
      title={SPIN_LABEL[spin]}
      className={spin === 'normal' ? 'text-[var(--text-secondary)]' : 'text-[var(--accent)]'}
    >
      <IconComponent className={className} aria-label={SPIN_LABEL[spin]} role="img" />
    </span>
  );
}

export function OccupancyDots({
  used,
  total,
  color,
}: {
  used: number;
  total: number;
  color: string;
}) {
  return (
    <span className="flex gap-0.5" role="img" aria-label={`${used} of ${total} slots used`}>
      {Array.from({ length: total }, (_, slot) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed-size slot row
          key={slot}
          className="block h-1.5 w-1.5"
          style={{
            background: slot < used ? color : 'transparent',
            boxShadow: `inset 0 0 0 1px ${color}`,
          }}
        />
      ))}
    </span>
  );
}

/** Light, zone and synergy parts of an orbit bonus as compact icon chips. */
export function BonusChips({ bonus, zone }: { bonus: PlanetStarBonus; zone: OrbitZone }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--text-secondary)]">
      <span className="flex items-center gap-0.5" title="Starlight">
        <Sun className="h-3 w-3" aria-label="Starlight" role="img" />
        {formatBps(bonus.luminosityBps)}
      </span>
      <span className="flex items-center gap-0.5" title={`Zone: ${zone}`}>
        <ZoneIcon zone={zone} className="h-3 w-3" />
        {formatBps(bonus.zoneBps)}
      </span>
      {bonus.synergies.map((kind) => {
        const IconComponent = SYNERGY_ICON[kind];
        return (
          <span key={kind} title={SYNERGY_LABEL[kind]} className="text-[var(--success)]">
            <IconComponent className="h-3 w-3" aria-label={SYNERGY_LABEL[kind]} role="img" />
          </span>
        );
      })}
    </span>
  );
}
