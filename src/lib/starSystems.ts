import { type Hex, keccak256, stringToHex } from 'viem';
import {
  deriveStar,
  type FusionPlanet,
  groupForBulkFusion,
  HOHMANN_TRANSFER_MS,
  type OrbitPlacement,
  type OrbitZone,
  orbitSynergies,
  PLANETS_PER_ORBIT,
  PLANETS_PER_STAR,
  planetTypeId,
  type PlanetStarBonus,
  planetStarBonus,
  planetSpin,
  STAR_ORBIT_ZONES,
  type Star,
  type StarClass,
  type StarSystem,
  validateStarSystem,
  zoneBonusBps,
} from '../../shared/stars';
import type { BackendPlanet } from './backendApi';
import type { ServerStar } from './starApi';

/** A Planet as the Stars UI sees it: fusion inputs plus what we need to draw it. */
export type StarPlanet = FusionPlanet & { name: string; planet: BackendPlanet; demo: boolean };

export type StoredPlacement = { planetId: string; starSeed: Hex; orbitIndex: number; assignedAt: number };
export type StarState = { stars: { planetIds: string[] }[]; placements: StoredPlacement[] };

export type OwnedSystem = {
  star: Star;
  fused: StarPlanet[];
  placements: (OrbitPlacement & { assignedAt: number; planet: StarPlanet })[];
  system: StarSystem;
};

export type FusionPreview = {
  star: Star;
  planets: StarPlanet[];
  /** What the five Planets mine today, micros/day. */
  planetsMicros: bigint;
  coreMicros: bigint;
};

const MICROS = 1_000_000n;

export { planetTypeId };

export function toStarPlanet(planet: BackendPlanet, demo = false): StarPlanet {
  return {
    id: planet.planetId,
    seed: planet.seed,
    planetType: planetTypeId(planet.planetType),
    rarity: planet.rarity,
    baseMineralsPerDay: BigInt(planet.baseMineralsPerDay),
    name: planet.name,
    planet,
    demo,
  };
}

/** Forge picker: toggles a Planet, never holding more than one Star's worth. */
export function toggleForgeSelection(selected: readonly string[], planetId: string): string[] {
  if (selected.includes(planetId)) return selected.filter((id) => id !== planetId);
  if (selected.length >= PLANETS_PER_STAR) return [...selected];
  return [...selected, planetId];
}

export function previewFusion(planets: readonly StarPlanet[]): FusionPreview {
  const star = deriveStar(planets);
  return {
    star,
    planets: [...planets],
    planetsMicros: planets.reduce((sum, planet) => sum + planet.baseMineralsPerDay, 0n) * MICROS,
    coreMicros: star.coreMineralsPerDayMicros,
  };
}

/** Live preview for the forge; null until exactly five free Planets are picked. */
export function forgePreview(free: readonly StarPlanet[], selectedIds: readonly string[]): FusionPreview | null {
  const chosen = free.filter((planet) => selectedIds.includes(planet.id));
  return chosen.length === PLANETS_PER_STAR ? previewFusion(chosen) : null;
}

export function bulkFusionPreview(free: readonly StarPlanet[]) {
  const { groups, remainder } = groupForBulkFusion(free);
  return { groups: groups.map(previewFusion), remainder };
}

/** Rebuilds systems from stored ids; anything that no longer resolves is dropped, never thrown. */
export function resolveSystems(planets: readonly StarPlanet[], state: StarState) {
  const byId = new Map(planets.map((planet) => [planet.id, planet]));
  const used = new Set<string>();
  const systems: OwnedSystem[] = [];
  for (const stored of state.stars) {
    const fused = stored.planetIds.map((id) => byId.get(id));
    if (fused.some((planet) => !planet || used.has(planet.id))) continue;
    let star: Star;
    try {
      star = deriveStar(fused as StarPlanet[]);
    } catch {
      continue;
    }
    for (const planet of fused as StarPlanet[]) used.add(planet.id);
    systems.push({
      star,
      fused: fused as StarPlanet[],
      placements: [],
      system: { starClass: star.starClass, affinityType: star.affinityType, placements: [] },
    });
  }
  for (const stored of state.placements) {
    const planet = byId.get(stored.planetId);
    const owner = systems.find((entry) => entry.star.seed === stored.starSeed);
    if (!planet || !owner || used.has(planet.id)) continue;
    const placement = {
      planetId: planet.id,
      planetType: planet.planetType,
      orbitIndex: stored.orbitIndex,
      spin: planetSpin(planet.seed),
    };
    const next = [...owner.placements, { ...placement, assignedAt: stored.assignedAt, planet }];
    if (placementError(owner.system, placement)) continue;
    used.add(planet.id);
    owner.placements = next;
    owner.system = { ...owner.system, placements: next };
  }
  return { systems, free: planets.filter((planet) => !used.has(planet.id)) };
}

