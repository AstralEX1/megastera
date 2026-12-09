import type { Address } from 'viem';
import { LiveMineralAmount } from '@/components/planets/LiveMineralAmount';
import { useSeasonTwoWallet } from '@/hooks/useSeasonTwo';
import type { SeasonTwoWallet } from '@/lib/starApi';
import { SEASON_BONUS } from '../../../shared/seasonTwo';
import { formatPerDay } from './starLabels';

const PART_LABEL: Record<
  SeasonTwoWallet['bonus']['parts'][number]['kind'],
  (bonus: SeasonTwoWallet['bonus']) => string
> = {
  seasonOneRank: (bonus) => `Season 1 rank #${bonus.seasonOneRank}`,
  achievements: (bonus) => `${bonus.achievementStars} achievement stars`,
  seasonOneExplorer: () => 'Season 1 explorer',
  nft: (bonus) => `${bonus.nftCount} Megastera NFT${bonus.nftCount === 1 ? '' : 's'}`,
};

const pct = (bps: number) =>
  `+${(bps / 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`;

/** How the bonus is earned, for players who have none yet (and the demo). */
export function SeasonBonusRules() {
  const { rank, perAchievementStar, seasonOneExplorer, perNft, maxNfts, capBps } = SEASON_BONUS;
  return (
    <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
      <li>
        Season 1 final rank: #1 {pct(rank.first)}, #2 {pct(rank.second)}, #3 {pct(rank.third)}, top
        10 {pct(rank.topTen)}, ranked {pct(rank.listed)}
      </li>
      <li>Each Season 1 achievement star {pct(perAchievementStar)}</li>
      <li>Any Planet from Season 1 {pct(seasonOneExplorer)}</li>
      <li>
        Each Megastera NFT held {pct(perNft)} (up to {maxNfts})
      </li>
      <li>Total bonus is capped at {pct(capBps)}</li>
    </ul>
  );
}

/** Season 2 HUD chip: minerals mined this season, rate, and the Season 1 / NFT bonus with its breakdown. */
export function SeasonStanding({
  address,
  align = 'left',
}: {
  address: Address | undefined;
  align?: 'left' | 'right';
}) {
  const side = align === 'left' ? 'left-0' : 'right-0';
  const query = useSeasonTwoWallet(address);
  const standing = query.data;
  if (!address || !standing) {
    return (
      <details className="relative max-sm:open:basis-full">
        <summary className="flex min-h-9 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/80 px-3 py-1.5 font-hud text-xs backdrop-blur focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] [&::-webkit-details-marker]:hidden">
          <span className="whitespace-nowrap">Season bonus</span>
        </summary>
        <div className={`absolute ${side} z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] max-sm:static max-sm:w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-raised)] p-3 shadow-[0_18px_50px_rgba(0,0,0,0.5)]`}>
          <p className="mb-2 text-xs text-[var(--text-primary)]">
            Stars and orbiting Planets mine Season 2 minerals; free Planets mine at half rate. Past merits boost them:
          </p>
          <SeasonBonusRules />
        </div>
      </details>
    );
  }
  const { bonus } = standing;
  return (
    <details className="relative max-sm:open:basis-full" data-testid="season-standing">
      <summary className="flex min-h-9 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/80 px-3 py-1.5 font-hud text-xs backdrop-blur focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] [&::-webkit-details-marker]:hidden">
        <span>
          S2{' '}
          <LiveMineralAmount
            snapshotMicros={standing.accruedMicros}
            effectiveMineralsPerDayMicros={standing.ratePerDayMicros}
            asOf={standing.asOf}
            className="font-semibold text-[var(--text-primary)] tabular-nums"
          />
        </span>
        <span className="text-[var(--text-secondary)]">
          {formatPerDay(BigInt(standing.ratePerDayMicros))}
        </span>
        <span
          className={bonus.totalBps > 0 ? 'text-[var(--success)]' : 'text-[var(--text-secondary)]'}
        >
          bonus {pct(bonus.totalBps)}
        </span>
      </summary>
      <div className={`absolute ${side} z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] max-sm:static max-sm:w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-raised)] p-3 shadow-[0_18px_50px_rgba(0,0,0,0.5)]`}>
        <p className="mb-2 text-xs text-[var(--text-primary)]">
          Season 2 minerals from {standing.starCount} Star{standing.starCount === 1 ? '' : 's'} and{' '}
          {standing.orbitingPlanets} orbiting Planet{standing.orbitingPlanets === 1 ? '' : 's'}, plus{' '}
          {standing.freePlanets} free Planet{standing.freePlanets === 1 ? '' : 's'} at half rate.
        </p>
        {bonus.parts.length > 0 ? (
          <ul className="mb-3 space-y-1 text-xs">
            {bonus.parts.map((part) => (
              <li key={part.kind} className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">{PART_LABEL[part.kind](bonus)}</span>
                <span className="text-[var(--success)]">{pct(part.bps)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <SeasonBonusRules />
      </div>
    </details>
  );
}
