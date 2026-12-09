import { SEASON_ONE_SNAPSHOT } from './seasonOneSnapshot.js';
import {
  type OrbitPlacement,
  type PlanetSpin,
  planetStarBonus,
  type StarClass,
  transferArrivesAt,
} from './stars.js';

/**
 * Season 2 production: Stars and the Planets on their orbits mine Season 2 minerals; free Planets mine at half rate.
 * Pure and history-based (fusedAt, assignedAt, removedAt), so no ledger or cron is needed.
 */

const BPS = 10_000n;
const MICROS_PER_MINERAL = 1_000_000n;
const MS_PER_DAY = 86_400_000n;

/** Season 1 merits and NFT holdings, in bps added to the wallet's Season 2 output. */
export const SEASON_BONUS = {
  rank: { first: 1_000, second: 800, third: 600, topTen: 400, listed: 200 },
  perAchievementStar: 100,
  seasonOneExplorer: 200,
  perNft: 500,
  maxNfts: 3,
  capBps: 4_000,
} as const;

export type SeasonBonusPart = 'seasonOneRank' | 'achievements' | 'seasonOneExplorer' | 'nft';

export type SeasonBonus = {
  seasonOneRank: number | null;
  achievementStars: number;
  nftCount: number;
  parts: { kind: SeasonBonusPart; bps: number }[];
  /** Sum of parts, capped at SEASON_BONUS.capBps. */
  totalBps: number;
};

export function seasonOneStanding(address: string): { rank: number; achievementStars: number } | null {
  const lower = address.toLowerCase();
  const index = SEASON_ONE_SNAPSHOT.findIndex(([wallet]) => wallet === lower);
  if (index < 0) return null;
  return { rank: index + 1, achievementStars: SEASON_ONE_SNAPSHOT[index]?.[2] ?? 0 };
}

function rankBps(rank: number): number {
  const { rank: table } = SEASON_BONUS;
  if (rank === 1) return table.first;
  if (rank === 2) return table.second;
  if (rank === 3) return table.third;
  return rank <= 10 ? table.topTen : table.listed;
}

export function seasonBonus(input: {
  address: string;
  /** Planets the wallet generated during Season 1. */
  seasonOnePlanets: number;
  nftCount: number;
}): SeasonBonus {
  const standing = seasonOneStanding(input.address);
  const nftCount = Math.max(0, Math.floor(input.nftCount));
  const parts: SeasonBonus['parts'] = [];
  if (standing) parts.push({ kind: 'seasonOneRank', bps: rankBps(standing.rank) });
  if (standing && standing.achievementStars > 0) {
    parts.push({ kind: 'achievements', bps: standing.achievementStars * SEASON_BONUS.perAchievementStar });
  }
  if (input.seasonOnePlanets > 0) parts.push({ kind: 'seasonOneExplorer', bps: SEASON_BONUS.seasonOneExplorer });
  if (nftCount > 0) {
    parts.push({ kind: 'nft', bps: Math.min(nftCount, SEASON_BONUS.maxNfts) * SEASON_BONUS.perNft });
  }
  const raw = parts.reduce((sum, part) => sum + part.bps, 0);
  return {
    seasonOneRank: standing?.rank ?? null,
    achievementStars: standing?.achievementStars ?? 0,
    nftCount,
    parts,
    totalBps: Math.min(SEASON_BONUS.capBps, raw),
  };
}

export type SeasonTwoStar = {
  id: string;
  starClass: StarClass;
  affinityType: string;
  coreMineralsPerDayMicros: bigint;
  fusedAt: Date;
};

export type SeasonTwoOrbit = {
  planetId: string;
  starId: string;
  orbitIndex: number;
  assignedAt: Date;
  removedAt: Date | null;
  planetType: string;
  baseMineralsPerDay: bigint;
  /** Season 1 paid upgrade bonus; it keeps counting on an orbit. */
  upgradeBonusBps?: number;
  spin: PlanetSpin;
};

const activeAt = (orbit: SeasonTwoOrbit, at: number) =>
  orbit.assignedAt.getTime() <= at && (orbit.removedAt === null || at < orbit.removedAt.getTime());

/** One system's output at an instant, micros/day, before the wallet bonus. In-flight Planets mine nothing. */
export function systemRateAt(star: SeasonTwoStar, orbits: readonly SeasonTwoOrbit[], at: Date): bigint {
  const t = at.getTime();
  if (t < star.fusedAt.getTime()) return 0n;
  const active = orbits.filter((orbit) => orbit.starId === star.id && activeAt(orbit, t));
  const placements: OrbitPlacement[] = active.map((orbit) => ({
    planetId: orbit.planetId,
    planetType: orbit.planetType,
    orbitIndex: orbit.orbitIndex,
    spin: orbit.spin,
  }));
  const system = { starClass: star.starClass, affinityType: star.affinityType, placements };
  let rate = star.coreMineralsPerDayMicros;
  for (const orbit of active) {
    const bonus = planetStarBonus({ system, planetId: orbit.planetId, assignedAt: orbit.assignedAt, at });
    if (bonus.inTransfer) continue;
    const bps = BPS + BigInt(bonus.totalBps + (orbit.upgradeBonusBps ?? 0));
    if (bps > 0n) rate += (orbit.baseMineralsPerDay * MICROS_PER_MINERAL * bps) / BPS;
  }
  return rate;
}