export function placementError(system: StarSystem, placement: OrbitPlacement): string | null {
  try {
    validateStarSystem({ ...system, placements: [...system.placements, placement] });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'Invalid placement.';
  }
}

export function orbitOccupancy(system: StarSystem, orbitIndex: number) {
  return system.placements.filter((placement) => placement.orbitIndex === orbitIndex).length;
}

/** What a Planet would earn on an orbit once its transfer lands; null when the orbit is full. */
export function placementPreview(system: StarSystem, planet: StarPlanet, orbitIndex: number) {
  const placement = { planetId: planet.id, planetType: planet.planetType, orbitIndex, spin: planetSpin(planet.seed) };
  if (placementError(system, placement)) return null;
  const candidate = { ...system, placements: [...system.placements, placement] };
  // Right after assignment the Planet is in its Hohmann transfer; preview the arrived state.
  const bonus = planetStarBonus({ system: candidate, planetId: planet.id, assignedAt: new Date(0), at: new Date(HOHMANN_TRANSFER_MS) });
  const before = orbitSynergies(system);
  const after = orbitSynergies(candidate);
  const gainedByOthers = system.placements.filter(
    (other) => (after.get(other.planetId)?.bps ?? 0) > (before.get(other.planetId)?.bps ?? 0),
  ).length;
  return { bonus, gainedByOthers };
}

export function placedBonus(owned: OwnedSystem, planetId: string, now: Date): PlanetStarBonus {
  const placement = owned.placements.find((entry) => entry.planetId === planetId);
  return planetStarBonus({
    system: owned.system,
    planetId,
    assignedAt: new Date(placement?.assignedAt ?? 0),
    at: now,
  });
}

/** Best zone bonus with room left: used to seed the demo system. */
function bestOrbit(starClass: StarClass, planetType: string, placements: readonly OrbitPlacement[]) {
  const zones = STAR_ORBIT_ZONES[starClass];
  let best = -1;
  zones.forEach((zone, index) => {
    const full = placements.filter((p) => p.orbitIndex === index).length >= PLANETS_PER_ORBIT;
    if (full) return;
    if (best < 0 || zoneBonusBps(planetType, zone) > zoneBonusBps(planetType, zones[best] as OrbitZone)) best = index;
  });
  return best;
}

export function starPosition(seed: Hex) {
  return {
    x: Number.parseInt(seed.slice(2, 10), 16) / 0xffffffff,
    y: Number.parseInt(seed.slice(10, 18), 16) / 0xffffffff,
  };
}

/** Phase of a Planet on its orbit, in turns, stable per Planet id. */
export function orbitPhase(planetId: string) {
  return Number.parseInt(keccak256(stringToHex(planetId)).slice(2, 10), 16) / 0x100000000;
}

