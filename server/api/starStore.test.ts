import { describe, expect, it, vi } from 'vitest';
import { deriveStar, STAR_ALGORITHM_VERSION, transferArrivesAt } from '../../shared/stars.js';
import type { PrismaClient } from './generated/prisma/client.js';
import { fuseStar, getGalaxyMap, listStars, StarError, setPlanetOrbit } from './starStore.js';

const OWNER = '0x1111111111111111111111111111111111111111';
const OTHER = '0x2222222222222222222222222222222222222222';
const CLOCK = new Date('2026-12-06T12:00:00.000Z');
const LATER = new Date('2026-12-06T13:00:00.000Z');
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
const PLANET_IDS = [1, 2, 3, 4, 5].map(uuid);
const SPARE_ID = uuid(6);
const STAR_ID = uuid(100);

type PlanetRow = {
  id: string;
  ownerAddress: string;
  seed: string;
  planetType: string;
  rarity: string;
  baseMineralsPerDay: bigint;
  status: string;
  upgradeLevel: number;
};
type StarRow = {
  id: string;
  ownerAddress: string;
  slotIndex: number;
  seed: string;
  algorithmVersion: string;
  starClass: string;
  rarity: string;
  mass: number;
  affinityType: string;
  coreMineralsPerDayMicros: bigint;
  fusedAt: Date;
};
type OrbitRow = {
  id: string;
  planetId: string;
  starId: string;
  orbitIndex: number;
  assignedAt: Date;
  removedAt: Date | null;
};

function makePlanet(id: string, index: number, overrides: Partial<PlanetRow> = {}): PlanetRow {
  return {
    id,
    ownerAddress: OWNER,
    seed: `0x${(index + 1).toString(16).padStart(2, '0').repeat(32)}`,
    planetType: index % 2 ? 'Gaia' : 'Gas Giant',
    rarity: 'Common',
    baseMineralsPerDay: 10n + BigInt(index),
    status: 'READY',
    upgradeLevel: 0,
    ...overrides,
  };
}

const p2002 = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });

