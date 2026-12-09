import { type Address, getAddress } from 'viem';
import { backendApiFetch, responseError, sameOriginBackendApiFetch } from './backendApi';

/** Shapes of server/api/starStore.ts views, as JSON. */
export type ServerStarOrbit = { planetId: string; orbitIndex: number; assignedAt: string; arrivesAt: string };
export type ServerStar = {
  id: string;
  slotIndex: number;
  seed: string;
  ownerAddress: string;
  planetIds: string[];
  orbits: ServerStarOrbit[];
};
export type GalaxySlot = {
  slotIndex: number;
  x: number;
  y: number;
  star: { id: string; seed: string; starClass: string; rarity: string; ownerAddress: string } | null;
};

async function readJson(response: Response, fallback: string) {
  const payload = await response.json().catch(() => undefined);
  if (!response.ok) throw responseError(response, payload, fallback);
  if (!payload || typeof payload !== 'object') throw new Error(`${fallback} (malformed response)`);
  return payload as Record<string, unknown>;
}

/** The shared galaxy map, or null when the server has stars switched off (404). */
export async function fetchGalaxyMap(signal?: AbortSignal): Promise<GalaxySlot[] | null> {
  const response = await backendApiFetch('/api/galaxy/map', { signal });
  if (response.status === 404) return null;
  const payload = await readJson(response, `Galaxy map returned HTTP ${response.status}.`);
  if (!Array.isArray(payload.slots)) throw new Error('Galaxy map response is malformed.');
  return payload.slots as GalaxySlot[];
}

export async function fetchWalletStars(owner: Address, signal?: AbortSignal): Promise<ServerStar[]> {
  const response = await backendApiFetch(`/api/stars?owner=${getAddress(owner)}`, { signal });
  const payload = await readJson(response, `Stars returned HTTP ${response.status}.`);
  if (!Array.isArray(payload.stars)) throw new Error('Stars response is malformed.');
  return payload.stars as ServerStar[];
}

function postJson(path: string, body: unknown) {
  return sameOriginBackendApiFetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  });
}

export async function requestStarFuse(args: { expectedAddress: Address; planetIds: string[]; slotIndex: number }) {
  const response = await postJson('/api/stars/fuse', { ...args, expectedAddress: getAddress(args.expectedAddress) });
  await readJson(response, `Star fusion returned HTTP ${response.status}.`);
}

/** starId null takes the Planet off its orbit. */
export async function requestPlanetOrbit(args: {
  expectedAddress: Address;
  planetId: string;
  starId: string | null;
  orbitIndex?: number;
}) {
  const { planetId, ...body } = args;
  const response = await postJson(`/api/planets/${encodeURIComponent(planetId)}/orbit`, {
    ...body,
    expectedAddress: getAddress(args.expectedAddress),
  });
  await readJson(response, `Orbit change returned HTTP ${response.status}.`);
}

/** Shape of server/api/seasonTwoStore.ts SeasonTwoWalletView, as JSON. */
export type SeasonTwoWallet = {
  address: string;
  ratePerDayMicros: string;
  accruedMicros: string;
  starCount: number;
  orbitingPlanets: number;
  freePlanets: number;
  bonus: {
    seasonOneRank: number | null;
    achievementStars: number;
    nftCount: number;
    parts: { kind: 'seasonOneRank' | 'achievements' | 'seasonOneExplorer' | 'nft'; bps: number }[];
    totalBps: number;
  };
  asOf: string;
};
export type SeasonTwoRow = SeasonTwoWallet & { rank: number };

/** null when the server has stars off (404). */
export async function fetchSeasonTwoWallet(owner: Address, signal?: AbortSignal): Promise<SeasonTwoWallet | null> {
  const response = await backendApiFetch(`/api/season2/wallets/${getAddress(owner)}`, { signal });
  if (response.status === 404) return null;
  const payload = await readJson(response, `Season 2 standing returned HTTP ${response.status}.`);
  if (typeof payload.accruedMicros !== 'string' || !payload.bonus) throw new Error('Season 2 standing is malformed.');
  return payload as unknown as SeasonTwoWallet;
}

export async function fetchSeasonTwoLeaderboard(signal?: AbortSignal): Promise<SeasonTwoRow[] | null> {
  const response = await backendApiFetch('/api/season2/leaderboard', { signal });
  if (response.status === 404) return null;
  const payload = await readJson(response, `Season 2 leaderboard returned HTTP ${response.status}.`);
  if (!Array.isArray(payload.rows)) throw new Error('Season 2 leaderboard is malformed.');
  return payload.rows as SeasonTwoRow[];
}