const DEMO_SPECS: readonly [string, string, string, number][] = [
  ['Vela Prime', 'Gaia', 'Epic', 40],
  ['Oris', 'Oceanic', 'Uncommon', 28],
  ['Kharon', 'Gas Giant', 'Legendary', 90],
  ['Ember', 'Volcanic', 'Uncommon', 26],
  ['Duna', 'Desert', 'Common', 18],
  ['Thalassa', 'Oceanic', 'Epic', 44],
  ['Lysa', 'Gaia', 'Uncommon', 30],
  ['Brontes', 'Gas Giant', 'Common', 22],
  ['Pyra', 'Volcanic', 'Common', 16],
  ['Nyx', 'Void', 'Epic', 48],
  ['Mira', 'Rocky', 'Common', 14],
  ['Selk', 'Toxic', 'Uncommon', 24],
  ['Aster', 'Nebula', 'Common', 20],
  ['Corva', 'Triplex', 'Uncommon', 27],
  ['Tesk', 'Rocky', 'Uncommon', 25],
];

/** Fixed fake Planets so /galaxy is viewable without a wallet. */
export const DEMO_PLANETS: readonly StarPlanet[] = DEMO_SPECS.map(([name, planetType, rarity, base], index) => {
  const seed = keccak256(stringToHex(`megastera-demo-planet-${index}`));
  const planet: BackendPlanet = {
    planetId: `demo-${index + 1}`,
    chainId: 0,
    ticketId: String(index + 1),
    ownerAddress: '0x0000000000000000000000000000000000000000',
    name,
    seed,
    traitsHash: seed,
    generatorVersion: 3,
    planetType,
    terrain: 'simplex',
    rarity,
    satelliteCount: 0,
    hasRing: false,
    baseMineralsPerDay: String(base),
    generatedAt: '2026-01-01T00:00:00.000Z',
    status: 'READY',
    gifHash: null,
    gifUrl: '',
    ticket: {
      ticketId: String(index + 1),
      drawingId: '1',
      normals: [1, 2, 3, 4, 5].map((n) => ((n * 7 + index * 11) % 69) + 1),
      bonusBall: (index % 25) + 1,
      originTxHash: seed,
      logIndex: String(index),
    },
  };
  return toStarPlanet(planet, true);
});

export function demoStarState(): StarState {
  const fused = DEMO_PLANETS.slice(9, 14);
  const star = deriveStar(fused);
  const placements: StoredPlacement[] = [];
  for (const planet of DEMO_PLANETS.slice(0, 5)) {
    const current = placements.map((p) => ({ ...p, planetType: '' }));
    const orbitIndex = bestOrbit(star.starClass, planet.planetType, current);
    if (orbitIndex >= 0) placements.push({ planetId: planet.id, starSeed: star.seed, orbitIndex, assignedAt: 0 });
  }
  return { stars: [{ planetIds: fused.map((planet) => planet.id) }], placements };
}

/** The server's stars in the shape resolveSystems reads; seeds match since both sides run deriveStar. */
export function serverStarState(stars: readonly ServerStar[]): StarState {
  return {
    stars: stars.map((star) => ({ planetIds: [...star.planetIds] })),
    placements: stars.flatMap((star) =>
      star.orbits.map((orbit) => ({
        planetId: orbit.planetId,
        starSeed: star.seed as Hex,
        orbitIndex: orbit.orbitIndex,
        assignedAt: Date.parse(orbit.assignedAt),
      })),
    ),
  };
}

function isStarState(value: unknown): value is StarState {
  if (!value || typeof value !== 'object') return false;
  const state = value as StarState;
  return (
    Array.isArray(state.stars) &&
    state.stars.every((star) => Array.isArray(star?.planetIds) && star.planetIds.every((id) => typeof id === 'string')) &&
    Array.isArray(state.placements) &&
    state.placements.every(
      (p) =>
        typeof p?.planetId === 'string' &&
        typeof p.starSeed === 'string' &&
        Number.isInteger(p.orbitIndex) &&
        Number.isFinite(p.assignedAt),
    )
  );
}

const storageKey = (owner: string) => `megastera:stars:v1:${owner.toLowerCase()}`;

// shortcut: client-only star state, replace with /stars API when the backend lands
export function loadStarState(owner: string): StarState | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey(owner)) ?? 'null');
    return isStarState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveStarState(owner: string, state: StarState) {
  try {
    window.localStorage.setItem(storageKey(owner), JSON.stringify(state));
  } catch {
    // Storage full or blocked: state still lives in memory for this visit.
  }
}
