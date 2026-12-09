import { describe, expect, it, vi } from 'vitest';
import { getAddress } from 'viem';
import { SEASON_ONE_SNAPSHOT } from '../../shared/seasonOneSnapshot.js';
import { BASE_CHAIN_ID } from './config.js';
import {
  getSeasonTwoLeaderboard,
  getSeasonTwoWallet,
  parseNftContracts,
  SEASON_BONUS_NFT_CONTRACTS,
} from './seasonTwoStore.js';
import { createStarRoutes } from './starRoutes.js';

const CHAMPION = SEASON_ONE_SNAPSHOT[0][0];
const NEWCOMER = '0x1111111111111111111111111111111111111111';
const ROGUE = '0x2222222222222222222222222222222222222222';
const FUSED = new Date('2026-12-10T00:00:00.000Z');
const NOW = new Date('2026-12-11T00:00:00.000Z');

function starRow(owner: string, core: bigint) {
  return {
    id: `star-${owner}`,
    ownerAddress: owner,
    starClass: 'yellow',
    affinityType: 'toxic',
    coreMineralsPerDayMicros: core,
    fusedAt: FUSED,
    orbitAssignments: [],
  };
}

const planetRow = (owner: string, index: number, generatedAt: Date, fusedAt: Date | null) => ({
  id: `${owner}-${index}`,
  ownerAddress: owner,
  baseMineralsPerDay: 20n,
  upgradeBonusBps: 0,
  generatedAt,
  starFusion: fusedAt ? { star: { fusedAt } } : null,
});
// The champion fused four Season 1 Planets before Season 2 opened; ROGUE only holds one free Planet.
const planetRows = [
  ...[0, 1, 2, 3].map((index) =>
    planetRow(CHAMPION, index, new Date('2026-08-01T00:00:00.000Z'), new Date('2026-12-01T00:00:00.000Z')),
  ),
  planetRow(ROGUE, 0, new Date('2026-12-10T00:00:00.000Z'), null),
];

function fakePrisma() {
  const rows = [starRow(NEWCOMER, 100_000_000n), starRow(CHAMPION, 50_000_000n)];
  return {
    star: {
      findMany: vi.fn(async ({ where }: { where: { ownerAddress?: { in: string[] } } }) =>
        where.ownerAddress ? rows.filter((row) => where.ownerAddress?.in.includes(row.ownerAddress)) : rows,
      ),
    },
    backendPlanet: {
      findMany: vi.fn(async ({ where }: { where: { ownerAddress?: { in: string[] } } }) =>
        planetRows.filter((row) => !where.ownerAddress || where.ownerAddress.in.includes(row.ownerAddress)),
      ),
    },
  } as never;
}

const noNfts = async (owners: readonly string[]) => new Map(owners.map((owner) => [owner.toLowerCase(), 0]));

describe('Season 2 store', () => {
  it('returns an empty standing for a wallet without Stars', async () => {
    const view = await getSeasonTwoWallet(fakePrisma(), noNfts, getAddress('0x3333333333333333333333333333333333333333'), NOW);
    expect(view).toMatchObject({ accruedMicros: '0', ratePerDayMicros: '0', starCount: 0, bonus: { totalBps: 0 } });
  });

  it('applies Season 1 merits and NFTs to the ranking', async () => {
    const withNft = async (owners: readonly string[]) =>
      new Map(owners.map((owner) => [owner.toLowerCase(), owner.toLowerCase() === CHAMPION ? 1 : 0]));
    const rows = await getSeasonTwoLeaderboard(fakePrisma(), withNft, NOW);
    expect(rows.map((row) => row.address)).toEqual([NEWCOMER, CHAMPION, ROGUE]);
    const champion = rows[1];
    // rank 1 + achievement stars + explorer + one NFT
    const expectedBps = 1_000 + SEASON_ONE_SNAPSHOT[0][2] * 100 + 200 + 500;
    expect(champion?.bonus.totalBps).toBe(expectedBps);
    expect(champion?.accruedMicros).toBe(((50_000_000n * BigInt(10_000 + expectedBps)) / 10_000n).toString());
  });

  it('ranks a wallet with only a free Planet at half its base output', async () => {
    const view = await getSeasonTwoWallet(fakePrisma(), noNfts, getAddress(ROGUE), NOW);
    // 20/day at 50% for the one day since the Planet was generated.
    expect(view).toMatchObject({ accruedMicros: '10000000', ratePerDayMicros: '10000000', freePlanets: 1, starCount: 0 });
  });
});

describe('parseNftContracts', () => {
  it('accepts a comma list and rejects junk', () => {
    expect(parseNftContracts(' 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913 ,')).toEqual([
      ...SEASON_BONUS_NFT_CONTRACTS,
      '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    ]);
    // Megastera S1 is always on and deduplicated with env
    expect(parseNftContracts('0xc0e635405a406e3170ed11e62333dae5e6881c67')).toEqual([...SEASON_BONUS_NFT_CONTRACTS]);
    expect(() => parseNftContracts('nope')).toThrow(/invalid address/);
  });
});

describe('Season 2 routes', () => {
  const config = {
    chainId: BASE_CHAIN_ID,
    rpcUrl: 'https://rpc.example.test',
    databaseUrl: 'postgres://example',
    confirmations: 6n,
    starsEnabled: true,
  } as const;

  it('serves a wallet standing and rejects a bad address', async () => {
    const getSeasonTwoWallet = vi.fn().mockResolvedValue({ address: NEWCOMER });
    const app = createStarRoutes({
      loadConfig: () => config,
      getPrisma: () => ({}) as never,
      countNfts: () => noNfts,
      getSeasonTwoWallet,
      now: () => NOW,
    });
    expect((await app.request(`/season2/wallets/${NEWCOMER}`)).status).toBe(200);
    expect(getSeasonTwoWallet).toHaveBeenCalledWith({}, noNfts, getAddress(NEWCOMER), NOW);
    expect((await app.request('/season2/wallets/nope')).status).toBe(400);
  });

  it('computes the board once a minute and stops accrual at SEASON_TWO_ENDS_AT', async () => {
    const getSeasonTwoLeaderboard = vi.fn().mockResolvedValue([]);
    let now = NOW;
    process.env.SEASON_TWO_ENDS_AT = '2026-12-10T12:00:00.000Z';
    try {
      const app = createStarRoutes({
        loadConfig: () => config,
        getPrisma: () => ({}) as never,
        countNfts: () => noNfts,
        getSeasonTwoLeaderboard,
        now: () => now,
      });
      await app.request('/season2/leaderboard');
      now = new Date(NOW.getTime() + 30_000);
      const body = (await (await app.request('/season2/leaderboard')).json()) as { asOf: string };
      expect(getSeasonTwoLeaderboard).toHaveBeenCalledOnce();
      expect(getSeasonTwoLeaderboard.mock.calls[0]?.[2]).toEqual(new Date('2026-12-10T12:00:00.000Z'));
      expect(body.asOf).toBe('2026-12-10T12:00:00.000Z');
      now = new Date(NOW.getTime() + 61_000);
      await app.request('/season2/leaderboard');
      expect(getSeasonTwoLeaderboard).toHaveBeenCalledTimes(2);
    } finally {
      delete process.env.SEASON_TWO_ENDS_AT;
    }
  });

  it('is off while stars are disabled', async () => {
    const app = createStarRoutes({ loadConfig: () => ({ ...config, starsEnabled: false }) });
    expect((await app.request('/season2/leaderboard')).status).toBe(404);
  });
});
