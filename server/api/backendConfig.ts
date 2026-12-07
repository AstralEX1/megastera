import { BASE_CHAIN_ID, DEFAULT_RECEIPT_CONFIRMATIONS } from './config.js';

export type BackendPlanetConfig = {
  chainId: typeof BASE_CHAIN_ID;
  rpcUrl: string;
  rpcFallbackUrls?: readonly string[];
  databaseUrl: string;
  confirmations: bigint;
  /** Optional in dependency overrides so pre-v2 Planet APIs remain source-compatible. */
  mineralEconomyCutoverAt?: Date | null;
  mineralUpgradesEnabled?: boolean;
  starsEnabled?: boolean;
  galaxyPulseStartBlock?: bigint | null;
  siweOrigin?: string;
  siweSessionSecret?: string;
};

export type MineralEconomyConfig = {
  mineralEconomyCutoverAt: Date | null;
  mineralUpgradesEnabled: boolean;
};

function required(env: Record<string, string | undefined>, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Missing required server environment variable ${name}.`);
  return value;
}

function parseMineralEconomyCutoverAt(env: Record<string, string | undefined>): Date | null {
  const raw = env.MINERAL_ECONOMY_CUTOVER_AT?.trim();
  if (!raw) return null;
  const value = new Date(raw);
  if (!Number.isFinite(value.getTime())) {
    throw new Error('MINERAL_ECONOMY_CUTOVER_AT must be a valid timestamp.');
  }
  if (!/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(raw)) {
    throw new Error('MINERAL_ECONOMY_CUTOVER_AT must be an exact UTC midnight timestamp.');
  }
  if (value.toISOString() !== raw) {
    throw new Error('MINERAL_ECONOMY_CUTOVER_AT must be a valid timestamp.');
  }
  return value;
}

function parseBooleanFlag(env: Record<string, string | undefined>, name: string): boolean {
  const raw = env[name]?.trim().toLowerCase();
  if (!raw) return false;
  if (raw === 'true' || raw === '1' || raw === 'yes' || raw === 'on') return true;
  if (raw === 'false' || raw === '0' || raw === 'no' || raw === 'off') return false;
  throw new Error(`${name} must be a boolean.`);
}

function parseMineralUpgradesEnabled(env: Record<string, string | undefined>): boolean {
  return parseBooleanFlag(env, 'MINERAL_UPGRADES_ENABLED');
}

function parseGalaxyPulseStartBlock(env: Record<string, string | undefined>): bigint | null {
  const raw = env.GALAXY_PULSE_START_BLOCK?.trim();
  if (!raw) return null;
  if (!/^\d+$/.test(raw)) {
    throw new Error('GALAXY_PULSE_START_BLOCK must be a non-negative integer.');
  }
  return BigInt(raw);
}

function parseSiweOrigin(
  env: Record<string, string | undefined>,
  requiredForUpgrades: boolean,
): string | undefined {
  const raw = env.SIWE_ORIGIN?.trim();
  if (!raw) {
    if (requiredForUpgrades)
      throw new Error('SIWE_ORIGIN is required when upgrades or stars are enabled.');
    return undefined;
  }
  let origin: URL;
  try {
    origin = new URL(raw);
  } catch {
    throw new Error('SIWE_ORIGIN must be an exact HTTPS origin.');
  }
  if (origin.protocol !== 'https:' || origin.origin !== raw) {
    throw new Error('SIWE_ORIGIN must be an exact HTTPS origin.');
  }
  return raw;
}

function parseSiweSessionSecret(
  env: Record<string, string | undefined>,
  requiredForUpgrades: boolean,
): string | undefined {
  const secret = env.SIWE_SESSION_SECRET?.trim();
  if (!secret) {
    if (requiredForUpgrades) {
      throw new Error('SIWE_SESSION_SECRET is required when upgrades or stars are enabled.');
    }
    return undefined;
  }
  if (new TextEncoder().encode(secret).byteLength < 32) {
    throw new Error('SIWE_SESSION_SECRET must contain at least 32 bytes.');
  }
  return secret;
}

export function loadMineralEconomyConfig(
  env: Record<string, string | undefined> = process.env,
): MineralEconomyConfig {
  return {
    mineralEconomyCutoverAt: parseMineralEconomyCutoverAt(env),
    mineralUpgradesEnabled: parseMineralUpgradesEnabled(env),
  };
}

export function loadBackendPlanetConfig(
  env: Record<string, string | undefined> = process.env,
): BackendPlanetConfig {
  const rpcUrl = required(env, 'BASE_RPC_URL');
  const databaseUrl = required(env, 'DATABASE_URL');
  const confirmationsRaw = env.MEGAPLANETS_CONFIRMATIONS?.trim();
  let confirmations = DEFAULT_RECEIPT_CONFIRMATIONS;
  if (confirmationsRaw) {
    try {
      confirmations = BigInt(confirmationsRaw);
    } catch {
      throw new Error('MEGAPLANETS_CONFIRMATIONS must be a non-negative integer.');
    }
  }
  if (confirmations < 0n)
    throw new Error('MEGAPLANETS_CONFIRMATIONS must be a non-negative integer.');
  const rpcFallbackUrls = (env.BASE_RPC_FALLBACK_URLS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value, index, values) => value !== rpcUrl && values.indexOf(value) === index)
    .slice(0, 3);
  const mineralEconomy = loadMineralEconomyConfig(env);
  const starsEnabled = parseBooleanFlag(env, 'STARS_ENABLED');
  const siweRequired = mineralEconomy.mineralUpgradesEnabled || starsEnabled;
  return {
    chainId: BASE_CHAIN_ID,
    rpcUrl,
    rpcFallbackUrls,
    databaseUrl,
    confirmations,
    galaxyPulseStartBlock: parseGalaxyPulseStartBlock(env),
    ...mineralEconomy,
    starsEnabled,
    siweOrigin: parseSiweOrigin(env, siweRequired),
    siweSessionSecret: parseSiweSessionSecret(env, siweRequired),
  };
}
