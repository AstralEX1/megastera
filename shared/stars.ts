import { encodeAbiParameters, type Hex, keccak256 } from 'viem';

/** Season 2 Stars: pure, deterministic rules. Integer bps/micros only, no floats in economy. */

export const STAR_ALGORITHM_VERSION = 'MEGASTERA_STAR_V2' as const;
export const PLANETS_PER_STAR = 5;
export const PLANETS_PER_ORBIT = 2;
export const HOHMANN_TRANSFER_MS = 12 * 60 * 60 * 1000;
export const SYNERGY_CAP_BPS = 1_500;

const BPS = 10_000;
const MICROS_PER_MINERAL = 1_000_000n;

export type StarRarity = 'Common' | 'Uncommon' | 'Epic' | 'Legendary';
export type StarClass = 'red-dwarf' | 'yellow' | 'white' | 'blue-giant';
export type OrbitZone = 'hot' | 'warm' | 'temperate' | 'cold' | 'frozen';

export const STAR_RARITIES: readonly StarRarity[] = ['Common', 'Uncommon', 'Epic', 'Legendary'];
export const STAR_CLASSES: readonly StarClass[] = ['red-dwarf', 'yellow', 'white', 'blue-giant'];
export const ORBIT_ZONES: readonly OrbitZone[] = ['hot', 'warm', 'temperate', 'cold', 'frozen'];

export type FusionPlanet = {
  id: string;
  seed: Hex;
  planetType: string;
  rarity: string;
  baseMineralsPerDay: bigint;
};

export type Star = {
  seed: Hex;
  starClass: StarClass;
  rarity: StarRarity;
  mass: number;
  affinityType: string;
  coreMineralsPerDayMicros: bigint;
  /** Weight of each rarity in this fusion, out of 500; the heaviest one (ties go rarer) is the Star's rarity. */
  rarityOdds: Readonly<Record<StarRarity, number>>;
};

/** Planet rarity -> star "mass". Mass picks the class, like real stellar classification. */
const RARITY_MASS: Readonly<Record<StarRarity, number>> = {
  Common: 1,
  Uncommon: 2,
  Epic: 4,
  Legendary: 8,
};

/** Each fused planet adds this weight vector [Common, Uncommon, Epic, Legendary]; sums to 100. */
const RARITY_WEIGHTS: Readonly<Record<StarRarity, readonly [number, number, number, number]>> = {
  Common: [80, 15, 4, 1],
  Uncommon: [20, 60, 15, 5],
  Epic: [5, 15, 65, 15],
  Legendary: [0, 0, 0, 100],
};

/** Share of the five planets' base output the star core keeps (the "mass defect"), bps. */
export const CORE_OUTPUT_BPS: Readonly<Record<StarRarity, number>> = {
  Common: 8_000,
  Uncommon: 9_000,
  Epic: 10_000,
  Legendary: 12_000,
};

export const LUMINOSITY_BPS: Readonly<Record<StarClass, number>> = {
  'red-dwarf': 0,
  yellow: 250,
  white: 500,
  'blue-giant': 750,
};

/** Orbit temperatures, inner to outer. Hotter stars push the zones outward. */
export const STAR_ORBIT_ZONES: Readonly<Record<StarClass, readonly OrbitZone[]>> = {
  // Cool and long-lived: two frozen orbits make it the home of nebula and void Planets.
  'red-dwarf': ['warm', 'temperate', 'cold', 'frozen', 'frozen'],
  yellow: ['hot', 'warm', 'temperate', 'cold', 'frozen'],
  white: ['hot', 'hot', 'warm', 'temperate', 'cold'],
  'blue-giant': ['hot', 'hot', 'hot', 'warm', 'temperate', 'cold'],
};

/** Preferred zones per Planet type; rocky is the generalist and handled separately. */
export const PREFERRED_ZONES: Readonly<Record<string, readonly OrbitZone[]>> = {
  volcanic: ['hot'],
  desert: ['hot', 'warm'],
  toxic: ['warm'],
  triplex: ['warm'],
  gaia: ['temperate'],
  oceanic: ['temperate'],
  'gas-giant': ['cold'],
  nebula: ['frozen'],
  void: ['frozen'],
};

export const ROCKY_ZONE_BPS = 750;
const ZONE_BPS_BY_DISTANCE = [1_500, 500, 0] as const;
const ZONE_FAR_PENALTY_BPS = -1_000;

