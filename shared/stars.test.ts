import { type Hex, keccak256, stringToHex } from 'viem';
import { describe, expect, it } from 'vitest';
import {
  deriveStar,
  deriveStarSeed,
  type FusionPlanet,
  groupForBulkFusion,
  orbitSynergies,
  PLANET_SPINS,
  planetSpin,
  planetStarBonus,
  STAR_ORBIT_ZONES,
  starClassForMass,
  starRarityOdds,
  stellarWindPulseBps,
  validateStarSystem,
  zoneBonusBps,
} from './stars';

const seedOf = (label: string): Hex => keccak256(stringToHex(label));

function planet(index: number, rarity = 'Common', planetType = 'rocky', base = 25n): FusionPlanet {
  return {
    id: `p${index}`,
    seed: seedOf(`planet-${index}`),
    planetType,
    rarity,
    baseMineralsPerDay: base,
  };
}

const fivePlanets = (rarity = 'Common', type = 'rocky') =>
  [0, 1, 2, 3, 4].map((index) => planet(index, rarity, type));

describe('deriveStar', () => {
  it('is deterministic and independent of the fusion order', () => {
    const planets = fivePlanets();
    expect(deriveStar([...planets].reverse())).toEqual(deriveStar(planets));
    expect(deriveStarSeed(planets.map((p) => p.seed.toUpperCase() as Hex))).toBe(
      deriveStarSeed(planets.map((p) => p.seed)),
    );
  });

  it('rejects anything but five distinct Planets with known rarities', () => {
    expect(() => deriveStar(fivePlanets().slice(0, 4))).toThrow(RangeError);
    const duplicated = fivePlanets();
    duplicated[4] = duplicated[0] as FusionPlanet;
    expect(() => deriveStar(duplicated)).toThrow('twice');
    expect(() => deriveStar(fivePlanets('Mythic'))).toThrow('Unknown');
  });

  it('five Legendaries always forge a Legendary blue giant', () => {
    for (let run = 0; run < 20; run += 1) {
      const planets = [0, 1, 2, 3, 4].map((index) => planet(run * 10 + index, 'Legendary'));
      const star = deriveStar(planets);
      expect(star.rarity).toBe('Legendary');
      expect(star.starClass).toBe('blue-giant');
    }
  });

  it('keeps the core output at the rarity share of the fused base output, in micros', () => {
    const star = deriveStar(fivePlanets('Legendary'));
    // 5 × 25 minerals × 120% = 150 minerals/day.
    expect(star.coreMineralsPerDayMicros).toBe(150_000_000n);
  });

  it('picks the dominant Planet type as affinity', () => {
    const planets = [
      planet(0, 'Common', 'volcanic'),
      planet(1, 'Common', 'VOLCANIC'),
      ...[2, 3, 4].map((i) => planet(i, 'Common', `t${i}`)),
    ];
    expect(deriveStar(planets).affinityType).toBe('volcanic');
  });

  it('crafts the heaviest rarity, with no roll that could be farmed across combinations', () => {
    expect(starRarityOdds(['Common', 'Common', 'Common', 'Common', 'Common'])).toEqual({
      Common: 400,
      Uncommon: 75,
      Epic: 20,
      Legendary: 5,
    });
    const rarities = new Set<string>();
    for (let run = 0; run < 200; run += 1) {
      rarities.add(deriveStar([0, 1, 2, 3, 4].map((index) => planet(run * 10 + index))).rarity);
    }
    expect([...rarities]).toEqual(['Common']);
    const mixed = (list: string[]) =>
      deriveStar(list.map((rarity, index) => planet(index, rarity))).rarity;
    // 3 Uncommons + 2 Commons: Common 220 still outweighs Uncommon 210; 4 + 1 tips it (Uncommon 255 vs Common 160).
    expect(mixed(['Uncommon', 'Uncommon', 'Uncommon', 'Common', 'Common'])).toBe('Common');
    expect(mixed(['Uncommon', 'Uncommon', 'Uncommon', 'Uncommon', 'Common'])).toBe('Uncommon');
    // 4 Commons + 1 Legendary: Common 320 vs Legendary 104.
    expect(mixed(['Common', 'Common', 'Common', 'Common', 'Legendary'])).toBe('Common');
    // 2 Commons + 3 Legendaries: Common 160 vs Legendary 302.
    expect(mixed(['Common', 'Common', 'Legendary', 'Legendary', 'Legendary'])).toBe('Legendary');
  });

  it('picks the strict maximum for every one of the 56 compositions (no ties exist today)', () => {
    const rarities = ['Common', 'Uncommon', 'Epic', 'Legendary'] as const;
    const compositions: string[][] = [];
    const build = (start: number, list: string[]) => {
      if (list.length === 5) return void compositions.push(list);
      for (let i = start; i < rarities.length; i += 1) build(i, [...list, rarities[i] as string]);
    };
    build(0, []);
    expect(compositions).toHaveLength(56);
    for (const list of compositions) {
      const star = deriveStar(list.map((rarity, index) => planet(index, rarity)));
      const top = Math.max(...Object.values(star.rarityOdds));
      expect(Object.values(star.rarityOdds).filter((weight) => weight === top)).toHaveLength(1);
      expect(star.rarityOdds[star.rarity]).toBe(top);
    }
  });
});

