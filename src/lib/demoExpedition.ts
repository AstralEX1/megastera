import { derivePlanetPreview } from '@megaplanets/planet-generator';
import { bytesToHex, type Hex, hexToBigInt } from 'viem';
import { PLANET_CONFIG } from '@/config/planetConfig';
import type { BackendPlanet } from './backendApi';
import type { CustomTicket } from './tickets';

/** Guest-only Planets: generated in the browser from the picked coordinates, never bought or saved on the server. */
const STORAGE_KEY = 'megastera:demo-explored:v1';
const MAX_STORED = 40;
const GUEST_OWNER = '0x0000000000000000000000000000000000000000';

const randomHex = (): Hex => bytesToHex(crypto.getRandomValues(new Uint8Array(32)));

export function exploreDemoPlanets(
  tickets: readonly CustomTicket[],
  drawingId: bigint,
  now = new Date(),
): BackendPlanet[] {
  return tickets.map((ticket) => {
    const originTxHash = randomHex();
    const ticketId = hexToBigInt(randomHex());
    const { descriptor } = derivePlanetPreview(
      { ticketId, drawingId, normals: ticket.normals, bonusBall: ticket.bonusball, originTxHash },
      PLANET_CONFIG,
    );
    const { traits } = descriptor;
    return {
      planetId: `demo-${originTxHash.slice(2, 14)}`,
      chainId: 0,
      ticketId: ticketId.toString(),
      ownerAddress: GUEST_OWNER,
      name: traits.name,
      seed: descriptor.seed,
      traitsHash: descriptor.traitsHash,
      generatorVersion: 3,
      planetType: traits.type,
      terrain: traits.terrain,
      rarity: traits.rarity,
      satelliteCount: traits.satelliteCount,
      hasRing: traits.hasRing,
      baseMineralsPerDay: String(traits.minerals),
      generatedAt: now.toISOString(),
      status: 'READY',
      gifHash: null,
      gifUrl: '',
      ticket: {
        ticketId: ticketId.toString(),
        drawingId: drawingId.toString(),
        normals: [...ticket.normals],
        bonusBall: ticket.bonusball,
        originTxHash,
        logIndex: '0',
      },
    };
  });
}

export function loadDemoExplored(): BackendPlanet[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (planet): planet is BackendPlanet =>
        typeof planet?.planetId === 'string' &&
        typeof planet.seed === 'string' &&
        Array.isArray(planet.ticket?.normals),
    );
  } catch {
    return [];
  }
}

/** Newest first; the oldest drop off past MAX_STORED. */
export function saveDemoExplored(planets: readonly BackendPlanet[]): void {
  try {
    const all = [...planets, ...loadDemoExplored()].slice(0, MAX_STORED);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the demo still shows this expedition.
  }
}
