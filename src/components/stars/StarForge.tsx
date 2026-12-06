import { useMemo, useState } from 'react';
import { Button } from '@/components/common/Button';
import { formatMinerals } from '@/lib/minerals';
import {
  bulkFusionPreview,
  type FusionPreview,
  forgePreview,
  type StarPlanet,
  toggleForgeSelection,
} from '@/lib/starSystems';
import { PLANETS_PER_STAR, STAR_RARITIES } from '../../../shared/stars';
import { PlanetSprite } from './PlanetSprite';
import { StarCanvas } from './StarCanvas';
import { CLASS_COLOR, CLASS_LABEL, RARITY_COLOR, typeLabel } from './starLabels';

const ODDS_TOTAL = PLANETS_PER_STAR * 100;

function OutputDelta({ preview }: { preview: FusionPreview }) {
  const delta = preview.coreMicros - preview.planetsMicros;
  return (
    <span className={delta >= 0n ? 'text-[var(--success)]' : 'text-[var(--warning)]'}>
      {delta >= 0n ? '+' : '−'}
      {formatMinerals(delta >= 0n ? delta : -delta)}/day
    </span>
  );
}

export function StarForge({
  free,
  onFuse,
}: {
  free: readonly StarPlanet[];
  onFuse: (groups: string[][]) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const live = selected.filter((id) => free.some((planet) => planet.id === id));
  const preview = forgePreview(free, live);
  const bulk = useMemo(() => bulkFusionPreview(free), [free]);

  const fuse = (groups: string[][]) => {
    onFuse(groups);
    setSelected([]);
  };

  return (
    <section className="card" aria-label="Star forge">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <div>
          <p className="telemetry text-[var(--text-secondary)]">Star forge</p>
          <h2 className="font-hud text-lg font-semibold text-[var(--text-primary)]">Fuse 5 planets into a star</h2>
        </div>
        <p className="telemetry text-[var(--text-secondary)]" aria-live="polite">
          {live.length}/{PLANETS_PER_STAR} selected
        </p>
      </header>

      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          {free.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No free planets to fuse.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {free.map((planet) => {
                const on = live.includes(planet.id);
                const blocked = !on && live.length >= PLANETS_PER_STAR;
                return (
                  <li key={planet.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      disabled={blocked}
                      onClick={() => setSelected(toggleForgeSelection(live, planet.id))}
                      className={`flex w-full items-center gap-2 rounded-lg border p-2 text-left text-xs transition-[border-color,background-color,transform] duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 ${
                        on ? 'border-[var(--accent)] bg-[var(--surface-hover)]' : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <PlanetSprite planet={planet} className="h-9 w-9 shrink-0" />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-[var(--text-primary)]">{planet.name}</span>
                        <span className="block text-[var(--text-secondary)]">
                          {typeLabel(planet.planetType)} · {planet.rarity}
                        </span>
                        <span className="block text-[var(--text-secondary)]">{planet.baseMineralsPerDay.toString()}/day</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3">
          {preview ? (
            <div key={preview.star.seed} className="star-pop space-y-3">
              <StarCanvas
                seed={preview.star.seed}
                starClass={preview.star.starClass}
                rarity={preview.star.rarity}
                className="mx-auto w-40"
              />
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-[var(--text-secondary)]">Class</dt>
                <dd className="text-right text-[var(--text-primary)]">{CLASS_LABEL[preview.star.starClass]}</dd>
                <dt className="text-[var(--text-secondary)]">Rarity</dt>
                <dd className="text-right" style={{ color: RARITY_COLOR[preview.star.rarity] }}>
                  {preview.star.rarity}
                </dd>
                <dt className="text-[var(--text-secondary)]">Affinity</dt>
                <dd className="text-right text-[var(--text-primary)]">{typeLabel(preview.star.affinityType)}</dd>
                <dt className="text-[var(--text-secondary)]">Planets now</dt>
                <dd className="text-right text-[var(--text-primary)]">{formatMinerals(preview.planetsMicros)}/day</dd>
                <dt className="text-[var(--text-secondary)]">Core output</dt>
                <dd className="text-right font-semibold text-[var(--text-primary)]">
                  {formatMinerals(preview.coreMicros)}/day
                </dd>
                <dt className="text-[var(--text-secondary)]">Change</dt>
                <dd className="text-right">
                  <OutputDelta preview={preview} />
                </dd>
              </dl>
              <div>
                <p className="telemetry mb-1 text-[var(--text-secondary)]">Rarity odds</p>
                <ul className="space-y-1" aria-label="Rarity odds">
                  {STAR_RARITIES.map((rarity) => {
                    const pct = (preview.star.rarityOdds[rarity] / ODDS_TOTAL) * 100;
                    return (
                      <li key={rarity} className="grid grid-cols-[72px_1fr_44px] items-center gap-2 text-xs">
                        <span style={{ color: RARITY_COLOR[rarity] }}>{rarity}</span>
                        <span className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                          <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: RARITY_COLOR[rarity] }} />
                        </span>
                        <span className="text-right text-[var(--text-secondary)]">{pct.toFixed(1)}%</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <Button className="w-full" onClick={() => fuse([preview.planets.map((planet) => planet.id)])}>
                Fuse
              </Button>
            </div>
          ) : (
            <div className="grid min-h-48 place-items-center text-center text-sm text-[var(--text-secondary)]">
              Pick {PLANETS_PER_STAR - live.length} more planet{PLANETS_PER_STAR - live.length === 1 ? '' : 's'} to
              preview the star.
            </div>
          )}
        </div>
      </div>

      {bulk.groups.length > 0 && (
        <div className="border-t border-[var(--border)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-[var(--text-secondary)]">
              Fuse all: {bulk.groups.length} star{bulk.groups.length === 1 ? '' : 's'} in collection order
              {bulk.remainder.length > 0 && `, ${bulk.remainder.length} planet(s) stay free`}
            </p>
            <Button variant="secondary" size="sm" onClick={() => fuse(bulk.groups.map((group) => group.planets.map((planet) => planet.id)))}>
              Fuse all ({bulk.groups.length})
            </Button>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-label="Fuse all preview">
            {bulk.groups.map((group) => (
              <li key={group.star.seed} className="flex items-center gap-3 rounded-lg border border-[var(--border)] p-2 text-xs">
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ background: CLASS_COLOR[group.star.starClass], boxShadow: `0 0 8px ${CLASS_COLOR[group.star.starClass]}` }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[var(--text-primary)]">
                    {CLASS_LABEL[group.star.starClass]} ·{' '}
                    <span style={{ color: RARITY_COLOR[group.star.rarity] }}>{group.star.rarity}</span>
                  </span>
                  <span className="block truncate text-[var(--text-secondary)]">
                    {group.planets.map((planet) => planet.name).join(', ')}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-[var(--text-primary)]">{formatMinerals(group.coreMicros)}/day</span>
                  <OutputDelta preview={group} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
