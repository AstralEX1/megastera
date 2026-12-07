import { type Address, getAddress, type Hex, isAddress, isHash } from 'viem';
import type { PurchasedTicket } from './purchaseReceipt';

/** One base URL for backend Planet, mining, and leaderboard services. */
const configuredBase = (
  import.meta.env.VITE_BACKEND_API_BASE_URL
)?.trim();

export const BACKEND_API_BASE_URL = configuredBase ?? '';

export function backendApiUrl(path: string, base = BACKEND_API_BASE_URL): string {
  if (!path.startsWith('/')) throw new Error('Backend API paths must start with /.');
  if (!base) return path;
  return new URL(path, base.endsWith('/') ? base : `${base}/`).toString();
}

export function backendApiFetch(path: string, init?: RequestInit): Promise<Response> {
  const url = backendApiUrl(path);
  return init === undefined ? fetch(url) : fetch(url, init);
}

export function sameOriginBackendApiFetch(path: string, init: RequestInit): Promise<Response> {
  const url = backendApiUrl(path);
  if (
    BACKEND_API_BASE_URL &&
    (!globalThis.location?.origin || new URL(url).origin !== globalThis.location.origin)
  ) throw new Error('Wallet authentication requires a same-origin backend.');
  return fetch(url, init);
}

export type BackendPlanet = {
  planetId: string;
  chainId: number;
  ticketId: string;
  ownerAddress: Address;
  name: string;
  seed: Hex;
  traitsHash: Hex;
  generatorVersion: number;
  planetType: string;
  terrain: string;
  rarity: string;
  satelliteCount: number;
  hasRing: boolean;
  baseMineralsPerDay: string;
  generatedAt: string;
  status: 'READY' | 'FAILED';
  gifHash: Hex | null;
  gifUrl: string;
  ticket: {
    ticketId: string;
    drawingId: string;
    normals: number[];
    bonusBall: number;
    originTxHash: Hex;
    logIndex: string;
    purchasedAt?: string;
  };
};

export type BackendPlanetCollectionRow = {
  generationStatus: 'pending' | 'generated';
  ticket: BackendPlanet['ticket'];
  planet: BackendPlanet | null;
  generationError?: string | null;
};

export type BackendPlanetUpgradeReceipt = {
  purchaseId: string;
  planetId: string;
  ownerAddress: Address;
  targetLevel: number;
  bonusBpsAfter: number;
  costMicros: string;
  purchasedAt: string;
};

export type SiweChallenge = {
  address: Address;
  chainId: 8453;
  domain: string;
  expirationTime: string;
  issuedAt: string;
  nonce: string;
  scheme: 'https';
  uri: string;
  version: '1';
};

export class BackendApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'BackendApiError';
  }
}

export function responseError(response: Response, payload: unknown, fallback: string): BackendApiError {
  const message = payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
    ? (payload as { error: string }).error
    : fallback;
  return new BackendApiError(message, response.status);
}

function parseBackendPlanet(value: unknown): BackendPlanet {
  if (!value || typeof value !== 'object') throw new Error('Backend Planet response is malformed.');
  const candidate = value as Partial<BackendPlanet>;
  const ownerAddress = candidate.ownerAddress;
  if (
    typeof candidate.planetId !== 'string' ||
    typeof candidate.ticketId !== 'string' ||
    !isAddress(ownerAddress ?? '') ||
    typeof candidate.name !== 'string' ||
    !isHash(candidate.seed ?? '') ||
    !isHash(candidate.traitsHash ?? '') ||
    typeof candidate.gifUrl !== 'string' ||
    !candidate.ticket ||
    typeof candidate.ticket !== 'object'
  ) {
    throw new Error('Backend Planet response is malformed.');
  }
  const ticket = parseBackendPlanetTicket(candidate.ticket);
  return {
    ...candidate,
    ownerAddress: getAddress(ownerAddress as Address),
    ticket,
  } as BackendPlanet;
}

function parseBackendPlanetTicket(value: unknown): BackendPlanet['ticket'] {
  if (!value || typeof value !== 'object') throw new Error('Backend Planet response is malformed.');
  const candidate = value as Partial<BackendPlanet['ticket']>;
  if (
    typeof candidate.ticketId !== 'string' ||
    typeof candidate.drawingId !== 'string' ||
    !Array.isArray(candidate.normals) ||
    candidate.normals.length !== 5 ||
    candidate.normals.some((normal) => !Number.isInteger(normal)) ||
    typeof candidate.bonusBall !== 'number' ||
    !Number.isInteger(candidate.bonusBall) ||
    !isHash(candidate.originTxHash ?? '') ||
    typeof candidate.logIndex !== 'string' ||
    !/^\d+$/.test(candidate.logIndex)
  ) {
    throw new Error('Backend Planet response is malformed.');
  }
  return {
    ticketId: candidate.ticketId,
    drawingId: candidate.drawingId,
    normals: [...candidate.normals],
    bonusBall: candidate.bonusBall,
    originTxHash: candidate.originTxHash as Hex,
    logIndex: candidate.logIndex,
    purchasedAt: typeof candidate.purchasedAt === 'string' ? candidate.purchasedAt : undefined,
  };
}

