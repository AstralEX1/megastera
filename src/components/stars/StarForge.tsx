import { ChevronLeft } from 'pixelarticons/react/ChevronLeft.js';
import { ChevronRight } from 'pixelarticons/react/ChevronRight.js';
import { DiamondGem } from 'pixelarticons/react/DiamondGem.js';
import { GitMerge } from 'pixelarticons/react/GitMerge.js';
import { Sparkles } from 'pixelarticons/react/Sparkles.js';
import { Star } from 'pixelarticons/react/Star.js';
import { Zap } from 'pixelarticons/react/Zap.js';
import { useMemo, useState } from 'react';
import { Button } from '@/components/common/Button';
import type { GalaxySlot } from '@/lib/starApi';
import {
  bulkFusionPreview,
  type FusionPreview,
  forgePreview,
  type StarPlanet,
  toggleForgeSelection,
} from '@/lib/starSystems';
import { PLANETS_PER_STAR, STAR_RARITIES } from '../../../shared/stars';
import { PlanetSprite } from './PlanetSprite';
import { SpaceBackdrop } from './SpaceBackdrop';
import { StarCanvas } from './StarCanvas';
import { SpinIcon, Stat } from './StarUi';
import {
  CLASS_COLOR,
  CLASS_LABEL,
  formatBasePerDay,
  formatPerDay,
  RARITY_COLOR,
  typeLabel,
} from './starLabels';

const ODDS_TOTAL = PLANETS_PER_STAR * 100;

/** Output change of a fusion in plain words: "27.4 /day less". */
function OutputDelta({ preview }: { preview: FusionPreview }) {
  const delta = preview.coreMicros - preview.planetsMicros;
  return (
    <span
      className={`whitespace-nowrap ${delta >= 0n ? 'text-[var(--success)]' : 'text-[var(--warning)]'}`}
    >
      {formatPerDay(delta >= 0n ? delta : -delta)} {delta >= 0n ? 'more' : 'less'}
    </span>
  );
}

