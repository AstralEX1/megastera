import { describe, expect, it } from 'vitest';
import { SEASON_ONE_SNAPSHOT } from './seasonOneSnapshot';
import {
  type SeasonTwoOrbit,
  type SeasonTwoStar,
  seasonBonus,
  seasonTwoStanding,
  systemAccruedMicros,
  systemRateAt,
} from './seasonTwo';
import { HOHMANN_TRANSFER_MS } from './stars';

const DAY = 86_400_000;
const t0 = new Date('2026-12-10T00:00:00.000Z');
const at = (ms: number) => new Date(t0.getTime() + ms);

const star: SeasonTwoStar = {
  id: 'star-1',
  starClass: 'yellow',
  affinityType: 'toxic',
  coreMineralsPerDayMicros: 100_000_000n,
  fusedAt: t0,
};

const orbit = (overrides: Partial<SeasonTwoOrbit> = {}): SeasonTwoOrbit => ({
  planetId: 'p1',
  starId: 'star-1',
  orbitIndex: 2, // yellow orbit 2 = temperate
  assignedAt: t0,
  removedAt: null,
  planetType: 'gaia',
  baseMineralsPerDay: 10n,
  spin: 'normal',
  ...overrides,
});

describe('seasonBonus', () => {
  it('gives nothing to a newcomer', () => {
    expect(seasonBonus({ address: '0x0000000000000000000000000000000000000001', seasonOnePlanets: 0, nftCount: 0 }))
      .toMatchObject({ seasonOneRank: null, parts: [], totalBps: 0 });
  });

  it('rewards the Season 1 champion for rank, achievement stars and exploring', () => {
    const [wallet, , stars] = SEASON_ONE_SNAPSHOT[0];
    const bonus = seasonBonus({ address: wallet.toUpperCase().replace('0X', '0x'), seasonOnePlanets: 3, nftCount: 0 });
    expect(bonus.seasonOneRank).toBe(1);
    expect(bonus.parts).toEqual([
      { kind: 'seasonOneRank', bps: 1_000 },
      { kind: 'achievements', bps: stars * 100 },
      { kind: 'seasonOneExplorer', bps: 200 },
    ]);
  });

  it('counts at most three NFTs and caps the total', () => {
    expect(seasonBonus({ address: '0x0000000000000000000000000000000000000001', seasonOnePlanets: 0, nftCount: 9 }).totalBps).toBe(1_500);
    const [wallet] = SEASON_ONE_SNAPSHOT[0];
    expect(seasonBonus({ address: wallet, seasonOnePlanets: 1, nftCount: 3 }).totalBps).toBe(4_000);
  });
});

describe('Season 2 production', () => {
  it('mines only the core while the Planet is in transfer, then core + boosted Planet', () => {
    const orbits = [orbit()];
    expect(systemRateAt(star, orbits, at(HOHMANN_TRANSFER_MS - 1))).toBe(100_000_000n);
    // gaia in temperate: +15% zone, +2.5% yellow luminosity.
    expect(systemRateAt(star, orbits, at(HOHMANN_TRANSFER_MS))).toBe(100_000_000n + 11_750_000n);
  });

  it('accrues piecewise across transfer and removal', () => {
    const orbits = [orbit({ removedAt: at(DAY) })];
    const half = HOHMANN_TRANSFER_MS / DAY; // 0.5 day
    const expected = 100_000_000n * 2n + (11_750_000n * BigInt(DAY * (1 - half))) / BigInt(DAY);
    expect(systemAccruedMicros(star, orbits, at(2 * DAY))).toBe(expected);
  });

  it('keeps a Season 1 upgrade bonus on the orbit', () => {
    const orbits = [orbit({ upgradeBonusBps: 2_000 })];
    expect(systemRateAt(star, orbits, at(HOHMANN_TRANSFER_MS))).toBe(100_000_000n + 13_750_000n);
  });

  it('accrues nothing before the fusion', () => {
    expect(systemAccruedMicros(star, [], at(-DAY))).toBe(0n);
  });

  it('applies the wallet bonus to rate and accrual', () => {
    const standing = seasonTwoStanding({ stars: [star], orbits: [], bonusBps: 1_000, at: at(DAY) });
    expect(standing.ratePerDayMicros).toBe(110_000_000n);
    expect(standing.accruedMicros).toBe(110_000_000n);
    expect(standing.starCount).toBe(1);
  });
});