function parseBackendPlanetCollectionRow(value: unknown): BackendPlanetCollectionRow {
  if (!value || typeof value !== 'object') throw new Error('Backend Planet collection response is malformed.');
  const candidate = value as Partial<BackendPlanetCollectionRow>;
  if (
    (candidate.generationStatus !== 'pending' && candidate.generationStatus !== 'generated') ||
    !candidate.ticket ||
    typeof candidate.ticket !== 'object' ||
    (candidate.planet !== null && candidate.planet !== undefined && typeof candidate.planet !== 'object')
  ) {
    throw new Error('Backend Planet collection response is malformed.');
  }
  if (candidate.generationStatus === 'generated' && !candidate.planet) {
    throw new Error('Backend Planet collection response is malformed.');
  }
  const planet = candidate.planet ? parseBackendPlanet(candidate.planet) : null;
  return {
    generationStatus: candidate.generationStatus,
    ticket: parseBackendPlanetTicket(candidate.ticket),
    planet,
    generationError: typeof candidate.generationError === 'string' ? candidate.generationError : null,
  };
}

export async function fetchBackendPlanets(
  owner: Address,
  options: { signal?: AbortSignal } = {},
): Promise<BackendPlanet[]> {
  const response = await backendApiFetch(`/api/planets?owner=${encodeURIComponent(getAddress(owner))}`, {
    signal: options.signal,
  });
  const payload = await response.json().catch(() => undefined);
  if (!response.ok) throw new Error(`Backend Planet lookup returned HTTP ${response.status}.`);
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { planets?: unknown }).planets)) {
    throw new Error('Backend Planet response is malformed.');
  }
  return (payload as { planets: unknown[] }).planets.map(parseBackendPlanet);
}

export async function fetchBackendPlanetCollection(
  owner: Address,
  options: { signal?: AbortSignal } = {},
): Promise<BackendPlanetCollectionRow[]> {
  const response = await backendApiFetch(`/api/planets/collection?owner=${encodeURIComponent(getAddress(owner))}`, {
    signal: options.signal,
  });
  const payload = await response.json().catch(() => undefined);
  if (!response.ok) throw new Error(`Backend Planet collection returned HTTP ${response.status}.`);
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { planets?: unknown }).planets)) {
    throw new Error('Backend Planet collection response is malformed.');
  }
  return (payload as { planets: unknown[] }).planets.map(parseBackendPlanetCollectionRow);
}

export async function requestBackendPlanetGeneration(args: {
  transactionHash: Hex;
  logIndex: bigint;
  recipient?: Address;
}): Promise<BackendPlanet> {
  const response = await backendApiFetch('/api/planets/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      transactionHash: args.transactionHash,
      logIndex: Number(args.logIndex),
      recipient: args.recipient ? getAddress(args.recipient) : undefined,
    }),
  });
  const payload = await response.json().catch(() => undefined);
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
      ? (payload as { error: string }).error
      : `Backend Planet generation returned HTTP ${response.status}.`;
    throw new Error(message);
  }
  if (!payload || typeof payload !== 'object' || !('planet' in payload)) {
    throw new Error('Backend Planet generation response is malformed.');
  }
  return parseBackendPlanet((payload as { planet: unknown }).planet);
}

function parseBackendPlanetUpgradeReceipt(value: unknown): BackendPlanetUpgradeReceipt {
  if (!value || typeof value !== 'object') throw new Error('Backend Planet upgrade response is malformed.');
  const candidate = value as Partial<BackendPlanetUpgradeReceipt>;
  if (
    typeof candidate.purchaseId !== 'string' ||
    typeof candidate.planetId !== 'string' ||
    !isAddress(candidate.ownerAddress ?? '') ||
    typeof candidate.targetLevel !== 'number' ||
    !Number.isInteger(candidate.targetLevel) ||
    candidate.targetLevel < 1 ||
    candidate.targetLevel > 3 ||
    typeof candidate.bonusBpsAfter !== 'number' ||
    !Number.isInteger(candidate.bonusBpsAfter) ||
    candidate.bonusBpsAfter < 0 ||
    typeof candidate.costMicros !== 'string' ||
    !/^\d+$/.test(candidate.costMicros) ||
    typeof candidate.purchasedAt !== 'string' ||
    !Number.isFinite(new Date(candidate.purchasedAt).getTime())
  ) {
    throw new Error('Backend Planet upgrade response is malformed.');
  }
  return {
    purchaseId: candidate.purchaseId,
    planetId: candidate.planetId,
    ownerAddress: getAddress(candidate.ownerAddress as Address),
    targetLevel: candidate.targetLevel,
    bonusBpsAfter: candidate.bonusBpsAfter,
    costMicros: candidate.costMicros,
    purchasedAt: candidate.purchasedAt,
  };
}

