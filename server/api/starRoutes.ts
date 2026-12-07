import { Hono, type Context } from 'hono';
import { getAddress, isAddress } from 'viem';
import { loadBackendPlanetConfig, type BackendPlanetConfig } from './backendConfig.js';
import { getPrismaClient } from './database.js';
import { reportBackendError } from './errorDiagnostics.js';
import type { PrismaClient } from './generated/prisma/client.js';
import { readBoundedJson } from './http.js';
import { getSiweSessionAddress, isExactSiweRequestOrigin } from './siweAuth.js';
import {
  createNftCounter,
  getSeasonTwoLeaderboard,
  getSeasonTwoWallet,
  type NftCounter,
  parseNftContracts,
} from './seasonTwoStore.js';
import { fuseStar, getGalaxyMap, listStars, setPlanetOrbit, StarError } from './starStore.js';

export type StarRouteDependencies = {
  loadConfig: () => BackendPlanetConfig;
  getPrisma: (config: BackendPlanetConfig) => PrismaClient;
  now: () => Date;
  fuseStar: typeof fuseStar;
  setPlanetOrbit: typeof setPlanetOrbit;
  getGalaxyMap: typeof getGalaxyMap;
  listStars: typeof listStars;
  countNfts: (config: BackendPlanetConfig) => NftCounter;
  getSeasonTwoWallet: typeof getSeasonTwoWallet;
  getSeasonTwoLeaderboard: typeof getSeasonTwoLeaderboard;
};

