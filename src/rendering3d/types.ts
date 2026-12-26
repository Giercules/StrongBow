import type { Direction, EnemyId, HeroClassId, LevelData, ThemeId } from '../core/types';

export type DioramaMode = 'hidden' | 'menu' | 'hero-select' | 'dungeon';

export interface DioramaHeroState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  classId: HeroClassId;
  facing: Direction;
  alive: boolean;
  hp: number;
  maxHp: number;
  isLeader: boolean;
  isSummon?: boolean;
  isAttacking?: boolean;
  attackProgress?: number; // 0..1
  hurtFlash?: boolean;
  sneaking?: boolean;
  aimAngle?: number;
}

export interface DioramaEnemyState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  enemyId: EnemyId;
  isBoss: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  scale: number;
  hurtFlash?: boolean;
  isDummy?: boolean;
}

export interface DioramaGeneratorState {
  id: string;
  x: number;
  y: number;
  enemyId: EnemyId;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface DioramaNpcState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'merchant' | 'townsfolk' | 'bird' | 'butterfly' | 'wisp';
  variant: number;
}

export interface DioramaChestState {
  id: string;
  x: number;
  y: number;
  opened: boolean;
  locked: boolean;
}

export interface DioramaShrineState {
  id: string;
  x: number;
  y: number;
  used: boolean;
}

export interface DioramaDoorState {
  id: string;
  x: number;
  y: number;
  open: boolean;
}

export interface DioramaPickupState {
  id: string;
  x: number;
  y: number;
  kind: 'coin' | 'food' | 'potion' | 'key' | 'item';
}

export interface DioramaPortalState {
  id: string;
  x: number;
  y: number;
  label: string;
  numeral?: string;
  color?: number;
  isReturn?: boolean;
  cleared?: boolean;
}

export interface DioramaBreakableState {
  id: string;
  x: number;
  y: number;
  kind: 'barrel' | 'crate' | 'urn';
  hp: number;
  maxHp: number;
  hurtFlash?: boolean;
}

export interface DioramaProjectileState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  isEnemy: boolean;
  kind: 'arrow' | 'magic' | 'enemy';
  color?: number;
}

export interface DioramaGroundZoneState {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: number;
}

export interface DioramaFrameState {
  time: number;
  dt: number;
  camX: number;
  camY: number;
  heroes: DioramaHeroState[];
  enemies: DioramaEnemyState[];
  generators: DioramaGeneratorState[];
  npcs: DioramaNpcState[];
  chests: DioramaChestState[];
  shrines: DioramaShrineState[];
  lockedDoors: DioramaDoorState[];
  pickups: DioramaPickupState[];
  portals: DioramaPortalState[];
  breakables?: DioramaBreakableState[];
  projectiles: DioramaProjectileState[];
  groundZones: DioramaGroundZoneState[];
}

export interface DioramaLevelMeta {
  level: LevelData;
  theme: ThemeId;
  isDaylight: boolean;
  isInterior: boolean;
}
