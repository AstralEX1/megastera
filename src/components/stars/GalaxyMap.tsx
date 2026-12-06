import { type OwnedSystem, starPosition } from '@/lib/starSystems';
import { CLASS_COLOR, CLASS_LABEL } from './starLabels';

/** The wallet's Stars as dots; position comes from the Star seed, colour from its class. */
export function GalaxyMap({
  systems,
  selected,
  onSelect,
}: {
  systems: readonly OwnedSystem[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  return (
    <section className="card relative h-40 overflow-hidden space-shell" aria-label="Galaxy map">
      <p className="telemetry absolute left-4 top-3 text-[var(--text-secondary)]">Galaxy map · {systems.length} stars</p>
      {systems.length === 0 && (
        <p className="absolute inset-0 grid place-items-center text-sm text-[var(--text-secondary)]">
          No stars yet. Fuse five planets in the forge below.
        </p>
      )}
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
