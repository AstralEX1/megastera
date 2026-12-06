import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { generateSignedCookie } from 'hono/cookie';
import { getAddress } from 'viem';
import { BASE_CHAIN_ID } from './config.js';
import { MemoryBackendPlanetStore } from './backendPlanet.js';
import { createBackendPlanetRoutes } from './backendPlanetRoutes.js';
import { SIWE_SESSION_COOKIE } from './siweAuth.js';
import { StarError } from './starStore.js';

const WALLET = getAddress('0x1111111111111111111111111111111111111111');
const OTHER = getAddress('0x2222222222222222222222222222222222222222');
const ORIGIN = 'https://megastera.example';
const SECRET = 's'.repeat(32);
const NOW = new Date('2026-08-21T00:00:00.000Z');
const PLANET = '11111111-1111-4111-8111-111111111111';
const STAR = '22222222-2222-4222-8222-222222222222';
const baseConfig = {
  chainId: BASE_CHAIN_ID,
  rpcUrl: 'https://rpc.example.test',
  databaseUrl: 'postgres://example',
  confirmations: 6n,
  siweOrigin: ORIGIN,
  siweSessionSecret: SECRET,
} as const;

async function sessionCookie(address = WALLET) {
  const value = ['v1', address.toLowerCase(), NOW.getTime(), NOW.getTime() + 15 * 60_000].join('.');
  return (await generateSignedCookie(SIWE_SESSION_COOKIE, value, SECRET, { path: '/', secure: true })).split(';')[0];
}

function makeApp(starsEnabled = true, loadConfig?: () => never) {
  const store = new MemoryBackendPlanetStore();
  const fuseStar = vi.fn().mockResolvedValue({ star: { id: STAR }, created: true });
  const setPlanetOrbit = vi.fn().mockResolvedValue({ orbit: null });
  const getGalaxyMap = vi.fn().mockResolvedValue({ slotCount: 256, slots: [] });
  const listStars = vi.fn().mockResolvedValue([]);
  const app = new Hono();
  app.route('/api', createBackendPlanetRoutes({
    loadConfig: loadConfig ?? (() => ({ ...baseConfig, starsEnabled })),
    findTicket: vi.fn(),
    saveProof: vi.fn(),
    getStore: () => store,
    allows: () => true,
    now: () => NOW,
    getPrisma: () => ({} as never),
    assertPulseFresh: vi.fn(),
    fuseStar, setPlanetOrbit, getGalaxyMap, listStars,
  }));
  return { app, fuseStar, setPlanetOrbit, getGalaxyMap, listStars };
}