export function createStarRoutes(overrides: Partial<StarRouteDependencies> = {}) {
  const deps: StarRouteDependencies = {
    loadConfig: () => loadBackendPlanetConfig(process.env),
    getPrisma: (config) => getPrismaClient(config.databaseUrl),
    now: () => new Date(),
    fuseStar,
    setPlanetOrbit,
    getGalaxyMap,
    listStars,
    countNfts: (config) =>
      createNftCounter(config.rpcUrl, parseNftContracts(process.env.SEASON_BONUS_NFT_CONTRACTS)),
    getSeasonTwoWallet,
    getSeasonTwoLeaderboard,
    // Callers pass explicit undefined for unset overrides; those must not clobber defaults.
    ...Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== undefined)),
  };
  const app = new Hono();
  // One computed board per instance per minute, so request loops cannot hammer the database and RPC.
  let boardCache: { at: number; rows: unknown; asOf: string } | null = null;
  const BOARD_TTL_MS = 60_000;
  // Optional SEASON_TWO_ENDS_AT freezes accrual at the season's end.
  const seasonClock = () => {
    const now = deps.now();
    const end = Date.parse(process.env.SEASON_TWO_ENDS_AT ?? '');
    return Number.isFinite(end) && end < now.getTime() ? new Date(end) : now;
  };

  // Returns the config, or the response to send (503 not configured / 404 flag off).
  const loadStarConfig = (c: Context): BackendPlanetConfig | Response => {
    let config: BackendPlanetConfig;
    try {
      config = deps.loadConfig();
    } catch {
      return c.json({ error: 'Stars are not configured.' }, 503);
    }
    return config.starsEnabled ? config : c.json({ error: 'Stars are disabled.' }, 404);
  };

  const fail = (c: Context, route: string, error: unknown) =>
    error instanceof StarError
      ? c.json({ error: error.message }, error.status)
      : c.json({ error: 'Star request failed.' }, 503, reportBackendError(route, error));

  // Origin check, body parse, expectedAddress check and SIWE session match; returns the session wallet.
  const authenticate = async (c: Context, config: BackendPlanetConfig) => {
    if (!config.siweOrigin || !isExactSiweRequestOrigin(c, config.siweOrigin)) {
      return { response: c.json({ error: 'Request origin is not allowed.' }, 403) };
    }
    let body: Record<string, unknown>;
    try {
      const parsed = await readBoundedJson(c.req.raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
      body = parsed as Record<string, unknown>;
    } catch {
      return { response: c.json({ error: 'Request body is invalid or too large.' }, 400) };
    }
    const expectedAddress = body.expectedAddress;
    if (typeof expectedAddress !== 'string' || !isAddress(expectedAddress)) {
      return { response: c.json({ error: 'A valid expectedAddress is required.' }, 400) };
    }
    let walletAddress: Awaited<ReturnType<typeof getSiweSessionAddress>>;
    try {
      walletAddress = await getSiweSessionAddress(c, config, deps.now());
    } catch {
      return { response: c.json({ error: 'SIWE authentication is not configured.' }, 503) };
    }
    if (!walletAddress || walletAddress.toLowerCase() !== getAddress(expectedAddress).toLowerCase()) {
      return { response: c.json({ error: 'Wallet authentication is required.' }, 401) };
    }
    return { body, walletAddress };
  };

  app.get('/galaxy/map', async (c) => {
    const config = loadStarConfig(c);
    if (config instanceof Response) return config;
    try {
      const map = await deps.getGalaxyMap(deps.getPrisma(config));
      return c.json(map, 200, { 'Cache-Control': 'public, max-age=15' });
    } catch (error) {
      return fail(c, 'GET /api/galaxy/map', error);
    }
  });

  app.get('/stars', async (c) => {
    const config = loadStarConfig(c);
    if (config instanceof Response) return config;
    const owner = c.req.query('owner');
    if (!owner || !isAddress(owner)) return c.json({ error: 'A valid owner address is required.' }, 400);
    try {
      return c.json({ stars: await deps.listStars(deps.getPrisma(config), getAddress(owner)) });
    } catch (error) {
      return fail(c, 'GET /api/stars', error);
    }
  });

  app.get('/season2/wallets/:address', async (c) => {
    const config = loadStarConfig(c);
    if (config instanceof Response) return config;
    const address = c.req.param('address');
    if (!isAddress(address)) return c.json({ error: 'A valid wallet address is required.' }, 400);
    try {
      const view = await deps.getSeasonTwoWallet(
        deps.getPrisma(config),
        deps.countNfts(config),
        getAddress(address),
        seasonClock(),
      );
      return c.json(view, 200, { 'Cache-Control': 'no-store' });
    } catch (error) {
      return fail(c, 'GET /api/season2/wallets/:address', error);
    }
  });

  app.get('/season2/leaderboard', async (c) => {
    const config = loadStarConfig(c);
    if (config instanceof Response) return config;
    try {
      const started = deps.now().getTime();
      if (!boardCache || started - boardCache.at >= BOARD_TTL_MS) {
        const at = seasonClock();
        const rows = await deps.getSeasonTwoLeaderboard(deps.getPrisma(config), deps.countNfts(config), at);
        boardCache = { at: started, rows, asOf: at.toISOString() };
      }
      return c.json({ rows: boardCache.rows, asOf: boardCache.asOf }, 200, {
        'Cache-Control': 'public, max-age=60',
      });
    } catch (error) {
      return fail(c, 'GET /api/season2/leaderboard', error);
    }
  });

  app.post('/stars/fuse', async (c) => {
    const config = loadStarConfig(c);
    if (config instanceof Response) return config;
    const auth = await authenticate(c, config);
    if (auth.response) return auth.response;
    const { planetIds, slotIndex } = auth.body;
    if (!Array.isArray(planetIds) || !planetIds.every((id) => typeof id === 'string')) {
      return c.json({ error: 'planetIds must be an array of strings.' }, 400);
    }
    if (typeof slotIndex !== 'number' || !Number.isInteger(slotIndex)) {
      return c.json({ error: 'slotIndex must be an integer.' }, 400);
    }
    try {
      const { star, created } = await deps.fuseStar(deps.getPrisma(config), {
        walletAddress: auth.walletAddress,
        planetIds,
        slotIndex,
      });
      return c.json({ star }, created ? 201 : 200);
    } catch (error) {
      return fail(c, 'POST /api/stars/fuse', error);
    }
  });

  app.post('/planets/:planetId/orbit', async (c) => {
    const config = loadStarConfig(c);
    if (config instanceof Response) return config;
    const auth = await authenticate(c, config);
    if (auth.response) return auth.response;
    const { starId, orbitIndex } = auth.body;
    if (starId !== null && typeof starId !== 'string') {
      return c.json({ error: 'starId must be a string or null.' }, 400);
    }
    if (orbitIndex !== undefined && (typeof orbitIndex !== 'number' || !Number.isInteger(orbitIndex))) {
      return c.json({ error: 'orbitIndex must be an integer.' }, 400);
    }
    try {
      const result = await deps.setPlanetOrbit(deps.getPrisma(config), {
        walletAddress: auth.walletAddress,
        planetId: c.req.param('planetId'),
        starId,
        orbitIndex,
      });
      return c.json(result);
    } catch (error) {
      return fail(c, 'POST /api/planets/:planetId/orbit', error);
    }
  });

  return app;
}
