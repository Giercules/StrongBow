import * as THREE from 'three';
import type { ThemeId } from '../core/types';

export interface DioramaThemePalette {
  skyBg: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  floorA: number;
  floorB: number;
  grassA: number;
  grassB: number;
  wallTop: number;
  wallSide: number;
  waterColor: number;
  waterFoam: number;
  accentColor: number;
  torchColor: number;
  torchIntensity: number;
  isDaylight: boolean;
}

export const DIORAMA_THEMES: Record<ThemeId, DioramaThemePalette> = {
  town: {
    skyBg: 0x8fd6ff,
    fogColor: 0xbce8ff,
    fogNear: 28,
    fogFar: 68,
    sunColor: 0xfff3d1,
    sunIntensity: 2.75,
    hemiSky: 0x9be2ff,
    hemiGround: 0x7bc96f,
    hemiIntensity: 1.35,
    floorA: 0xf2e6cc,
    floorB: 0xe6d5b4,
    grassA: 0x59c958,
    grassB: 0x48b54c,
    wallTop: 0x92a1b0,
    wallSide: 0x758392,
    waterColor: 0x2ec4f6,
    waterFoam: 0xe8fbff,
    accentColor: 0xffc845,
    torchColor: 0xffb85c,
    torchIntensity: 1.4,
    isDaylight: true,
  },
  crypt: {
    skyBg: 0x222d47,
    fogColor: 0x2b3857,
    fogNear: 24,
    fogFar: 60,
    sunColor: 0xffe9c7,
    sunIntensity: 1.85,
    hemiSky: 0x99b8f0,
    hemiGround: 0x665c7a,
    hemiIntensity: 1.25,
    floorA: 0x96a5bf,
    floorB: 0x8291ab,
    grassA: 0x52a36e,
    grassB: 0x438c5c,
    wallTop: 0x6a7894,
    wallSide: 0x4f5c75,
    waterColor: 0x3aa0d6,
    waterFoam: 0xc4eaff,
    accentColor: 0x7ce6ff,
    torchColor: 0xffb347,
    torchIntensity: 3.6,
    isDaylight: false,
  },
  molten: {
    skyBg: 0x381916,
    fogColor: 0x4a221c,
    fogNear: 22,
    fogFar: 54,
    sunColor: 0xffc58a,
    sunIntensity: 1.65,
    hemiSky: 0xff9466,
    hemiGround: 0x542b26,
    hemiIntensity: 1.0,
    floorA: 0x7a5c58,
    floorB: 0x664b48,
    grassA: 0x7c6a4a,
    grassB: 0x66563c,
    wallTop: 0x5a3b38,
    wallSide: 0x422826,
    waterColor: 0xff6a24,
    waterFoam: 0xffe066,
    accentColor: 0xff8c2b,
    torchColor: 0xff7b29,
    torchIntensity: 3.1,
    isDaylight: false,
  },
  frost: {
    skyBg: 0x8cc9f0,
    fogColor: 0xb6e3ff,
    fogNear: 24,
    fogFar: 60,
    sunColor: 0xf4fbff,
    sunIntensity: 2.0,
    hemiSky: 0xb8e6ff,
    hemiGround: 0x6e90b8,
    hemiIntensity: 1.15,
    floorA: 0xd9efff,
    floorB: 0xc2e2fa,
    grassA: 0xa3d5e8,
    grassB: 0x8ec4db,
    wallTop: 0x79b2d8,
    wallSide: 0x5a91ba,
    waterColor: 0x38b6f2,
    waterFoam: 0xf0fbff,
    accentColor: 0x8cf0ff,
    torchColor: 0x7ce8ff,
    torchIntensity: 2.4,
    isDaylight: true,
  },
  toxic: {
    skyBg: 0x1d3326,
    fogColor: 0x264432,
    fogNear: 22,
    fogFar: 54,
    sunColor: 0xc9ffad,
    sunIntensity: 1.5,
    hemiSky: 0x85e08e,
    hemiGround: 0x3c5238,
    hemiIntensity: 0.95,
    floorA: 0x6e8569,
    floorB: 0x5c7258,
    grassA: 0x54a852,
    grassB: 0x448f44,
    wallTop: 0x4c684d,
    wallSide: 0x39503b,
    waterColor: 0x6be03a,
    waterFoam: 0xd6ff85,
    accentColor: 0x99ff4d,
    torchColor: 0x9eff52,
    torchIntensity: 2.5,
    isDaylight: false,
  },
  clockwork: {
    skyBg: 0x30261e,
    fogColor: 0x423529,
    fogNear: 24,
    fogFar: 58,
    sunColor: 0xffe4b0,
    sunIntensity: 1.75,
    hemiSky: 0xf0cc90,
    hemiGround: 0x634b38,
    hemiIntensity: 1.0,
    floorA: 0x9e8468,
    floorB: 0x8a7055,
    grassA: 0x8a8255,
    grassB: 0x736c45,
    wallTop: 0x7d6146,
    wallSide: 0x5e4630,
    waterColor: 0x49a6c4,
    waterFoam: 0xd6f3ff,
    accentColor: 0xffc84a,
    torchColor: 0xffbe55,
    torchIntensity: 2.6,
    isDaylight: false,
  },
  arena: {
    skyBg: 0xd4a46e,
    fogColor: 0xe6be8a,
    fogNear: 26,
    fogFar: 64,
    sunColor: 0xfff0cc,
    sunIntensity: 2.25,
    hemiSky: 0xffe1ad,
    hemiGround: 0xb88654,
    hemiIntensity: 1.1,
    floorA: 0xe8c794,
    floorB: 0xdab47c,
    grassA: 0x9dbd58,
    grassB: 0x86a646,
    wallTop: 0xb88e64,
    wallSide: 0x966e49,
    waterColor: 0x38b6d9,
    waterFoam: 0xe6faff,
    accentColor: 0xff6b4a,
    torchColor: 0xff9d42,
    torchIntensity: 2.4,
    isDaylight: true,
  },
  bog: {
    skyBg: 0x263b36,
    fogColor: 0x334f47,
    fogNear: 22,
    fogFar: 56,
    sunColor: 0xd4f2d8,
    sunIntensity: 1.55,
    hemiSky: 0x8bc9b5,
    hemiGround: 0x485e4d,
    hemiIntensity: 1.0,
    floorA: 0x6f8772,
    floorB: 0x5c7360,
    grassA: 0x4da368,
    grassB: 0x3e8c57,
    wallTop: 0x4c6b5a,
    wallSide: 0x385244,
    waterColor: 0x34a88e,
    waterFoam: 0xb8f5e3,
    accentColor: 0x7effb5,
    torchColor: 0x8effc1,
    torchIntensity: 2.2,
    isDaylight: false,
  },
  storm: {
    skyBg: 0x5e88b8,
    fogColor: 0x7da7d4,
    fogNear: 24,
    fogFar: 60,
    sunColor: 0xebf5ff,
    sunIntensity: 1.9,
    hemiSky: 0xb3d9ff,
    hemiGround: 0x587094,
    hemiIntensity: 1.1,
    floorA: 0xaabed4,
    floorB: 0x93abc4,
    grassA: 0x5db082,
    grassB: 0x4a966d,
    wallTop: 0x6c86a8,
    wallSide: 0x51698a,
    waterColor: 0x42b6ff,
    waterFoam: 0xe8f8ff,
    accentColor: 0x7ae8ff,
    torchColor: 0x70d8ff,
    torchIntensity: 2.4,
    isDaylight: true,
  },
  shadow: {
    skyBg: 0x221a36,
    fogColor: 0x2d2347,
    fogNear: 22,
    fogFar: 54,
    sunColor: 0xd9c2ff,
    sunIntensity: 1.45,
    hemiSky: 0xa180e8,
    hemiGround: 0x453563,
    hemiIntensity: 0.95,
    floorA: 0x756a94,
    floorB: 0x625880,
    grassA: 0x5e6e94,
    grassB: 0x4d5b7d,
    wallTop: 0x504470,
    wallSide: 0x3b3157,
    waterColor: 0x7c52e0,
    waterFoam: 0xd9c4ff,
    accentColor: 0xc28aff,
    torchColor: 0xb57aff,
    torchIntensity: 2.8,
    isDaylight: false,
  },
  sanctum: {
    skyBg: 0x362430,
    fogColor: 0x4a3240,
    fogNear: 24,
    fogFar: 58,
    sunColor: 0xffe4b8,
    sunIntensity: 1.85,
    hemiSky: 0xffd194,
    hemiGround: 0x6e4b58,
    hemiIntensity: 1.05,
    floorA: 0xb59c84,
    floorB: 0x9e846d,
    grassA: 0x63a668,
    grassB: 0x518c56,
    wallTop: 0x7a5c52,
    wallSide: 0x5e443c,
    waterColor: 0xe66a45,
    waterFoam: 0xffe094,
    accentColor: 0xffcf54,
    torchColor: 0xffb347,
    torchIntensity: 2.9,
    isDaylight: false,
  },
};

