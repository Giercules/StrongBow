import * as THREE from 'three';
import { Tile } from '../core/constants';
import type { LevelData, ThemeId } from '../core/types';
import { DIORAMA_THEMES, getGroundBumpTexture, getTerrainMaterial, getToyMaterial } from './palettes';
import { buildMapScenery } from './SceneryBuilder';

export interface BuiltWorld {
  group: THREE.Group;
  waterMeshes: THREE.Mesh[];
  lavaMeshes: THREE.Mesh[];
  flameMeshes: THREE.Mesh[];
  torchPositions: THREE.Vector3[];
  /** Per-frame tick for decorative scenery animation (smoke, sparks, motes). */
  updateScenery?: (t: number) => void;
  dispose: () => void;
}

function hash2(x: number, y: number): number {
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

interface InstanceBucket {
  matrices: THREE.Matrix4[];
  colors: THREE.Color[];
}

function pushInst(
  map: Map<string, InstanceBucket>,
  key: string,
  pos: THREE.Vector3,
  scale: THREE.Vector3,
  rotY = 0,
  colorHex?: number,
  rotX = 0,
  rotZ = 0
): void {
  let b = map.get(key);
  if (!b) {
    b = { matrices: [], colors: [] };
    map.set(key, b);
  }
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ));
  const m = new THREE.Matrix4().compose(pos, q, scale);
  b.matrices.push(m);
  b.colors.push(new THREE.Color(colorHex ?? 0xffffff));
}