/** Stellar wind: Galaxy Pulse multiplier per zone, bps (10 000 = x1). */
export const STELLAR_WIND_BPS: Readonly<Record<OrbitZone, number>> = {
  hot: 12_500,
  warm: 11_000,
  temperate: 10_000,
  cold: 9_000,
  frozen: 7_500,
};

export const SYNERGY_BPS = {
  trojans: 400,
  tidalLock: 400,
  jupiterShield: 300,
  tidalHeating: 500,
  cradleOfLife: 500,
  resonanceChain: 300,
  affinity: 500,
} as const;
export type SynergyKind = keyof typeof SYNERGY_BPS;

/** Axial spin, rolled once from the Planet seed. */
export const PLANET_SPINS = ['slow', 'normal', 'fast'] as const;
export type PlanetSpin = (typeof PLANET_SPINS)[number];
/** Cosmetic: how fast the Planet's surface turns in the Galaxy view. */
export const SPIN_SPEED: Readonly<Record<PlanetSpin, number>> = { slow: 0.5, normal: 1, fast: 2 };

const SHIELDED_TYPES = new Set(['rocky', 'gaia', 'oceanic', 'desert']);

/** Canonical type id: "Gas Giant" -> "gas-giant", matching the zone and synergy tables. */
export function planetTypeId(planetType: string): string {
  return planetType.trim().toLowerCase().replace(/\s+/g, '-');
}

function isStarRarity(value: string): value is StarRarity {
  return (STAR_RARITIES as readonly string[]).includes(value);
}

function roll(seed: Hex, label: string, modulo: number): number {
  const value = BigInt(
    keccak256(
      encodeAbiParameters(
        [
          { type: 'bytes32', name: 'seed' },
          { type: 'string', name: 'label' },
        ],
        [seed, label],
      ),
    ),
  );
  return Number(value % BigInt(modulo));
}

export function planetSpin(seed: Hex): PlanetSpin {
  return PLANET_SPINS[
    roll(seed.toLowerCase() as Hex, 'MEGASTERA_SPIN_V1', PLANET_SPINS.length)
  ] as PlanetSpin;
}

/** Order-independent: the same five Planets always forge the same Star. */
export function deriveStarSeed(planetSeeds: readonly Hex[]): Hex {
  const sorted = planetSeeds.map((seed) => seed.toLowerCase() as Hex).sort();
  return keccak256(
    encodeAbiParameters(
      [
        { type: 'string', name: 'version' },
        { type: 'bytes32[]', name: 'planetSeeds' },
      ],
      [STAR_ALGORITHM_VERSION, sorted],
    ),
  );
}

export function starClassForMass(mass: number): StarClass {
  if (mass <= 7) return 'red-dwarf';
  if (mass <= 12) return 'yellow';
  if (mass <= 20) return 'white';
  return 'blue-giant';
}

export function starRarityOdds(rarities: readonly StarRarity[]): Record<StarRarity, number> {
  const odds: Record<StarRarity, number> = { Common: 0, Uncommon: 0, Epic: 0, Legendary: 0 };
  for (const rarity of rarities) {
    RARITY_WEIGHTS[rarity].forEach((weight, index) => {
      odds[STAR_RARITIES[index] as StarRarity] += weight;
    });
  }
  return odds;
}

export function deriveStar(planets: readonly FusionPlanet[]): Star {
  if (planets.length !== PLANETS_PER_STAR) {
    throw new RangeError(`A Star needs exactly ${PLANETS_PER_STAR} Planets.`);
  }
  if (new Set(planets.map((planet) => planet.id)).size !== planets.length) {
    throw new Error('A Planet cannot be fused twice into one Star.');
  }
  const rarities = planets.map((planet) => {
    if (!isStarRarity(planet.rarity)) throw new Error(`Unknown Planet rarity ${planet.rarity}.`);
    if (planet.baseMineralsPerDay < 0n) throw new Error('baseMineralsPerDay cannot be negative.');
    return planet.rarity;
  });

  const seed = deriveStarSeed(planets.map((planet) => planet.seed));
  const mass =
    rarities.reduce((sum, rarity) => sum + RARITY_MASS[rarity], 0) + roll(seed, 'mass', 3);

  const rarityOdds = starRarityOdds(rarities);
  // Crafting, not a lottery: the forge preview shows the result, so a roll could be farmed across combinations.
  const rarity = STAR_RARITIES.reduce((best, candidate) =>
    rarityOdds[candidate] >= rarityOdds[best] ? candidate : best,
  );

  const typeCounts = new Map<string, number>();
  for (const planet of planets) {
    const type = planetTypeId(planet.planetType);
    typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
  }
  const topCount = Math.max(...typeCounts.values());
  const tied = [...typeCounts]
    .filter(([, count]) => count === topCount)
    .map(([type]) => type)
    .sort();
  const affinityType = tied[roll(seed, 'affinity', tied.length)] as string;

  const baseSum = planets.reduce((sum, planet) => sum + planet.baseMineralsPerDay, 0n);
  return {
    seed,
    starClass: starClassForMass(mass),
    rarity,
    mass,
    affinityType,
    coreMineralsPerDayMicros:
      (baseSum * MICROS_PER_MINERAL * BigInt(CORE_OUTPUT_BPS[rarity])) / BigInt(BPS),
    rarityOdds,
  };
}

