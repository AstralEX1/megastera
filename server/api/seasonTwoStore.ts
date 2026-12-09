import { type Address, createPublicClient, getAddress, type Hex, http, isAddress, parseAbi } from 'viem';
import { base } from 'viem/chains';
import { SEASON_ONE_SNAPSHOT_AT } from '../../shared/seasonOneSnapshot.js';
import {
  type SeasonBonus,
  type SeasonTwoOrbit,
  type SeasonTwoPlanet,
  type SeasonTwoStar,
  seasonBonus,
  seasonTwoStanding,
} from '../../shared/seasonTwo.js';
import { planetSpin, type StarClass } from '../../shared/stars.js';
import { reportBackendError } from './errorDiagnostics.js';
import type { PrismaClient } from './generated/prisma/client.js';

const SEASON_ONE_END = new Date(SEASON_ONE_SNAPSHOT_AT);
const ERC721_BALANCE_ABI = parseAbi(['function balanceOf(address owner) view returns (uint256)']);

/** NFT collections (ERC-721 on Base) whose holders get the Season 2 NFT bonus. Env adds more without a deploy of code. */
export const SEASON_BONUS_NFT_CONTRACTS: readonly Address[] = [
  '0xc0E635405A406E3170Ed11e62333dAE5e6881c67', // Megastera S1, opensea.io/collection/megastera-s1
];

export function parseNftContracts(raw: string | undefined): Address[] {
  const fromEnv = (raw ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const entry of fromEnv) {
    if (!isAddress(entry)) throw new Error(`SEASON_BONUS_NFT_CONTRACTS has an invalid address: ${entry}`);
  }
  return [...new Set([...SEASON_BONUS_NFT_CONTRACTS, ...fromEnv].map((entry) => getAddress(entry)))];
}

export type NftCounter = (owners: readonly Address[]) => Promise<Map<string, number>>;

/** Counts NFTs per owner over all bonus collections with one multicall; RPC failure counts as zero, never blocks the season. */
export function createNftCounter(rpcUrl: string, contracts: readonly Address[]): NftCounter {
  const client = createPublicClient({ chain: base, transport: http(rpcUrl) });
  return async (owners) => {
    const counts = new Map(owners.map((owner) => [owner.toLowerCase(), 0]));
    if (contracts.length === 0 || owners.length === 0) return counts;
    const calls = owners.flatMap((owner) =>
      contracts.map((address) => ({
        address,
        abi: ERC721_BALANCE_ABI,
        functionName: 'balanceOf' as const,
        args: [owner] as const,
      })),
    );
    try {
      const results = await client.multicall({ contracts: calls, allowFailure: true });
      results.forEach((result, index) => {
        const owner = owners[Math.floor(index / contracts.length)]?.toLowerCase();
        if (!owner || result.status !== 'success') return;
        counts.set(owner, (counts.get(owner) ?? 0) + Number(result.result));
      });
    } catch (error) {
      reportBackendError('Season 2 NFT bonus lookup (counted as zero)', error);
    }
    return counts;
  };
}

export type SeasonTwoWalletView = {
  address: string;
  ratePerDayMicros: string;
  accruedMicros: string;
  starCount: number;
  orbitingPlanets: number;
  freePlanets: number;
  bonus: SeasonBonus;
  asOf: string;
};

type LoadedWallet = {
  stars: SeasonTwoStar[];
  orbits: SeasonTwoOrbit[];
  planets: SeasonTwoPlanet[];
  seasonOnePlanets: number;
};
const emptyWallet = (): LoadedWallet => ({ stars: [], orbits: [], planets: [], seasonOnePlanets: 0 });