function makePrisma(
  options: {
    clock?: Date;
    failStarCreate?: boolean;
    failFusionCreate?: boolean;
    failFusionCreateRaw?: boolean;
    failOrbitCreate?: boolean;
  } = {},
) {
  const planets = new Map<string, PlanetRow>();
  [...PLANET_IDS, SPARE_ID].forEach((id, index) => {
    planets.set(id, makePlanet(id, index));
  });
  const stars: StarRow[] = [];
  const fusions: Array<{ planetId: string; starId: string }> = [];
  const orbits: OrbitRow[] = [];
  const events: string[] = [];
  let clock = options.clock ?? CLOCK;
  let nextId = 1000;

  const withRelations = (star: StarRow) => ({
    ...star,
    fusions: fusions.filter((f) => f.starId === star.id).map(({ planetId }) => ({ planetId })),
    orbitAssignments: orbits.filter((o) => o.starId === star.id && o.removedAt === null),
  });
  const findStar = (where: { id?: string; seed?: string; slotIndex?: number }) =>
    stars.find(
      (s) =>
        (where.id ?? s.id) === s.id &&
        (where.seed ?? s.seed) === s.seed &&
        (where.slotIndex ?? s.slotIndex) === s.slotIndex,
    );
  const idIn = (where: { planetId: { in: string[] } }) => where.planetId.in;

  const tx = {
    $queryRaw: vi.fn((query: unknown, ...values: unknown[]) => {
      if (Array.isArray(query)) {
        events.push(`wallet-lock:${String(values[0])}`);
        return [{ locked: 1 }];
      }
      const { sql, values: params } = query as { sql: string; values: unknown[] };
      if (sql.includes('clock_timestamp')) {
        events.push('clock');
        return [{ now: clock }];
      }
      events.push(`planet-lock:${String(params[0])}`);
      return planets.has(String(params[0])) ? [{ id: params[0] }] : [];
    }),
    backendPlanet: {
      findMany: vi.fn(({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.map((id) => planets.get(id)).filter(Boolean),
      ),
    },
    star: {
      findUnique: vi.fn(
        ({
          where,
          include,
        }: {
          where: { id?: string; seed?: string; slotIndex?: number };
          include?: unknown;
        }) => {
          const star = findStar(where);
          return star ? (include ? withRelations(star) : { ...star }) : null;
        },
      ),
      create: vi.fn(async ({ data }: { data: Omit<StarRow, 'id'> }) => {
        if (options.failStarCreate) throw p2002();
        const star = { id: STAR_ID, ...data };
        stars.push(star);
        return { ...star };
      }),
      findMany: vi.fn(
        ({
          where,
          select,
        }: {
          where?: { ownerAddress?: string };
          select?: Record<string, true>;
        } = {}) =>
          stars
            .filter((s) => !where?.ownerAddress || s.ownerAddress === where.ownerAddress)
            .map((s) =>
              select
                ? Object.fromEntries(
                    Object.keys(select).map((key) => [key, s[key as keyof StarRow]]),
                  )
                : withRelations(s),
            ),
      ),
    },
    starFusion: {
      count: vi.fn(
        ({ where }: { where: { planetId: { in: string[] } } }) =>
          fusions.filter((f) => idIn(where).includes(f.planetId)).length,
      ),
      findUnique: vi.fn(
        ({ where }: { where: { planetId: string } }) =>
          fusions.find((f) => f.planetId === where.planetId) ?? null,
      ),
      createMany: vi.fn(async ({ data }: { data: Array<{ planetId: string; starId: string }> }) => {
        if (options.failFusionCreate) throw p2002();
        if (options.failFusionCreateRaw)
          throw Object.assign(new Error('UniqueConstraintViolation'), {
            cause: { originalCode: '23505' },
          });
        fusions.push(...data);
        return { count: data.length };
      }),
    },
    orbitAssignment: {
      count: vi.fn(
        ({ where }: { where: { planetId: { in: string[] } } }) =>
          orbits.filter((o) => o.removedAt === null && idIn(where).includes(o.planetId)).length,
      ),
      findFirst: vi.fn(
        ({ where }: { where: { planetId: string } }) =>
          orbits.find((o) => o.planetId === where.planetId && o.removedAt === null) ?? null,
      ),
      findMany: vi.fn(({ where }: { where: { starId: string; planetId: { not: string } } }) =>
        orbits
          .filter(
            (o) =>
              o.starId === where.starId &&
              o.removedAt === null &&
              o.planetId !== where.planetId.not,
          )
          .map((o) => ({ ...o, planet: { planetType: planets.get(o.planetId)?.planetType } })),
      ),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Partial<OrbitRow> }) =>
        Object.assign(orbits.find((o) => o.id === where.id) as OrbitRow, data),
      ),
      create: vi.fn(async ({ data }: { data: Omit<OrbitRow, 'id' | 'removedAt'> }) => {
        if (options.failOrbitCreate) throw p2002();
        const row = { id: uuid(nextId++), removedAt: null, ...data };
        orbits.push(row);
        return { ...row };
      }),
    },
  };
  return {
    prisma: {
      $transaction: vi.fn(async (callback: (value: typeof tx) => unknown) => callback(tx)),
      star: tx.star,
    } as unknown as PrismaClient,
    tx,
    planets,
    stars,
    fusions,
    orbits,
    events,
    setClock: (value: Date) => {
      clock = value;
    },
    addStar: (overrides: Partial<StarRow> = {}) => {
      const star: StarRow = {
        id: STAR_ID,
        ownerAddress: OWNER,
        slotIndex: 7,
        seed: `0x${'ab'.repeat(32)}`,
        algorithmVersion: STAR_ALGORITHM_VERSION,
        starClass: 'yellow',
        rarity: 'Common',
        mass: 9,
        affinityType: 'gaia',
        coreMineralsPerDayMicros: 1n,
        fusedAt: CLOCK,
        ...overrides,
      };
      stars.push(star);
      return star;
    },
  };
}

async function expectStarError(promise: Promise<unknown>, status: number, message?: string) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(StarError);
  expect((error as StarError).status).toBe(status);
  if (message) expect((error as StarError).message).toBe(message);
}

const fuse = (
  fixture: ReturnType<typeof makePrisma>,
  overrides: Partial<Parameters<typeof fuseStar>[1]> = {},
) =>
  fuseStar(fixture.prisma, {
    walletAddress: OWNER.toUpperCase().replace('0X', '0x'),
    planetIds: [...PLANET_IDS],
    slotIndex: 12,
    ...overrides,
  });

