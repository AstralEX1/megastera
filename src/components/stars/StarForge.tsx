import { DiamondGem } from 'pixelarticons/react/DiamondGem.js';
import { GitMerge } from 'pixelarticons/react/GitMerge.js';
import { Sparkles } from 'pixelarticons/react/Sparkles.js';
import { Star } from 'pixelarticons/react/Star.js';
import { Zap } from 'pixelarticons/react/Zap.js';
import { useMemo, useState } from 'react';
import { ChevronLeft } from 'pixelarticons/react/ChevronLeft.js';
import { ChevronRight } from 'pixelarticons/react/ChevronRight.js';
import { Button } from '@/components/common/Button';
import { formatMinerals } from '@/lib/minerals';
import {
  bulkFusionPreview,
  type FusionPreview,
  forgePreview,
  type StarPlanet,
  toggleForgeSelection,
} from '@/lib/starSystems';
import type { GalaxySlot } from '@/lib/starApi';
import { PLANETS_PER_STAR, STAR_RARITIES } from '../../../shared/stars';
import { PlanetSprite } from './PlanetSprite';
import { SpaceBackdrop } from './SpaceBackdrop';
import { StarCanvas } from './StarCanvas';
import { SpinIcon, Stat } from './StarUi';
import { CLASS_COLOR, CLASS_LABEL, RARITY_COLOR, typeLabel } from './starLabels';

const ODDS_TOTAL = PLANETS_PER_STAR * 100;

function OutputDelta({ preview }: { preview: FusionPreview }) {
  const delta = preview.coreMicros - preview.planetsMicros;
  return (
    <span
      className={delta >= 0n ? 'text-[var(--success)]' : 'text-[var(--warning)]'}
      title="Change vs. the planets now"
    >
      {delta >= 0n ? '+' : '−'}
      {formatMinerals(delta >= 0n ? delta : -delta)}
    </span>
  );
}

/** Fuse picker state shared by the standalone forge and the system panel's Forge tab. */
export function useForgeSelection(free: readonly StarPlanet[]) {
  const [selected, setSelected] = useState<string[]>([]);
  const live = selected.filter((id) => free.some((planet) => planet.id === id));
  return {
    live,
    toggle: (planetId: string) => setSelected(toggleForgeSelection(live, planetId)),
    clear: () => setSelected([]),
  };
}

export type FuseHandler = (groups: string[][], slotIndex?: number) => void;