/** Minerals one system mined from its fusion until `at`, micros, before the wallet bonus. */
export function systemAccruedMicros(
  star: SeasonTwoStar,
  orbits: readonly SeasonTwoOrbit[],
  at: Date,
): bigint {
  const end = at.getTime();
  const start = star.fusedAt.getTime();
  if (end <= start) return 0n;
  const own = orbits.filter((orbit) => orbit.starId === star.id);
  const cuts = new Set<number>([start, end]);
  for (const orbit of own) {
    for (const value of [orbit.assignedAt, transferArrivesAt(orbit.assignedAt), orbit.removedAt]) {
      const ms = value?.getTime();
      if (ms !== undefined && ms > start && ms < end) cuts.add(ms);
    }
  }
  const times = [...cuts].sort((a, b) => a - b);
  let total = 0n;
  for (let index = 0; index < times.length - 1; index += 1) {
    const from = times[index] as number;
    const to = times[index + 1] as number;
    total += (systemRateAt(star, own, new Date(from)) * BigInt(to - from)) / MS_PER_DAY;
  }
  return total;
}

/** Season 2 opened with the first Star fusions; free Planets mine from here on. */
export const SEASON_TWO_STARTS_AT = '2026-12-09T00:00:00.000Z';
/** A free ("rogue") Planet mines this share of its base output: everyone with a Planet plays, but a Star or an orbit always pays more. */
export const ROGUE_OUTPUT_BPS = 5_000;

export type SeasonTwoPlanet = {
  id: string;
  baseMineralsPerDay: bigint;
  upgradeBonusBps?: number;
  generatedAt: Date;
  /** When the Planet was fused into a Star; it stops being free then. */
  fusedAt: Date | null;
};

const SEASON_TWO_START_MS = Date.parse(SEASON_TWO_STARTS_AT);

function rogueRatePerDayMicros(planet: SeasonTwoPlanet): bigint {
  return (
    (planet.baseMineralsPerDay *
      MICROS_PER_MINERAL *
      (BPS + BigInt(planet.upgradeBonusBps ?? 0)) *
      BigInt(ROGUE_OUTPUT_BPS)) /
    (BPS * BPS)
  );
}

/** A free Planet's output from the season start (or its birth) until it is fused, minus its time on any orbit. */
export function rogueAccruedMicros(
  planet: SeasonTwoPlanet,
  orbits: readonly SeasonTwoOrbit[],
  at: Date,
): bigint {
  const start = Math.max(SEASON_TWO_START_MS, planet.generatedAt.getTime());
  const end = Math.min(at.getTime(), planet.fusedAt?.getTime() ?? Number.POSITIVE_INFINITY);
  if (end <= start) return 0n;
  // A Planet holds at most one orbit at a time, so its orbit intervals never overlap.
  let free = end - start;
  for (const orbit of orbits) {
    if (orbit.planetId !== planet.id) continue;
    const from = Math.max(start, orbit.assignedAt.getTime());
    const to = Math.min(end, orbit.removedAt?.getTime() ?? Number.POSITIVE_INFINITY);
    if (to > from) free -= to - from;
  }
  return (rogueRatePerDayMicros(planet) * BigInt(free)) / MS_PER_DAY;
}

const isFreeAt = (planet: SeasonTwoPlanet, orbits: readonly SeasonTwoOrbit[], at: number) =>
  at >= Math.max(SEASON_TWO_START_MS, planet.generatedAt.getTime()) &&
  (planet.fusedAt === null || at < planet.fusedAt.getTime()) &&
  !orbits.some((orbit) => orbit.planetId === planet.id && activeAt(orbit, at));

export function applySeasonBonus(micros: bigint, bonusBps: number): bigint {
  return (micros * (BPS + BigInt(bonusBps))) / BPS;
}

export type SeasonTwoStanding = {
  ratePerDayMicros: bigint;
  accruedMicros: bigint;
  starCount: number;
  orbitingPlanets: number;
  freePlanets: number;
};

/** Wallet totals with the bonus applied. shortcut: the current bonus also scales past output; snapshot bonuses over time if NFTs start trading around season end. */
export function seasonTwoStanding(input: {
  stars: readonly SeasonTwoStar[];
  orbits: readonly SeasonTwoOrbit[];
  /** Every Planet the wallet owns; the free ones mine at ROGUE_OUTPUT_BPS. */
  planets?: readonly SeasonTwoPlanet[];
  bonusBps: number;
  at: Date;
}): SeasonTwoStanding {
  let rate = 0n;
  let accrued = 0n;
  for (const star of input.stars) {
    rate += systemRateAt(star, input.orbits, input.at);
    accrued += systemAccruedMicros(star, input.orbits, input.at);
  }
  const t = input.at.getTime();
  let freePlanets = 0;
  for (const planet of input.planets ?? []) {
    accrued += rogueAccruedMicros(planet, input.orbits, input.at);
    if (isFreeAt(planet, input.orbits, t)) {
      freePlanets += 1;
      rate += rogueRatePerDayMicros(planet);
    }
  }
  return {
    ratePerDayMicros: applySeasonBonus(rate, input.bonusBps),
    accruedMicros: applySeasonBonus(accrued, input.bonusBps),
    starCount: input.stars.length,
    orbitingPlanets: input.orbits.filter((orbit) => activeAt(orbit, t)).length,
    freePlanets,
  };
}