describe('fuseStar', () => {
  it('stores the server-derived star and fusions after locking wallet and planets in sorted order', async () => {
    const fixture = makePrisma();
    const reversed = [...PLANET_IDS].reverse();
    const result = await fuse(fixture, { planetIds: reversed });
    const expected = deriveStar(
      reversed.map((id) => {
        const planet = fixture.planets.get(id) as PlanetRow;
        return { ...planet, seed: planet.seed as `0x${string}` };
      }),
    );

    expect(result.created).toBe(true);
    expect(fixture.stars[0]).toEqual({
      id: STAR_ID,
      ownerAddress: OWNER,
      slotIndex: 12,
      seed: expected.seed,
      algorithmVersion: STAR_ALGORITHM_VERSION,
      starClass: expected.starClass,
      rarity: expected.rarity,
      mass: expected.mass,
      affinityType: expected.affinityType,
      coreMineralsPerDayMicros: expected.coreMineralsPerDayMicros,
      fusedAt: CLOCK,
    });
    expect(fixture.fusions.map((f) => f.planetId).sort()).toEqual([...PLANET_IDS].sort());
    expect(result.star).toMatchObject({
      id: STAR_ID,
      slotIndex: 12,
      seed: expected.seed,
      coreMineralsPerDayMicros: expected.coreMineralsPerDayMicros.toString(),
      ownerAddress: OWNER,
      fusedAt: CLOCK.toISOString(),
      planetIds: [...PLANET_IDS].sort(),
      orbits: [],
    });
    expect(fixture.events.slice(0, 6)).toEqual([
      `wallet-lock:${OWNER}`,
      ...[...PLANET_IDS].sort().map((id) => `planet-lock:${id}`),
    ]);
    // Fusion never changes the planet status.
    expect([...fixture.planets.values()].every((p) => p.status === 'READY')).toBe(true);
  });

  it('returns the existing star without a duplicate when the same wallet retries (Review Focus 4)', async () => {
    const fixture = makePrisma();
    const first = await fuse(fixture);
    fixture.setClock(LATER);
    const second = await fuse(fixture);
    expect(second.created).toBe(false);
    expect(second.star).toEqual(first.star);
    expect(fixture.stars).toHaveLength(1);
    expect(fixture.fusions).toHaveLength(5);
  });

  it.each([
    ['four planets', { planetIds: PLANET_IDS.slice(0, 4) }],
    ['a duplicate planet', { planetIds: [...PLANET_IDS.slice(0, 4), PLANET_IDS[0] as string] }],
    ['a non-UUID id', { planetIds: [...PLANET_IDS.slice(0, 4), 'planet-5'] }],
    ['slot 256', { slotIndex: 256 }],
    ['slot -1', { slotIndex: -1 }],
    ['fractional slot', { slotIndex: 1.5 }],
  ])('rejects %s with 400', async (_label, overrides) => {
    const fixture = makePrisma();
    await expectStarError(fuse(fixture, overrides), 400);
    expect(fixture.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing planet', async () => {
    const fixture = makePrisma();
    fixture.planets.delete(PLANET_IDS[2] as string);
    await expectStarError(fuse(fixture), 404);
  });

  it("returns 403 for another wallet's planet", async () => {
    const fixture = makePrisma();
    (fixture.planets.get(PLANET_IDS[1] as string) as PlanetRow).ownerAddress = OTHER;
    await expectStarError(fuse(fixture), 403);
  });

  it('returns 422 for a planet that is not READY', async () => {
    const fixture = makePrisma();
    (fixture.planets.get(PLANET_IDS[3] as string) as PlanetRow).status = 'GENERATING';
    await expectStarError(fuse(fixture), 422);
  });

  it('returns 409 for a planet with paid upgrades and writes nothing', async () => {
    const fixture = makePrisma();
    (fixture.planets.get(PLANET_IDS[2] as string) as PlanetRow).upgradeLevel = 1;
    await expectStarError(fuse(fixture), 409, 'Planet has paid upgrades and cannot be fused.');
    expect(fixture.stars).toHaveLength(0);
    expect(fixture.fusions).toHaveLength(0);
  });

  it('returns 409 when a planet is already fused into another star', async () => {
    const fixture = makePrisma();
    fixture.addStar({ id: uuid(200), slotIndex: 3 });
    fixture.fusions.push({ planetId: PLANET_IDS[0] as string, starId: uuid(200) });
    await expectStarError(fuse(fixture), 409, 'Planet is already fused.');
  });

  it('returns 409 when a planet is on an active orbit', async () => {
    const fixture = makePrisma();
    fixture.orbits.push({
      id: uuid(300),
      planetId: PLANET_IDS[4] as string,
      starId: uuid(200),
      orbitIndex: 0,
      assignedAt: CLOCK,
      removedAt: null,
    });
    await expectStarError(fuse(fixture), 409, 'Planet is already on an orbit.');
  });

  it('ignores removed orbit rows', async () => {
    const fixture = makePrisma();
    fixture.orbits.push({
      id: uuid(300),
      planetId: PLANET_IDS[4] as string,
      starId: uuid(200),
      orbitIndex: 0,
      assignedAt: CLOCK,
      removedAt: CLOCK,
    });
    expect((await fuse(fixture)).created).toBe(true);
  });

  it('returns 409 when the slot is taken (pre-check)', async () => {
    const fixture = makePrisma();
    fixture.addStar({ id: uuid(200), slotIndex: 12 });
    await expectStarError(fuse(fixture), 409, 'Galaxy slot is already taken.');
    expect(fixture.tx.star.create).not.toHaveBeenCalled();
  });

  it('maps P2002 on star insert to 409 slot taken', async () => {
    await expectStarError(
      fuse(makePrisma({ failStarCreate: true })),
      409,
      'Galaxy slot is already taken.',
    );
  });

  it('maps P2002 on fusion insert to 409 already fused', async () => {
    await expectStarError(
      fuse(makePrisma({ failFusionCreate: true })),
      409,
      'Planet is already fused.',
    );
  });

  it('maps the raw 23505 driver error from createMany to 409 already fused', async () => {
    await expectStarError(
      fuse(makePrisma({ failFusionCreateRaw: true })),
      409,
      'Planet is already fused.',
    );
  });

  it('does not treat a same-seed star on another slot as an idempotent hit', async () => {
    const fixture = makePrisma();
    await fuse(fixture);
    await expectStarError(fuse(fixture, { slotIndex: 13 }), 409, 'Planet is already fused.');
  });
});

describe('setPlanetOrbit', () => {
  const place = (
    fixture: ReturnType<typeof makePrisma>,
    overrides: Partial<Parameters<typeof setPlanetOrbit>[1]> = {},
  ) =>
    setPlanetOrbit(fixture.prisma, {
      walletAddress: OWNER,
      planetId: SPARE_ID,
      starId: STAR_ID,
      orbitIndex: 1,
      ...overrides,
    });

  it('inserts an assignment at the DB clock with the transfer arrival time', async () => {
    const fixture = makePrisma();
    fixture.addStar();
    const result = await place(fixture);
    expect(result.orbit).toEqual({
      planetId: SPARE_ID,
      starId: STAR_ID,
      orbitIndex: 1,
      assignedAt: CLOCK.toISOString(),
      arrivesAt: transferArrivesAt(CLOCK).toISOString(),
    });
    expect(fixture.events.slice(0, 2)).toEqual([`wallet-lock:${OWNER}`, `planet-lock:${SPARE_ID}`]);
  });

  it('keeps the current row and timer for the same star and orbit (Review Focus 5)', async () => {
    const fixture = makePrisma();
    fixture.addStar();
    const first = await place(fixture);
    fixture.setClock(LATER);
    const second = await place(fixture);
    expect(second).toEqual(first);
    expect(fixture.orbits).toHaveLength(1);
    expect(fixture.tx.orbitAssignment.create).toHaveBeenCalledTimes(1);
  });

  it('closes the active row and restarts the transfer when moving orbit', async () => {
    const fixture = makePrisma();
    fixture.addStar();
    await place(fixture);
    fixture.setClock(LATER);
    const moved = await place(fixture, { orbitIndex: 3 });
    expect(moved.orbit).toMatchObject({ orbitIndex: 3, assignedAt: LATER.toISOString() });
    expect(fixture.orbits.map((o) => o.removedAt)).toEqual([LATER, null]);
  });

  it('removes the planet from its orbit with starId null', async () => {
    const fixture = makePrisma();
    fixture.addStar();
    await place(fixture);
    fixture.setClock(LATER);
    expect(await place(fixture, { starId: null, orbitIndex: undefined })).toEqual({ orbit: null });
    expect(fixture.orbits[0]?.removedAt).toEqual(LATER);
  });

  it('treats removing a planet with no orbit as a no-op', async () => {
    const fixture = makePrisma();
    expect(await place(fixture, { starId: null })).toEqual({ orbit: null });
    expect(fixture.tx.orbitAssignment.update).not.toHaveBeenCalled();
  });

  it.each([
    ['bad planet id', { planetId: 'nope' }],
    ['bad star id', { starId: 'nope' }],
    ['missing orbit index', { orbitIndex: undefined }],
    ['fractional orbit index', { orbitIndex: 0.5 }],
  ])('rejects %s with 400', async (_label, overrides) => {
    await expectStarError(place(makePrisma(), overrides), 400);
  });

  it('returns 404 for a missing planet', async () => {
    const fixture = makePrisma();
    fixture.addStar();
    fixture.planets.delete(SPARE_ID);
    await expectStarError(place(fixture), 404, 'Planet not found.');
  });

  it("returns 403 for another wallet's planet", async () => {
    const fixture = makePrisma();
    fixture.addStar();
    (fixture.planets.get(SPARE_ID) as PlanetRow).ownerAddress = OTHER;
    await expectStarError(place(fixture), 403);
  });

  it('returns 404 for a missing star', async () => {
    await expectStarError(place(makePrisma()), 404, 'Star not found.');
  });

  it("returns 403 for another wallet's star", async () => {
    const fixture = makePrisma();
    fixture.addStar({ ownerAddress: OTHER });
    await expectStarError(place(fixture), 403);
  });

  it('returns 409 for a fused planet', async () => {
    const fixture = makePrisma();
    fixture.addStar();
    fixture.fusions.push({ planetId: SPARE_ID, starId: STAR_ID });
    await expectStarError(place(fixture), 409);
  });

  it('returns 422 for a planet that is not READY', async () => {
    const fixture = makePrisma();
    fixture.addStar();
    (fixture.planets.get(SPARE_ID) as PlanetRow).status = 'FAILED';
    await expectStarError(place(fixture), 422, 'Planet is not ready.');
    expect(fixture.tx.orbitAssignment.create).not.toHaveBeenCalled();
  });

  it('returns 422 for an orbit the star class does not have', async () => {
    const fixture = makePrisma();
    fixture.addStar({ starClass: 'red-dwarf' });
    await expectStarError(place(fixture, { orbitIndex: 5 }), 422);
  });

  it('returns 409 when the orbit is full', async () => {
    const fixture = makePrisma();
    fixture.addStar();
    for (const id of [uuid(7), uuid(8)]) {
      fixture.orbits.push({
        id: uuid(400 + fixture.orbits.length),
        planetId: id,
        starId: STAR_ID,
        orbitIndex: 1,
        assignedAt: CLOCK,
        removedAt: null,
      });
    }
    await expectStarError(place(fixture), 409);
  });

  it('maps P2002 on the active-orbit index to 409', async () => {
    const fixture = makePrisma({ failOrbitCreate: true });
    fixture.addStar();
    await expectStarError(place(fixture), 409, 'Planet is already on an orbit.');
  });
});

describe('star reads', () => {
  it('returns all 256 slots with the claimed one filled', async () => {
    const fixture = makePrisma();
    fixture.addStar({ slotIndex: 42 });
    const map = await getGalaxyMap(fixture.prisma);
    expect(map.slotCount).toBe(256);
    expect(map.slots).toHaveLength(256);
    expect(map.slots.map((s) => s.slotIndex)).toEqual([...Array(256).keys()]);
    expect(map.slots[42]?.star).toEqual({
      id: STAR_ID,
      seed: `0x${'ab'.repeat(32)}`,
      starClass: 'yellow',
      rarity: 'Common',
      ownerAddress: OWNER,
    });
    expect(map.slots.filter((s) => s.star)).toHaveLength(1);
  });

  it("lists a wallet's stars with planets and active orbits", async () => {
    const fixture = makePrisma();
    await fuse(fixture);
    const stars = await listStars(fixture.prisma, OWNER.toUpperCase().replace('0X', '0x'));
    expect(stars).toHaveLength(1);
    expect(stars[0]?.planetIds).toEqual([...PLANET_IDS].sort());
    expect(await listStars(fixture.prisma, OTHER)).toEqual([]);
  });
});
