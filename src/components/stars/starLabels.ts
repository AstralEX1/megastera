import { AudioWaveform } from 'pixelarticons/react/AudioWaveform.js';
import { CloudSun } from 'pixelarticons/react/CloudSun.js';
import { Fire } from 'pixelarticons/react/Fire.js';
import { Heart } from 'pixelarticons/react/Heart.js';
import { Link } from 'pixelarticons/react/Link.js';
import { Lock } from 'pixelarticons/react/Lock.js';
import { Shield } from 'pixelarticons/react/Shield.js';
import { Snowflake } from 'pixelarticons/react/Snowflake.js';
import { SnowflakeSolid } from 'pixelarticons/react/SnowflakeSolid.js';
import { Sparkles } from 'pixelarticons/react/Sparkles.js';
import { SpeedFast } from 'pixelarticons/react/SpeedFast.js';
import { SpeedMedium } from 'pixelarticons/react/SpeedMedium.js';
import { SpeedSlow } from 'pixelarticons/react/SpeedSlow.js';
import { Sun } from 'pixelarticons/react/Sun.js';
import { Zap } from 'pixelarticons/react/Zap.js';
import type { ComponentType, SVGProps } from 'react';
import type {
  OrbitZone,
  PlanetSpin,
  StarClass,
  StarRarity,
  SynergyKind,
} from '../../../shared/stars';

export type Icon = ComponentType<SVGProps<SVGSVGElement>>;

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

export const ZONE_ICON: Record<OrbitZone, Icon> = {
  hot: Fire,
  warm: Sun,
  temperate: CloudSun,
  cold: Snowflake,
  frozen: SnowflakeSolid,
};

export const SYNERGY_ICON: Record<SynergyKind, Icon> = {
  trojans: Link,
  tidalLock: Lock,
  jupiterShield: Shield,
  tidalHeating: Zap,
  cradleOfLife: Heart,
  resonanceChain: AudioWaveform,
  affinity: Sparkles,
};

export const SPIN_ICON: Record<PlanetSpin, Icon> = {
  slow: SpeedSlow,
  normal: SpeedMedium,
  fast: SpeedFast,
};

export const SPIN_LABEL: Record<PlanetSpin, string> = {
  slow: 'Slow spin: tidal lock on the innermost orbit',
  normal: 'Normal spin',
  fast: 'Fast spin: magnetosphere, stellar wind cannot amplify a bad pulse',
};

export const RARITY_COLOR: Record<StarRarity, string> = {
  Common: 'var(--text-secondary)',
  Uncommon: 'var(--success)',
  Epic: 'var(--rare)',
  Legendary: 'var(--warning)',
};

export const SYNERGY_LABEL: Record<SynergyKind, string> = {
  trojans: 'Trojans',
  tidalLock: 'Tidal lock',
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

/** One output format for the whole Stars UI: minerals per day, one decimal ("40.0 /day"). */
export function formatPerDay(micros: bigint) {
  const value = Number(micros) / 1_000_000;
  return `${value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} /day`;
}

/** Whole-mineral base output (a Planet's baseMineralsPerDay) in the same format. */
export const formatBasePerDay = (minerals: bigint) => formatPerDay(minerals * 1_000_000n);