/** "Fuse all": chunks free Planets in the given order into groups of five; the rest stay free. */
export function groupForBulkFusion<T>(planets: readonly T[]): { groups: T[][]; remainder: T[] } {
  const usable = planets.length - (planets.length % PLANETS_PER_STAR);
  const groups: T[][] = [];
  for (let index = 0; index < usable; index += PLANETS_PER_STAR) {
    groups.push(planets.slice(index, index + PLANETS_PER_STAR));
  }
  return { groups, remainder: planets.slice(usable) };
}

export function zoneBonusBps(planetType: string, zone: OrbitZone): number {
  const type = planetTypeId(planetType);
  if (type === 'rocky') return ROCKY_ZONE_BPS;
  const preferred = PREFERRED_ZONES[type];
  if (!preferred) return 0;
  const zoneIndex = ORBIT_ZONES.indexOf(zone);
  const distance = Math.min(
    ...preferred.map((entry) => Math.abs(ORBIT_ZONES.indexOf(entry) - zoneIndex)),
  );
  return ZONE_BPS_BY_DISTANCE[distance] ?? ZONE_FAR_PENALTY_BPS;
}

/**
 * Scales a Galaxy Pulse modifier by the orbit's stellar wind; truncates toward zero.
 * Magnetosphere: a fast spinner's dynamo stops the wind from amplifying a bad pulse.
 */
export function stellarWindPulseBps(
  pulseBps: number,
  zone: OrbitZone | null,
  spin: PlanetSpin = 'normal',
): number {
  if (!Number.isInteger(pulseBps)) throw new RangeError('Galaxy Pulse bps must be an integer.');
  if (zone === null) return pulseBps;
  const wind =
    spin === 'fast' && pulseBps < 0
      ? Math.min(BPS, STELLAR_WIND_BPS[zone])
      : STELLAR_WIND_BPS[zone];
  return Math.trunc((pulseBps * wind) / BPS) + 0; // +0 normalises -0
}

export type OrbitPlacement = {
  planetId: string;
  planetType: string;
  orbitIndex: number;
  /** Defaults to normal when the caller does not know the seed. */
  spin?: PlanetSpin;
};

export type StarSystem = {
  starClass: StarClass;
  affinityType: string;
  placements: readonly OrbitPlacement[];
};

export function orbitZone(starClass: StarClass, orbitIndex: number): OrbitZone {
  const zone = STAR_ORBIT_ZONES[starClass][orbitIndex];
  if (!zone) throw new RangeError(`Orbit ${orbitIndex} does not exist for a ${starClass} star.`);
  return zone;
}

/** Throws when a placement breaks orbit count, orbit capacity or Planet uniqueness. */
export function validateStarSystem(system: StarSystem): void {
  const orbitCount = STAR_ORBIT_ZONES[system.starClass].length;
  const perOrbit = new Map<number, number>();
  const seen = new Set<string>();
  for (const placement of system.placements) {
    if (
      !Number.isInteger(placement.orbitIndex) ||
      placement.orbitIndex < 0 ||
      placement.orbitIndex >= orbitCount
    ) {
      throw new RangeError(
        `Orbit ${placement.orbitIndex} does not exist for a ${system.starClass} star.`,
      );
    }
    if (seen.has(placement.planetId))
      throw new Error(`Planet ${placement.planetId} is placed twice.`);
    seen.add(placement.planetId);
    const count = (perOrbit.get(placement.orbitIndex) ?? 0) + 1;
    if (count > PLANETS_PER_ORBIT) throw new RangeError(`Orbit ${placement.orbitIndex} is full.`);
    perOrbit.set(placement.orbitIndex, count);
  }
}

export type SynergyResult = {
  kinds: SynergyKind[];
  /** Sum of synergies after the per-Planet cap. */
  bps: number;
};

