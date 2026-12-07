import { Star } from 'pixelarticons/react/Star.js';
import type { GalaxySlot } from '@/lib/starApi';
import { type OwnedSystem, starPosition } from '@/lib/starSystems';
import { SpaceBackdrop } from './SpaceBackdrop';
import { CLASS_COLOR, CLASS_LABEL } from './starLabels';

/**
 * The wallet's Stars as dots, colour from their class. With the shared map (`slots`) a Star sits on its
 * slot and other players' Stars show as faint dots; without it (demo) position comes from the seed.
 */
export function GalaxyMap({
  systems,
  selected,
  onSelect,
  className = 'h-40',
  slots,
}: {
  systems: readonly OwnedSystem[];
  selected: number;
  onSelect: (index: number) => void;
  className?: string;
  slots?: readonly GalaxySlot[] | null;
}) {
  const own = new Set(systems.map(({ star }) => star.seed.toLowerCase()));
  const slotOf = (seed: string) =>
    slots?.find((slot) => slot.star?.seed.toLowerCase() === seed.toLowerCase());
  const place = (x: number, y: number) => ({ left: `${6 + x * 88}%`, top: `${28 + y * 62}%` });
  return (
    <section className={`card relative overflow-hidden ${className}`} aria-label="Galaxy map">
      <SpaceBackdrop seed="0x6a1a7" />
      <p className="absolute left-2 top-1.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
        <Star className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Galaxy map, {systems.length} stars</span>
        <span aria-hidden="true">{systems.length}</span>
      </p>
      {slots?.map((slot) =>
        slot.star && !own.has(slot.star.seed.toLowerCase()) ? (
          <span
            key={slot.slotIndex}
            aria-hidden="true"
            className="absolute block h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40"
            style={{
              ...place(slot.x, slot.y),
              background: CLASS_COLOR[slot.star.starClass as keyof typeof CLASS_COLOR] ?? '#fff',
            }}
          />
        ) : null,
      )}
      {systems.map(({ star }, index) => {
        const { x, y } = slotOf(star.seed) ?? starPosition(star.seed);
        const color = CLASS_COLOR[star.starClass];
        const active = index === selected;
        return (
          <button
            key={star.seed}
            type="button"
            onClick={() => onSelect(index)}
            aria-label={`${CLASS_LABEL[star.starClass]}, ${star.rarity}`}
            aria-current={active ? 'true' : undefined}
            className="absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full transition-transform duration-150 ease-out active:scale-90"
            style={place(x, y)}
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