describe('star class', () => {
  it('maps mass to class at the documented thresholds', () => {
    expect([5, 7, 8, 12, 13, 20, 21, 42].map(starClassForMass)).toEqual([
      'red-dwarf',
      'red-dwarf',
      'yellow',
      'yellow',
      'white',
      'white',
      'blue-giant',
      'blue-giant',
    ]);
  });
});

describe('groupForBulkFusion', () => {
  it('chunks in order and leaves the remainder free', () => {
    expect(groupForBulkFusion([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toEqual({
      groups: [
        [1, 2, 3, 4, 5],
        [6, 7, 8, 9, 10],
      ],
      remainder: [11, 12],
    });
    expect(groupForBulkFusion([1, 2])).toEqual({ groups: [], remainder: [1, 2] });
  });
});

describe('zones', () => {
  it('rewards the preferred zone and punishes far zones', () => {
    expect(zoneBonusBps('volcanic', 'hot')).toBe(1_500);
    expect(zoneBonusBps('volcanic', 'warm')).toBe(500);
    expect(zoneBonusBps('volcanic', 'temperate')).toBe(0);
    expect(zoneBonusBps('volcanic', 'frozen')).toBe(-1_000);
    expect(zoneBonusBps('desert', 'warm')).toBe(1_500);
    expect(zoneBonusBps('Gas-Giant', 'frozen')).toBe(500);
    expect(zoneBonusBps('Gas Giant', 'cold')).toBe(1_500);
    expect(zoneBonusBps('rocky', 'frozen')).toBe(750);
  });

  it('scales Galaxy Pulse by stellar wind, truncating toward zero', () => {
    expect(stellarWindPulseBps(-5_000, 'hot')).toBe(-6_250);
    expect(stellarWindPulseBps(4_999, 'frozen')).toBe(3_749);
    expect(stellarWindPulseBps(-1, 'frozen')).toBe(0);
    expect(stellarWindPulseBps(1_234, null)).toBe(1_234);
  });
});

describe('planet spin', () => {
  it('is seed-deterministic and spreads across all three spins', () => {
    const seed = seedOf('planet-0');
    expect(planetSpin(seed)).toBe(planetSpin(seed.toUpperCase() as Hex));
    const seen = new Set(
      Array.from({ length: 60 }, (_, index) => planetSpin(seedOf(`spin-${index}`))),
    );
    expect([...seen].sort()).toEqual([...PLANET_SPINS].sort());
  });

  it('gives fast spinners a magnetosphere against amplified bad pulses only', () => {
    expect(stellarWindPulseBps(-5_000, 'hot', 'fast')).toBe(-5_000);
    expect(stellarWindPulseBps(5_000, 'hot', 'fast')).toBe(6_250);
    expect(stellarWindPulseBps(-4_000, 'frozen', 'fast')).toBe(-3_000);
    expect(stellarWindPulseBps(-5_000, 'hot', 'slow')).toBe(-6_250);
  });

  it('tidally locks a slow spinner on the innermost orbit only', () => {
    const synergies = orbitSynergies({
      starClass: 'yellow',
      affinityType: 'void',
      placements: [
        { planetId: 'inner', planetType: 'desert', orbitIndex: 0, spin: 'slow' },
        { planetId: 'outer', planetType: 'desert', orbitIndex: 1, spin: 'slow' },
        { planetId: 'fast', planetType: 'rocky', orbitIndex: 0, spin: 'fast' },
      ],
    });
    expect(synergies.get('inner')?.kinds).toEqual(['tidalLock']);
    expect(synergies.get('outer')?.kinds).toEqual([]);
    expect(synergies.get('fast')?.kinds).toEqual([]);
  });
});

describe('star systems', () => {
  it('enforces orbit existence, capacity and uniqueness', () => {
    const base = { starClass: 'red-dwarf' as const, affinityType: 'rocky' };
    expect(() =>
      validateStarSystem({
        ...base,
        placements: [{ planetId: 'a', planetType: 'rocky', orbitIndex: 5 }],
      }),
    ).toThrow('does not exist');
    expect(STAR_ORBIT_ZONES['red-dwarf']).toEqual([
      'warm',
      'temperate',
      'cold',
      'frozen',
      'frozen',
    ]);
    expect(() =>
      validateStarSystem({
        ...base,
        placements: ['a', 'b', 'c'].map((planetId) => ({
          planetId,
          planetType: 'rocky',
          orbitIndex: 0,
        })),
      }),
    ).toThrow('full');
    expect(() =>
      validateStarSystem({
        ...base,
        placements: [0, 1].map((orbitIndex) => ({
          planetId: 'a',
          planetType: 'rocky',
          orbitIndex,
        })),
      }),
    ).toThrow('twice');
  });

  it('applies trojans, Jupiter shield, tidal heating and cradle of life', () => {
    // Yellow star: hot, warm, temperate, cold, frozen.
    const synergies = orbitSynergies({
      starClass: 'yellow',
      affinityType: 'nebula',
      placements: [
        { planetId: 'v1', planetType: 'volcanic', orbitIndex: 0 },
        { planetId: 'v2', planetType: 'volcanic', orbitIndex: 0 },
        { planetId: 'gaia', planetType: 'gaia', orbitIndex: 2 },
        { planetId: 'ocean', planetType: 'oceanic', orbitIndex: 2 },
        { planetId: 'gas', planetType: 'gas-giant', orbitIndex: 3 },
        { planetId: 'v-out', planetType: 'volcanic', orbitIndex: 4 },
      ],
    });
    // Tidal heating needs the gas giant on any outer orbit, not just the next one.
    expect(synergies.get('v1')?.kinds).toEqual(['trojans', 'tidalHeating']);
    expect(synergies.get('v-out')?.kinds).toEqual([]);
    expect(synergies.get('gaia')?.kinds).toEqual(['jupiterShield', 'cradleOfLife']);
    expect(synergies.get('gaia')?.bps).toBe(800);
    expect(synergies.get('gas')?.kinds).toEqual([]);
  });

  it('adds tidal heating, resonance chain and affinity, capped at 1500', () => {
    // Red dwarf: warm, temperate, cold, frozen, frozen; every orbit holds two Planets.
    const full = [
      { planetId: 'r0', planetType: 'rocky', orbitIndex: 0 },
      { planetId: 'd0', planetType: 'desert', orbitIndex: 0 },
      { planetId: 'v1', planetType: 'volcanic', orbitIndex: 1 },
      { planetId: 'v2', planetType: 'volcanic', orbitIndex: 1 },
      { planetId: 'gas', planetType: 'gas-giant', orbitIndex: 2 },
      { planetId: 'gas2', planetType: 'gas-giant', orbitIndex: 2 },
      { planetId: 'n3', planetType: 'nebula', orbitIndex: 3 },
      { planetId: 'n3b', planetType: 'void', orbitIndex: 3 },
      { planetId: 'n4', planetType: 'nebula', orbitIndex: 4 },
      { planetId: 'n4b', planetType: 'void', orbitIndex: 4 },
    ];
    const synergies = orbitSynergies({
      starClass: 'red-dwarf',
      affinityType: 'volcanic',
      placements: full,
    });
    // trojans 400 + tidal 500 + resonance 300 + affinity 500 = 1700 → capped.
    expect(synergies.get('v1')).toEqual({
      kinds: ['trojans', 'tidalHeating', 'resonanceChain', 'affinity'],
      bps: 1_500,
    });
    expect(synergies.get('r0')?.kinds).toEqual(['jupiterShield', 'resonanceChain']);
    // One empty seat breaks the chain even though every orbit is still occupied.
    const gapped = orbitSynergies({
      starClass: 'red-dwarf',
      affinityType: 'volcanic',
      placements: full.slice(0, -1),
    });
    expect(gapped.get('r0')?.kinds).toEqual(['jupiterShield']);
  });

  it('pays nothing during the Hohmann transfer, then the full breakdown', () => {
    const system = {
      starClass: 'white' as const,
      affinityType: 'void',
      placements: [{ planetId: 'v', planetType: 'volcanic', orbitIndex: 0 }],
    };
    const assignedAt = new Date('2026-12-06T00:00:00.000Z');
    expect(
      planetStarBonus({
        system,
        planetId: 'v',
        assignedAt,
        at: new Date('2026-12-06T11:59:59.999Z'),
      }).totalBps,
    ).toBe(0);
    expect(
      planetStarBonus({
        system,
        planetId: 'v',
        assignedAt,
        at: new Date('2026-12-06T12:00:00.000Z'),
      }),
    ).toEqual({
      inTransfer: false,
      zone: 'hot',
      luminosityBps: 500,
      zoneBps: 1_500,
      synergyBps: 0,
      synergies: [],
      totalBps: 2_000,
    });
  });

  it('gives every class at least four orbits and every non-rocky type a home somewhere', () => {
    for (const zones of Object.values(STAR_ORBIT_ZONES))
      expect(zones.length).toBeGreaterThanOrEqual(4);
    for (const type of [
      'volcanic',
      'desert',
      'toxic',
      'triplex',
      'gaia',
      'oceanic',
      'gas-giant',
      'nebula',
      'void',
    ]) {
      const best = Math.max(
        ...Object.values(STAR_ORBIT_ZONES)
          .flat()
          .map((zone) => zoneBonusBps(type, zone)),
      );
      expect(best).toBe(1_500);
    }
  });
});