/** Second step before planets are used up: what goes in, what comes out, and a way back. */
function ConfirmFuse({
  planets,
  stars,
  sign,
  pending,
  onConfirm,
  onCancel,
}: {
  planets: number;
  stars: number;
  sign: boolean;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <fieldset
      aria-label="Confirm fusion"
      className="star-pop space-y-2 rounded-lg border border-[var(--warning)]/50 bg-[var(--surface-raised)] p-3 text-xs text-[var(--text-secondary)]"
    >
      <p className="text-sm text-[var(--text-primary)]">
        Fuse {planets} planets into {stars === 1 ? 'one Star' : `${stars} Stars`}?
      </p>
      <p>
        The planets are used up for good: they stop producing on their own and can't be recovered.
      </p>
      {sign && <p>Your wallet will ask you to sign.</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button size="sm" onClick={onConfirm} disabled={pending} aria-busy={pending}>
          {pending ? 'Fusing…' : 'Yes, fuse'}
        </Button>
      </div>
    </fieldset>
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
      <svg
        viewBox="0 0 100 100"
        className="mx-auto block aspect-square w-40"
        role="img"
        aria-label="Galaxy slots"
      >
        {slots.map((slot) => {
          const color = slot.star
            ? (CLASS_COLOR[slot.star.starClass as keyof typeof CLASS_COLOR] ?? '#fff')
            : '#7cc7ff';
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
        <Button
          variant="secondary"
          size="sm"
          className="!px-2"
          onClick={() => step(-1)}
          disabled={freeSlots.length === 0}
          aria-label="Previous free slot"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <span role="status">
          {chosen ? `Slot ${chosen.slotIndex + 1}` : 'No free slot'} · {freeSlots.length} free
        </span>
        <Button
          variant="secondary"
          size="sm"
          className="!px-2"
          onClick={() => step(1)}
          disabled={freeSlots.length === 0}
          aria-label="Next free slot"
        >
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
  onToggle,
  slots,
  pending = false,
}: {
  free: readonly StarPlanet[];
  live: readonly string[];
  onFuse: FuseHandler;
  /** Tapping a picked planet in the slot row takes it back out. */
  onToggle?: (planetId: string) => void;
  slots?: readonly GalaxySlot[] | null;
  /** A fusion request is in flight (server mode): no second submit. */
  pending?: boolean;
}) {
  const preview = forgePreview(free, live);
  const bulk = useMemo(() => bulkFusionPreview(free), [free]);
  const [slotChoice, setSlotChoice] = useState<number | null>(null);
  // What the confirm step is open for: a preview's star seed, or 'all'. A changed pick closes it.
  const [confirming, setConfirming] = useState<string | null>(null);
  // Default to the innermost free slot (lowest index = galaxy core); a taken choice falls back too.
  const slotIndex = slots
    ? ((
        slots.find((slot) => slot.slotIndex === slotChoice && !slot.star) ??
        slots.find((slot) => !slot.star)
      )?.slotIndex ?? null)
    : null;
  const picked = live.flatMap((id) => free.filter((planet) => planet.id === id));
  const bulkPlanets = bulk.groups.length * PLANETS_PER_STAR;

  return (
    <div className="space-y-3">
      <div
        className="flex items-center gap-1"
        role="status"
        aria-label={`${live.length} of ${PLANETS_PER_STAR} selected`}
      >
        {Array.from({ length: PLANETS_PER_STAR }, (_, slot) => {
          const planet = picked[slot];
          const ring = `grid h-11 w-11 place-items-center rounded-full ${planet ? '' : 'border border-dashed border-[var(--border-strong)]'}`;
          return planet && onToggle ? (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed-size slot row
              key={slot}
              type="button"
              aria-label={`Remove ${planet.name}`}
              title={`Remove ${planet.name}`}
              disabled={pending}
              onClick={() => onToggle(planet.id)}
              className={`${ring} transition-transform duration-150 ease-out active:scale-[0.94]`}
            >
              <PlanetSprite planet={planet} className="h-9 w-9" />
            </button>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed-size slot row
            <span key={slot} className={ring}>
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
            mass={preview.star.mass}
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
            <Stat icon={DiamondGem} label="Rarity" color={RARITY_COLOR[preview.star.rarity]}>
              <strong>{preview.star.rarity}</strong> star
            </Stat>
          </div>
          <div
            title="Core output per day"
            className="space-y-0.5 text-xs text-[var(--text-secondary)]"
          >
            <p>Daily minerals</p>
            <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm text-[var(--text-primary)]">
              <span className="text-[var(--text-secondary)]">
                {formatPerDay(preview.planetsMicros)} now
              </span>
              <span aria-hidden="true">→</span>
              <span className="sr-only">becomes</span>
              <strong>{formatPerDay(preview.coreMicros)}</strong>
              <span className="text-xs">
                (<OutputDelta preview={preview} />)
              </span>
            </p>
          </div>
          <div>
            <p className="mb-1 text-xs text-[var(--text-secondary)]">
              Rarity composition of the picked planets
            </p>
            <ul className="space-y-1" aria-label="Rarity composition">
              {STAR_RARITIES.map((rarity) => {
                const pct = (preview.star.rarityOdds[rarity] / ODDS_TOTAL) * 100;
                const top = rarity === preview.star.rarity;
                return (
                  <li
                    key={rarity}
                    className={`grid grid-cols-[16px_76px_1fr_44px] items-center gap-2 text-xs ${top ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}
                  >
                    <DiamondGem
                      className="h-3.5 w-3.5"
                      style={{ color: RARITY_COLOR[rarity] }}
                      aria-hidden="true"
                    />
                    <span className={top ? 'font-semibold' : undefined}>{rarity}</span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${pct}%`, background: RARITY_COLOR[rarity] }}
                      />
                    </span>
                    <span className="text-right tabular-nums">{pct.toFixed(1)}%</span>
                  </li>
                );
              })}
            </ul>
          </div>
          {slots && <SlotPicker slots={slots} value={slotIndex} onChange={setSlotChoice} />}
          {confirming === preview.star.seed ? (
            <ConfirmFuse
              planets={PLANETS_PER_STAR}
              stars={1}
              sign={Boolean(slots)}
              pending={pending}
              onCancel={() => setConfirming(null)}
              onConfirm={() =>
                onFuse([preview.planets.map((planet) => planet.id)], slotIndex ?? undefined)
              }
            />
          ) : (
            <Button
              className="flex w-full items-center justify-center gap-2"
              disabled={pending || (Boolean(slots) && slotIndex === null)}
              onClick={() => setConfirming(preview.star.seed)}
            >
              <GitMerge className="h-4 w-4" aria-hidden="true" />
              {pending ? 'Fusing…' : `Fuse ${PLANETS_PER_STAR} planets`}
            </Button>
          )}
        </div>
      ) : (
        <div className="grid min-h-32 place-items-center content-center gap-2 text-center text-[var(--text-secondary)]">
          <GitMerge className="h-10 w-10 opacity-40" aria-hidden="true" />
          <p className="text-sm text-[var(--text-primary)]">
            {live.length === 0
              ? `Pick ${PLANETS_PER_STAR} planets to forge a Star`
              : `Pick ${PLANETS_PER_STAR - live.length} more`}
          </p>
          <p className="max-w-56 text-xs">
            Tap free planets to pick them. Fusing uses them up and makes one Star.
          </p>
        </div>
      )}

      {!slots && bulk.groups.length > 0 && (
        <div className="space-y-2 border-t border-[var(--border)] pt-3">
          {confirming === 'all' ? (
            <ConfirmFuse
              planets={bulkPlanets}
              stars={bulk.groups.length}
              sign={false}
              pending={pending}
              onCancel={() => setConfirming(null)}
              onConfirm={() => {
                setConfirming(null);
                onFuse(bulk.groups.map((group) => group.planets.map((planet) => planet.id)));
              }}
            />
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="flex w-full items-center justify-center gap-2"
              disabled={pending}
              onClick={() => setConfirming('all')}
            >
              <GitMerge className="h-4 w-4" aria-hidden="true" />
              Fuse all: {bulkPlanets} planets → {bulk.groups.length}{' '}
              {bulk.groups.length === 1 ? 'Star' : 'Stars'}
            </Button>
          )}
          {bulk.remainder.length > 0 && (
            <p className="text-xs text-[var(--text-secondary)]">
              {bulk.remainder.length} planet{bulk.remainder.length === 1 ? '' : 's'} stay free.
            </p>
          )}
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
                <span className="shrink-0 text-right">
                  <span className="block whitespace-nowrap text-[var(--text-primary)]">
                    {formatPerDay(group.coreMicros)}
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
  pending = false,
}: {
  free: readonly StarPlanet[];
  onFuse: FuseHandler;
  slots?: readonly GalaxySlot[] | null;
  pending?: boolean;
}) {
  // Fused planets leave `free`, which empties the pick; a failed request keeps it for a retry.
  const { live, toggle } = useForgeSelection(free);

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
          <p className="text-sm text-[var(--text-secondary)]">
            No free planets yet.{' '}
            <a href="/play" className="text-[var(--text-primary)] underline underline-offset-2">
              Mint planets in Play
            </a>{' '}
            to forge your first Star.
          </p>
        ) : (
          <ul className="order-last grid content-start grid-cols-2 lg:order-none gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {free.map((planet) => {
              const on = live.includes(planet.id);
              return (
                <li key={planet.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={`${planet.name}, ${typeLabel(planet.planetType)}, ${planet.rarity}`}
                    disabled={pending || (!on && live.length >= PLANETS_PER_STAR)}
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
                        {formatBasePerDay(planet.baseMineralsPerDay)}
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
            <ForgePanel
              free={free}
              live={live}
              onFuse={onFuse}
              onToggle={toggle}
              slots={slots}
              pending={pending}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
