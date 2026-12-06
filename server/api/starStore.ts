import type { Hex } from 'viem';
import {
  GALAXY_SLOT_COUNT,
  galaxySlotPosition,
  isGalaxySlotIndex,
} from '../../shared/galaxyMap.js';
import {
  deriveStar,
  PLANETS_PER_STAR,
  STAR_ALGORITHM_VERSION,
  type StarClass,
  transferArrivesAt,
  validateStarSystem,
} from '../../shared/stars.js';
import { Prisma, type PrismaClient } from './generated/prisma/client.js';
import { acquireMineralWalletLock, getPostgresClockTimestamp } from './mineralAccounts.js';

export type StarErrorStatus = 400 | 403 | 404 | 409 | 422;

export class StarError extends Error {
  constructor(
    readonly status: StarErrorStatus,
    message: string,
  ) {
    super(message);
    this.name = 'StarError';
  }
}

export type StarOrbitView = {
  planetId: string;
  orbitIndex: number;
  assignedAt: string;
  arrivesAt: string;
};

export type StarView = {
  id: string;
  slotIndex: number;
  x: number;
  y: number;
  seed: string;
  starClass: string;
  rarity: string;
  mass: number;
  affinityType: string;
  coreMineralsPerDayMicros: string;
  ownerAddress: string;
  fusedAt: string;
  planetIds: string[];
  orbits: StarOrbitView[];
};

export type OrbitView = {
  planetId: string;
  starId: string;
  orbitIndex: number;
  assignedAt: string;
  arrivesAt: string;
};

export type GalaxyMapSlot = {
  slotIndex: number;
  x: number;
  y: number;
  star: {
    id: string;
    seed: string;
    starClass: string;
    rarity: string;
    ownerAddress: string;
  } | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_PATTERN.test(value);
const normalizeOwner = (address: string) => address.toLowerCase();
// createMany through PrismaPg surfaces the conflict as a raw DriverAdapterError (cause.originalCode 23505), not P2002.
const isUniqueConstraintError = (error: unknown) => {
  if (!error || typeof error !== 'object') return false;
  const { code, cause } = error as { code?: unknown; cause?: { originalCode?: unknown } };
  return code === 'P2002' || cause?.originalCode === '23505';
};

async function uniqueOr409<T>(write: Promise<T>, message: string): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (isUniqueConstraintError(error)) throw new StarError(409, message);
    throw error;
  }
}