function commitInstances(
  parent: THREE.Group,
  bucket: InstanceBucket | undefined,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  castShadow: boolean,
  receiveShadow: boolean,
  disposables: { dispose: () => void }[]
): THREE.InstancedMesh | null {
  if (!bucket || bucket.matrices.length === 0) return null;
  const inst = new THREE.InstancedMesh(geo, mat, bucket.matrices.length);
  inst.castShadow = castShadow;
  inst.receiveShadow = receiveShadow;
  for (let i = 0; i < bucket.matrices.length; i++) {
    inst.setMatrixAt(i, bucket.matrices[i]);
    inst.setColorAt(i, bucket.colors[i]);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  parent.add(inst);
  disposables.push(inst);
  return inst;
}

export function buildDioramaWorld(level: LevelData): BuiltWorld {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const waterMeshes: THREE.Mesh[] = [];
  const lavaMeshes: THREE.Mesh[] = [];
  const flameMeshes: THREE.Mesh[] = [];
  const torchPositions: THREE.Vector3[] = [];

  const theme: ThemeId = level.theme ?? (level.town || level.overworld ? 'town' : 'crypt');
  const pal = DIORAMA_THEMES[theme] ?? DIORAMA_THEMES.crypt;
  const W = level.width;
  const H = level.height;
  const tiles = level.tiles;

  const isWalkable = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const t = tiles[y][x];
    return t !== Tile.VOID && t !== Tile.WALL;
  };

  const nearWalkable = (x: number, y: number): boolean => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (isWalkable(x + dx, y + dy)) return true;
      }
    }
    return false;
  };

  const buckets = new Map<string, InstanceBucket>();

  // Track water/lava/poison tiles for animated surfaces + shoreline foam
  const waterCoords: { x: number; y: number }[] = [];
  const lavaCoords: { x: number; y: number; isPoison: boolean }[] = [];

  // Decor occupancy map to avoid scattering grass/flowers under props
  const decorAt = new Set<string>();
  const houseTiles = new Set<string>();
  for (const d of level.decor ?? []) {
    const dk = `${Math.round(d.x)},${Math.round(d.y)}`;
    decorAt.add(dk);
    if (d.key.startsWith('house-')) houseTiles.add(dk);
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = tiles[y][x];
      if (t === Tile.VOID) continue;
      const h = hash2(x, y);
      const cx = x + 0.5;
      const cz = y + 0.5;

      if (t === Tile.WALL) {
        if (houseTiles.has(`${x},${y}`)) continue;
        if (!nearWalkable(x, y)) continue;
        // Chunky beveled wall block + glossy cap
        const wallH = level.town || level.overworld ? 1.15 + h * 0.22 : 1.35 + h * 0.16;
        pushInst(buckets, 'wallBody', new THREE.Vector3(cx, wallH * 0.5 - 0.1, cz), new THREE.Vector3(0.99, wallH, 0.99), 0, pal.wallSide);
        pushInst(buckets, 'wallCap', new THREE.Vector3(cx, wallH - 0.04, cz), new THREE.Vector3(0.92, 0.14, 0.92), 0, pal.wallTop);

        // Auto wall torch on south-facing dungeon walls
        if (!pal.isDaylight && !level.interior && isWalkable(x, y + 1) && (x + y * 3) % 7 === 0) {
          const tx = cx;
          const tz = y + 1.04;
          pushInst(buckets, 'woodCyl', new THREE.Vector3(tx, 0.82, tz), new THREE.Vector3(0.06, 0.28, 0.06), 0, 0x6b4428, 0.35);
          pushInst(buckets, 'flame', new THREE.Vector3(tx, 1.02, tz + 0.07), new THREE.Vector3(0.11, 0.15, 0.11), 0, pal.torchColor);
          torchPositions.push(new THREE.Vector3(tx, 1.25, tz + 0.15));
        }
        continue;
      }

      if (t === Tile.WATER) {
        waterCoords.push({ x, y });
        // Sandy/pebble basin floor under translucent water
        pushInst(buckets, 'floorTile', new THREE.Vector3(cx, -0.32, cz), new THREE.Vector3(1.01, 0.16, 1.01), 0, 0x3b8ea5);
        // Shoreline foam along edges bordering non-water
        const dirs: [number, number, number, number, number][] = [
          [0, -1, 0, -0.44, 0],
          [0, 1, 0, 0.44, 0],
          [-1, 0, -0.44, 0, Math.PI / 2],
          [1, 0, 0.44, 0, Math.PI / 2],
        ];
        for (const [dx, dy, ox, oz, rot] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < W && ny < H && tiles[ny][nx] !== Tile.WATER) {
            pushInst(buckets, 'foam', new THREE.Vector3(cx + ox, -0.07, cz + oz), new THREE.Vector3(0.96, 0.04, 0.14), rot, pal.waterFoam);
          }
        }
        continue;
      }

      if (t === Tile.LAVA || t === Tile.POISON) {
        lavaCoords.push({ x, y, isPoison: t === Tile.POISON });
        pushInst(buckets, 'floorTile', new THREE.Vector3(cx, -0.28, cz), new THREE.Vector3(1.01, 0.16, 1.01), 0, t === Tile.LAVA ? 0x7c1d12 : 0x1e4d2b);
        continue;
      }

      // Walkable ground tile color & subtle tabletop height relief
      let col = (x + y) % 2 === 0 ? pal.floorA : pal.floorB;
      let yOff = (h - 0.5) * 0.025;

      if (t === Tile.GRASS) {
        col = h > 0.5 ? pal.grassA : pal.grassB;
        yOff += 0.01;
        // Scatter miniature Echoes-of-Wisdom grass tufts & wildflowers
        if (!decorAt.has(`${x},${y}`)) {
          if (h > 0.84) {
            pushInst(buckets, 'tuft', new THREE.Vector3(cx + (h - 0.9) * 1.6, 0.12, cz + (hash2(y, x) - 0.5) * 0.5), new THREE.Vector3(0.11, 0.22, 0.11), h * 6, 0x3da842);
          }
          if (h < 0.075 && pal.isDaylight) {
            const flowerColors = [0xffe066, 0xff8fab, 0xffffff, 0x7dd3fc];
            const fcol = flowerColors[Math.floor(hash2(x + 7, y + 3) * flowerColors.length)];
            pushInst(buckets, 'flower', new THREE.Vector3(cx + (h - 0.04) * 5, 0.13, cz + (hash2(y + 5, x) - 0.5) * 0.5), new THREE.Vector3(0.09, 0.09, 0.09), 0, fcol);
          }
        }
      } else if (t === Tile.SAND) {
        col = h > 0.5 ? 0xf2d49b : 0xe8c584;
      } else if (t === Tile.MUD) {
        col = h > 0.5 ? 0x8f6b4e : 0x7d5c41;
      } else if (t === Tile.ROCK) {
        col = h > 0.5 ? 0x8e99a8 : 0x7b8696;
      } else if (t === Tile.ICE) {
        col = h > 0.5 ? 0xb5ecff : 0x99e0ff;
      } else if (t === Tile.EXIT) {
        col = 0xffd24a;
        pushInst(buckets, 'crystal', new THREE.Vector3(cx, 0.22, cz), new THREE.Vector3(0.32, 0.14, 0.32), 0, 0xffe066);
      } else if (t === Tile.SPIKES) {
        col = pal.floorB;
        for (const sx of [-0.24, 0.24]) {
          for (const sz of [-0.24, 0.24]) {
            pushInst(buckets, 'spike', new THREE.Vector3(cx + sx, 0.16, cz + sz), new THREE.Vector3(0.08, 0.32, 0.08), 0, 0xcbd5e1);
          }
        }
      }

      pushInst(buckets, 'floorTile', new THREE.Vector3(cx, -0.08 + yOff, cz), new THREE.Vector3(0.99, 0.18, 0.99), 0, col);
    }
  }

  // ---- Decor props (all StrongBow decor keys mapped to handcrafted toy 3D models) ----
  const ROOF_COLORS: Record<string, number> = {
    red: 0xd94848,
    blue: 0x3b78d8,
    green: 0x2f9e5b,
    teak: 0xb56932,
    slate: 0x5c6b82,
    thatch: 0xd9ad4e,
  };

  for (const d of level.decor ?? []) {
    const cx = d.x + 0.5;
    const cz = d.y + 0.5;
    const k = d.key;
    const h = hash2(Math.round(d.x), Math.round(d.y));

    if (k === 'road' || k === 'desert-road' || k === 'market-mat' || k === 'temple-step') {
      const col =
        k === 'market-mat'
          ? 0xd946ef
          : k === 'desert-road'
            ? 0xdcb47a
            : (Math.round(d.x) + Math.round(d.y)) % 2 === 0
              ? 0xe2d4ba
              : 0xd6c6a8;
      pushInst(buckets, 'floorTile', new THREE.Vector3(cx, 0.02, cz), new THREE.Vector3(0.95, 0.06, 0.95), 0, col);
    } else if (k === 'bridge-plank') {
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.03, cz), new THREE.Vector3(0.98, 0.12, 0.96), 0, (Math.round(d.x) + Math.round(d.y)) % 2 === 0 ? 0xa86b3a : 0x9c6132);
    } else if (k.startsWith('house-roof-')) {
      const rc = ROOF_COLORS[k.slice('house-roof-'.length)] ?? 0xd94848;
      // Warm plaster lower block + chunky vibrant pitched toy roof slab + bevel ridge
      pushInst(buckets, 'wallBody', new THREE.Vector3(cx, 0.55, cz), new THREE.Vector3(0.98, 1.1, 0.98), 0, 0xf3e5ce);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 1.24, cz), new THREE.Vector3(1.04, 0.34, 1.04), 0, rc);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 1.48, cz), new THREE.Vector3(0.76, 0.2, 0.76), 0, rc);
    } else if (k === 'house-wall' || k === 'house-base' || k === 'house-beam' || k === 'house-post' || k === 'house-window') {
      // Cozy cream half-timber cottage wall with stone base, oak beams, and glowing amber windows
      pushInst(buckets, 'wallBody', new THREE.Vector3(cx, 0.58, cz), new THREE.Vector3(0.98, 1.16, 0.98), 0, 0xf5e8d0);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 0.1, cz), new THREE.Vector3(1.01, 0.22, 1.01), 0, 0x94a3b8);
      if (k === 'house-beam' || k === 'house-post') {
        pushInst(buckets, 'woodBox', new THREE.Vector3(cx, k === 'house-beam' ? 1.14 : 0.62, cz + 0.46), new THREE.Vector3(k === 'house-beam' ? 1.02 : 0.22, k === 'house-beam' ? 0.16 : 1.1, 0.12), 0, 0x6b4226);
      } else if (k === 'house-window') {
        pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.68, cz + 0.47), new THREE.Vector3(0.46, 0.46, 0.1), 0, 0x5c3a21);
        pushInst(buckets, 'flame', new THREE.Vector3(cx, 0.68, cz + 0.51), new THREE.Vector3(0.18, 0.18, 0.05), 0, 0xffd670);
      }
    } else if (k.startsWith('shop-sign-')) {
      // Hanging wooden shop signboard under the eave
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 1.02, cz + 0.58), new THREE.Vector3(0.48, 0.34, 0.1), 0, 0x7c4a24);
      pushInst(buckets, 'flame', new THREE.Vector3(cx, 1.02, cz + 0.63), new THREE.Vector3(0.1, 0.1, 0.04), 0, 0xffdf73);
    } else if (k === 'market-stall') {
      // Echoes-of-Wisdom striped-awning market stall with wooden counter & colorful produce
      const stripeA = h > 0.5 ? 0xe5484d : 0x3b82f6;
      const stripeB = 0xfff8e7;
      // 4 oak corner posts
      for (const ox of [-0.38, 0.38]) {
        for (const oz of [-0.32, 0.32]) {
          pushInst(buckets, 'woodCyl', new THREE.Vector3(cx + ox, 0.58, cz + oz), new THREE.Vector3(0.055, 1.16, 0.055), 0, 0x7a4b26);
        }
      }
      // Wooden merchant counter + colorful fruit/pottery display
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.28, cz + 0.06), new THREE.Vector3(0.86, 0.48, 0.56), 0, 0xa86836);
      pushInst(buckets, 'flower', new THREE.Vector3(cx - 0.2, 0.58, cz + 0.08), new THREE.Vector3(0.12, 0.1, 0.12), 0, 0xf97316);
      pushInst(buckets, 'flower', new THREE.Vector3(cx, 0.58, cz + 0.08), new THREE.Vector3(0.12, 0.1, 0.12), 0, 0x4ade80);
      pushInst(buckets, 'flower', new THREE.Vector3(cx + 0.2, 0.58, cz + 0.08), new THREE.Vector3(0.12, 0.1, 0.12), 0, 0xfacc15);
      // Striped canopy awning (3 alternating colored bands)
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx - 0.3, 1.18, cz), new THREE.Vector3(0.32, 0.16, 0.88), 0, stripeA, 0.12);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 1.2, cz), new THREE.Vector3(0.3, 0.16, 0.88), 0, stripeB, 0.12);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx + 0.3, 1.18, cz), new THREE.Vector3(0.32, 0.16, 0.88), 0, stripeA, 0.12);
    } else if (k === 'cart') {
      // Wooden merchant cart with wheels & cargo crates
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.34, cz), new THREE.Vector3(0.84, 0.24, 0.56), 0.1, 0x9c5e2e);
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx - 0.28, 0.2, cz + 0.3), new THREE.Vector3(0.18, 0.08, 0.18), 0, 0x5c361a, Math.PI / 2);
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx + 0.28, 0.2, cz + 0.3), new THREE.Vector3(0.18, 0.08, 0.18), 0, 0x5c361a, Math.PI / 2);
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx - 0.14, 0.56, cz), new THREE.Vector3(0.34, 0.28, 0.34), 0.2, 0xd49b54);
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx + 0.2, 0.56, cz), new THREE.Vector3(0.16, 0.3, 0.16), 0, 0x8f562b);
    } else if (k === 'notice-board') {
      // Village wooden notice board with pitched cap & parchment flyers
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx - 0.32, 0.52, cz), new THREE.Vector3(0.06, 1.04, 0.06), 0, 0x6b4226);
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx + 0.32, 0.52, cz), new THREE.Vector3(0.06, 1.04, 0.06), 0, 0x6b4226);
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.72, cz), new THREE.Vector3(0.74, 0.52, 0.1), 0, 0x8c5630);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 1.04, cz), new THREE.Vector3(0.84, 0.12, 0.26), 0, 0x5c361a);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx - 0.16, 0.74, cz + 0.06), new THREE.Vector3(0.22, 0.26, 0.03), 0, 0xfef3c7);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx + 0.16, 0.7, cz + 0.06), new THREE.Vector3(0.2, 0.22, 0.03), 0, 0xfde68a);
    } else if (k === 'campfire') {
      // Cozy stone-ringed campfire with crossed logs & warm point light
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        pushInst(buckets, 'foliage', new THREE.Vector3(cx + Math.cos(a) * 0.3, 0.1, cz + Math.sin(a) * 0.3), new THREE.Vector3(0.11, 0.09, 0.11), 0, 0x94a3b8);
      }
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.14, cz), new THREE.Vector3(0.08, 0.54, 0.08), 0.4, 0x6b4226, Math.PI / 2);
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.16, cz), new THREE.Vector3(0.08, 0.54, 0.08), -0.8, 0x7c4d2c, Math.PI / 2);
      pushInst(buckets, 'flame', new THREE.Vector3(cx, 0.36, cz), new THREE.Vector3(0.2, 0.28, 0.2), 0, 0xff7b29);
      pushInst(buckets, 'flame', new THREE.Vector3(cx, 0.48, cz), new THREE.Vector3(0.11, 0.16, 0.11), 0, 0xffe066);
      torchPositions.push(new THREE.Vector3(cx, 0.75, cz));
    } else if (k === 'mushroom') {
      // Cute spotted red toy mushroom cluster
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.14, cz), new THREE.Vector3(0.08, 0.24, 0.08), 0, 0xfef3c7);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx, 0.28, cz), new THREE.Vector3(0.2, 0.14, 0.2), 0, 0xef4444);
      pushInst(buckets, 'flower', new THREE.Vector3(cx + 0.07, 0.36, cz + 0.06), new THREE.Vector3(0.04, 0.04, 0.04), 0, 0xffffff);
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx + 0.2, 0.09, cz + 0.14), new THREE.Vector3(0.05, 0.16, 0.05), 0, 0xfef3c7);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx + 0.2, 0.18, cz + 0.14), new THREE.Vector3(0.13, 0.09, 0.13), 0, 0xf97316);
    } else if (k === 'boulder') {
      // Chunky mossy boulder
      pushInst(buckets, 'foliage', new THREE.Vector3(cx, 0.28, cz), new THREE.Vector3(0.42, 0.3, 0.38), h * 6, 0x8b95a5);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx + 0.18, 0.2, cz + 0.14), new THREE.Vector3(0.24, 0.2, 0.24), h * 3, 0x737f91);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx - 0.06, 0.46, cz - 0.04), new THREE.Vector3(0.22, 0.09, 0.2), 0, 0x4ade80);
    } else if (k === 'wildflowers' || k === 'grass-tuft') {
      // Small charming ground blossoms / grass tufts (never giant trees!)
      pushInst(buckets, 'tuft', new THREE.Vector3(cx, 0.13, cz), new THREE.Vector3(0.14, 0.24, 0.14), h * 6, 0x3da842);
      if (k === 'wildflowers') {
        const fc = [0xffd24a, 0xff7aa2, 0x7dd3fc, 0xffffff][Math.floor(h * 4)];
        pushInst(buckets, 'flower', new THREE.Vector3(cx - 0.14, 0.16, cz + 0.1), new THREE.Vector3(0.09, 0.09, 0.09), 0, fc);
        pushInst(buckets, 'flower', new THREE.Vector3(cx + 0.14, 0.16, cz - 0.1), new THREE.Vector3(0.08, 0.08, 0.08), 0, 0xffe066);
      }
    } else if (k === 'lilypad' || k === 'duck' || k === 'reeds' || k === 'cattail' || k === 'papyrus') {
      if (k === 'lilypad') {
        pushInst(buckets, 'waterDisc', new THREE.Vector3(cx, -0.06, cz), new THREE.Vector3(0.32, 0.04, 0.32), h * 6, 0x38b84e);
        if (h > 0.35) pushInst(buckets, 'flower', new THREE.Vector3(cx + 0.06, -0.01, cz), new THREE.Vector3(0.09, 0.08, 0.09), 0, 0xff8fab);
      } else if (k === 'duck') {
        pushInst(buckets, 'foliage', new THREE.Vector3(cx, 0.04, cz), new THREE.Vector3(0.2, 0.14, 0.24), h * 6, 0xfacc15);
        pushInst(buckets, 'foliage', new THREE.Vector3(cx + 0.12, 0.18, cz), new THREE.Vector3(0.11, 0.11, 0.11), 0, 0xfde047);
        pushInst(buckets, 'flower', new THREE.Vector3(cx + 0.22, 0.17, cz), new THREE.Vector3(0.05, 0.04, 0.05), 0, 0xf97316);
      } else {
        pushInst(buckets, 'tuft', new THREE.Vector3(cx - 0.12, 0.28, cz), new THREE.Vector3(0.08, 0.56, 0.08), 0, 0x3f8f3c);
        pushInst(buckets, 'tuft', new THREE.Vector3(cx + 0.12, 0.32, cz + 0.08), new THREE.Vector3(0.08, 0.64, 0.08), 0.5, 0x4ca647);
      }
    } else if (k === 'chain') {
      // Low timber bridge railing post
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.26, cz), new THREE.Vector3(0.1, 0.52, 0.1), 0, 0x7c4d2c);
      pushInst(buckets, 'flower', new THREE.Vector3(cx, 0.54, cz), new THREE.Vector3(0.08, 0.08, 0.08), 0, 0xfbbf24);
    } else if (k.startsWith('aerial-')) {
      // Overworld miniature village rooftops, keep halls & stone walls
      if (k.includes('wall') || k.includes('gate')) {
        const col = k.includes('sand') ? 0xdcb47a : 0x94a3b8;
        pushInst(buckets, 'wallBody', new THREE.Vector3(cx, 0.42, cz), new THREE.Vector3(0.92, 0.84, 0.92), 0, col);
        pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 0.88, cz), new THREE.Vector3(0.96, 0.14, 0.96), 0, k.includes('gate') ? 0xd97706 : 0xcbd5e1);
      } else {
        const rc = k.includes('red') ? 0xd94848 : k.includes('blue') ? 0x3b78d8 : k.includes('green') ? 0x2f9e5b : k.includes('adobe') || k.includes('temple') ? 0xe5b887 : 0xb56932;
        const tall = k.includes('hall') || k.includes('temple') ? 1.35 : 0.92;
        pushInst(buckets, 'wallBody', new THREE.Vector3(cx, tall * 0.4, cz), new THREE.Vector3(0.84, tall * 0.8, 0.84), 0, 0xf5e8d0);
        pushInst(buckets, 'wallCap', new THREE.Vector3(cx, tall * 0.88, cz), new THREE.Vector3(0.96, 0.34, 0.96), 0, rc);
      }
    } else if (k === 'palm' || k === 'palm-small' || k === 'desert-tree') {
      const s = k === 'palm-small' ? 0.72 : 1.05;
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.75 * s, cz), new THREE.Vector3(0.14 * s, 1.5 * s, 0.14 * s), h * 6, 0x9c6639, 0.12);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + h;
        pushInst(buckets, 'foliage', new THREE.Vector3(cx + Math.cos(a) * 0.42 * s, 1.48 * s, cz + Math.sin(a) * 0.42 * s), new THREE.Vector3(0.42 * s, 0.16 * s, 0.22 * s), -a, 0x3eb853);
      }
    } else if (k === 'pine') {
      // Tiered conical toy pine tree
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.35, cz), new THREE.Vector3(0.14, 0.7, 0.14), 0, 0x7c4a26);
      pushInst(buckets, 'tuft', new THREE.Vector3(cx, 0.92, cz), new THREE.Vector3(0.58, 0.72, 0.58), 0, 0x227a44);
      pushInst(buckets, 'tuft', new THREE.Vector3(cx, 1.38, cz), new THREE.Vector3(0.42, 0.6, 0.42), 0, 0x2f9e5b);
    } else if (k === 'dead-tree' || k === 'bog-stump') {
      const tall = k === 'dead-tree' ? 1.15 : 0.42;
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, tall * 0.5, cz), new THREE.Vector3(0.22, tall, 0.22), h * 6, 0x6b4f3a);
      if (k === 'dead-tree') {
        pushInst(buckets, 'woodCyl', new THREE.Vector3(cx + 0.22, 0.95, cz), new THREE.Vector3(0.08, 0.55, 0.08), 0, 0x6b4f3a, 0, -0.7);
      }
    } else if (k === 'town-bush' || k === 'hedge' || k === 'desert-shrub' || k === 'vines') {
      const col = k === 'desert-shrub' ? 0x86a846 : h > 0.5 ? 0x3bc452 : 0x2fb04a;
      pushInst(buckets, 'foliage', new THREE.Vector3(cx, 0.28, cz), new THREE.Vector3(0.44, 0.34, 0.44), h * 6, col);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx + 0.18, 0.24, cz + 0.12), new THREE.Vector3(0.28, 0.24, 0.28), 0, 0x52d666);
      if (k === 'town-bush' && h > 0.35) {
        pushInst(buckets, 'flower', new THREE.Vector3(cx + 0.15, 0.46, cz + 0.15), new THREE.Vector3(0.09, 0.09, 0.09), 0, 0xff7aa2);
        pushInst(buckets, 'flower', new THREE.Vector3(cx - 0.12, 0.42, cz - 0.1), new THREE.Vector3(0.08, 0.08, 0.08), 0, 0xffe066);
      }
    } else if (k === 'flower-bed' || k === 'crop-row') {
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.09, cz), new THREE.Vector3(0.88, 0.16, 0.88), 0, 0x7c5335);
      const fc1 = k === 'crop-row' ? 0x65c94d : [0xffd24a, 0xff7aa2, 0x7dd3fc][Math.floor(h * 3)];
      const fc2 = k === 'crop-row' ? 0x4ade80 : [0xff8fab, 0xffe066, 0xc084fc][Math.floor(h * 3)];
      for (const ox of [-0.22, 0.22]) {
        for (const oz of [-0.22, 0.22]) {
          pushInst(buckets, 'flower', new THREE.Vector3(cx + ox, 0.24, cz + oz), new THREE.Vector3(0.14, 0.14, 0.14), 0, (ox * oz > 0) ? fc1 : fc2);
        }
      }
    } else if (k === 'adobe-roof' || k === 'adobe-dome' || k === 'bedouin-tent') {
      const col = k === 'bedouin-tent' ? 0xe05d4f : 0xe5b887;
      pushInst(buckets, 'wallBody', new THREE.Vector3(cx, 0.55, cz), new THREE.Vector3(0.95, 1.1, 0.95), 0, 0xf2dfc4);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx, 1.12, cz), new THREE.Vector3(0.56, 0.42, 0.56), 0, col);
    } else if (k === 'house-door' || k === 'adobe-door' || k === 'town-gate' || k === 'cave-entrance') {
      const col = k === 'cave-entrance' ? 0x334155 : 0x7c4720;
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.48, cz + 0.32), new THREE.Vector3(0.72, 0.94, 0.26), 0, col);
      pushInst(buckets, 'flame', new THREE.Vector3(cx, 1.02, cz + 0.44), new THREE.Vector3(0.13, 0.13, 0.13), 0, 0xffe066);
    } else if (k === 'chimney') {
      pushInst(buckets, 'wallBody', new THREE.Vector3(cx, 1.65, cz), new THREE.Vector3(0.36, 0.65, 0.36), 0, 0xa8553a);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 2.0, cz), new THREE.Vector3(0.44, 0.1, 0.44), 0, 0x7c3a25);
    } else if (k === 'pillar' || k === 'ruin-pillar' || k === 'obelisk' || k === 'standing-stone' || k === 'sun-spire') {
      const tall = k === 'sun-spire' || k === 'obelisk' ? 1.85 : 1.45;
      const col = k === 'sun-spire' ? 0xf5c869 : 0x9aa6b5;
      // Molded base plinth + fluted column + carved capital
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 0.1, cz), new THREE.Vector3(0.68, 0.2, 0.68), 0, 0x64748b);
      pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, tall * 0.5 + 0.08, cz), new THREE.Vector3(0.28, tall, 0.28), 0, col);
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx, tall + 0.12, cz), new THREE.Vector3(0.68, 0.18, 0.68), 0, 0xcbd5e1);
    } else if (k === 'fountain' || k === 'cistern' || k === 'water-trough') {
      // Multi-tiered central stone fountain with shimmering water & droplets
      pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, 0.22, cz), new THREE.Vector3(0.86, 0.44, 0.86), 0, 0xcbd5e1);
      pushInst(buckets, 'waterDisc', new THREE.Vector3(cx, 0.46, cz), new THREE.Vector3(0.72, 0.08, 0.72), 0, 0x38bdf8);
      if (k === 'fountain') {
        pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, 0.76, cz), new THREE.Vector3(0.2, 0.68, 0.2), 0, 0xe2e8f0);
        pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, 0.96, cz), new THREE.Vector3(0.42, 0.14, 0.42), 0, 0xcbd5e1);
        pushInst(buckets, 'waterDisc', new THREE.Vector3(cx, 1.05, cz), new THREE.Vector3(0.32, 0.06, 0.32), 0, 0x7dd3fc);
        pushInst(buckets, 'crystal', new THREE.Vector3(cx, 1.24, cz), new THREE.Vector3(0.14, 0.26, 0.14), 0, 0xbae6fd);
      }
    } else if (k === 'brazier' || k === 'fire' || k === 'fire-bowl' || k === 'candle' || k === 'lamp-post' || k === 'hanging-lantern' || k === 'clay-oven') {
      if (k === 'lamp-post') {
        // Wrought-iron streetlamp with warm glowing lantern housing
        pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, 0.65, cz), new THREE.Vector3(0.07, 1.3, 0.07), 0, 0x334155);
        pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 0.1, cz), new THREE.Vector3(0.28, 0.2, 0.28), 0, 0x475569);
        pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 1.46, cz), new THREE.Vector3(0.28, 0.08, 0.28), 0, 0x334155);
        pushInst(buckets, 'flame', new THREE.Vector3(cx, 1.32, cz), new THREE.Vector3(0.18, 0.22, 0.18), 0, 0xffe066);
        torchPositions.push(new THREE.Vector3(cx, 1.6, cz));
      } else {
        // Ornate carved stone/iron brazier with layered flickering flames
        const postH = k === 'candle' ? 0.34 : 0.48;
        pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, postH * 0.5, cz), new THREE.Vector3(0.24, postH, 0.24), 0, 0x475569);
        pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, postH + 0.06, cz), new THREE.Vector3(0.36, 0.16, 0.36), 0, 0x334155);
        pushInst(buckets, 'flame', new THREE.Vector3(cx, postH + 0.24, cz), new THREE.Vector3(0.22, 0.26, 0.22), 0, pal.torchColor);
        pushInst(buckets, 'flame', new THREE.Vector3(cx, postH + 0.38, cz), new THREE.Vector3(0.12, 0.16, 0.12), 0, 0xfff3b0);
        torchPositions.push(new THREE.Vector3(cx, postH + 0.65, cz));
      }
    } else if (k === 'fence-h' || k === 'fence-v' || k === 'palm-fence-h' || k === 'palm-fence-v' || k === 'rampart') {
      const vert = k.endsWith('-v');
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.34, cz), new THREE.Vector3(vert ? 0.16 : 0.96, 0.48, vert ? 0.96 : 0.16), 0, 0x9c6536);
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.38, cz), new THREE.Vector3(0.1, 0.58, 0.1), 0, 0x7a4b26);
    } else if (k === 'barrel' || k === 'pottery' || k === 'basket' || k === 'spice-sacks' || k === 'tavern-stool') {
      const col = k === 'pottery' ? 0xd97757 : k === 'spice-sacks' ? 0xeab308 : 0x8f562b;
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.28, cz), new THREE.Vector3(0.26, 0.48, 0.26), 0, col);
      pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, 0.38, cz), new THREE.Vector3(0.28, 0.06, 0.28), 0, 0x475569);
    } else if (k === 'crate' || k === 'hay-bale' || k === 'wood-pile' || k === 'anvil' || k === 'altar') {
      const col = k === 'hay-bale' ? 0xfacc15 : k === 'anvil' ? 0x475569 : k === 'altar' ? 0xcbd5e1 : 0xa16236;
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.28, cz), new THREE.Vector3(0.56, 0.5, 0.56), h * 0.35, col);
    } else if (k === 'crystal' || k === 'sky-crystal' || k === 'icicle' || k === 'storm-orb' || k === 'void-rift') {
      const col = k === 'void-rift' ? 0xa855f7 : k === 'sky-crystal' || k === 'icicle' ? 0x67e8f9 : 0x38bdf8;
      // Multi-shard glowing crystal cluster
      pushInst(buckets, 'crystal', new THREE.Vector3(cx, 0.52, cz), new THREE.Vector3(0.24, 0.78, 0.24), h * 6, col);
      pushInst(buckets, 'crystal', new THREE.Vector3(cx + 0.18, 0.34, cz + 0.1), new THREE.Vector3(0.14, 0.46, 0.14), h * 3, col, 0.25);
      pushInst(buckets, 'crystal', new THREE.Vector3(cx - 0.16, 0.3, cz - 0.1), new THREE.Vector3(0.12, 0.38, 0.12), h * 5, col, -0.22);
    } else if (k === 'cactus-tall' || k === 'cactus-barrel') {
      const tall = k === 'cactus-tall' ? 0.95 : 0.45;
      pushInst(buckets, 'foliage', new THREE.Vector3(cx, tall * 0.5, cz), new THREE.Vector3(0.22, tall * 0.58, 0.22), 0, 0x38a159);
    } else if (k === 'toxic-mushroom') {
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.18, cz), new THREE.Vector3(0.1, 0.3, 0.1), 0, 0xd9f99d);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx, 0.38, cz), new THREE.Vector3(0.28, 0.18, 0.28), 0, 0xa855f7);
    } else if (k === 'statue' || k === 'idol' || k === 'sun-idol' || k === 'sphinx' || k === 'training-dummy' || k === 'weapon-rack' || k === 'signpost') {
      const col = k === 'sun-idol' || k === 'sphinx' ? 0xeab308 : k === 'training-dummy' || k === 'signpost' || k === 'weapon-rack' ? 0x9c6536 : 0xcbd5e1;
      pushInst(buckets, 'wallCap', new THREE.Vector3(cx, 0.12, cz), new THREE.Vector3(0.56, 0.22, 0.56), 0, 0x64748b);
      pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, 0.56, cz), new THREE.Vector3(0.22, 0.72, 0.22), 0, col);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx, 1.04, cz), new THREE.Vector3(0.22, 0.22, 0.22), 0, col);
      if (k === 'signpost') {
        pushInst(buckets, 'woodBox', new THREE.Vector3(cx + 0.12, 0.86, cz), new THREE.Vector3(0.56, 0.18, 0.08), 0.1, 0xd4a373);
      }
    } else if (k === 'gravestone' || k === 'rubble' || k === 'obsidian' || k === 'bones' || k === 'bone-pile' || k === 'sun-bones') {
      const col = k.includes('bone') ? 0xf1f5f9 : k === 'obsidian' ? 0x334155 : 0x94a3b8;
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 0.22, cz), new THREE.Vector3(0.42, 0.44, 0.2), h * 0.5, col);
    } else if (k === 'banner' || k === 'frost-banner' || k === 'sun-banner' || k === 'skull-pike' || k === 'storm-rod') {
      const col = k === 'frost-banner' ? 0x38bdf8 : k === 'sun-banner' ? 0xfbbf24 : 0xef4444;
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.72, cz), new THREE.Vector3(0.06, 1.44, 0.06), 0, 0x6b4428);
      pushInst(buckets, 'flower', new THREE.Vector3(cx, 1.48, cz), new THREE.Vector3(0.09, 0.09, 0.09), 0, 0xffd24a);
      pushInst(buckets, 'woodBox', new THREE.Vector3(cx, 1.0, cz + 0.08), new THREE.Vector3(0.42, 0.58, 0.06), 0, col);
    } else if (k === 'cog' || k === 'gauge' || k === 'pipe' || k === 'sundial') {
      pushInst(buckets, 'stoneCyl', new THREE.Vector3(cx, 0.3, cz), new THREE.Vector3(0.34, 0.16, 0.34), h * 6, 0xd97706);
    } else if (k === 'camel') {
      pushInst(buckets, 'foliage', new THREE.Vector3(cx, 0.5, cz), new THREE.Vector3(0.46, 0.34, 0.28), h * 6, 0xd9a066);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx + 0.35, 0.78, cz), new THREE.Vector3(0.18, 0.18, 0.18), 0, 0xd9a066);
    } else if (k === 'rune-circle' || k === 'sanctum-glyph' || k === 'lava-crack' || k === 'blood-stain') {
      const col = k === 'lava-crack' ? 0xff6a24 : k === 'blood-stain' ? 0x991b1b : 0x38bdf8;
      pushInst(buckets, 'waterDisc', new THREE.Vector3(cx, 0.025, cz), new THREE.Vector3(0.44, 0.02, 0.44), 0, col);
    } else if (!['armor', 'cdr', 'critChance', 'damage', 'luck', 'maxHealth', 'maxMana', 'regen', 'speed', 'spellChain', 'summonBonus', 'chest', 'wood-floor', 'forge-floor', 'forge-embers', 'guild-floor', 'guild-ring', 'apothecary-floor', 'lodge-floor', 'rug', 'sand-dune'].includes(k)) {
      // Chunky multi-puff Echoes-of-Wisdom oak tree for outdoor foliage/tree keys
      const gCol = h > 0.6 ? 0x38b84e : h > 0.3 ? 0x4cc959 : 0x2fa346;
      pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 0.45, cz), new THREE.Vector3(0.16, 0.9, 0.16), 0, 0x8c5630);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx, 1.05, cz), new THREE.Vector3(0.56, 0.48, 0.56), 0, gCol);
      pushInst(buckets, 'foliage', new THREE.Vector3(cx + 0.22, 0.92, cz + 0.14), new THREE.Vector3(0.36, 0.32, 0.36), 0, 0x62d96b);
    }
  }

  // Scatter charming Echoes-of-Wisdom chunky multi-puff trees along outdoor wall/grass borders in town & overworld
  if (level.town || level.overworld) {
    for (let y = 2; y < H - 2; y += 3) {
      for (let x = 2; x < W - 2; x += 3) {
        if (tiles[y][x] === Tile.WALL && nearWalkable(x, y) && !houseTiles.has(`${x},${y}`)) {
          const h = hash2(x * 7, y * 11);
          if (h > 0.58) {
            const cx = x + 0.5;
            const cz = y + 0.5;
            const s = 0.85 + h * 0.38;
            const greens = [0x38b84e, 0x4cc959, 0x2fa346, 0x62cf55];
            const gCol = greens[Math.floor(hash2(x + 3, y + 9) * greens.length)];
            pushInst(buckets, 'woodCyl', new THREE.Vector3(cx, 1.55, cz), new THREE.Vector3(0.18 * s, 0.85 * s, 0.18 * s), 0, 0x8a5430);
            pushInst(buckets, 'foliage', new THREE.Vector3(cx, 2.15 + 0.15 * s, cz), new THREE.Vector3(0.62 * s, 0.52 * s, 0.62 * s), 0, gCol);
            pushInst(buckets, 'foliage', new THREE.Vector3(cx + 0.24 * s, 1.98 + 0.12 * s, cz + 0.18 * s), new THREE.Vector3(0.42 * s, 0.36 * s, 0.42 * s), 0, 0x6be068);
          }
        }
      }
    }
  }

  // Commit all instanced geometries with glossy painted-clay materials
  const bump = getGroundBumpTexture();
  const floorGeo = new THREE.BoxGeometry(1, 1, 1);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.56, metalness: 0.03, bumpMap: bump, bumpScale: 0.015 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0.04, bumpMap: bump, bumpScale: 0.02 });
  const foliageMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.02, clearcoat: 0.35, clearcoatRoughness: 0.32 });
  const toyMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.06, clearcoat: 0.45, clearcoatRoughness: 0.25 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 });
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.14, metalness: 0.1, clearcoat: 0.9, emissive: 0x38bdf8, emissiveIntensity: 0.45,
  });

  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
  const sphereGeo = new THREE.SphereGeometry(1, 12, 10);
  const coneGeo = new THREE.ConeGeometry(1, 1, 8);
  const octaGeo = new THREE.OctahedronGeometry(1, 0);

  disposables.push(floorGeo, cylGeo, sphereGeo, coneGeo, octaGeo, floorMat, wallMat, foliageMat, toyMat, flameMat, foamMat, crystalMat);

  commitInstances(group, buckets.get('floorTile'), floorGeo, floorMat, false, true, disposables);
  commitInstances(group, buckets.get('wallBody'), floorGeo, wallMat, true, true, disposables);
  commitInstances(group, buckets.get('wallCap'), floorGeo, toyMat, true, true, disposables);
  commitInstances(group, buckets.get('woodBox'), floorGeo, toyMat, true, true, disposables);
  commitInstances(group, buckets.get('woodCyl'), cylGeo, toyMat, true, true, disposables);
  commitInstances(group, buckets.get('stoneCyl'), cylGeo, wallMat, true, true, disposables);
  commitInstances(group, buckets.get('foliage'), sphereGeo, foliageMat, true, true, disposables);
  commitInstances(group, buckets.get('tuft'), coneGeo, foliageMat, false, true, disposables);
  commitInstances(group, buckets.get('flower'), sphereGeo, toyMat, false, false, disposables);
  commitInstances(group, buckets.get('spike'), coneGeo, toyMat, true, false, disposables);
  commitInstances(group, buckets.get('crystal'), octaGeo, crystalMat, true, false, disposables);
  commitInstances(group, buckets.get('waterDisc'), cylGeo, toyMat, false, true, disposables);
  commitInstances(group, buckets.get('foam'), floorGeo, foamMat, false, false, disposables);

  const flameInst = commitInstances(group, buckets.get('flame'), sphereGeo, flameMat, false, false, disposables);
  if (flameInst) flameMeshes.push(flameInst);

  // Translucent glossy animated water surface
  if (waterCoords.length > 0) {
    const wGeo = new THREE.PlaneGeometry(1.02, 1.02);
    wGeo.rotateX(-Math.PI / 2);
    const wMat = new THREE.MeshPhysicalMaterial({
      color: pal.waterColor,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.78,
    });
    const wInst = new THREE.InstancedMesh(wGeo, wMat, waterCoords.length);
    const m = new THREE.Matrix4();
    for (let i = 0; i < waterCoords.length; i++) {
      m.makeTranslation(waterCoords[i].x + 0.5, -0.09, waterCoords[i].y + 0.5);
      wInst.setMatrixAt(i, m);
    }
    wInst.instanceMatrix.needsUpdate = true;
    wInst.receiveShadow = true;
    group.add(wInst);
    waterMeshes.push(wInst);
    disposables.push(wGeo, wMat, wInst);
  }

  // Glowing animated lava / poison surface
  if (lavaCoords.length > 0) {
    const lGeo = new THREE.PlaneGeometry(1.02, 1.02);
    lGeo.rotateX(-Math.PI / 2);
    const lMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      emissive: 0xff5a1f,
      emissiveIntensity: 0.85,
    });
    const lInst = new THREE.InstancedMesh(lGeo, lMat, lavaCoords.length);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < lavaCoords.length; i++) {
      m.makeTranslation(lavaCoords[i].x + 0.5, -0.08, lavaCoords[i].y + 0.5);
      lInst.setMatrixAt(i, m);
      c.setHex(lavaCoords[i].isPoison ? 0x7ef03a : 0xff6b24);
      lInst.setColorAt(i, c);
    }
    lInst.instanceMatrix.needsUpdate = true;
    if (lInst.instanceColor) lInst.instanceColor.needsUpdate = true;
    group.add(lInst);
    lavaMeshes.push(lInst);
    disposables.push(lGeo, lMat, lInst);
  }

  // Decorative Echoes-of-Wisdom background scenery (no collision / gameplay impact)
  const scenery = buildMapScenery(level);
  group.add(scenery.group);
  for (const tp of scenery.torchPositions) torchPositions.push(tp);

  // Suppress unused helper lint
  void getTerrainMaterial;
  void getToyMaterial;

  return {
    group,
    waterMeshes,
    lavaMeshes,
    flameMeshes,
    torchPositions,
    updateScenery: scenery.update,
    dispose: () => {
      for (const d of disposables) d.dispose();
      scenery.dispose();
    },
  };
}
