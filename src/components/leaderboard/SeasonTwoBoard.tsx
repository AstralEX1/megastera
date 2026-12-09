import type { Address } from 'viem';
import { LeaderboardTable } from '@/components/leaderboard/LeaderboardTable';
import { SeasonBonusRules, SeasonStanding } from '@/components/stars/SeasonStanding';
import { useSeasonTwoLeaderboard } from '@/hooks/useSeasonTwo';

/** Season 2 live ranking by minerals mined from Stars and orbits, Season 1 / NFT bonus included. */
export function SeasonTwoBoard({ address }: { address: Address | undefined }) {
  const { data, isLoading, error, refetch } = useSeasonTwoLeaderboard();
  // null: stars are switched off on the server, so Season 2 has not started.
  if (data === null) return null;
  const rows = (data ?? []).map((row) => ({
    rank: row.rank,
    walletAddress: row.address as `0x${string}`,
    scoreMicros: row.accruedMicros,
    effectiveMineralsPerDayMicros: row.ratePerDayMicros,
  }));
  return (
    <section aria-labelledby="season-two-heading" className="space-y-4">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--success)]">Live</p>
          <h2 id="season-two-heading" className="mt-1 font-hud text-2xl font-bold text-[var(--text-primary)]">
            Season 2 · Stars
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Minerals mined by Stars and the Planets on their orbits; free Planets mine at half rate. No end date. Season 1 players and NFT holders mine more.
          </p>
        </div>
        <SeasonStanding address={address} align="right" />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-[var(--danger)]">
          Couldn't load the Season 2 leaderboard.{' '}
          <button type="button" className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </p>
      ) : isLoading ? (
        <p className="text-sm text-[var(--text-secondary)]">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-[var(--border)] p-4">
          <p className="text-sm text-[var(--text-primary)]">No miners yet. Any Planet mines; fuse five on the Galaxy page for a Star.</p>
          <SeasonBonusRules />
        </div>
      ) : (
        <LeaderboardTable rows={rows} walletAddress={address} />
      )}
    </section>
  );
}