/** Row locks in sorted id order so two fusions sharing planets cannot deadlock. */
async function lockPlanets(tx: Prisma.TransactionClient, planetIds: readonly string[]) {
  for (const id of [...planetIds].sort()) {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "backend_planets" WHERE "id" = ${id} FOR UPDATE`,
    );
  }
  return tx.backendPlanet.findMany({ where: { id: { in: [...planetIds] } } });
}

const starViewInclude = {
  fusions: { select: { planetId: true } },
  orbitAssignments: { where: { removedAt: null } },
} as const;

type StarRow = Prisma.StarGetPayload<{ include: typeof starViewInclude }>;

function toStarView(row: StarRow): StarView {
  return {
    id: row.id,
    slotIndex: row.slotIndex,
    ...galaxySlotPosition(row.slotIndex),
    seed: row.seed,
    starClass: row.starClass,
    rarity: row.rarity,
    mass: row.mass,
    affinityType: row.affinityType,
    coreMineralsPerDayMicros: row.coreMineralsPerDayMicros.toString(),
    ownerAddress: row.ownerAddress,
    fusedAt: row.fusedAt.toISOString(),
    planetIds: row.fusions.map((fusion) => fusion.planetId).sort(),
    orbits: row.orbitAssignments
      .map((orbit) => ({
        planetId: orbit.planetId,
        orbitIndex: orbit.orbitIndex,
        assignedAt: orbit.assignedAt.toISOString(),
        arrivesAt: transferArrivesAt(orbit.assignedAt).toISOString(),
      }))
      .sort((a, b) => a.orbitIndex - b.orbitIndex || a.planetId.localeCompare(b.planetId)),
  };
}

function toOrbitView(row: {
  planetId: string;
  starId: string;
  orbitIndex: number;
  assignedAt: Date;
}): OrbitView {
  return {
    planetId: row.planetId,
    starId: row.starId,
    orbitIndex: row.orbitIndex,
    assignedAt: row.assignedAt.toISOString(),
    arrivesAt: transferArrivesAt(row.assignedAt).toISOString(),
  };
}

export async function fuseStar(
  prisma: PrismaClient,
  input: { walletAddress: string; planetIds: string[]; slotIndex: number },
): Promise<{ star: StarView; created: boolean }> {
  const { planetIds, slotIndex } = input;
  if (
    !Array.isArray(planetIds) ||
    planetIds.length !== PLANETS_PER_STAR ||
    !planetIds.every(isUuid) ||
    new Set(planetIds.map((id) => id.toLowerCase())).size !== PLANETS_PER_STAR
  ) {
    throw new StarError(400, `A Star needs exactly ${PLANETS_PER_STAR} distinct Planet ids.`);
  }
  if (!isGalaxySlotIndex(slotIndex)) throw new StarError(400, 'Invalid galaxy slot.');
  const ids = planetIds.map((id) => id.toLowerCase());
  const owner = normalizeOwner(input.walletAddress);

  return prisma.$transaction(async (tx) => {
    await acquireMineralWalletLock(tx, owner);
    const planets = await lockPlanets(tx, ids);
    if (planets.length !== ids.length) throw new StarError(404, 'Planet not found.');
    if (planets.some((planet) => normalizeOwner(planet.ownerAddress) !== owner)) {
      throw new StarError(403, 'Authenticated wallet does not own this Planet.');
    }
    if (planets.some((planet) => planet.status !== 'READY')) {
      throw new StarError(422, 'Planet is not ready.');
    }
    const derived = deriveStar(
      planets.map((planet) => ({
        id: planet.id,
        seed: planet.seed as Hex,
        planetType: planet.planetType,
        rarity: planet.rarity,
        baseMineralsPerDay: planet.baseMineralsPerDay,
      })),
    );

    const existing = await tx.star.findUnique({
      where: { seed: derived.seed },
      include: starViewInclude,
    });
    if (
      existing &&
      normalizeOwner(existing.ownerAddress) === owner &&
      existing.slotIndex === slotIndex
    ) {
      return { star: toStarView(existing), created: false };
    }
    // The core is built from base output only, so fusing would silently destroy paid upgrades.
    if (planets.some((planet) => planet.upgradeLevel > 0)) {
      throw new StarError(409, 'Planet has paid upgrades and cannot be fused.');
    }
    if ((await tx.starFusion.count({ where: { planetId: { in: ids } } })) > 0) {
      throw new StarError(409, 'Planet is already fused.');
    }
    if (
      (await tx.orbitAssignment.count({ where: { planetId: { in: ids }, removedAt: null } })) > 0
    ) {
      throw new StarError(409, 'Planet is already on an orbit.');
    }
    if (await tx.star.findUnique({ where: { slotIndex } })) {
      throw new StarError(409, 'Galaxy slot is already taken.');
    }

    const fusedAt = await getPostgresClockTimestamp(tx);
    const star = await uniqueOr409(
      tx.star.create({
        data: {
          ownerAddress: owner,
          slotIndex,
          seed: derived.seed,
          algorithmVersion: STAR_ALGORITHM_VERSION,
          starClass: derived.starClass,
          rarity: derived.rarity,
          mass: derived.mass,
          affinityType: derived.affinityType,
          coreMineralsPerDayMicros: derived.coreMineralsPerDayMicros,
          fusedAt,
        },
      }),
      'Galaxy slot is already taken.',
    );
    await uniqueOr409(
      tx.starFusion.createMany({ data: ids.map((planetId) => ({ planetId, starId: star.id })) }),
      'Planet is already fused.',
    );
    return {
      star: toStarView({
        ...star,
        fusions: ids.map((planetId) => ({ planetId })),
        orbitAssignments: [],
      }),
      created: true,
    };
  });
}

export async function setPlanetOrbit(
  prisma: PrismaClient,
  input: { walletAddress: string; planetId: string; starId: string | null; orbitIndex?: number },
): Promise<{ orbit: OrbitView | null }> {
  if (!isUuid(input.planetId)) throw new StarError(400, 'Invalid Planet id.');
  if (input.starId !== null && !isUuid(input.starId)) throw new StarError(400, 'Invalid Star id.');
  if (input.starId !== null && !Number.isInteger(input.orbitIndex)) {
    throw new StarError(400, 'Invalid orbit index.');
  }
  const planetId = input.planetId.toLowerCase();
  const starId = input.starId?.toLowerCase() ?? null;
  const orbitIndex = input.orbitIndex as number;
  const owner = normalizeOwner(input.walletAddress);

  return prisma.$transaction(async (tx) => {
    await acquireMineralWalletLock(tx, owner);
    const [planet] = await lockPlanets(tx, [planetId]);
    if (!planet) throw new StarError(404, 'Planet not found.');
    if (normalizeOwner(planet.ownerAddress) !== owner) {
      throw new StarError(403, 'Authenticated wallet does not own this Planet.');
    }
    if (planet.status !== 'READY') throw new StarError(422, 'Planet is not ready.');
    if (await tx.starFusion.findUnique({ where: { planetId } })) {
      throw new StarError(409, 'Planet is fused into a Star.');
    }
    const active = await tx.orbitAssignment.findFirst({ where: { planetId, removedAt: null } });

    if (starId === null) {
      if (!active) return { orbit: null };
      const removedAt = await getPostgresClockTimestamp(tx);
      await tx.orbitAssignment.update({ where: { id: active.id }, data: { removedAt } });
      return { orbit: null };
    }

    const star = await tx.star.findUnique({ where: { id: starId } });
    if (!star) throw new StarError(404, 'Star not found.');
    if (normalizeOwner(star.ownerAddress) !== owner) {
      throw new StarError(403, 'Authenticated wallet does not own this Star.');
    }
    // Same placement again keeps the running transfer timer.
    if (active && active.starId === starId && active.orbitIndex === orbitIndex) {
      return { orbit: toOrbitView(active) };
    }

    const others = await tx.orbitAssignment.findMany({
      where: { starId, removedAt: null, planetId: { not: planetId } },
      include: { planet: { select: { planetType: true } } },
    });
    try {
      validateStarSystem({
        starClass: star.starClass as StarClass,
        affinityType: star.affinityType,
        placements: [
          ...others.map((row) => ({
            planetId: row.planetId,
            planetType: row.planet.planetType,
            orbitIndex: row.orbitIndex,
          })),
          { planetId, planetType: planet.planetType, orbitIndex },
        ],
      });
    } catch (error) {
      if (error instanceof RangeError && error.message.includes('does not exist')) {
        throw new StarError(422, error.message);
      }
      if (error instanceof RangeError && error.message.includes('is full')) {
        throw new StarError(409, error.message);
      }
      throw error;
    }

    const now = await getPostgresClockTimestamp(tx);
    if (active)
      await tx.orbitAssignment.update({ where: { id: active.id }, data: { removedAt: now } });
    const created = await uniqueOr409(
      tx.orbitAssignment.create({ data: { planetId, starId, orbitIndex, assignedAt: now } }),
      'Planet is already on an orbit.',
    );
    return { orbit: toOrbitView(created) };
  });
}

export async function getGalaxyMap(
  prisma: PrismaClient,
): Promise<{ slotCount: number; slots: GalaxyMapSlot[] }> {
  const stars = await prisma.star.findMany({
    select: {
      id: true,
      slotIndex: true,
      seed: true,
      starClass: true,
      rarity: true,
      ownerAddress: true,
    },
  });
  const bySlot = new Map(stars.map(({ slotIndex, ...star }) => [slotIndex, star]));
  return {
    slotCount: GALAXY_SLOT_COUNT,
    slots: Array.from({ length: GALAXY_SLOT_COUNT }, (_, slotIndex) => ({
      slotIndex,
      ...galaxySlotPosition(slotIndex),
      star: bySlot.get(slotIndex) ?? null,
    })),
  };
}

export async function listStars(prisma: PrismaClient, ownerAddress: string): Promise<StarView[]> {
  const rows = await prisma.star.findMany({
    where: { ownerAddress: normalizeOwner(ownerAddress) },
    include: starViewInclude,
    orderBy: [{ fusedAt: 'asc' }, { id: 'asc' }],
  });
  return rows.map(toStarView);
}
