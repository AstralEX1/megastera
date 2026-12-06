import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MEGASTERA_SOURCE } from './config.js';
import { PrismaClient } from './generated/prisma/client.js';
import { fuseStar, StarError, setPlanetOrbit } from './starStore.js';

const testDatabaseUrl = process.env.MINERAL_ECONOMY_TEST_DATABASE_URL?.trim();
if (!testDatabaseUrl && process.env.MINERAL_ECONOMY_REQUIRE_POSTGRES === '1') {
  throw new Error('MINERAL_ECONOMY_TEST_DATABASE_URL is required for the PostgreSQL star suite.');
}
const describePostgres = testDatabaseUrl ? describe : describe.skip;
// Own wallets and fixture ids so this suite never touches rows of the mineral suite.
const OWNER = '0xcccccccccccccccccccccccccccccccccccccccc';
const OTHER_OWNER = '0xdddddddddddddddddddddddddddddddddddddddd';
const WALLETS = [OWNER, OTHER_OWNER];
let nextFixtureId = 98_001;

function createClient() {
  if (!testDatabaseUrl) throw new Error('The explicit star test database is not configured.');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl, max: 1 }) });
}

function repeatedHex(value: number): `0x${string}` {
  return `0x${(value % 256).toString(16).padStart(2, '0').repeat(32)}` as `0x${string}`;
}

async function createPlanet(prisma: PrismaClient, ownerAddress: string): Promise<string> {
  const fixtureId = nextFixtureId++;
  const generatedAt = new Date();
  const ticket = await prisma.ticketPurchase.create({
    data: {
      chainId: 8453,
      jackpotAddress: `0x${'11'.repeat(20)}`,
      ticketId: fixtureId.toString(),
      drawingId: fixtureId.toString(),
      recipient: ownerAddress,
      normals: [1, 2, 3, 4, 5],
      bonusBall: 6,
      source: MEGASTERA_SOURCE.padEnd(66, '0'),
      originTxHash: repeatedHex(fixtureId),
      blockNumber: BigInt(30_000_000 + fixtureId),
      blockHash: repeatedHex(fixtureId + 1),
      logIndex: fixtureId,
      purchasedAt: generatedAt,
    },
  });
  const planet = await prisma.backendPlanet.create({
    data: {
      ticketPurchaseId: ticket.id,
      chainId: 8453,
      ticketId: fixtureId.toString(),
      ownerAddress,
      seed: repeatedHex(fixtureId + 2),
      traitsHash: repeatedHex(fixtureId + 3),
      generatorVersion: 1,
      planetName: `Star Planet ${fixtureId}`,
      planetType: 'Gaia',
      terrain: 'Plains',
      rarity: 'Common',
      satelliteCount: 0,
      hasRing: false,
      baseMineralsPerDay: 1n,
      generatedAt,
      status: 'READY',
      gifData: Buffer.from('gif'),
      gifHash: repeatedHex(fixtureId + 4),
    },
  });
  return planet.id;
}

async function createPlanets(prisma: PrismaClient, ownerAddress: string, count: number) {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) ids.push(await createPlanet(prisma, ownerAddress));
  return ids;
}

async function clearStarTables(prisma: PrismaClient): Promise<void> {
  await prisma.orbitAssignment.deleteMany();
  await prisma.starFusion.deleteMany();
  await prisma.star.deleteMany();
  await prisma.backendPlanet.deleteMany({ where: { ownerAddress: { in: WALLETS } } });
  await prisma.ticketPurchase.deleteMany({ where: { recipient: { in: WALLETS } } });
}

async function expectConflict(
  result: PromiseSettledResult<unknown> | Promise<unknown>,
  message?: string,
) {
  const error =
    result instanceof Promise
      ? await result.then(
          () => undefined,
          (reason: unknown) => reason,
        )
      : result.status === 'rejected'
        ? result.reason
        : undefined;
  expect(error).toBeInstanceOf(StarError);
  expect((error as StarError).status).toBe(409);
  if (message) expect((error as StarError).message).toBe(message);
}

