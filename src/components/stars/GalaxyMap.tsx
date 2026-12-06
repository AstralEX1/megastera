import { Star } from 'pixelarticons/react/Star.js';
import { type OwnedSystem, starPosition } from '@/lib/starSystems';
import { SpaceBackdrop } from './SpaceBackdrop';
import { CLASS_COLOR, CLASS_LABEL } from './starLabels';

/** The wallet's Stars as dots; position comes from the Star seed, colour from its class. */
export function GalaxyMap({
  systems,
  selected,
  onSelect,
  className = 'h-40',
}: {
  systems: readonly OwnedSystem[];
  selected: number;
  onSelect: (index: number) => void;
  className?: string;
}) {
  return (
    <section className={`card relative overflow-hidden ${className}`} aria-label="Galaxy map">
      <SpaceBackdrop seed="0x6a1a7" />
      <p className="absolute left-2 top-1.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
        <Star className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Galaxy map, {systems.length} stars</span>
        <span aria-hidden="true">{systems.length}</span>
      </p>
      {systems.map(({ star }, index) => {
        const { x, y } = starPosition(star.seed);
        const color = CLASS_COLOR[star.starClass];
        const active = index === selected;
        return (
          <button
            key={star.seed}
            type="button"
            onClick={() => onSelect(index)}
            aria-label={`${CLASS_LABEL[star.starClass]}, ${star.rarity}`}
            aria-current={active ? 'true' : undefined}
            className="absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full transition-transform duration-150 ease-out active:scale-90"
            style={{ left: `${6 + x * 88}%`, top: `${28 + y * 62}%` }}
          >
            <span
              className="block rounded-full"
              style={{
                width: active ? 10 : 7,
                height: active ? 10 : 7,
                background: color,
                boxShadow: `0 0 ${active ? 14 : 8}px ${color}`,
                outline: active ? `1px solid ${color}` : undefined,
                outlineOffset: 4,
              }}
            />
          </button>
        );
      })}
    </section>
  );
}