export function orbitSynergies(system: StarSystem): Map<string, SynergyResult> {
  validateStarSystem(system);
  const placements = system.placements.map((placement) => ({
    ...placement,
    planetType: planetTypeId(placement.planetType),
  }));
  const orbitCount = STAR_ORBIT_ZONES[system.starClass].length;
  const perOrbit = new Map<number, number>();
  for (const placement of placements)
    perOrbit.set(placement.orbitIndex, (perOrbit.get(placement.orbitIndex) ?? 0) + 1);
  // Only a completely full system resonates.
  const resonanceChain =
    perOrbit.size === orbitCount &&
    [...perOrbit.values()].every((count) => count === PLANETS_PER_ORBIT);
  const gasGiantOrbits = placements
    .filter((p) => p.planetType === 'gas-giant')
    .map((p) => p.orbitIndex);
  const temperate = placements.filter(
    (p) => orbitZone(system.starClass, p.orbitIndex) === 'temperate',
  );
  const cradleOfLife =
    temperate.some((p) => p.planetType === 'gaia') &&
    temperate.some((p) => p.planetType === 'oceanic');
  const affinity = planetTypeId(system.affinityType);

  const results = new Map<string, SynergyResult>();
  for (const planet of placements) {
    const kinds: SynergyKind[] = [];
    if (
      placements.some(
        (other) =>
          other.planetId !== planet.planetId &&
          other.orbitIndex === planet.orbitIndex &&
          other.planetType === planet.planetType,
      )
    ) {
      kinds.push('trojans');
    }
    if (
      SHIELDED_TYPES.has(planet.planetType) &&
      gasGiantOrbits.some((orbit) => orbit > planet.orbitIndex)
    ) {
      kinds.push('jupiterShield');
    }
    if (
      planet.planetType === 'volcanic' &&
      gasGiantOrbits.some((orbit) => orbit > planet.orbitIndex)
    ) {
      kinds.push('tidalHeating');
    }
    if (
      cradleOfLife &&
      (planet.planetType === 'gaia' || planet.planetType === 'oceanic') &&
      orbitZone(system.starClass, planet.orbitIndex) === 'temperate'
    ) {
      kinds.push('cradleOfLife');
    }
    // A slow spinner on the innermost orbit locks one face to the star, like Mercury nearly does.
    if (planet.spin === 'slow' && planet.orbitIndex === 0) kinds.push('tidalLock');
    if (resonanceChain) kinds.push('resonanceChain');
    if (planet.planetType === affinity) kinds.push('affinity');
    const raw = kinds.reduce((sum, kind) => sum + SYNERGY_BPS[kind], 0);
    results.set(planet.planetId, { kinds, bps: Math.min(SYNERGY_CAP_BPS, raw) });
  }
  return results;
}

export function transferArrivesAt(assignedAt: Date): Date {
  return new Date(assignedAt.getTime() + HOHMANN_TRANSFER_MS);
}

export type PlanetStarBonus = {
  inTransfer: boolean;
  zone: OrbitZone | null;
  luminosityBps: number;
  zoneBps: number;
  synergyBps: number;
  synergies: SynergyKind[];
  /** luminosity + zone + capped synergies; Galaxy Pulse is scaled separately by stellarWindPulseBps. */
  totalBps: number;
};

/** Orbit bonuses for one placed Planet; zero while the Hohmann transfer is still in flight. */
export function planetStarBonus(input: {
  system: StarSystem;
  planetId: string;
  assignedAt: Date;
  at: Date;
}): PlanetStarBonus {
  const placement = input.system.placements.find((entry) => entry.planetId === input.planetId);
  if (!placement) throw new Error(`Planet ${input.planetId} is not in this system.`);
  const synergy = orbitSynergies(input.system).get(input.planetId) as SynergyResult;
  if (input.at.getTime() < transferArrivesAt(input.assignedAt).getTime()) {
    return {
      inTransfer: true,
      zone: null,
      luminosityBps: 0,
      zoneBps: 0,
      synergyBps: 0,
      synergies: [],
      totalBps: 0,
    };
  }
  const zone = orbitZone(input.system.starClass, placement.orbitIndex);
  const luminosityBps = LUMINOSITY_BPS[input.system.starClass];
  const zoneBps = zoneBonusBps(placement.planetType, zone);
  return {
    inTransfer: false,
    zone,
    luminosityBps,
    zoneBps,
    synergyBps: synergy.bps,
    synergies: synergy.kinds,
    totalBps: luminosityBps + zoneBps + synergy.bps,
  };
}
