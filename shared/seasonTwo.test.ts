import { describe, expect, it } from 'vitest';
import { SEASON_ONE_SNAPSHOT } from './seasonOneSnapshot';
import {
  ROGUE_OUTPUT_BPS,
  rogueAccruedMicros,
  SEASON_TWO_STARTS_AT,
  type SeasonTwoOrbit,
  type SeasonTwoPlanet,
  type SeasonTwoStar,
  seasonBonus,
  seasonTwoStanding,
  systemAccruedMicros,
  systemRateAt,
} from './seasonTwo';
import { CORE_OUTPUT_BPS, HOHMANN_TRANSFER_MS, LUMINOSITY_BPS, zoneBonusBps } from './stars';

const ZONE_FAR_PENALTY = zoneBonusBps('volcanic', 'frozen');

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

describe('free (rogue) Planets', () => {
  const planet = (overrides: Partial<SeasonTwoPlanet> = {}): SeasonTwoPlanet => ({
    id: 'p1',
    baseMineralsPerDay: 10n,
    generatedAt: new Date('2026-08-01T00:00:00.000Z'),
    fusedAt: null,
    ...overrides,
  });

  it('mine half the base output from the season start, not before', () => {
    expect(ROGUE_OUTPUT_BPS).toBe(5_000);
    const start = new Date(SEASON_TWO_STARTS_AT).getTime();
    expect(rogueAccruedMicros(planet(), [], new Date(start - DAY))).toBe(0n);
    expect(rogueAccruedMicros(planet(), [], new Date(start + 2 * DAY))).toBe(10_000_000n);
  });

  it('stop at fusion and while on an orbit, including the transfer', () => {
    // t0 is one day after the season start.
    expect(rogueAccruedMicros(planet({ fusedAt: t0 }), [], at(5 * DAY))).toBe(5_000_000n);
    const orbits = [orbit({ assignedAt: at(DAY), removedAt: at(2 * DAY) })];
    expect(rogueAccruedMicros(planet(), orbits, at(3 * DAY))).toBe(15_000_000n);
  });

  it('show in the standing rate only while free', () => {
    const free = seasonTwoStanding({ stars: [], orbits: [], planets: [planet()], bonusBps: 0, at: t0 });
    expect(free).toMatchObject({ ratePerDayMicros: 5_000_000n, freePlanets: 1 });
    const placed = seasonTwoStanding({ stars: [star], orbits: [orbit()], planets: [planet()], bonusBps: 0, at: at(1) });
    expect(placed).toMatchObject({ ratePerDayMicros: 100_000_000n, freePlanets: 0 });
  });
});

describe('Season 2 incentive order', () => {
  it('pays even a badly placed orbit more than a Common core, and any core more than a free Planet', () => {
    const worstOrbitBps = 10_000 + Math.min(...Object.values(LUMINOSITY_BPS)) + ZONE_FAR_PENALTY;
    expect(worstOrbitBps).toBeGreaterThan(CORE_OUTPUT_BPS.Common);
    expect(Math.min(...Object.values(CORE_OUTPUT_BPS))).toBeGreaterThan(ROGUE_OUTPUT_BPS);
  });
});