async function post(app: Hono, path: string, body: unknown, opts: { origin?: string; cookie?: string | null } = {}) {
  const cookie = opts.cookie === undefined ? await sessionCookie() : opts.cookie;
  return app.request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: opts.origin ?? ORIGIN,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

const fuseBody = { expectedAddress: WALLET, planetIds: [PLANET], slotIndex: 3 };
const orbitBody = { expectedAddress: WALLET, starId: STAR, orbitIndex: 1 };
const orbitPath = `/api/planets/${PLANET}/orbit`;

describe('star routes', () => {
  it('returns 404 on all four routes when stars are disabled', async () => {
    const { app } = makeApp(false);
    expect((await app.request('/api/galaxy/map')).status).toBe(404);
    expect((await app.request(`/api/stars?owner=${WALLET}`)).status).toBe(404);
    expect((await post(app, '/api/stars/fuse', fuseBody)).status).toBe(404);
    expect((await post(app, orbitPath, orbitBody)).status).toBe(404);
  });

  it('returns 503 when config fails to load', async () => {
    const { app } = makeApp(true, () => { throw new Error('boom'); });
    expect((await app.request('/api/galaxy/map')).status).toBe(503);
    expect((await post(app, '/api/stars/fuse', fuseBody)).status).toBe(503);
  });

  it('serves the galaxy map with a short public cache', async () => {
    const { app, getGalaxyMap } = makeApp();
    const response = await app.request('/api/galaxy/map');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=15');
    expect(await response.json()).toEqual({ slotCount: 256, slots: [] });
    expect(getGalaxyMap).toHaveBeenCalledOnce();
  });

  it('lists stars for a normalized owner and rejects a bad owner', async () => {
    const { app, listStars } = makeApp();
    expect((await app.request('/api/stars?owner=nope')).status).toBe(400);
    expect((await app.request('/api/stars')).status).toBe(400);
    const response = await app.request(`/api/stars?owner=${WALLET.toLowerCase()}`);
    expect(response.status).toBe(200);
    expect(listStars).toHaveBeenCalledWith(expect.anything(), WALLET);
  });

  it.each([
    ['fuse', '/api/stars/fuse', fuseBody],
    ['orbit', orbitPath, orbitBody],
  ])('%s: rejects bad origin, missing or mismatched session, invalid body', async (_name, path, body) => {
    const { app } = makeApp();
    expect((await post(app, path, body, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(app, path, body, { cookie: null })).status).toBe(401);
    expect((await post(app, path, body, { cookie: await sessionCookie(OTHER) })).status).toBe(401);
    expect((await post(app, path, { ...body, expectedAddress: 'nope' })).status).toBe(400);
    expect((await app.request(`${ORIGIN}${path}`, {
      method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{',
    })).status).toBe(400);
  });

  it('fuse: validates body, uses the session wallet, maps 201/200', async () => {
    const { app, fuseStar } = makeApp();
    expect((await post(app, '/api/stars/fuse', { ...fuseBody, planetIds: 'x' })).status).toBe(400);
    expect((await post(app, '/api/stars/fuse', { ...fuseBody, slotIndex: 1.5 })).status).toBe(400);
    const created = await post(app, '/api/stars/fuse', fuseBody);
    expect(created.status).toBe(201);
    expect(fuseStar).toHaveBeenCalledWith(expect.anything(), {
      walletAddress: WALLET, planetIds: [PLANET], slotIndex: 3,
    });
    fuseStar.mockResolvedValueOnce({ star: { id: STAR }, created: false });
    expect((await post(app, '/api/stars/fuse', fuseBody)).status).toBe(200);
  });

  it('orbit: validates body and passes the session wallet; null detaches', async () => {
    const { app, setPlanetOrbit } = makeApp();
    expect((await post(app, orbitPath, { expectedAddress: WALLET })).status).toBe(400);
    expect((await post(app, orbitPath, { ...orbitBody, orbitIndex: 'a' })).status).toBe(400);
    expect((await post(app, orbitPath, orbitBody)).status).toBe(200);
    expect(setPlanetOrbit).toHaveBeenCalledWith(expect.anything(), {
      walletAddress: WALLET, planetId: PLANET, starId: STAR, orbitIndex: 1,
    });
    expect((await post(app, orbitPath, { expectedAddress: WALLET, starId: null })).status).toBe(200);
    expect(setPlanetOrbit).toHaveBeenLastCalledWith(expect.anything(), {
      walletAddress: WALLET, planetId: PLANET, starId: null, orbitIndex: undefined,
    });
  });

  it('passes StarError status through and maps unknown errors to 503', async () => {
    const { app, fuseStar, setPlanetOrbit } = makeApp();
    fuseStar.mockRejectedValueOnce(new StarError(409, 'Slot taken.'));
    const conflict = await post(app, '/api/stars/fuse', fuseBody);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ error: 'Slot taken.' });
    setPlanetOrbit.mockRejectedValueOnce(new StarError(403, 'Not yours.'));
    expect((await post(app, orbitPath, orbitBody)).status).toBe(403);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fuseStar.mockRejectedValueOnce(new Error('db down'));
    expect((await post(app, '/api/stars/fuse', fuseBody)).status).toBe(503);
    log.mockRestore();
  });

  it('does not shadow existing planet routes', async () => {
    const { app } = makeApp();
    expect((await app.request(`/api/planets/${PLANET}`)).status).toBe(404);
    expect((await app.request('/api/planets/bad!id/gif')).status).toBe(400);
  });
});
