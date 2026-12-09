// @vitest-environment jsdom
import { derivePlanetPreview } from '@megaplanets/planet-generator';
import { beforeEach, describe, expect, it } from 'vitest';
import { PLANET_CONFIG } from '@/config/planetConfig';
import { exploreDemoPlanets, loadDemoExplored, saveDemoExplored } from './demoExpedition';

describe('demo expedition', () => {
  beforeEach(() => localStorage.clear());

  it('generates one canonical Planet per picked ticket', () => {
    const [planet] = exploreDemoPlanets([{ normals: [1, 2, 3, 4, 5], bonusball: 6 }], 7n);
    expect(planet).toBeDefined();
    const { ticket } = planet as NonNullable<typeof planet>;
    const { descriptor } = derivePlanetPreview(
      { ...ticket, ticketId: BigInt(ticket.ticketId), drawingId: BigInt(ticket.drawingId) },
      PLANET_CONFIG,
    );
    expect(planet).toMatchObject({
      name: descriptor.traits.name,
      planetType: descriptor.traits.type,
      rarity: descriptor.traits.rarity,
      seed: descriptor.seed,
      baseMineralsPerDay: String(descriptor.traits.minerals),
    });
  });

  it('keeps the newest finds and ignores broken storage', () => {
    localStorage.setItem('megastera:demo-explored:v1', '{oops');
    expect(loadDemoExplored()).toEqual([]);
    const first = exploreDemoPlanets([{ normals: [1, 2, 3, 4, 5], bonusball: 1 }], 1n);
    const second = exploreDemoPlanets([{ normals: [6, 7, 8, 9, 10], bonusball: 2 }], 1n);
    saveDemoExplored(first);
    saveDemoExplored(second);
    expect(loadDemoExplored().map((planet) => planet.planetId)).toEqual([
      second[0]?.planetId,
      first[0]?.planetId,
    ]);
  });
});