describePostgres('Star PostgreSQL concurrency', () => {
  let first: PrismaClient;
  let second: PrismaClient;

  beforeAll(() => {
    first = createClient();
    second = createClient();
  });

  beforeEach(async () => {
    await clearStarTables(first);
  });

  afterAll(async () => {
    await Promise.all([first.$disconnect(), second.$disconnect()]);
  });

  it('lets exactly one of two wallets fuse onto the same slot', async () => {
    const ownerPlanets = await createPlanets(first, OWNER, 5);
    const otherPlanets = await createPlanets(first, OTHER_OWNER, 5);

    const results = await Promise.allSettled([
      fuseStar(first, { walletAddress: OWNER, planetIds: ownerPlanets, slotIndex: 7 }),
      fuseStar(second, { walletAddress: OTHER_OWNER, planetIds: otherPlanets, slotIndex: 7 }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    await expectConflict(
      results.find((result) => result.status === 'rejected') as PromiseRejectedResult,
      'Galaxy slot is already taken.',
    );
    expect(await first.star.count()).toBe(1);
    expect(await first.starFusion.count()).toBe(5);
  });

  it('lets exactly one of two same-wallet fusions that share a planet win', async () => {
    const [shared, ...rest] = await createPlanets(first, OWNER, 9);
    const left = [shared as string, ...rest.slice(0, 4)];
    const right = [shared as string, ...rest.slice(4)];

    const results = await Promise.allSettled([
      fuseStar(first, { walletAddress: OWNER, planetIds: left, slotIndex: 20 }),
      fuseStar(second, { walletAddress: OWNER, planetIds: right, slotIndex: 21 }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    await expectConflict(
      results.find((result) => result.status === 'rejected') as PromiseRejectedResult,
      'Planet is already fused.',
    );
    expect(await first.star.count()).toBe(1);
  });

  it('blocks fusing an orbiting planet and orbiting a fused planet', async () => {
    const [orbiter, ...fused] = await createPlanets(first, OWNER, 10);
    const { star } = await fuseStar(first, {
      walletAddress: OWNER,
      planetIds: fused.slice(0, 5),
      slotIndex: 30,
    });
    await setPlanetOrbit(first, {
      walletAddress: OWNER,
      planetId: orbiter as string,
      starId: star.id,
      orbitIndex: 0,
    });

    await expectConflict(
      fuseStar(second, {
        walletAddress: OWNER,
        planetIds: [orbiter as string, ...fused.slice(5, 9)],
        slotIndex: 31,
      }),
      'Planet is already on an orbit.',
    );
    await expectConflict(
      setPlanetOrbit(second, {
        walletAddress: OWNER,
        planetId: fused[0] as string,
        starId: star.id,
        orbitIndex: 0,
      }),
      'Planet is fused into a Star.',
    );
    expect(await first.star.count()).toBe(1);
  });

  // The pre-checks above usually win the race; these prove the DB backstop that starStore maps to 409.
  it('surfaces unique violations inside interactive transactions as P2002 or 23505', async () => {
    const [orbiter, ...planets] = await createPlanets(first, OWNER, 6);
    const { star } = await fuseStar(first, {
      walletAddress: OWNER,
      planetIds: planets,
      slotIndex: 40,
    });
    const {
      id: _id,
      fusedAt,
      ...columns
    } = await first.star.findUniqueOrThrow({ where: { id: star.id } });
    const p2002 = expect.objectContaining({ code: 'P2002' });

    await expect(
      first.$transaction((tx) =>
        tx.star.create({ data: { ...columns, seed: repeatedHex(250), fusedAt } }),
      ),
    ).rejects.toEqual(p2002);
    await expect(
      first.$transaction((tx) =>
        tx.starFusion.createMany({ data: [{ planetId: planets[0] as string, starId: star.id }] }),
      ),
      // createMany reports the raw driver error, which starStore also maps to 409.
    ).rejects.toEqual(expect.objectContaining({ cause: expect.objectContaining({ originalCode: '23505' }) }));
    await first.orbitAssignment.create({
      data: { planetId: orbiter as string, starId: star.id, orbitIndex: 0, assignedAt: fusedAt },
    });
    // Partial unique index: one active orbit per planet.
    await expect(
      first.$transaction((tx) =>
        tx.orbitAssignment.create({
          data: {
            planetId: orbiter as string,
            starId: star.id,
            orbitIndex: 1,
            assignedAt: fusedAt,
          },
        }),
      ),
    ).rejects.toEqual(p2002);
  });
});
