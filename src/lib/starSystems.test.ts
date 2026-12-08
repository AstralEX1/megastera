import { describe, expect, it } from 'vitest';
import { deriveStar, PLANETS_PER_STAR } from '../../shared/stars';
import {
  bulkFusionPreview,
  DEMO_PLANETS,
  demoStarState,
  forgePreview,
  planetTypeId,
  resolveSystems,
  serverStarState,
  toggleForgeSelection,
} from './starSystems';

const ids = DEMO_PLANETS.map((planet) => planet.id);

describe('star forge selection', () => {
  it('toggles planets and caps the pick at five', () => {
    let selected: string[] = [];
    for (const id of ids.slice(0, 6)) selected = toggleForgeSelection(selected, id);
    expect(selected).toEqual(ids.slice(0, PLANETS_PER_STAR));
    expect(toggleForgeSelection(selected, ids[2] as string)).toEqual([
      ids[0],
      ids[1],
      ids[3],
      ids[4],
    ]);
  });

  it('previews only an exact group of five, independent of pick order', () => {
    expect(forgePreview(DEMO_PLANETS, ids.slice(0, 4))).toBeNull();
    const forward = forgePreview(DEMO_PLANETS, ids.slice(0, 5));
    const reversed = forgePreview(DEMO_PLANETS, ids.slice(0, 5).reverse());
    expect(forward?.star.seed).toBe(reversed?.star.seed);
    expect(forward?.coreMicros).toBe(forward?.star.coreMineralsPerDayMicros);
  });

  it('groups "Fuse all" in collection order and leaves the remainder free', () => {
    const bulk = bulkFusionPreview(DEMO_PLANETS.slice(0, 12));
    expect(bulk.groups).toHaveLength(2);
    expect(bulk.groups[1]?.planets.map((p) => p.id)).toEqual(ids.slice(5, 10));
    expect(bulk.remainder.map((p) => p.id)).toEqual(ids.slice(10, 12));
  });
});

describe('client star state', () => {
  it('maps backend public type names to shared type ids', () => {
    expect(planetTypeId('Gas Giant')).toBe('gas-giant');
    expect(planetTypeId('Nebula')).toBe('nebula');
  });

  it('resolves the demo system and keeps fused and placed planets out of the free list', () => {
    const { systems, free } = resolveSystems(DEMO_PLANETS, demoStarState());
    expect(systems).toHaveLength(1);
    const [owned] = systems;
    expect(owned?.fused).toHaveLength(5);
    expect(owned?.placements.length).toBeGreaterThan(0);
    const taken = new Set(
      [...(owned?.fused ?? []), ...(owned?.placements ?? []).map((p) => p.planet)].map((p) => p.id),
    );
    expect(free.every((planet) => !taken.has(planet.id))).toBe(true);
    expect(free.length + taken.size).toBe(DEMO_PLANETS.length);
  });

  it('drops stored stars and placements that no longer resolve instead of throwing', () => {
    const state = demoStarState();
    const seed = resolveSystems(DEMO_PLANETS, state).systems[0]?.star.seed;
    const { systems } = resolveSystems(DEMO_PLANETS, {
      stars: [
        ...state.stars,
        { planetIds: ['missing'] },
        { planetIds: state.stars[0]?.planetIds ?? [] },
      ],
      placements: [
        ...state.placements,
        {
          planetId: ids[7] as string,
          starSeed: seed as `0x${string}`,
          orbitIndex: 99,
          assignedAt: 0,
        },
      ],
    });
    expect(systems).toHaveLength(1);
    expect(systems[0]?.placements.some((p) => p.planetId === ids[7])).toBe(false);
  });

  it('rebuilds a server star and its orbits through the same resolver', () => {
    // Server sends planet ids sorted, not in fuse order; the seed must not depend on order.
    const fused = DEMO_PLANETS.slice(9, 14);
    const seed = deriveStar(fused).seed;
    const state = serverStarState([
      {
        id: 'star-1',
        slotIndex: 3,
        seed,
        ownerAddress: '0x0000000000000000000000000000000000000001',
        planetIds: fused
          .map((planet) => planet.id)
          .sort()
          .reverse(),
        orbits: [
          {
            planetId: ids[0] as string,
            orbitIndex: 1,
            assignedAt: '2026-12-01T00:00:00.000Z',
            arrivesAt: '2026-12-01T12:00:00.000Z',
          },
        ],
      },
    ]);
    const { systems } = resolveSystems(DEMO_PLANETS, state);
    expect(systems[0]?.star.seed).toBe(seed);
    expect(systems[0]?.placements).toMatchObject([
      { planetId: ids[0], orbitIndex: 1, assignedAt: Date.parse('2026-12-01T00:00:00.000Z') },
    ]);
  });
});