const materialCache = new Map<string, THREE.Material>();

export interface ToyMatOpts {
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  flatShading?: boolean;
}

/** Cached glossy painted-clay / vinyl figurine material (Echoes of Wisdom feel). */
export function getToyMaterial(color: number, opts: ToyMatOpts = {}): THREE.MeshPhysicalMaterial {
  const key = [
    color,
    opts.roughness ?? 0.42,
    opts.metalness ?? 0.05,
    opts.clearcoat ?? 0.35,
    opts.clearcoatRoughness ?? 0.28,
    opts.emissive ?? 0,
    opts.emissiveIntensity ?? 0,
    opts.transparent ? 1 : 0,
    opts.opacity ?? 1,
    opts.flatShading ? 1 : 0,
  ].join('|');

  let mat = materialCache.get(key) as THREE.MeshPhysicalMaterial | undefined;
  if (!mat) {
    mat = new THREE.MeshPhysicalMaterial({
      color,
      roughness: opts.roughness ?? 0.42,
      metalness: opts.metalness ?? 0.05,
      clearcoat: opts.clearcoat ?? 0.35,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.28,
      emissive: opts.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
      flatShading: opts.flatShading ?? false,
    });
    materialCache.set(key, mat);
  }
  return mat;
}

/** Standard matte-gloss toy terrain material (slightly softer clearcoat for ground/stone). */
export function getTerrainMaterial(color: number, roughness = 0.54, metalness = 0.04): THREE.MeshStandardMaterial {
  const key = `std|${color}|${roughness}|${metalness}`;
  let mat = materialCache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
    });
    materialCache.set(key, mat);
  }
  return mat;
}

/** Create a subtle procedural painted-clay cobble/grass bump texture (cached). */
let sharedGroundBump: THREE.CanvasTexture | null = null;
export function getGroundBumpTexture(): THREE.CanvasTexture {
  if (sharedGroundBump) return sharedGroundBump;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 420; i++) {
    const x = (i * 37) % 64;
    const y = (i * 53) % 64;
    const r = 1 + (i % 3);
    const v = 112 + ((i * 19) % 36);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  sharedGroundBump = new THREE.CanvasTexture(c);
  sharedGroundBump.wrapS = THREE.RepeatWrapping;
  sharedGroundBump.wrapT = THREE.RepeatWrapping;
  sharedGroundBump.repeat.set(2, 2);
  return sharedGroundBump;
}