/** Where the new Star will sit on the shared map; taken slots show, free ones are pickable. */
function SlotPicker({
  slots,
  value,
  onChange,
}: {
  slots: readonly GalaxySlot[];
  value: number | null;
  onChange: (slotIndex: number) => void;
}) {
  const freeSlots = slots.filter((slot) => !slot.star);
  const at = freeSlots.findIndex((slot) => slot.slotIndex === value);
  const step = (delta: number) => {
    const next = freeSlots[(at + delta + freeSlots.length) % freeSlots.length];
    if (next) onChange(next.slotIndex);
  };
  const chosen = slots.find((slot) => slot.slotIndex === value);
  return (
    <div className="space-y-1.5">
      <svg viewBox="0 0 100 100" className="mx-auto block aspect-square w-40" role="img" aria-label="Galaxy slots">
        {slots.map((slot) => {
          const color = slot.star ? (CLASS_COLOR[slot.star.starClass as keyof typeof CLASS_COLOR] ?? '#fff') : '#7cc7ff';
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: pointer shortcut; the arrow buttons below are the keyboard path
            <circle
              key={slot.slotIndex}
              cx={4 + slot.x * 92}
              cy={4 + slot.y * 92}
              r={slot.slotIndex === value ? 2.2 : slot.star ? 1.4 : 0.9}
              fill={slot.slotIndex === value ? 'var(--accent)' : color}
              fillOpacity={slot.star || slot.slotIndex === value ? 1 : 0.35}
              className={slot.star ? undefined : 'cursor-pointer'}
              onClick={slot.star ? undefined : () => onChange(slot.slotIndex)}
            />
          );
        })}
      </svg>
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
        <Button variant="secondary" size="sm" className="!px-2" onClick={() => step(-1)} disabled={freeSlots.length === 0} aria-label="Previous free slot">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <span role="status">{chosen ? `Slot ${chosen.slotIndex + 1}` : 'No free slot'} · {freeSlots.length} free</span>
        <Button variant="secondary" size="sm" className="!px-2" onClick={() => step(1)} disabled={freeSlots.length === 0} aria-label="Next free slot">
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/**
 * Five slots, live preview with odds, Fuse, and Fuse all: everything but the picker itself.
 * With `slots` (server stars) the Star also needs a free map slot, and Fuse all is off: every Star needs its own slot.
 */
export function ForgePanel({
  free,
  live,
  onFuse,
  slots,
}: {
  free: readonly StarPlanet[];
  live: readonly string[];
  onFuse: FuseHandler;
  slots?: readonly GalaxySlot[] | null;
}) {
  const preview = forgePreview(free, live);
  const bulk = useMemo(() => bulkFusionPreview(free), [free]);
  const [slotChoice, setSlotChoice] = useState<number | null>(null);
  // Default to the innermost free slot (lowest index = galaxy core); a taken choice falls back too.
  const slotIndex = slots
    ? (slots.find((slot) => slot.slotIndex === slotChoice && !slot.star) ?? slots.find((slot) => !slot.star))?.slotIndex ?? null
    : null;
  const picked = live.flatMap((id) => free.filter((planet) => planet.id === id));

  return (
    <div className="space-y-3">
      <div
        className="flex items-center gap-1"
        role="status"
        aria-label={`${live.length} of ${PLANETS_PER_STAR} selected`}
      >
        {Array.from({ length: PLANETS_PER_STAR }, (_, slot) => {
          const planet = picked[slot];
          return (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed-size slot row
              key={slot}
              className={`grid h-9 w-9 place-items-center rounded-full ${planet ? '' : 'border border-dashed border-[var(--border-strong)]'}`}
            >
              {planet && <PlanetSprite planet={planet} className="h-9 w-9" />}
            </span>
          );
        })}
      </div>

      {preview ? (
        <div key={preview.star.seed} className="star-pop space-y-3">
          <StarCanvas
            seed={preview.star.seed}
            starClass={preview.star.starClass}
            rarity={preview.star.rarity}
            className="mx-auto w-36"
          />
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            <Stat icon={Star} label="Class" color={CLASS_COLOR[preview.star.starClass]}>
              {CLASS_LABEL[preview.star.starClass]}
            </Stat>
            <Stat icon={Sparkles} label="Affinity">
              {typeLabel(preview.star.affinityType)}
            </Stat>
            <Stat icon={Zap} label="Core output per day">
              <strong>{formatMinerals(preview.coreMicros)}</strong>/d{' '}
              <OutputDelta preview={preview} />
            </Stat>
          </div>
          <ul className="space-y-1" aria-label="Rarity odds">
            {STAR_RARITIES.map((rarity) => {
              const pct = (preview.star.rarityOdds[rarity] / ODDS_TOTAL) * 100;
              return (
                <li
                  key={rarity}
                  className="grid grid-cols-[16px_1fr_44px] items-center gap-2 text-xs"
                  title={rarity}
                >
                  <DiamondGem
                    className="h-3.5 w-3.5"
                    style={{ color: RARITY_COLOR[rarity] }}
                    aria-label={rarity}
                    role="img"
                  />
                  <span className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${pct}%`, background: RARITY_COLOR[rarity] }}
                    />
                  </span>
                  <span className="text-right text-[var(--text-secondary)]">{pct.toFixed(1)}%</span>
                </li>
              );
            })}
          </ul>
          {slots && <SlotPicker slots={slots} value={slotIndex} onChange={setSlotChoice} />}
          <Button
            className="flex w-full items-center justify-center gap-2"
            aria-label="Fuse"
            disabled={Boolean(slots) && slotIndex === null}
            onClick={() => onFuse([preview.planets.map((planet) => planet.id)], slotIndex ?? undefined)}
          >
            <GitMerge className="h-4 w-4" aria-hidden="true" />
            Fuse
          </Button>
        </div>
      ) : (
        <div className="grid min-h-32 place-items-center text-[var(--text-secondary)]">
          <GitMerge
            className="h-10 w-10 opacity-40"
            aria-label={`Pick ${PLANETS_PER_STAR - live.length} more`}
            role="img"
          />
        </div>
      )}

      {!slots && bulk.groups.length > 0 && (
        <div className="space-y-2 border-t border-[var(--border)] pt-3">
          <Button
            variant="secondary"
            size="sm"
            className="flex w-full items-center justify-center gap-2"
            title={
              bulk.remainder.length > 0 ? `${bulk.remainder.length} planet(s) stay free` : undefined
            }
            onClick={() =>
              onFuse(bulk.groups.map((group) => group.planets.map((planet) => planet.id)))
            }
          >
            <GitMerge className="h-4 w-4" aria-hidden="true" />
            Fuse all ×{bulk.groups.length}
          </Button>
          <ul className="space-y-1.5" aria-label="Fuse all preview">
            {bulk.groups.map((group) => (
              <li key={group.star.seed} className="flex items-center gap-2 text-xs">
                <Star
                  className="h-4 w-4 shrink-0"
                  style={{ color: CLASS_COLOR[group.star.starClass] }}
                  aria-label={CLASS_LABEL[group.star.starClass]}
                  role="img"
                />
                <DiamondGem
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: RARITY_COLOR[group.star.rarity] }}
                  aria-label={group.star.rarity}
                  role="img"
                />
                <span className="flex min-w-0 flex-1 -space-x-1.5">
                  {group.planets.map((planet) => (
                    <PlanetSprite key={planet.id} planet={planet} className="h-6 w-6" />
                  ))}
                </span>
                <span className="text-right">
                  <span className="flex items-center justify-end gap-0.5 text-[var(--text-primary)]">
                    <Zap className="h-3 w-3" aria-hidden="true" />
                    {formatMinerals(group.coreMicros)}
                  </span>
                  <OutputDelta preview={group} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Standalone forge for a wallet with no Star yet; once a system exists the forge lives in its side panel. */
export function StarForge({
  free,
  onFuse,
  slots,
}: {
  free: readonly StarPlanet[];
  onFuse: FuseHandler;
  slots?: readonly GalaxySlot[] | null;
}) {
  const { live, toggle, clear } = useForgeSelection(free);
  const fuse: FuseHandler = (groups, slotIndex) => {
    onFuse(groups, slotIndex);
    clear();
  };

  return (
    <section className="card" aria-label="Star forge">
      <header className="border-b border-[var(--border)] px-4 py-3">
        <h2 className="font-['Instrument_Serif',serif] font-normal flex items-center gap-2 text-2xl text-[var(--text-primary)]">
          <GitMerge className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
          Star forge
        </h2>
      </header>
      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        {free.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">No free planets.</p>
        ) : (
          <ul className="grid content-start grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {free.map((planet) => {
              const on = live.includes(planet.id);
              return (
                <li key={planet.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={`${planet.name}, ${typeLabel(planet.planetType)}, ${planet.rarity}`}
                    disabled={!on && live.length >= PLANETS_PER_STAR}
                    onClick={() => toggle(planet.id)}
                    className={`flex w-full items-center gap-2 rounded-lg border p-2 text-left text-xs transition-[border-color,background-color,transform] duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 ${
                      on
                        ? 'border-[var(--accent)] bg-[var(--surface-hover)]'
                        : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <PlanetSprite planet={planet} animate={on} className="h-11 w-11 shrink-0" />
                    <span className="min-w-0">
                      <span className="font-['Instrument_Serif',serif] font-normal flex items-center gap-1 truncate text-base text-[var(--text-primary)]">
                        <DiamondGem
                          className="h-3 w-3 shrink-0"
                          style={{
                            color: RARITY_COLOR[planet.rarity as keyof typeof RARITY_COLOR],
                          }}
                          aria-hidden="true"
                        />
                        {planet.name}
                      </span>
                      <span className="block text-[var(--text-secondary)]">
                        {typeLabel(planet.planetType)}
                      </span>
                      <span className="flex items-center gap-0.5 text-[var(--text-secondary)]">
                        <Zap className="h-3 w-3" aria-hidden="true" />
                        {planet.baseMineralsPerDay.toString()}
                        <span className="ml-1.5">
                          <SpinIcon planet={planet} className="h-3 w-3" />
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="relative overflow-hidden rounded-xl border border-[var(--border)] p-3">
          <SpaceBackdrop seed="0x5eed" />
          <div className="relative">
            <ForgePanel free={free} live={live} onFuse={fuse} slots={slots} />
          </div>
        </div>
      </div>
    </section>
  );
}