export async function requestBackendPlanetUpgrade(args: {
  expectedAddress: Address;
  planetId: string;
  targetLevel: number;
}): Promise<BackendPlanetUpgradeReceipt> {
  const response = await sameOriginBackendApiFetch(`/api/planets/${encodeURIComponent(args.planetId)}/upgrade`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({
      expectedAddress: getAddress(args.expectedAddress),
      targetLevel: args.targetLevel,
    }),
  });
  const payload = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw responseError(response, payload, `Backend Planet upgrade returned HTTP ${response.status}.`);
  }
  if (!payload || typeof payload !== 'object' || !('upgrade' in payload)) {
    throw new Error('Backend Planet upgrade response is malformed.');
  }
  return parseBackendPlanetUpgradeReceipt((payload as { upgrade: unknown }).upgrade);
}

function parseSiweChallenge(
  value: unknown,
  expectedAddress: Address,
  expectedOrigin = globalThis.location?.origin,
): SiweChallenge {
  if (!value || typeof value !== 'object') throw new Error('SIWE challenge response is malformed.');
  const candidate = value as Partial<SiweChallenge>;
  const issuedAt = new Date(candidate.issuedAt ?? '');
  const expirationTime = new Date(candidate.expirationTime ?? '');
  let uri: URL;
  try {
    uri = new URL(candidate.uri ?? '');
  } catch {
    throw new Error('SIWE challenge response is malformed.');
  }
  if (
    !isAddress(candidate.address ?? '') ||
    getAddress(candidate.address as Address) !== getAddress(expectedAddress) ||
    candidate.chainId !== 8453 ||
    typeof candidate.domain !== 'string' ||
    candidate.domain !== uri.host ||
    !Number.isFinite(issuedAt.getTime()) ||
    !Number.isFinite(expirationTime.getTime()) ||
    expirationTime <= issuedAt ||
    typeof candidate.nonce !== 'string' ||
    !/^[A-Za-z0-9]{8,96}$/.test(candidate.nonce) ||
    candidate.scheme !== 'https' ||
    uri.protocol !== 'https:' ||
    uri.origin !== candidate.uri ||
    (expectedOrigin !== undefined && candidate.uri !== expectedOrigin) ||
    candidate.version !== '1'
  ) throw new Error('SIWE challenge response is malformed.');
  return {
    address: getAddress(candidate.address as Address),
    chainId: 8453,
    domain: candidate.domain,
    expirationTime: expirationTime.toISOString(),
    issuedAt: issuedAt.toISOString(),
    nonce: candidate.nonce,
    scheme: 'https',
    uri: candidate.uri,
    version: '1',
  };
}

export async function requestSiweChallenge(address: Address): Promise<SiweChallenge> {
  const expectedAddress = getAddress(address);
  const response = await sameOriginBackendApiFetch('/api/auth/siwe/nonce', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ address: expectedAddress }),
  });
  const payload = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw responseError(response, payload, `SIWE challenge returned HTTP ${response.status}.`);
  }
  return parseSiweChallenge(payload, expectedAddress);
}

export async function verifySiweLogin(args: { message: string; signature: Hex }): Promise<void> {
  const response = await sameOriginBackendApiFetch('/api/auth/siwe/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(args),
  });
  if (response.ok) return;
  const payload = await response.json().catch(() => undefined);
  throw responseError(response, payload, `SIWE verification returned HTTP ${response.status}.`);
}

export async function requestBackendPlanetGenerationBatch(args: {
  recipient: Address;
  tickets: readonly PurchasedTicket[];
}): Promise<BackendPlanet[]> {
  if (args.tickets.length === 0) return [];
  const response = await backendApiFetch('/api/planets/generate/batch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      references: args.tickets.map((ticket) => ({
        transactionHash: ticket.originTxHash,
        logIndex: Number(ticket.logIndex),
        recipient: getAddress(args.recipient),
      })),
    }),
  });
  const payload = await response.json().catch(() => undefined);
  if (!response.ok) throw new Error(`Backend Planet batch generation returned HTTP ${response.status}.`);
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { planets?: unknown }).planets)) {
    throw new Error('Backend Planet batch response is malformed.');
  }
  return (payload as { planets: unknown[] }).planets.map(parseBackendPlanet);
}

export function backendPlanetGifUrl(planetId: string): string {
  return backendApiUrl(`/api/planets/${encodeURIComponent(planetId)}/gif`);
}