async function loadWallets(prisma: PrismaClient, owners: readonly string[] | null) {
  const where = owners ? { ownerAddress: { in: owners.map((owner) => owner.toLowerCase()) } } : {};
  const stars = await prisma.star.findMany({
    where,
    select: {
      id: true,
      ownerAddress: true,
      starClass: true,
      affinityType: true,
      coreMineralsPerDayMicros: true,
      fusedAt: true,
      orbitAssignments: {
        select: {
          planetId: true,
          starId: true,
          orbitIndex: true,
          assignedAt: true,
          removedAt: true,
          planet: { select: { planetType: true, baseMineralsPerDay: true, upgradeBonusBps: true, seed: true } },
        },
      },
    },
  });
  const wallets = new Map<string, LoadedWallet>();
  for (const owner of owners ?? []) wallets.set(owner.toLowerCase(), emptyWallet());
  for (const row of stars) {
    const owner = row.ownerAddress.toLowerCase();
    const wallet = wallets.get(owner) ?? emptyWallet();
    wallet.stars.push({
      id: row.id,
      starClass: row.starClass as StarClass,
      affinityType: row.affinityType,
      coreMineralsPerDayMicros: row.coreMineralsPerDayMicros,
      fusedAt: row.fusedAt,
    });
    for (const orbit of row.orbitAssignments) {
      wallet.orbits.push({
        planetId: orbit.planetId,
        starId: orbit.starId,
        orbitIndex: orbit.orbitIndex,
        assignedAt: orbit.assignedAt,
        removedAt: orbit.removedAt,
        planetType: orbit.planet.planetType,
        baseMineralsPerDay: orbit.planet.baseMineralsPerDay,
        upgradeBonusBps: orbit.planet.upgradeBonusBps,
        spin: planetSpin(orbit.planet.seed as Hex),
      });
    }
    wallets.set(owner, wallet);
  }
  // Every READY Planet: free ones mine at the rogue rate, and Season 1 ones earn the explorer bonus.
  const planets = await prisma.backendPlanet.findMany({
    where: { ...where, status: 'READY' },
    select: {
      id: true,
      ownerAddress: true,
      baseMineralsPerDay: true,
      upgradeBonusBps: true,
      generatedAt: true,
      starFusion: { select: { star: { select: { fusedAt: true } } } },
    },
  });
  for (const row of planets) {
    const owner = row.ownerAddress.toLowerCase();
    const wallet = wallets.get(owner) ?? emptyWallet();
    wallet.planets.push({
      id: row.id,
      baseMineralsPerDay: row.baseMineralsPerDay,
      upgradeBonusBps: row.upgradeBonusBps,
      generatedAt: row.generatedAt,
      fusedAt: row.starFusion?.star.fusedAt ?? null,
    });
    if (row.generatedAt <= SEASON_ONE_END) wallet.seasonOnePlanets += 1;
    wallets.set(owner, wallet);
  }
  return wallets;
}

function toView(address: string, wallet: LoadedWallet, nftCount: number, at: Date): SeasonTwoWalletView {
  const bonus = seasonBonus({ address, seasonOnePlanets: wallet.seasonOnePlanets, nftCount });
  const standing = seasonTwoStanding({
    stars: wallet.stars,
    orbits: wallet.orbits,
    planets: wallet.planets,
    bonusBps: bonus.totalBps,
    at,
  });
  return {
    address,
    ratePerDayMicros: standing.ratePerDayMicros.toString(),
    accruedMicros: standing.accruedMicros.toString(),
    starCount: standing.starCount,
    orbitingPlanets: standing.orbitingPlanets,
    freePlanets: standing.freePlanets,
    bonus,
    asOf: at.toISOString(),
  };
}

export async function getSeasonTwoWallet(
  prisma: PrismaClient,
  countNfts: NftCounter,
  address: Address,
  at: Date,
): Promise<SeasonTwoWalletView> {
  const owner = address.toLowerCase();
  const [wallets, nfts] = await Promise.all([loadWallets(prisma, [owner]), countNfts([address])]);
  return toView(owner, wallets.get(owner) as LoadedWallet, nfts.get(owner) ?? 0, at);
}

/** Every Planet or Star owner, ranked by Season 2 minerals mined. */
export async function getSeasonTwoLeaderboard(
  prisma: PrismaClient,
  countNfts: NftCounter,
  at: Date,
  limit = 100,
): Promise<(SeasonTwoWalletView & { rank: number })[]> {
  const wallets = await loadWallets(prisma, null);
  const owners = [...wallets.keys()].map((owner) => getAddress(owner));
  const nfts = await countNfts(owners);
  return [...wallets]
    .map(([owner, wallet]) => toView(owner, wallet, nfts.get(owner) ?? 0, at))
    .sort((a, b) => {
      const diff = BigInt(b.accruedMicros) - BigInt(a.accruedMicros);
      return diff > 0n ? 1 : diff < 0n ? -1 : a.address.localeCompare(b.address);
    })
    .slice(0, limit)
    .map((view, index) => ({ ...view, rank: index + 1 }));
}
