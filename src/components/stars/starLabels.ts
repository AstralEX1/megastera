import type { OrbitZone, StarClass, StarRarity, SynergyKind } from '../../../shared/stars';

export const CLASS_LABEL: Record<StarClass, string> = {
  'red-dwarf': 'Red dwarf',
  yellow: 'Yellow star',
  white: 'White star',
  'blue-giant': 'Blue giant',
};

export const CLASS_COLOR: Record<StarClass, string> = {
  'red-dwarf': '#ff7a59',
  yellow: '#ffd45c',
  white: '#e8f4ff',
  'blue-giant': '#6fa8ff',
};

export const ZONE_COLOR: Record<OrbitZone, string> = {
  hot: '#ff6b4a',
  warm: '#ffb84d',
  temperate: '#50d2a0',
  cold: '#6fb7ff',
  frozen: '#b9d4ff',
};

export const RARITY_COLOR: Record<StarRarity, string> = {
  Common: 'var(--text-secondary)',
  Uncommon: 'var(--success)',
  Epic: 'var(--rare)',
  Legendary: 'var(--warning)',
};

export const SYNERGY_LABEL: Record<SynergyKind, string> = {
  trojans: 'Trojans',
  jupiterShield: 'Jupiter shield',
  tidalHeating: 'Tidal heating',
  cradleOfLife: 'Cradle of life',
  resonanceChain: 'Resonance chain',
  affinity: 'Affinity',
};

export function formatBps(bps: number) {
  const pct = (bps / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return `${bps >= 0 ? '+' : ''}${pct}%`;
}

export const typeLabel = (typeId: string) =>
  typeId.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
