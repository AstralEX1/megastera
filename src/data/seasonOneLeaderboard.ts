import type { LeaderboardRow } from '@/hooks/useLeaderboard';
import { SEASON_ONE_SNAPSHOT, SEASON_ONE_SNAPSHOT_AT } from '../../shared/seasonOneSnapshot';

export { SEASON_ONE_SNAPSHOT_AT };

export const SEASON_ONE_LEADERBOARD_ROWS = SEASON_ONE_SNAPSHOT.map(
  ([walletAddress, scoreMicros, achievementStars], index) => ({
    rank: index + 1,
    walletAddress,
    scoreMicros,
    effectiveMineralsPerDayMicros: '0',
    achievementStars,
  }),
) satisfies LeaderboardRow[];
