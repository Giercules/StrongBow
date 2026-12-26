import * as THREE from 'three';
import { Tile } from '../core/constants';
import type { LevelData, ThemeId } from '../core/types';
import { biomeAt } from '../data/overworld';

// ---------------------------------------------------------------------------
// Echoes-of-Wisdom toy-diorama map scenery.
//
// Purely decorative: nothing here touches collision, hitboxes, AI or navigation.
// Everything is baked into shared-geometry THREE.InstancedMesh batches (one draw
// call per geometry/material pair), plus a handful of tiny animated bits
// (smoke, sparks, drifting motes) that the engine ticks once per frame.
// ---------------------------------------------------------------------------

export interface BuiltScenery {
  group: THREE.Group;
  torchPositions: THREE.Vector3[];
  update: (t: number) => void;
  dispose: () => void;
  stats: { instances: number; batches: number; kit: string };
}

type KitId =
  | 'hearthwatch'
  | 'sunspire'
  | 'wilds'
  | 'interior'
  | 'crypt'
  | 'molten'
  | 'frost'
  | 'toxic'
  | 'clockwork'
  | 'colosseum'
  | 'bog'
  | 'storm'
  | 'shadow'
  | 'sanctum'
  | 'mine'
  | 'hollow'
  | 'plains'
  | 'forest'
  | 'mountain'
  | 'desert'
  | 'swamp';

type GeoKey = 'box' | 'cyl' | 'cone' | 'sphere' | 'ico' | 'octa' | 'torus' | 'plane' | 'disc';
type MatKey = 'toy' | 'clay' | 'stone' | 'glow' | 'glass' | 'water' | 'smoke' | 'flat';

interface Anim {
  obj: THREE.Object3D;
  kind: 'smoke' | 'spark' | 'bob' | 'spin' | 'flicker' | 'sway' | 'drift';
  base: THREE.Vector3;
  phase: number;
  speed: number;
  amp: number;
  baseScale: number;
}

function hash2(x: number, y: number): number {
  let n = (Math.round(x * 7) * 374761393 + Math.round(y * 7) * 668265263) ^ 0x5bf03635;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

class Batch {
  readonly group = new THREE.Group();
  private buckets = new Map<string, { geo: GeoKey; mat: MatKey; shadow: boolean; receive: boolean; m: THREE.Matrix4[]; c: THREE.Color[] }>();
  private geos = new Map<GeoKey, THREE.BufferGeometry>();
  private mats = new Map<MatKey, THREE.Material>();
  private owned: { dispose: () => void }[] = [];
  readonly anims: Anim[] = [];
  readonly torchPositions: THREE.Vector3[] = [];
  instances = 0;
  batches = 0;
  /** Added to every instance y while non-zero (lets ground props sit on raised rock). */
  yBias = 0;

  geo(k: GeoKey): THREE.BufferGeometry {
    let g = this.geos.get(k);
    if (g) return g;
    switch (k) {
      case 'box': g = new THREE.BoxGeometry(1, 1, 1); break;
      case 'cyl': g = new THREE.CylinderGeometry(1, 1, 1, 12); break;
      case 'cone': g = new THREE.ConeGeometry(1, 1, 8); break;
      case 'sphere': g = new THREE.SphereGeometry(1, 12, 9); break;
      case 'ico': g = new THREE.IcosahedronGeometry(1, 1); break;
      case 'octa': g = new THREE.OctahedronGeometry(1, 0); break;
      case 'torus': g = new THREE.TorusGeometry(1, 0.22, 8, 18); break;
      case 'plane': { g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); break; }
      case 'disc': { g = new THREE.CircleGeometry(1, 18); g.rotateX(-Math.PI / 2); break; }
    }
    this.geos.set(k, g);
    this.owned.push(g);
    return g;
  }

  mat(k: MatKey): THREE.Material {
    let m = this.mats.get(k);
    if (m) return m;
    switch (k) {
      case 'toy':
        m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.04, clearcoat: 0.45, clearcoatRoughness: 0.25 });
        break;
      case 'clay':
        m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.02, clearcoat: 0.3, clearcoatRoughness: 0.35 });
        break;
      case 'stone':
        m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.03 });
        break;
      case 'glow':
        m = new THREE.MeshBasicMaterial({ color: 0xffffff });
        break;
      case 'glass':
        m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.05, clearcoat: 1, transparent: true, opacity: 0.8, emissive: 0x223344, emissiveIntensity: 0.25 });
        break;
      case 'water':
        m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.14, metalness: 0.08, clearcoat: 0.9, transparent: true, opacity: 0.86 });
        break;
      case 'smoke':
        m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.55, depthWrite: false });
        break;
      case 'flat':
        m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
        break;
    }
    this.mats.set(k, m);
    this.owned.push(m);
    return m;
  }

  add(
    geo: GeoKey,
    mat: MatKey,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: number,
    rotY = 0,
    rotX = 0,
    rotZ = 0,
    shadow = true,
    receive = true
  ): void {
    const key = geo + '|' + mat + '|' + (shadow ? 1 : 0) + (receive ? 1 : 0);
    let b = this.buckets.get(key);
    if (!b) {
      b = { geo, mat, shadow, receive, m: [], c: [] };
      this.buckets.set(key, b);
    }
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ));
    b.m.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + this.yBias, z), q, new THREE.Vector3(sx, sy, sz)));
    b.c.push(new THREE.Color(color));
    this.instances++;
  }

  /** Standalone (non-instanced) mesh for animated one-offs like smoke puffs. */
  solo(geo: GeoKey, mat: MatKey, color: number, opacity?: number): THREE.Mesh {
    const material = this.mat(mat).clone();
    (material as THREE.MeshBasicMaterial).color.setHex(color);
    if (opacity !== undefined) {
      material.transparent = true;
      material.opacity = opacity;
    }
    this.owned.push(material);
    const mesh = new THREE.Mesh(this.geo(geo), material);
    this.group.add(mesh);
    return mesh;
  }

  commit(): void {
    for (const b of this.buckets.values()) {
      if (b.m.length === 0) continue;
      const inst = new THREE.InstancedMesh(this.geo(b.geo), this.mat(b.mat), b.m.length);
      inst.castShadow = b.shadow;
      inst.receiveShadow = b.receive;
      for (let i = 0; i < b.m.length; i++) {
        inst.setMatrixAt(i, b.m[i]);
        inst.setColorAt(i, b.c[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.frustumCulled = true;
      inst.computeBoundingSphere();
      this.group.add(inst);
      this.owned.push(inst);
      this.batches++;
    }
    this.buckets.clear();
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
    this.owned = [];
  }
}

// ---------------------------------------------------------------------------
// Prop library (each prop is a few instances; origin at ground level)
// ---------------------------------------------------------------------------

const P = {
  puffTree(b: Batch, x: number, z: number, s: number, col: number, h: number, trunk = 0x8a5430): void {
    b.add('cyl', 'toy', x, 0.55 * s, z, 0.17 * s, 1.1 * s, 0.17 * s, trunk, h * 6);
    b.add('sphere', 'clay', x, 1.55 * s, z, 0.78 * s, 0.66 * s, 0.78 * s, col);
    const a = h * Math.PI * 2;
    b.add('sphere', 'clay', x + Math.cos(a) * 0.42 * s, 1.32 * s, z + Math.sin(a) * 0.42 * s, 0.5 * s, 0.42 * s, 0.5 * s, lighten(col, 0.12));
    b.add('sphere', 'clay', x - Math.cos(a) * 0.36 * s, 1.42 * s, z - Math.sin(a) * 0.3 * s, 0.44 * s, 0.38 * s, 0.44 * s, darken(col, 0.08));
  },
  cypress(b: Batch, x: number, z: number, s: number, col = 0x2f8f4a): void {
    b.add('cyl', 'toy', x, 0.25 * s, z, 0.12 * s, 0.5 * s, 0.12 * s, 0x7a4a2a);
    b.add('cone', 'clay', x, 1.25 * s, z, 0.5 * s, 1.7 * s, 0.5 * s, col);
    b.add('cone', 'clay', x, 2.15 * s, z, 0.34 * s, 1.2 * s, 0.34 * s, lighten(col, 0.1));
  },
  pine(b: Batch, x: number, z: number, s: number, col = 0x2c7a45, snow = false): void {
    b.add('cyl', 'toy', x, 0.3 * s, z, 0.13 * s, 0.6 * s, 0.13 * s, 0x6e4528);
    b.add('cone', 'clay', x, 1.0 * s, z, 0.72 * s, 1.1 * s, 0.72 * s, col);
    b.add('cone', 'clay', x, 1.65 * s, z, 0.56 * s, 0.95 * s, 0.56 * s, lighten(col, 0.08));
    b.add('cone', 'clay', x, 2.2 * s, z, 0.38 * s, 0.8 * s, 0.38 * s, snow ? 0xf4fbff : lighten(col, 0.16));
  },
  deadTree(b: Batch, x: number, z: number, s: number, col = 0x5b4638, h = 0): void {
    b.add('cyl', 'toy', x, 0.8 * s, z, 0.14 * s, 1.6 * s, 0.18 * s, col);
    const a = h * Math.PI * 2;
    b.add('cyl', 'toy', x + Math.cos(a) * 0.3 * s, 1.35 * s, z + Math.sin(a) * 0.3 * s, 0.06 * s, 0.8 * s, 0.06 * s, col, 0, Math.sin(a) * 0.9, -Math.cos(a) * 0.9);
    b.add('cyl', 'toy', x - Math.cos(a) * 0.25 * s, 1.1 * s, z - Math.sin(a) * 0.25 * s, 0.05 * s, 0.6 * s, 0.05 * s, col, 0, -Math.sin(a) * 1.0, Math.cos(a) * 1.0);
  },
  palm(b: Batch, x: number, z: number, s: number, h: number): void {
    b.add('cyl', 'toy', x, 0.8 * s, z, 0.12 * s, 1.6 * s, 0.12 * s, 0x9c6639, 0, 0.1);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + h;
      b.add('sphere', 'clay', x + Math.cos(a) * 0.5 * s, 1.58 * s, z + Math.sin(a) * 0.5 * s, 0.55 * s, 0.1 * s, 0.2 * s, i % 2 ? 0x3eb853 : 0x4cc95e, -a, 0, -0.25);
    }
    b.add('sphere', 'toy', x + 0.1 * s, 1.5 * s, z + 0.08 * s, 0.1 * s, 0.1 * s, 0.1 * s, 0x8a5a2b, 0, 0, 0, false);
  },
  hill(b: Batch, x: number, z: number, r: number, hgt: number, col: number): void {
    b.add('sphere', 'clay', x, -0.25, z, r, hgt, r * 0.85, col, 0, 0, 0, false, true);
  },
  cottage(b: Batch, x: number, z: number, s: number, rot: number, roof: number, wall = 0xfff1d6): void {
    const c = Math.cos(rot), sn = Math.sin(rot);
    b.add('box', 'toy', x, 0.6 * s, z, 1.9 * s, 1.2 * s, 1.6 * s, wall, rot);
    // pitched roof: two slabs
    b.add('box', 'toy', x + sn * 0.5 * s, 1.55 * s, z + c * 0.5 * s, 2.2 * s, 0.14 * s, 1.25 * s, roof, rot, 0.72);
    b.add('box', 'toy', x - sn * 0.5 * s, 1.55 * s, z - c * 0.5 * s, 2.2 * s, 0.14 * s, 1.25 * s, darken(roof, 0.08), rot, -0.72);
    b.add('box', 'toy', x + sn * 0.82 * s, 0.42 * s, z + c * 0.82 * s, 0.42 * s, 0.8 * s, 0.08 * s, 0x8c5328, rot);
    for (const side of [-0.55, 0.55]) {
      b.add('box', 'glow', x + c * side * s + sn * 0.82 * s, 0.75 * s, z - sn * side * s + c * 0.82 * s, 0.32 * s, 0.32 * s, 0.06 * s, 0xffd76a, rot, 0, 0, false);
    }
    b.add('box', 'stone', x + c * 0.6 * s - sn * 0.3 * s, 1.95 * s, z - sn * 0.6 * s - c * 0.3 * s, 0.28 * s, 0.8 * s, 0.28 * s, 0x9aa5b1, rot);
  },
  adobe(b: Batch, x: number, z: number, s: number, rot: number): void {
    b.add('box', 'toy', x, 0.6 * s, z, 1.8 * s, 1.2 * s, 1.6 * s, 0xefd3a6, rot);
    b.add('box', 'toy', x, 1.26 * s, z, 1.95 * s, 0.14 * s, 1.75 * s, 0xd9a86e, rot);
    b.add('sphere', 'clay', x + 0.3 * s, 1.55 * s, z - 0.2 * s, 0.55 * s, 0.42 * s, 0.55 * s, 0xe2b27c);
    const c = Math.cos(rot), sn = Math.sin(rot);
    b.add('box', 'toy', x + sn * 0.82 * s, 0.42 * s, z + c * 0.82 * s, 0.4 * s, 0.8 * s, 0.08 * s, 0x7a4a2a, rot);
    b.add('box', 'glow', x - c * 0.5 * s + sn * 0.82 * s, 0.78 * s, z + sn * 0.5 * s + c * 0.82 * s, 0.26 * s, 0.3 * s, 0.06 * s, 0xffcf6a, rot, 0, 0, false);
  },
  windmill(b: Batch, x: number, z: number, s: number): void {
    b.add('cyl', 'toy', x, 1.5 * s, z, 0.75 * s, 3.0 * s, 0.75 * s, 0xf3e6cc);
    b.add('cone', 'toy', x, 3.35 * s, z, 1.0 * s, 0.9 * s, 1.0 * s, 0xb5533c);
    b.add('box', 'toy', x, 0.4 * s, z + 0.76 * s, 0.4 * s, 0.8 * s, 0.08 * s, 0x8c5328);
    b.add('cyl', 'toy', x, 2.55 * s, z + 0.85 * s, 0.1 * s, 0.3 * s, 0.1 * s, 0x6b4428, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      b.add('box', 'toy', x + Math.cos(a) * 0.95 * s, 2.55 * s + Math.sin(a) * 0.95 * s, z + 1.02 * s, 0.22 * s, 1.7 * s, 0.05 * s, 0xf8f1e0, 0, 0, -a);
    }
  },
  stall(b: Batch, x: number, z: number, rot: number, stripe: number): void {
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (const [ox, oz] of [[-0.6, -0.45], [0.6, -0.45], [-0.6, 0.45], [0.6, 0.45]]) {
      b.add('box', 'toy', x + c * ox + sn * oz, 0.6, z - sn * ox + c * oz, 0.08, 1.2, 0.08, 0x8a5a32, rot);
    }
    b.add('box', 'toy', x, 0.55, z, 1.3, 0.1, 0.8, 0xb07a45, rot);
    for (let i = 0; i < 6; i++) {
      const ox = -0.65 + i * 0.26;
      b.add('box', 'toy', x + c * ox + sn * 0.08, 1.28, z - sn * ox + c * 0.08, 0.26, 0.08, 1.25, i % 2 ? 0xfff6e6 : stripe, rot, -0.18);
    }
    b.add('box', 'toy', x + sn * 0.62, 1.12, z + c * 0.62, 1.5, 0.16, 0.06, stripe, rot);
    // goods on the counter
    const goods = [0xff6b6b, 0xffd24a, 0x7ed957, 0xff9f43];
    for (let i = 0; i < 4; i++) {
      const ox = -0.45 + i * 0.3;
      b.add('sphere', 'toy', x + c * ox, 0.7, z - sn * ox, 0.1, 0.1, 0.1, goods[i], 0, 0, 0, false);
    }
  },
  cart(b: Batch, x: number, z: number, rot: number): void {
    b.add('box', 'toy', x, 0.42, z, 1.2, 0.36, 0.7, 0xa56a3a, rot);
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (const [ox, oz] of [[-0.35, 0.4], [0.35, 0.4], [-0.35, -0.4], [0.35, -0.4]]) {
      b.add('cyl', 'toy', x + c * ox + sn * oz, 0.24, z - sn * ox + c * oz, 0.24, 0.08, 0.24, 0x6b4428, rot, 0, Math.PI / 2);
    }
    b.add('box', 'toy', x + c * 0.85, 0.3, z - sn * 0.85, 0.6, 0.06, 0.06, 0x8a5a32, rot);
    b.add('box', 'toy', x - c * 0.2, 0.72, z + sn * 0.2, 0.36, 0.3, 0.36, 0xc08a4a, rot + 0.3);
    b.add('sphere', 'clay', x + c * 0.25, 0.72, z - sn * 0.25, 0.22, 0.16, 0.22, 0xe8c15a);
  },
  barrel(b: Batch, x: number, z: number, s = 1, col = 0x9a6033): void {
    b.add('cyl', 'toy', x, 0.3 * s, z, 0.26 * s, 0.6 * s, 0.26 * s, col);
    b.add('cyl', 'toy', x, 0.3 * s, z, 0.275 * s, 0.08 * s, 0.275 * s, 0x4b4f59, 0, 0, 0, false);
  },
  crate(b: Batch, x: number, z: number, s = 1, rot = 0, col = 0xb5824a): void {
    b.add('box', 'toy', x, 0.26 * s, z, 0.52 * s, 0.52 * s, 0.52 * s, col, rot);
    b.add('box', 'toy', x, 0.26 * s, z, 0.55 * s, 0.08 * s, 0.55 * s, darken(col, 0.18), rot, 0, 0, false);
  },
  flowerBed(b: Batch, x: number, z: number, rot: number, h: number): void {
    b.add('box', 'toy', x, 0.1, z, 1.1, 0.2, 0.5, 0xc8744f, rot);
    b.add('box', 'clay', x, 0.2, z, 0.98, 0.06, 0.4, 0x5a3a24, rot, 0, 0, false);
    const cols = [0xff6f91, 0xffd84d, 0xffffff, 0xb28dff, 0xff9f43];
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (let i = 0; i < 5; i++) {
      const ox = -0.4 + i * 0.2;
      b.add('sphere', 'toy', x + c * ox, 0.3, z - sn * ox, 0.09, 0.09, 0.09, cols[Math.floor(hash2(h * 10 + i, i) * cols.length)], 0, 0, 0, false);
    }
  },
  well(b: Batch, x: number, z: number): void {
    b.add('cyl', 'stone', x, 0.3, z, 0.62, 0.6, 0.62, 0xb8c0cc);
    b.add('cyl', 'water', x, 0.56, z, 0.48, 0.06, 0.48, 0x35bdf0, 0, 0, 0, false);
    for (const ox of [-0.55, 0.55]) b.add('box', 'toy', x + ox, 0.95, z, 0.1, 1.3, 0.1, 0x8a5a32);
    b.add('box', 'toy', x, 1.75, z + 0.3, 1.6, 0.1, 0.8, 0xc9563f, 0, 0.6);
    b.add('box', 'toy', x, 1.75, z - 0.3, 1.6, 0.1, 0.8, 0xa8432f, 0, -0.6);
    b.add('cyl', 'toy', x, 1.45, z, 0.07, 1.0, 0.07, 0x6b4428, 0, 0, Math.PI / 2);
  },
  fountain(b: Batch, x: number, z: number, s = 1): void {
    b.add('cyl', 'stone', x, 0.22 * s, z, 1.1 * s, 0.44 * s, 1.1 * s, 0xc9d1dc);
    b.add('cyl', 'water', x, 0.42 * s, z, 0.95 * s, 0.06 * s, 0.95 * s, 0x3cc4f5, 0, 0, 0, false);
    b.add('cyl', 'stone', x, 0.75 * s, z, 0.18 * s, 0.7 * s, 0.18 * s, 0xdde3ea);
    b.add('cyl', 'stone', x, 1.1 * s, z, 0.5 * s, 0.12 * s, 0.5 * s, 0xd2d9e2);
    b.add('sphere', 'water', x, 1.3 * s, z, 0.16 * s, 0.22 * s, 0.16 * s, 0x9fe6ff, 0, 0, 0, false);
  },
  lamp(b: Batch, x: number, z: number, s = 1, glow = 0xffc766): void {
    b.add('cyl', 'toy', x, 0.06 * s, z, 0.16 * s, 0.12 * s, 0.16 * s, 0x3b4250);
    b.add('cyl', 'toy', x, 0.75 * s, z, 0.05 * s, 1.4 * s, 0.05 * s, 0x3b4250);
    b.add('box', 'glow', x, 1.55 * s, z, 0.24 * s, 0.3 * s, 0.24 * s, glow, 0, 0, 0, false);
    b.add('cone', 'toy', x, 1.76 * s, z, 0.2 * s, 0.16 * s, 0.2 * s, 0x2f3542);
    b.torchPositions.push(new THREE.Vector3(x, 1.6 * s, z));
  },
  picket(b: Batch, x: number, z: number, rot: number, len: number, col = 0xf7f1e3): void {
    const c = Math.cos(rot), sn = Math.sin(rot);
    b.add('box', 'toy', x, 0.42, z, len, 0.06, 0.05, col, rot, 0, 0, false);
    b.add('box', 'toy', x, 0.2, z, len, 0.06, 0.05, col, rot, 0, 0, false);
    const n = Math.max(2, Math.round(len / 0.32));
    for (let i = 0; i <= n; i++) {
      const ox = -len / 2 + (i / n) * len;
      const px = x + c * ox, pz = z - sn * ox;
      b.add('box', 'toy', px, 0.32, pz, 0.08, 0.6, 0.05, col, rot, 0, 0, false);
      b.add('cone', 'toy', px, 0.66, pz, 0.06, 0.1, 0.06, col, rot + Math.PI / 4, 0, 0, false);
    }
  },
  cobbles(b: Batch, x: number, z: number, h: number): void {
    for (let i = 0; i < 3; i++) {
      const a = h * 6 + i * 2.1;
      b.add('cyl', 'stone', x + Math.cos(a) * 0.3, 0.02, z + Math.sin(a) * 0.3, 0.16, 0.05, 0.14, i % 2 ? 0xd9ccb2 : 0xc9b99a, a, 0, 0, false);
    }
  },
  flowers(b: Batch, x: number, z: number, h: number, palette?: number[]): void {
    const cols = palette ?? [0xffffff, 0xffd84d, 0xff7aa2, 0xb28dff, 0xff9f43];
    const n = 3 + Math.floor(h * 3);
    for (let i = 0; i < n; i++) {
      const a = h * 6 + i * 2.4;
      const r = 0.12 + (i % 3) * 0.16;
      b.add('sphere', 'toy', x + Math.cos(a) * r, 0.1, z + Math.sin(a) * r, 0.08, 0.07, 0.08, cols[Math.floor(hash2(x + i, z - i) * cols.length)], 0, 0, 0, false);
    }
  },
  mushroom(b: Batch, x: number, z: number, s: number, cap = 0xe0483c): void {
    b.add('cyl', 'toy', x, 0.14 * s, z, 0.08 * s, 0.28 * s, 0.08 * s, 0xf6ecd8);
    b.add('sphere', 'toy', x, 0.3 * s, z, 0.26 * s, 0.16 * s, 0.26 * s, cap);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      b.add('sphere', 'toy', x + Math.cos(a) * 0.12 * s, 0.38 * s, z + Math.sin(a) * 0.12 * s, 0.045 * s, 0.03 * s, 0.045 * s, 0xfff8ea, 0, 0, 0, false);
    }
  },
  boulder(b: Batch, x: number, z: number, s: number, col = 0x9aa3ad, moss = true): void {
    b.add('ico', 'stone', x, 0.28 * s, z, 0.55 * s, 0.38 * s, 0.48 * s, col, s * 3);
    if (moss) b.add('sphere', 'clay', x + 0.05 * s, 0.52 * s, z - 0.04 * s, 0.34 * s, 0.1 * s, 0.3 * s, 0x5fae4e, 0, 0, 0, false);
  },
  log(b: Batch, x: number, z: number, rot: number, s = 1): void {
    b.add('cyl', 'toy', x, 0.2 * s, z, 0.2 * s, 1.3 * s, 0.2 * s, 0x7a4e2c, rot, 0, Math.PI / 2);
    const c = Math.cos(rot);
    b.add('cyl', 'toy', x + c * 0.66 * s, 0.2 * s, z - Math.sin(rot) * 0.66 * s, 0.17 * s, 0.02 * s, 0.17 * s, 0xd9b27a, rot, 0, Math.PI / 2, false);
    b.add('sphere', 'clay', x, 0.38 * s, z, 0.3 * s, 0.06 * s, 0.14 * s, 0x5fae4e, rot, 0, 0, false);
  },
  signpost(b: Batch, x: number, z: number, rot: number): void {
    b.add('cyl', 'toy', x, 0.55, z, 0.06, 1.1, 0.06, 0x8a5a32);
    b.add('box', 'toy', x + 0.2, 0.92, z, 0.6, 0.18, 0.05, 0xc99a5b, rot);
    b.add('box', 'toy', x - 0.18, 0.68, z, 0.55, 0.18, 0.05, 0xb98a4e, rot + Math.PI * 0.8);
  },
  campfire(b: Batch, x: number, z: number): void {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.add('ico', 'stone', x + Math.cos(a) * 0.42, 0.08, z + Math.sin(a) * 0.42, 0.12, 0.09, 0.12, 0x8d949e, a, 0, 0, false);
    }
    b.add('cyl', 'toy', x, 0.1, z, 0.06, 0.7, 0.06, 0x6b4428, 0.4, 0, Math.PI / 2);
    b.add('cyl', 'toy', x, 0.12, z, 0.06, 0.7, 0.06, 0x7a4e2c, -0.6, 0, Math.PI / 2);
    b.add('cone', 'glow', x, 0.38, z, 0.2, 0.5, 0.2, 0xff9a2e, 0, 0, 0, false);
    b.add('cone', 'glow', x, 0.34, z, 0.1, 0.34, 0.1, 0xffe27a, 0, 0, 0, false);
    b.torchPositions.push(new THREE.Vector3(x, 0.6, z));
  },
  reeds(b: Batch, x: number, z: number, h: number, col = 0x5aa64e): void {
    for (let i = 0; i < 4; i++) {
      const a = h * 6 + i * 1.7;
      const px = x + Math.cos(a) * 0.18, pz = z + Math.sin(a) * 0.18;
      b.add('cyl', 'clay', px, 0.36, pz, 0.025, 0.72, 0.025, col, 0, 0, 0, false);
      if (i % 2 === 0) b.add('cyl', 'toy', px, 0.72, pz, 0.045, 0.18, 0.045, 0x7a4a2a, 0, 0, 0, false);
    }
  },
  lilypad(b: Batch, x: number, z: number, s: number, lotus = false): void {
    b.add('cyl', 'clay', x, -0.04, z, 0.32 * s, 0.03, 0.32 * s, 0x4cc46a, s * 4, 0, 0, false);
    if (lotus) {
      b.add('sphere', 'toy', x, 0.04, z, 0.12 * s, 0.08 * s, 0.12 * s, 0xff9ec4, 0, 0, 0, false);
      b.add('sphere', 'toy', x, 0.08, z, 0.06 * s, 0.06 * s, 0.06 * s, 0xfff0f6, 0, 0, 0, false);
    }
  },
  pier(b: Batch, x: number, z: number, rot: number, len = 2.4): void {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const n = Math.round(len / 0.3);
    for (let i = 0; i < n; i++) {
      const oz = -len / 2 + i * 0.3;
      b.add('box', 'toy', x + sn * oz, 0.02, z + c * oz, 0.8, 0.08, 0.26, i % 2 ? 0xa86b3a : 0x9a6033, rot, 0, 0, false);
    }
    for (const oz of [-len / 2, len / 2]) {
      for (const ox of [-0.42, 0.42]) {
        b.add('cyl', 'toy', x + c * ox + sn * oz, 0.2, z - sn * ox + c * oz, 0.07, 0.6, 0.07, 0x6b4428);
      }
    }
  },
  steppingStones(b: Batch, x: number, z: number, rot: number): void {
    const sn = Math.sin(rot), c = Math.cos(rot);
    for (let i = 0; i < 4; i++) {
      const oz = -0.9 + i * 0.6;
      b.add('cyl', 'stone', x + sn * oz + (i % 2) * 0.15, -0.02, z + c * oz, 0.24, 0.1, 0.22, 0xb9c0c8, i, 0, 0, false);
    }
  },
  // --- dungeon kit ---
  column(b: Batch, x: number, z: number, hgt: number, col: number, broken = false): void {
    b.add('box', 'stone', x, 0.12, z, 0.9, 0.24, 0.9, darken(col, 0.1));
    b.add('cyl', 'stone', x, hgt * 0.5, z, 0.3, hgt, 0.3, col);
    if (broken) {
      b.add('cyl', 'stone', x + 0.05, hgt + 0.08, z, 0.32, 0.18, 0.32, lighten(col, 0.06), 0.4, 0.12, 0.1);
    } else {
      b.add('box', 'stone', x, hgt + 0.1, z, 0.85, 0.2, 0.85, lighten(col, 0.08));
      b.add('box', 'stone', x, hgt + 0.28, z, 0.7, 0.16, 0.7, col);
    }
  },
  arch(b: Batch, x: number, z: number, rot: number, col: number): void {
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (const ox of [-1.1, 1.1]) {
      b.add('box', 'stone', x + c * ox, 1.5, z - sn * ox, 0.55, 3.0, 0.55, col, rot);
    }
    b.add('box', 'stone', x, 3.15, z, 3.0, 0.45, 0.7, lighten(col, 0.06), rot);
    b.add('box', 'stone', x, 3.5, z, 2.2, 0.3, 0.6, col, rot);
  },
  crystals(b: Batch, x: number, z: number, s: number, col: number, h: number): void {
    const n = 3 + Math.floor(h * 3);
    for (let i = 0; i < n; i++) {
      const a = h * 6 + i * 2.2;
      const r = i === 0 ? 0 : 0.28 * s;
      const hs = (i === 0 ? 1.0 : 0.55 + hash2(x + i, z) * 0.3) * s;
      b.add('octa', 'glass', x + Math.cos(a) * r, hs * 0.55, z + Math.sin(a) * r, 0.18 * s, hs, 0.18 * s, i % 2 ? col : lighten(col, 0.15), a, (hash2(i, x) - 0.5) * 0.5, (hash2(z, i) - 0.5) * 0.5, false);
    }
    b.add('ico', 'stone', x, 0.08, z, 0.45 * s, 0.14 * s, 0.45 * s, 0x5b6170, 0, 0, 0, false);
  },
  brazier(b: Batch, x: number, z: number, flame = 0xff9a3c, bowl = 0x4b5160): void {
    b.add('cyl', 'stone', x, 0.3, z, 0.1, 0.6, 0.1, bowl);
    b.add('cyl', 'stone', x, 0.05, z, 0.26, 0.1, 0.26, bowl);
    b.add('cyl', 'toy', x, 0.64, z, 0.32, 0.16, 0.32, lighten(bowl, 0.1));
    b.add('cone', 'glow', x, 0.92, z, 0.2, 0.46, 0.2, flame, 0, 0, 0, false);
    b.add('cone', 'glow', x, 0.86, z, 0.1, 0.3, 0.1, 0xfff0a8, 0, 0, 0, false);
    b.torchPositions.push(new THREE.Vector3(x, 1.1, z));
  },
  bannerPole(b: Batch, x: number, z: number, col: number, hgt = 2.6): void {
    b.add('cyl', 'toy', x, hgt * 0.5, z, 0.06, hgt, 0.06, 0x5a3d26);
    b.add('sphere', 'toy', x, hgt + 0.06, z, 0.1, 0.1, 0.1, 0xd4af37, 0, 0, 0, false);
    b.add('box', 'toy', x, hgt - 0.2, z, 0.7, 0.06, 0.06, 0x5a3d26);
    b.add('box', 'clay', x, hgt - 0.85, z + 0.02, 0.6, 1.25, 0.04, col, 0, 0, 0, false);
    b.add('box', 'clay', x, hgt - 1.5, z + 0.02, 0.22, 0.18, 0.045, 0xf2d27a, 0, 0, Math.PI / 4, false);
  },
  chain(b: Batch, x: number, z: number, len: number): void {
    const n = Math.round(len / 0.16);
    for (let i = 0; i < n; i++) {
      b.add('torus', 'stone', x, 3.2 - i * 0.16, z, 0.07, 0.07, 0.07, 0x6b7280, 0, Math.PI / 2, i % 2 ? Math.PI / 2 : 0, false);
    }
  },
  urn(b: Batch, x: number, z: number, s = 1, col = 0xb5764f): void {
    b.add('sphere', 'toy', x, 0.3 * s, z, 0.26 * s, 0.3 * s, 0.26 * s, col);
    b.add('cyl', 'toy', x, 0.6 * s, z, 0.12 * s, 0.12 * s, 0.12 * s, darken(col, 0.1));
    b.add('cyl', 'toy', x, 0.67 * s, z, 0.16 * s, 0.04 * s, 0.16 * s, darken(col, 0.2), 0, 0, 0, false);
  },
  rubble(b: Batch, x: number, z: number, h: number, col = 0x8b93a1): void {
    for (let i = 0; i < 4; i++) {
      const a = h * 6 + i * 1.6;
      b.add('box', 'stone', x + Math.cos(a) * 0.25, 0.1, z + Math.sin(a) * 0.25, 0.26, 0.18, 0.22, i % 2 ? col : darken(col, 0.1), a, 0, (h - 0.5) * 0.3, false);
    }
  },
  stalagmite(b: Batch, x: number, z: number, s: number, col: number): void {
    b.add('cone', 'stone', x, 0.6 * s, z, 0.32 * s, 1.2 * s, 0.32 * s, col);
    b.add('cone', 'stone', x + 0.3 * s, 0.3 * s, z + 0.1 * s, 0.18 * s, 0.6 * s, 0.18 * s, lighten(col, 0.08));
  },
  stalactite(b: Batch, x: number, z: number, s: number, col: number, top = 3.4): void {
    b.add('cone', 'stone', x, top - 0.5 * s, z, 0.26 * s, 1.0 * s, 0.26 * s, col, 0, Math.PI);
  },
  lavaRock(b: Batch, x: number, z: number, s: number): void {
    b.add('ico', 'stone', x, 0.3 * s, z, 0.6 * s, 0.42 * s, 0.5 * s, 0x3a2a2a, s * 3);
    b.add('box', 'glow', x, 0.42 * s, z, 0.5 * s, 0.04 * s, 0.06 * s, 0xff6a24, s * 2, 0, 0, false);
  },
  obelisk(b: Batch, x: number, z: number, s: number, col = 0xe2c48a): void {
    b.add('box', 'stone', x, 0.12 * s, z, 0.8 * s, 0.24 * s, 0.8 * s, darken(col, 0.12));
    b.add('box', 'stone', x, 1.3 * s, z, 0.42 * s, 2.2 * s, 0.42 * s, col, Math.PI / 4);
    b.add('cone', 'stone', x, 2.55 * s, z, 0.3 * s, 0.4 * s, 0.3 * s, 0xf5c869, Math.PI / 4);
  },
  dune(b: Batch, x: number, z: number, r: number, col = 0xe9c98c): void {
    b.add('sphere', 'clay', x, -0.3, z, r, r * 0.28, r * 0.6, col, r, 0, 0, false, true);
  },
  cactus(b: Batch, x: number, z: number, s: number): void {
    b.add('cyl', 'clay', x, 0.6 * s, z, 0.16 * s, 1.2 * s, 0.16 * s, 0x3f9a55);
    b.add('cyl', 'clay', x + 0.26 * s, 0.7 * s, z, 0.09 * s, 0.4 * s, 0.09 * s, 0x3f9a55, 0, 0, Math.PI / 2);
    b.add('cyl', 'clay', x + 0.42 * s, 0.88 * s, z, 0.09 * s, 0.42 * s, 0.09 * s, 0x47a85d);
    b.add('sphere', 'toy', x, 1.22 * s, z, 0.07 * s, 0.05 * s, 0.07 * s, 0xff7aa2, 0, 0, 0, false);
  },
  tent(b: Batch, x: number, z: number, s: number, rot: number, col = 0xd9534f): void {
    b.add('cone', 'clay', x, 0.7 * s, z, 1.1 * s, 1.4 * s, 1.1 * s, col, rot + Math.PI / 4);
    b.add('box', 'toy', x, 0.35 * s, z + 0.75 * s, 0.4 * s, 0.7 * s, 0.05 * s, 0x4a2f22, rot);
  },
  gear(b: Batch, x: number, z: number, s: number, col = 0xc08a3e): void {
    b.add('torus', 'toy', x, 0.12, z, 0.6 * s, 0.6 * s, 0.6 * s, col, 0, Math.PI / 2);
    b.add('cyl', 'toy', x, 0.12, z, 0.16 * s, 0.2 * s, 0.16 * s, darken(col, 0.2));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      b.add('box', 'toy', x + Math.cos(a) * 0.68 * s, 0.12, z + Math.sin(a) * 0.68 * s, 0.2 * s, 0.18 * s, 0.18 * s, col, -a);
    }
  },
  pipe(b: Batch, x: number, z: number, rot: number, len: number, col = 0xb87333): void {
    b.add('cyl', 'toy', x, 0.22, z, 0.2, len, 0.2, col, rot, 0, Math.PI / 2);
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (const o of [-len / 2, len / 2]) b.add('cyl', 'toy', x + c * o, 0.22, z - sn * o, 0.26, 0.12, 0.26, darken(col, 0.15), rot, 0, Math.PI / 2);
  },
  snowdrift(b: Batch, x: number, z: number, r: number): void {
    b.add('sphere', 'clay', x, -0.15, z, r, r * 0.32, r * 0.75, 0xf2f9ff, r, 0, 0, false, true);
  },
  iceShard(b: Batch, x: number, z: number, s: number): void {
    b.add('octa', 'glass', x, 0.6 * s, z, 0.22 * s, 0.8 * s, 0.22 * s, 0x9fe8ff, s * 3, 0.1, 0.08, false);
    b.add('octa', 'glass', x + 0.28 * s, 0.35 * s, z + 0.1 * s, 0.14 * s, 0.45 * s, 0.14 * s, 0xc8f3ff, s, -0.2, 0.2, false);
  },
  cloud(b: Batch, x: number, y: number, z: number, s: number, col = 0xe8f1fb): void {
    b.add('sphere', 'clay', x, y, z, 1.1 * s, 0.45 * s, 0.8 * s, col, 0, 0, 0, false, false);
    b.add('sphere', 'clay', x + 0.8 * s, y - 0.05, z + 0.1 * s, 0.7 * s, 0.35 * s, 0.6 * s, darken(col, 0.05), 0, 0, 0, false, false);
    b.add('sphere', 'clay', x - 0.8 * s, y - 0.08, z - 0.1 * s, 0.65 * s, 0.32 * s, 0.55 * s, lighten(col, 0.04), 0, 0, 0, false, false);
  },
  bogTree(b: Batch, x: number, z: number, s: number): void {
    P.deadTree(b, x, z, s, 0x4a4438);
    b.add('sphere', 'clay', x + 0.1 * s, 1.3 * s, z, 0.3 * s, 0.5 * s, 0.12 * s, 0x6f8f5a, 0, 0, 0, false);
  },
  voidShard(b: Batch, x: number, z: number, s: number): void {
    b.add('octa', 'glass', x, 0.9 * s, z, 0.25 * s, 1.0 * s, 0.25 * s, 0xb07cff, s * 2, 0.15, 0.1, false);
  },
  shelf(b: Batch, x: number, z: number, rot: number): void {
    b.add('box', 'toy', x, 0.8, z, 1.4, 1.6, 0.4, 0x7a4e2c, rot);
    const cols = [0xd9534f, 0x4f8fd9, 0x5fbf6a, 0xe0b84a, 0xb07cff];
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 5; i++) {
        const ox = -0.52 + i * 0.26;
        b.add('box', 'toy', x + c * ox + sn * 0.2, 0.32 + r * 0.48, z - sn * ox + c * 0.2, 0.16, 0.34, 0.12, cols[(i + r) % cols.length], rot, 0, 0, false);
      }
    }
  },
  hayBale(b: Batch, x: number, z: number, rot: number): void {
    b.add('cyl', 'clay', x, 0.3, z, 0.3, 0.7, 0.3, 0xe6c35c, rot, 0, Math.PI / 2);
  },
  statueFigure(b: Batch, x: number, z: number, col = 0xc3ccd8): void {
    b.add('box', 'stone', x, 0.2, z, 0.8, 0.4, 0.8, darken(col, 0.12));
    b.add('cyl', 'stone', x, 0.95, z, 0.26, 1.1, 0.22, col);
    b.add('sphere', 'stone', x, 1.65, z, 0.2, 0.22, 0.2, col);
  },
};

function lighten(hex: number, amt: number): number {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(0xffffff), amt);
  return c.getHex();
}
function darken(hex: number, amt: number): number {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(0x000000), amt);
  return c.getHex();
}

// ---------------------------------------------------------------------------
// Kit selection
// ---------------------------------------------------------------------------

function pickKit(level: LevelData): KitId {
  if (level.interior) return 'interior';
  if (level.overworld) return 'wilds';
  if (level.town) return level.id === 'desert_town' ? 'sunspire' : 'hearthwatch';
  if (level.arena) {
    const n = level.arenaBiomeName ?? '';
    if (n.includes('wood')) return 'forest';
    if (n.includes('crag')) return 'mountain';
    if (n.includes('desert')) return 'desert';
    if (n.includes('mire')) return 'swamp';
    return 'plains';
  }
  if (level.cave) return level.theme === 'shadow' ? 'hollow' : 'mine';
  const theme: ThemeId = level.theme ?? 'crypt';
  switch (theme) {
    case 'molten': return 'molten';
    case 'frost': return 'frost';
    case 'toxic': return 'toxic';
    case 'clockwork': return 'clockwork';
    case 'arena': return 'colosseum';
    case 'bog': return 'bog';
    case 'storm': return 'storm';
    case 'shadow': return 'shadow';
    case 'sanctum': return 'sanctum';
    case 'town': return 'hearthwatch';
    default: return 'crypt';
  }
}

const OUTDOOR_KITS = new Set<KitId>(['hearthwatch', 'sunspire', 'wilds', 'plains', 'forest', 'mountain', 'desert', 'swamp']);

interface KitStyle {
  ground: number;
  ground2: number;
  hill: number;
  mote: number;
  moteKind: 'firefly' | 'leaf' | 'dust' | 'ember' | 'snow' | 'sand' | 'spore';
}

const KIT_STYLE: Record<KitId, KitStyle> = {
  hearthwatch: { ground: 0x5fbf55, ground2: 0x53ad4c, hill: 0x6ccb60, mote: 0xfff1a0, moteKind: 'firefly' },
  sunspire: { ground: 0xe6c68a, ground2: 0xdcb87a, hill: 0xe9cf9a, mote: 0xffe6b0, moteKind: 'sand' },
  wilds: { ground: 0x5cbb52, ground2: 0x4faa49, hill: 0x69c85d, mote: 0xfff1a0, moteKind: 'leaf' },
  interior: { ground: 0x3a2a22, ground2: 0x33251e, hill: 0x3a2a22, mote: 0xffe2a0, moteKind: 'dust' },
  crypt: { ground: 0x1d2a4a, ground2: 0x23345a, hill: 0x2a3a5e, mote: 0xbcd4ff, moteKind: 'dust' },
  molten: { ground: 0x5a1d12, ground2: 0x7a2a14, hill: 0x3a2422, mote: 0xffa04a, moteKind: 'ember' },
  frost: { ground: 0xbfe3f7, ground2: 0xaed8f2, hill: 0xdff2ff, mote: 0xffffff, moteKind: 'snow' },
  toxic: { ground: 0x1f3a28, ground2: 0x274a30, hill: 0x2c4a34, mote: 0xb6ff6a, moteKind: 'spore' },
  clockwork: { ground: 0x2e241c, ground2: 0x3a2e22, hill: 0x3a2e22, mote: 0xffd98a, moteKind: 'dust' },
  colosseum: { ground: 0xd9b27c, ground2: 0xcda46c, hill: 0xc99a62, mote: 0xffe6b0, moteKind: 'sand' },
  bog: { ground: 0x1f3a34, ground2: 0x274840, hill: 0x2c4a42, mote: 0xa8ffd8, moteKind: 'spore' },
  storm: { ground: 0x6f93bf, ground2: 0x7fa3cf, hill: 0x8fb3dc, mote: 0xd8f4ff, moteKind: 'dust' },
  shadow: { ground: 0x1c1530, ground2: 0x261c40, hill: 0x2a2046, mote: 0xd0a8ff, moteKind: 'dust' },
  sanctum: { ground: 0x2e1e28, ground2: 0x3a2630, hill: 0x3a2630, mote: 0xffd98a, moteKind: 'ember' },
  mine: { ground: 0x1f2638, ground2: 0x263048, hill: 0x2a344a, mote: 0xc8dcff, moteKind: 'dust' },
  hollow: { ground: 0x1a1430, ground2: 0x231a40, hill: 0x261c44, mote: 0xd0a8ff, moteKind: 'dust' },
  plains: { ground: 0x5cbb52, ground2: 0x4faa49, hill: 0x69c85d, mote: 0xfff1a0, moteKind: 'leaf' },
  forest: { ground: 0x3f8f45, ground2: 0x377f3d, hill: 0x469a4a, mote: 0xfff1a0, moteKind: 'leaf' },
  mountain: { ground: 0x9aa6b2, ground2: 0x8d99a6, hill: 0xb8c4cf, mote: 0xffffff, moteKind: 'snow' },
  desert: { ground: 0xe6c68a, ground2: 0xdcb87a, hill: 0xe9cf9a, mote: 0xffe6b0, moteKind: 'sand' },
  swamp: { ground: 0x5f6f4a, ground2: 0x556544, hill: 0x66764f, mote: 0xc8ffb0, moteKind: 'spore' },
};

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------


function placeBackdropProp(
  b: Batch,
  kit: KitId,
  x: number,
  top: number,
  z: number,
  h: number,
  sparks: { x: number; z: number; y: number; col: number }[]
): void {
  // props are built at ground level; lift them onto the rock top via a temporary group offset
  const before = b.group.children.length;
  const counts = new Map<string, number>();
  void before; void counts;
  b.yBias = top;
  switch (kit) {
    case 'molten':
      if (h < 0.4) P.lavaRock(b, x, z, 1.1);
      else if (h < 0.7) P.stalagmite(b, x, z, 1.3, 0x3a2a2a);
      else P.crystals(b, x, z, 0.9, 0xff6a24, h);
      break;
    case 'frost':
      if (h < 0.45) P.pine(b, x, z, 0.9, 0x2f6f5a, true);
      else if (h < 0.75) P.iceShard(b, x, z, 1.0);
      else P.column(b, x, z, 2.2, 0x8fb8d8, true);
      break;
    case 'toxic':
      if (h < 0.5) P.mushroom(b, x, z, 1.6, h < 0.25 ? 0x84cc16 : 0x9b59d0);
      else P.crystals(b, x, z, 0.9, 0x8cff4a, h);
      break;
    case 'clockwork':
      if (h < 0.5) P.gear(b, x, z, 0.9);
      else P.pipe(b, x, z, h * 3, 1.8);
      break;
    case 'colosseum':
      if (h < 0.5) P.bannerPole(b, x, z, 0xd93a2a, 2.8);
      else P.column(b, x, z, 2.6, 0xd8c29a, false);
      break;
    case 'bog':
      if (h < 0.45) P.bogTree(b, x, z, 1.1);
      else if (h < 0.75) P.mushroom(b, x, z, 1.3, 0x7ed0a0);
      else P.reeds(b, x, z, h, 0x6f8f5a);
      break;
    case 'storm':
      if (h < 0.5) P.crystals(b, x, z, 1.1, 0x7ae8ff, h);
      else P.column(b, x, z, 2.6, 0x6f86a8, true);
      break;
    case 'shadow':
    case 'hollow':
      if (h < 0.45) P.voidShard(b, x, z, 1.1);
      else if (h < 0.75) P.deadTree(b, x, z, 1.1, 0x3a3048, h);
      else P.crystals(b, x, z, 0.8, 0xc28aff, h);
      break;
    case 'sanctum':
      if (h < 0.4) P.column(b, x, z, 2.8, 0x8a6a5a, h < 0.2);
      else if (h < 0.7) P.bannerPole(b, x, z, 0xb8321e);
      else { P.brazier(b, x, z, 0xffb347, 0x5e443c); sparks.push({ x, z, y: top + 1.1, col: 0xffc766 }); }
      break;
    case 'mine':
      if (h < 0.5) P.crystals(b, x, z, 1.0, 0xbfe6ff, h);
      else P.stalagmite(b, x, z, 1.2, 0x4a5568);
      break;
    default:
      if (h < 0.3) P.column(b, x, z, 2.4 + h * 2, 0x6f7d99, h < 0.15);
      else if (h < 0.55) P.crystals(b, x, z, 1.0, h < 0.42 ? 0x9b6bff : 0x5fe0ff, h);
      else if (h < 0.75) { P.brazier(b, x, z, 0xffa347); sparks.push({ x, z, y: 1.1, col: 0xffb347 }); }
      else if (h < 0.9) P.bannerPole(b, x, z, 0x3f5fa8);
      else P.urn(b, x, z, 1.1, 0x9a7a62);
  }
  b.yBias = 0;
}

export function buildMapScenery(level: LevelData): BuiltScenery {
  const b = new Batch();
  const kit = pickKit(level);
  const style = KIT_STYLE[kit];
  const W = level.width;
  const H = level.height;
  const tiles = level.tiles;
  const outdoor = OUTDOOR_KITS.has(kit);
  const interior = kit === 'interior';

  const tileAt = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= W || y >= H) return -1;
    return tiles[y][x];
  };
  const isWalk = (t: number): boolean => t > 0 && t !== Tile.WALL;
  const decorAt = new Set<string>();
  for (const d of level.decor ?? []) decorAt.add(Math.round(d.x) + ',' + Math.round(d.y));

  const MARGIN = interior ? 10 : 34;
  const smokeSpots: { x: number; z: number; y: number }[] = [];
  const sparkSpots: { x: number; z: number; y: number; col: number }[] = [];
  const cx0 = W / 2, cz0 = H / 2;

  // --- 1. Surrounding tabletop base -------------------------------------
  if (interior) {
    // Warm wooden room surround just below floor level
    b.add('box', 'flat', cx0, -0.45, cz0, W + MARGIN * 2, 0.5, H + MARGIN * 2, style.ground, 0, 0, 0, false, true);
  } else if (outdoor) {
    b.add('box', 'flat', cx0, -0.42, cz0, W + MARGIN * 2, 0.5, H + MARGIN * 2, style.ground, 0, 0, 0, false, true);
    // toy tabletop slab edge (soil) so the diorama reads as a crafted miniature
    b.add('box', 'flat', cx0, -1.6, cz0, W + MARGIN * 2 - 0.6, 1.9, H + MARGIN * 2 - 0.6, kit === 'sunspire' || kit === 'desert' ? 0xb98a52 : 0x8a5e3c, 0, 0, 0, false, false);
  } else {
    // Dungeon: recessed subterranean water / chasm surrounding the carved floor
    const chasm = kit === 'molten' ? 0xd9481a : kit === 'frost' ? 0x4f9fd6 : kit === 'toxic' ? 0x3f8f2a : kit === 'bog' ? 0x1f6a5c : kit === 'shadow' || kit === 'hollow' ? 0x3a2470 : 0x1f4f86;
    b.add('box', 'flat', cx0, -3.2, cz0, W + MARGIN * 2, 0.4, H + MARGIN * 2, darken(chasm, 0.35), 0, 0, 0, false, false);
    b.add('plane', kit === 'molten' ? 'glow' : 'water', cx0, -2.3, cz0, W + MARGIN * 2, 1, H + MARGIN * 2, chasm, 0, 0, 0, false, false);
    // rocky underside of the dungeon slab
    b.add('box', 'stone', cx0, -1.35, cz0, W + 0.2, 2.2, H + 0.2, darken(style.hill, 0.25), 0, 0, 0, false, false);
  }

  // --- 2. Fill unrendered deep rock / void inside the map bounds ----------
  const nearWalk = (x: number, y: number, r: number): boolean => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (isWalk(tileAt(x + dx, y + dy))) return true;
    return false;
  };
  if (!outdoor && !interior) {
    // Deep walls the world builder skips (farther than 2 tiles from any floor) become
    // carved rock masses rising out of the chasm, studded with theme details.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (tiles[y][x] !== Tile.WALL || nearWalk(x, y, 2)) continue;
        const h = hash2(x, y);
        const top = 0.55 + h * 0.35;
        const col = h > 0.5 ? style.hill : darken(style.hill, 0.08);
        b.add('box', 'stone', x + 0.5, (top - 2.4) * 0.5, y + 0.5, 1.0, top + 2.4, 1.0, col, 0, 0, 0, true, true);
      }
    }
  }
  // Theme props standing on the deep rock masses between dungeon rooms, so the
  // raised backdrop behind every room reads as a dressed miniature dungeon.
  if (!outdoor && !interior) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (tiles[y][x] !== Tile.WALL || nearWalk(x, y, 2)) continue;
        if (!nearWalk(x, y, 6)) continue;
        const h = hash2(x * 13 + 5, y * 7 + 3);
        if (h > 0.34) continue;
        const top = 0.55 + hash2(x, y) * 0.35;
        placeBackdropProp(b, kit, x + 0.5, top, y + 0.5, hash2(x + 41, y + 17), sparkSpots);
      }
    }
  }

  // Outdoor maps: dress the boundary wall tops / void rim so the border itself
  // carries theme content even where the land beyond is mostly off-camera.
  if (outdoor && !level.overworld) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const border = x <= 1 || y <= 1 || x >= W - 2 || y >= H - 2;
        if (!border || tiles[y][x] !== Tile.WALL) continue;
        const h = hash2(x * 3 + 8, y * 5 + 1);
        if (h > 0.55) continue;
        const wallTop = 1.2;
        b.yBias = wallTop;
        const px = x + 0.5, pz = y + 0.5;
        if (kit === 'sunspire') {
          if (h < 0.25) P.palm(b, px, pz - 0, 0.8, h);
          else if (h < 0.4) P.cactus(b, px, pz, 0.7);
          else P.adobe(b, px, pz, 0.7, 0);
        } else {
          if (h < 0.3) P.puffTree(b, px, pz, 0.85 + h, [0x3fae4f, 0x4cc05a, 0x2f9a45][Math.floor(h * 10) % 3], h);
          else if (h < 0.42) P.cypress(b, px, pz, 0.9, 0x2f8f4a);
          else P.cottage(b, px, pz, 0.7, 0, [0xd9553f, 0x3f78c9, 0x4f9a55][Math.floor(h * 10) % 3]);
        }
        b.yBias = 0;
      }
    }
  }
  if (kit === 'wilds') {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (tiles[y][x] !== Tile.VOID) continue;
        const h = hash2(x * 9 + 2, y * 4 + 6);
        if (h > 0.6) continue;
        const bm = biomeAt(Math.min(W - 2, Math.max(1, x)), Math.min(H - 2, Math.max(1, y)));
        const px = x + 0.5, pz = y + 0.5;
        if (bm === 'mountain') P.pine(b, px, pz, 0.9 + h, 0x2c6f48, true);
        else if (bm === 'desert') { if (h < 0.3) P.cactus(b, px, pz, 0.9); else P.palm(b, px, pz, 0.9, h); }
        else if (bm === 'swamp') P.bogTree(b, px, pz, 1 + h);
        else if (bm === 'forest') P.puffTree(b, px, pz, 1.0 + h, 0x2f8f45, h);
        else P.puffTree(b, px, pz, 0.9 + h, 0x3fae4f, h);
      }
    }
  }

  if (kit === 'wilds') {
    // Overworld VOID rim: continue the neighbouring biome ground
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (tiles[y][x] !== Tile.VOID) continue;
        const bm = biomeAt(Math.min(W - 2, Math.max(1, x)), Math.min(H - 2, Math.max(1, y)));
        const col = bm === 'mountain' ? 0x9aa6b2 : bm === 'desert' ? 0xe6c68a : bm === 'swamp' ? 0x6b5a44 : bm === 'forest' ? 0x3f8f45 : 0x59b953;
        b.add('box', 'flat', x + 0.5, -0.2, y + 0.5, 1.0, 0.2, 1.0, col, 0, 0, 0, false, true);
      }
    }
  }

  // --- 3. Outside-border scenery rings ----------------------------------

  const placeOutside = (x: number, z: number, h: number, dist: number): void => {
    // x,z in tile units (world coords). dist = distance outside map rect.
    const far = dist > 12;
    switch (kit) {
      case 'hearthwatch': {
        if (far && h < 0.16) { P.hill(b, x, z, 5 + h * 30, 1.6 + h * 8, h > 0.08 ? style.hill : darken(style.hill, 0.08)); return; }
        if (h < 0.2) {
          const greens = [0x3fae4f, 0x4cc05a, 0x2f9a45, 0x62c957];
          if (h < 0.06) P.cypress(b, x, z, 0.9 + h * 4, 0x2f8f4a);
          else P.puffTree(b, x, z, 0.9 + h * 1.2, greens[Math.floor(h * 20) % greens.length], h);
        } else if (h < 0.27 && !far) {
          const roofs = [0xd9553f, 0x3f78c9, 0x4f9a55, 0xb5793f, 0x6b7a8c];
          P.cottage(b, x, z, 0.9 + h, h * 6, roofs[Math.floor(h * 50) % roofs.length]);
          if (h < 0.23) smokeSpots.push({ x: x + 0.4, z: z - 0.3, y: 2.3 });
        } else if (h < 0.31 && !far) P.picket(b, x, z, h * 3, 2.2);
        else if (h < 0.36) P.flowers(b, x, z, h);
        else if (h < 0.39) P.flowerBed(b, x, z, h * 4, h);
        else if (h < 0.42 && !far) { P.barrel(b, x, z); P.crate(b, x + 0.5, z + 0.2, 0.9, h); }
        else if (h < 0.44 && !far) P.lamp(b, x, z);
        else if (h < 0.46 && !far) P.stall(b, x, z, h * 8, [0xe0483c, 0x3f78c9, 0xf0b429][Math.floor(h * 100) % 3]);
        else if (h < 0.475 && !far) P.cart(b, x, z, h * 5);
        else if (h < 0.49) P.boulder(b, x, z, 0.7 + h);
        else if (h < 0.5) P.hayBale(b, x, z, h * 3);
        break;
      }
      case 'sunspire': {
        if (far && h < 0.2) { P.dune(b, x, z, 4 + h * 20, h > 0.1 ? 0xe9cf9a : 0xe2c28a); return; }
        if (h < 0.12) P.palm(b, x, z, 0.9 + h * 3, h);
        else if (h < 0.2) P.cactus(b, x, z, 0.8 + h * 3);
        else if (h < 0.27 && !far) P.adobe(b, x, z, 0.9 + h, h * 6);
        else if (h < 0.31 && !far) P.tent(b, x, z, 0.9, h * 4, h < 0.29 ? 0xd9534f : 0xe0b84a);
        else if (h < 0.34 && !far) P.stall(b, x, z, h * 8, h < 0.325 ? 0xe0b84a : 0x3f78c9);
        else if (h < 0.37) P.boulder(b, x, z, 0.6 + h, 0xc9a46e, false);
        else if (h < 0.39 && !far) { P.urn(b, x, z, 1.1, 0xc9784f); P.barrel(b, x + 0.5, z + 0.1, 0.8, 0xb5824a); }
        else if (h < 0.41 && !far) P.lamp(b, x, z, 1, 0xffb85c);
        else if (h < 0.43) P.flowers(b, x, z, h, [0xffd84d, 0xff9f43, 0xd98cff]);
        break;
      }
      case 'wilds':
      case 'plains':
      case 'forest':
      case 'mountain':
      case 'desert':
      case 'swamp': {
        // pick biome from nearest map edge point
        let bm: string;
        if (kit === 'wilds') {
          const sx = Math.min(W - 2, Math.max(1, Math.round(x)));
          const sy = Math.min(H - 2, Math.max(1, Math.round(z)));
          bm = biomeAt(sx, sy);
        } else bm = kit;
        if (bm === 'mountain') {
          if (far && h < 0.3) { P.hill(b, x, z, 5 + h * 14, 3 + h * 10, h > 0.15 ? 0xa9b6c2 : 0xdfe9f2); if (h < 0.2) b.add('cone', 'clay', x, 3 + h * 10 - 0.6, z, (5 + h * 14) * 0.42, 1.6, (5 + h * 14) * 0.36, 0xf6fbff, 0, 0, 0, false); return; }
          if (h < 0.55) P.pine(b, x, z, 0.9 + h, 0x2c6f48, true);
          else if (h < 0.7) P.boulder(b, x, z, 0.8 + h, 0x8d99a6, false);
          else if (h < 0.76) P.snowdrift(b, x, z, 1 + h * 2);
          else if (h < 0.8) P.iceShard(b, x, z, 0.8);
        } else if (bm === 'desert') {
          if (far && h < 0.25) { P.dune(b, x, z, 4 + h * 16); return; }
          if (h < 0.2) P.cactus(b, x, z, 0.8 + h * 3);
          else if (h < 0.28) P.palm(b, x, z, 0.9 + h, h);
          else if (h < 0.36) P.boulder(b, x, z, 0.7 + h, 0xc9a46e, false);
          else if (h < 0.4 && far) P.obelisk(b, x, z, 1 + h);
          else if (h < 0.44) P.deadTree(b, x, z, 0.8, 0x8a6a48, h);
        } else if (bm === 'swamp') {
          if (far && h < 0.16) { P.hill(b, x, z, 4 + h * 20, 1.0 + h * 4, 0x5a6a48); return; }
          if (h < 0.2) { b.add('plane', 'water', x, -0.14, z, 2.4, 1, 2.0, 0x3f8f7a, 0, 0, 0, false); P.lilypad(b, x + 0.3, z, 1, h < 0.1); }
          else if (h < 0.42) P.bogTree(b, x, z, 0.9 + h);
          else if (h < 0.56) P.reeds(b, x, z, h);
          else if (h < 0.64) P.mushroom(b, x, z, 0.9 + h, h < 0.6 ? 0x9b59d0 : 0x84cc16);
          else if (h < 0.68) P.log(b, x, z, h * 4);
        } else if (bm === 'forest') {
          if (far && h < 0.14) { P.hill(b, x, z, 5 + h * 26, 1.8 + h * 8, 0x3f8f45); return; }
          if (h < 0.42) P.puffTree(b, x, z, 1.0 + h * 1.2, [0x2f8f45, 0x3aa34c, 0x287a3c][Math.floor(h * 10) % 3], h);
          else if (h < 0.56) P.pine(b, x, z, 0.9 + h * 0.6, 0x256b3e);
          else if (h < 0.64) P.mushroom(b, x, z, 0.9 + h, h < 0.6 ? 0xe0483c : 0xf2c14e);
          else if (h < 0.7) P.log(b, x, z, h * 4);
          else if (h < 0.76) P.flowers(b, x, z, h);
          else if (h < 0.79) P.boulder(b, x, z, 0.8);
        } else {
          if (far && h < 0.16) { P.hill(b, x, z, 5 + h * 26, 1.6 + h * 8, h > 0.08 ? style.hill : darken(style.hill, 0.08)); return; }
          if (h < 0.2) P.puffTree(b, x, z, 0.9 + h * 1.5, [0x3fae4f, 0x4cc05a, 0x62c957][Math.floor(h * 20) % 3], h);
          else if (h < 0.27) P.pine(b, x, z, 0.9 + h, 0x2c7a45);
          else if (h < 0.36) P.flowers(b, x, z, h);
          else if (h < 0.4) P.mushroom(b, x, z, 0.8 + h, h < 0.38 ? 0xe0483c : 0xf6ecd8);
          else if (h < 0.43) P.boulder(b, x, z, 0.7 + h);
          else if (h < 0.45 && !far) P.signpost(b, x, z, h * 4);
          else if (h < 0.465 && !far) { P.campfire(b, x, z); sparkSpots.push({ x, z, y: 0.6, col: 0xffb347 }); }
          else if (h < 0.48) P.log(b, x, z, h * 4);
          else if (h < 0.49 && !far) P.picket(b, x, z, h * 3, 2.0, 0xc9a06a);
        }
        break;
      }
      case 'interior': {
        if (dist > 5) return;
        if (h < 0.22) P.shelf(b, x, z, Math.abs(x - cx0) > Math.abs(z - cz0) ? Math.PI / 2 : 0);
        else if (h < 0.34) { P.barrel(b, x, z, 1.1); P.crate(b, x + 0.6, z + 0.2, 1, h); }
        else if (h < 0.42) P.lamp(b, x, z, 1.1);
        else if (h < 0.48) { P.crate(b, x, z, 1.2, h); P.crate(b, x + 0.1, z, 0.8, h + 0.4); }
        else if (h < 0.52) P.urn(b, x, z, 1.2);
        break;
      }
      case 'crypt': {
        if (h < 0.1) P.column(b, x, z, 2.6 + h * 8, 0x6f7d99, h < 0.05);
        else if (h < 0.14 && dist < 8) P.arch(b, x, z, h * 10 > 0.7 ? Math.PI / 2 : 0, 0x6a7894);
        else if (h < 0.22) P.crystals(b, x, z, 0.9 + h * 2, h < 0.18 ? 0x9b6bff : 0x5fe0ff, h);
        else if (h < 0.27 && dist < 10) { P.brazier(b, x, z, 0xffa347); sparkSpots.push({ x, z, y: 1.1, col: 0xffb347 }); }
        else if (h < 0.31) P.bannerPole(b, x, z, 0x3f5fa8);
        else if (h < 0.36) { P.urn(b, x, z, 1 + h, 0x9a7a62); P.urn(b, x + 0.45, z + 0.2, 0.8, 0x8a6a55); }
        else if (h < 0.42) P.rubble(b, x, z, h, 0x6a7894);
        else if (h < 0.45) P.stalagmite(b, x, z, 1 + h, 0x5c6a86);
        else if (h < 0.47) b.add('box', 'stone', x, -1.9, z, 1.6, 0.8, 1.4, 0x4a5878, h * 3);
        break;
      }
      case 'molten': {
        if (h < 0.1) P.stalagmite(b, x, z, 1.4 + h * 6, 0x3a2a2a);
        else if (h < 0.2) P.lavaRock(b, x, z, 0.9 + h * 3);
        else if (h < 0.25) P.column(b, x, z, 2.2 + h * 6, 0x4a3230, true);
        else if (h < 0.29 && dist < 10) { P.brazier(b, x, z, 0xff7a2a, 0x3a2a2a); sparkSpots.push({ x, z, y: 1.1, col: 0xff8a3a }); }
        else if (h < 0.33) P.bannerPole(b, x, z, 0xb8321e);
        else if (h < 0.36) P.crystals(b, x, z, 0.8 + h, 0xff6a24, h);
        else if (h < 0.4) P.rubble(b, x, z, h, 0x4a3230);
        break;
      }
      case 'frost': {
        if (far && h < 0.22) { P.hill(b, x, z, 5 + h * 18, 2.4 + h * 8, 0xe6f4ff); return; }
        if (h < 0.2) P.pine(b, x, z, 0.9 + h * 2, 0x2f6f5a, true);
        else if (h < 0.28) P.iceShard(b, x, z, 0.9 + h * 3);
        else if (h < 0.34) P.column(b, x, z, 2.4 + h * 4, 0x8fb8d8, h < 0.31);
        else if (h < 0.38 && dist < 10) P.brazier(b, x, z, 0x8fe0ff, 0x5a7a96);
        else if (h < 0.42) P.bannerPole(b, x, z, 0x3f8fd0);
        else if (h < 0.48) P.snowdrift(b, x, z, 1 + h * 2);
        else if (h < 0.51) P.crystals(b, x, z, 0.9, 0x9fe8ff, h);
        break;
      }
      case 'toxic': {
        if (h < 0.14) { P.mushroom(b, x, z, 2.2 + h * 6, h < 0.07 ? 0x84cc16 : 0x9b59d0); }
        else if (h < 0.2) P.mushroom(b, x, z, 1 + h * 3, 0xa3e635);
        else if (h < 0.27) P.crystals(b, x, z, 0.9 + h * 2, 0x8cff4a, h);
        else if (h < 0.32) P.column(b, x, z, 2.2 + h * 4, 0x4a6650, true);
        else if (h < 0.36 && dist < 10) { P.brazier(b, x, z, 0x9dff5a, 0x39503b); }
        else if (h < 0.4) P.deadTree(b, x, z, 1 + h, 0x4a4438, h);
        else if (h < 0.44) P.reeds(b, x, z, h, 0x6a9a3a);
        else if (h < 0.47) P.rubble(b, x, z, h, 0x4a6650);
        break;
      }
      case 'clockwork': {
        if (h < 0.1) P.gear(b, x, z, 1 + h * 6, h < 0.05 ? 0xc08a3e : 0xa8742f);
        else if (h < 0.18) P.pipe(b, x, z, h * 6, 2.5 + h * 6);
        else if (h < 0.24) P.column(b, x, z, 2.4 + h * 4, 0x7a6248, false);
        else if (h < 0.28 && dist < 10) { P.brazier(b, x, z, 0xffc84a, 0x6b5236); sparkSpots.push({ x, z, y: 1.1, col: 0xffd27a }); }
        else if (h < 0.32) P.bannerPole(b, x, z, 0xb8862e);
        else if (h < 0.37) { P.crate(b, x, z, 1.2, h, 0x8a6a3a); P.barrel(b, x + 0.6, z + 0.1, 1, 0x7a5a36); }
        else if (h < 0.4) P.stalagmite(b, x, z, 1, 0x6b5236);
        break;
      }
      case 'colosseum': {
        // tiered stands: rows of stone benches rising outward
        const tier = Math.min(4, Math.floor(dist / 2.2));
        if (h < 0.55) {
          b.add('box', 'stone', x, -0.2 + tier * 0.45, z, 1.6, 0.5 + tier * 0.9, 1.6, tier % 2 ? 0xc9a06c : 0xd8b27e, 0, 0, 0, true, true);
          if (h < 0.18) b.add('sphere', 'toy', x, 0.45 + tier * 0.9, z, 0.16, 0.18, 0.16, [0xd9534f, 0x3f78c9, 0xe0b84a, 0x5fbf6a, 0xf3e6cc][Math.floor(h * 30) % 5], 0, 0, 0, false);
        } else if (h < 0.62) P.bannerPole(b, x, z, [0xd93a2a, 0xe0b84a][Math.floor(h * 20) % 2], 3.2 + tier * 0.5);
        else if (h < 0.66 && dist < 8) { P.brazier(b, x, z, 0xff8a3a); sparkSpots.push({ x, z, y: 1.1, col: 0xffb347 }); }
        else if (h < 0.7) P.column(b, x, z, 3.2, 0xd8c29a, false);
        break;
      }
      case 'bog': {
        if (h < 0.18) P.bogTree(b, x, z, 1 + h * 3);
        else if (h < 0.28) P.reeds(b, x, z, h, 0x6f8f5a);
        else if (h < 0.34) P.lilypad(b, x, z - 0, 1.2, h < 0.31);
        else if (h < 0.4) P.mushroom(b, x, z, 1 + h * 3, 0x7ed0a0);
        else if (h < 0.44) P.crystals(b, x, z, 0.8, 0x7effb5, h);
        else if (h < 0.47 && dist < 10) P.brazier(b, x, z, 0x7effb5, 0x385244);
        else if (h < 0.5) P.log(b, x, z, h * 4, 1.1);
        break;
      }
      case 'storm': {
        if (far && h < 0.2) { P.cloud(b, x, 1.2 + h * 6, z, 1.6 + h * 6, h < 0.1 ? 0xdfeaf7 : 0xb9cbe3); return; }
        if (h < 0.12) P.column(b, x, z, 2.8 + h * 8, 0x6f86a8, h < 0.06);
        else if (h < 0.2) P.crystals(b, x, z, 1 + h * 3, 0x7ae8ff, h);
        else if (h < 0.24) P.bannerPole(b, x, z, 0x3f6fb0);
        else if (h < 0.28 && dist < 10) P.brazier(b, x, z, 0x9fe8ff, 0x51698a);
        else if (h < 0.34) P.cloud(b, x, 0.4, z, 0.9 + h, 0xe8f1fb);
        else if (h < 0.37) { b.add('cyl', 'toy', x, 1.6, z, 0.06, 3.2, 0.06, 0x8a94a6); b.add('octa', 'glass', x, 3.3, z, 0.18, 0.3, 0.18, 0xbff4ff, 0, 0, 0, false); }
        break;
      }
      case 'shadow':
      case 'hollow': {
        if (h < 0.12) P.voidShard(b, x, z, 1 + h * 5);
        else if (h < 0.2) P.deadTree(b, x, z, 1 + h * 3, 0x3a3048, h);
        else if (h < 0.26) P.column(b, x, z, 2.4 + h * 5, 0x4a3f6a, true);
        else if (h < 0.3 && dist < 10) { P.brazier(b, x, z, 0xb98cff, 0x3b3157); }
        else if (h < 0.34) P.bannerPole(b, x, z, 0x5a3f8a);
        else if (h < 0.38) P.crystals(b, x, z, 0.8, 0xc28aff, h);
        else if (h < 0.42) { b.add('cyl', 'toy', x, 0.2, z, 0.06, 0.4, 0.06, 0xf1ead8); b.add('sphere', 'glow', x, 0.46, z, 0.07, 0.1, 0.07, 0xd0a8ff, 0, 0, 0, false); }
        else if (h < 0.45) P.rubble(b, x, z, h, 0x4a3f6a);
        if (kit === 'hollow' && h > 0.45 && h < 0.5) P.stalagmite(b, x, z, 1.2, 0x3b3157);
        break;
      }
      case 'sanctum': {
        if (h < 0.1) P.column(b, x, z, 3 + h * 8, 0x8a6a5a, h < 0.05);
        else if (h < 0.14 && dist < 8) P.arch(b, x, z, 0, 0x7a5a4c);
        else if (h < 0.19) P.statueFigure(b, x, z, 0xd8b46a);
        else if (h < 0.24 && dist < 10) { P.brazier(b, x, z, 0xffb347, 0x5e443c); sparkSpots.push({ x, z, y: 1.1, col: 0xffc766 }); }
        else if (h < 0.29) P.bannerPole(b, x, z, 0xb8321e);
        else if (h < 0.33) P.crystals(b, x, z, 0.9, 0xffcf54, h);
        else if (h < 0.37) { P.urn(b, x, z, 1.2, 0xc8a060); }
        else if (h < 0.4) P.rubble(b, x, z, h, 0x7a5a4c);
        break;
      }
      case 'mine': {
        if (h < 0.14) P.stalagmite(b, x, z, 1.2 + h * 4, 0x4a5568);
        else if (h < 0.22) P.crystals(b, x, z, 0.9 + h * 2, h < 0.18 ? 0xbfe6ff : 0x8fd0ff, h);
        else if (h < 0.28) {
          // timber mine supports
          for (const ox of [-0.7, 0.7]) b.add('box', 'toy', x + ox, 1.1, z, 0.22, 2.2, 0.22, 0x7a4e2c);
          b.add('box', 'toy', x, 2.25, z, 1.8, 0.22, 0.26, 0x6b4428);
        } else if (h < 0.32) { b.add('box', 'toy', x, 0.1, z, 0.3, 0.1, 2.2, 0x6b4428); for (const oz of [-0.6, 0, 0.6]) b.add('box', 'toy', x, 0.06, z + oz, 1.0, 0.08, 0.16, 0x7a4e2c, 0, 0, 0, false); for (const ox of [-0.36, 0.36]) b.add('box', 'stone', x + ox, 0.12, z, 0.06, 0.06, 2.2, 0x8a94a6, 0, 0, 0, false); }
        else if (h < 0.36) { P.cart(b, x, z, h * 4); }
        else if (h < 0.4 && dist < 10) P.lamp(b, x, z, 1, 0xffc766);
        else if (h < 0.44) P.rubble(b, x, z, h, 0x5a6678);
        break;
      }
    }
  };

  // scatter outside: jittered grid around the map rectangle
  const step = interior ? 2.2 : 2.6;
  for (let z = -MARGIN; z < H + MARGIN; z += step) {
    for (let x = -MARGIN; x < W + MARGIN; x += step) {
      const jx = x + (hash2(x + 0.3, z + 0.7) - 0.5) * step * 0.8;
      const jz = z + (hash2(z + 0.9, x + 0.1) - 0.5) * step * 0.8;
      const inside = jx > -0.6 && jx < W + 0.6 && jz > -0.6 && jz < H + 0.6;
      if (inside) continue;
      const dx = Math.max(0, -jx, jx - W);
      const dz = Math.max(0, -jz, jz - H);
      const dist = Math.hypot(dx, dz);
      const h = hash2(jx * 1.7 + 11, jz * 1.3 + 5);
      // thin out far rings a little for performance, keep near ring rich
      if (dist > 16 && h > 0.8) continue;
      placeOutside(jx, jz, hash2(jx * 3.1 + 2, jz * 2.3 + 9), dist);
    }
  }

  // landmark silhouettes beyond the border (outdoor kits)
  if (outdoor) {
    const landmarks: [number, number, KitId | string][] = [];
    if (kit === 'hearthwatch') {
      landmarks.push([W * 0.5, -16, 'castle'], [-14, H * 0.35, 'windmill'], [W + 14, H * 0.7, 'windmill']);
    } else if (kit === 'sunspire') {
      landmarks.push([W * 0.5, -18, 'pyramid'], [-16, H * 0.6, 'obelisks']);
    } else if (kit === 'wilds') {
      landmarks.push([W * 0.5, -20, 'peaks'], [-18, H * 0.5, 'castle'], [W + 18, H * 0.75, 'ruins'], [W * 0.3, H + 18, 'pyramid']);
    } else {
      landmarks.push([W * 0.5, -16, 'ruins']);
    }
    for (const [lx, lz, kind] of landmarks) {
      if (kind === 'castle') {
        b.add('box', 'stone', lx, 2.2, lz, 6, 4.4, 3.2, 0xb9c2cf);
        for (const ox of [-3.4, 3.4]) {
          b.add('cyl', 'stone', lx + ox, 3.0, lz, 1.1, 6.0, 1.1, 0xc9d1dc);
          b.add('cone', 'toy', lx + ox, 6.8, lz, 1.4, 1.8, 1.4, 0x3f6fb0);
        }
        b.add('box', 'stone', lx, 5.0, lz, 2.4, 1.6, 2.4, 0xc9d1dc);
        b.add('cone', 'toy', lx, 6.6, lz, 1.6, 1.8, 1.6, 0xd9553f);
        b.add('box', 'toy', lx, 1.0, lz + 1.65, 1.2, 2.0, 0.1, 0x6b4428);
      } else if (kind === 'windmill') {
        P.windmill(b, lx, lz, 1.4);
      } else if (kind === 'pyramid') {
        for (let i = 0; i < 5; i++) b.add('box', 'stone', lx, 0.5 + i * 1.0, lz, 9 - i * 1.7, 1.0, 9 - i * 1.7, i % 2 ? 0xe2c48a : 0xd9b87a);
      } else if (kind === 'obelisks') {
        P.obelisk(b, lx, lz, 1.8);
        P.obelisk(b, lx + 3, lz + 2, 1.3);
      } else if (kind === 'peaks') {
        for (let i = 0; i < 5; i++) {
          const px = lx - 16 + i * 8;
          const ph = 7 + hash2(i, 3) * 5;
          b.add('cone', 'stone', px, ph * 0.5 - 0.3, lz - hash2(i, 7) * 4, 6, ph, 5, 0x8d99a6, i);
          b.add('cone', 'clay', px, ph - 1.4, lz - hash2(i, 7) * 4, 2.2, 2.6, 1.9, 0xf6fbff, i, 0, 0, false);
        }
      } else if (kind === 'ruins') {
        for (let i = 0; i < 4; i++) P.column(b, lx + i * 2.2, lz + (i % 2) * 0.6, 2 + hash2(i, 5) * 1.6, 0xa8a090, i % 2 === 0);
        b.add('box', 'stone', lx + 3.3, 3.6, lz, 7.5, 0.5, 0.9, 0xa8a090);
      }
    }
  }

  // --- 4. Edge dressing inside the playable area (sparse, low, decorative) ---
  const edgeStep = 2;
  for (let y = 1; y < H - 1; y += edgeStep) {
    for (let x = 1; x < W - 1; x += edgeStep) {
      const t = tiles[y][x];
      if (!isWalk(t)) continue;
      if (decorAt.has(x + ',' + y)) continue;
      // near a wall / border?
      let nearEdge = false;
      for (let dy = -1; dy <= 1 && !nearEdge; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nt = tileAt(x + dx, y + dy);
          if (nt === Tile.WALL || nt === Tile.VOID || nt === -1) { nearEdge = true; break; }
        }
      }
      const h = hash2(x * 5 + 1, y * 3 + 2);
      const wx = x + 0.5 + (hash2(x, y + 9) - 0.5) * 0.5;
      const wz = y + 0.5 + (hash2(y, x + 9) - 0.5) * 0.5;

      if (t === Tile.WATER) {
        if (outdoor && h < 0.22) P.lilypad(b, wx, wz, 0.8 + h, h < 0.08);
        continue;
      }
      if (!nearEdge) {
        // very sparse open-floor dressing: tiny flat details only
        if (outdoor && t === Tile.GRASS && h < 0.035) P.flowers(b, wx, wz, h * 20);
        continue;
      }
      if (h > 0.42) continue;

      // shoreline? water neighbour
      let nearWater = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (tileAt(x + dx, y + dy) === Tile.WATER) nearWater = true;

      if (interior) {
        if (h < 0.12) P.crate(b, wx, wz, 0.7, h * 4);
        continue;
      }
      if (outdoor) {
        if (nearWater && h < 0.3) { P.reeds(b, wx, wz, h); continue; }
        if (kit === 'sunspire' || t === Tile.SAND) {
          if (h < 0.1) P.cactus(b, wx, wz, 0.45);
          else if (h < 0.2) P.boulder(b, wx, wz, 0.45, 0xc9a46e, false);
          else if (h < 0.3) P.flowers(b, wx, wz, h, [0xffd84d, 0xff9f43]);
          else P.cobbles(b, wx, wz, h);
        } else if (t === Tile.ROCK) {
          if (h < 0.16) P.boulder(b, wx, wz, 0.5, 0x8d99a6, false);
          else if (h < 0.26) P.pine(b, wx, wz, 0.45, 0x2c6f48, true);
          else P.flowers(b, wx, wz, h, [0xffffff, 0xbfe6ff]);
        } else if (t === Tile.MUD) {
          if (h < 0.16) P.reeds(b, wx, wz, h, 0x6f8f5a);
          else if (h < 0.26) P.mushroom(b, wx, wz, 0.6, 0x9b59d0);
          else P.flowers(b, wx, wz, h, [0xd8b4fe, 0xfef08a]);
        } else {
          if (h < 0.12) P.flowers(b, wx, wz, h * 3);
          else if (h < 0.18) P.mushroom(b, wx, wz, 0.55 + h, h < 0.15 ? 0xe0483c : 0xf6ecd8);
          else if (h < 0.23) P.boulder(b, wx, wz, 0.45);
          else if (h < 0.27 && kit === 'hearthwatch') P.cobbles(b, wx, wz, h);
          else if (h < 0.3) b.add('cone', 'clay', wx, 0.1, wz, 0.1, 0.2, 0.1, 0x3da842, h * 6, 0, 0, false);
          else if (h < 0.33 && kit === 'hearthwatch') P.flowerBed(b, wx, wz, h * 6, h);
        }
        continue;
      }
      // dungeon edge dressing — small, low, tucked against walls
      switch (kit) {
        case 'crypt':
          if (h < 0.12) P.rubble(b, wx, wz, h, 0x6a7894);
          else if (h < 0.18) P.urn(b, wx, wz, 0.7, 0x9a7a62);
          else if (h < 0.23) P.crystals(b, wx, wz, 0.45, h < 0.2 ? 0x9b6bff : 0x5fe0ff, h);
          else if (h < 0.27) b.add('sphere', 'clay', wx, 0.03, wz, 0.3, 0.05, 0.26, 0x4f7a5a, h * 4, 0, 0, false);
          break;
        case 'molten':
          if (h < 0.14) P.lavaRock(b, wx, wz, 0.5);
          else if (h < 0.2) P.rubble(b, wx, wz, h, 0x4a3230);
          else if (h < 0.24) P.crystals(b, wx, wz, 0.4, 0xff6a24, h);
          break;
        case 'frost':
          if (h < 0.12) P.iceShard(b, wx, wz, 0.45);
          else if (h < 0.2) b.add('sphere', 'clay', wx, 0.02, wz, 0.34, 0.08, 0.3, 0xf4fbff, h * 4, 0, 0, false);
          else if (h < 0.25) P.crystals(b, wx, wz, 0.4, 0x9fe8ff, h);
          break;
        case 'toxic':
          if (h < 0.14) P.mushroom(b, wx, wz, 0.6, h < 0.07 ? 0x84cc16 : 0x9b59d0);
          else if (h < 0.2) P.rubble(b, wx, wz, h, 0x4a6650);
          else if (h < 0.25) P.crystals(b, wx, wz, 0.4, 0x8cff4a, h);
          break;
        case 'clockwork':
          if (h < 0.1) P.gear(b, wx, wz, 0.4);
          else if (h < 0.18) P.crate(b, wx, wz, 0.6, h, 0x8a6a3a);
          else if (h < 0.24) b.add('cyl', 'toy', wx, 0.08, wz, 0.1, 0.16, 0.1, 0xc08a3e, 0, 0, 0, false);
          break;
        case 'colosseum':
          if (h < 0.12) P.rubble(b, wx, wz, h, 0xc9a06c);
          else if (h < 0.18) b.add('box', 'toy', wx, 0.02, wz, 0.4, 0.03, 0.3, 0xe0b84a, h * 4, 0, 0, false);
          break;
        case 'bog':
          if (h < 0.14) P.reeds(b, wx, wz, h, 0x6f8f5a);
          else if (h < 0.2) P.mushroom(b, wx, wz, 0.6, 0x7ed0a0);
          else if (h < 0.25) P.lilypad(b, wx, wz, 0.7, false);
          break;
        case 'storm':
          if (h < 0.12) P.crystals(b, wx, wz, 0.45, 0x7ae8ff, h);
          else if (h < 0.2) P.rubble(b, wx, wz, h, 0x6f86a8);
          break;
        case 'shadow':
        case 'hollow':
          if (h < 0.12) P.crystals(b, wx, wz, 0.45, 0xc28aff, h);
          else if (h < 0.18) { b.add('cyl', 'toy', wx, 0.12, wz, 0.05, 0.24, 0.05, 0xf1ead8, 0, 0, 0, false); b.add('sphere', 'glow', wx, 0.28, wz, 0.05, 0.07, 0.05, 0xd0a8ff, 0, 0, 0, false); }
          else if (h < 0.24) P.rubble(b, wx, wz, h, 0x4a3f6a);
          break;
        case 'sanctum':
          if (h < 0.1) P.urn(b, wx, wz, 0.7, 0xc8a060);
          else if (h < 0.18) P.rubble(b, wx, wz, h, 0x7a5a4c);
          else if (h < 0.22) b.add('box', 'toy', wx, 0.02, wz, 0.36, 0.03, 0.36, 0xd8b46a, h * 4, 0, 0, false);
          break;
        case 'mine':
          if (h < 0.14) P.crystals(b, wx, wz, 0.45, 0xbfe6ff, h);
          else if (h < 0.22) P.rubble(b, wx, wz, h, 0x5a6678);
          break;
      }
    }
  }

  // riverbank reeds & piers outside overworld/town water edges are handled above.

  // hanging chains in dungeons (outside border, decorative)
  if (!outdoor && !interior && kit !== 'colosseum') {
    for (let i = 0; i < 10; i++) {
      const side = i % 4;
      const f = hash2(i, 77);
      const x = side === 0 ? -2 - f * 3 : side === 1 ? W + 2 + f * 3 : f * W;
      const z = side === 2 ? -2 - f * 3 : side === 3 ? H + 2 + f * 3 : f * H;
      P.chain(b, x, z, 1.2 + f * 1.2);
    }
  }


  // --- 4b. Visible backdrop dressing -------------------------------------
  // Dungeons: theme props stand on top of the room-bounding walls (never on the
  // floor), so every room is framed by columns, crystals, braziers and banners.
  if (!outdoor && !interior) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (tiles[y][x] !== Tile.WALL) continue;
        const touchesFloor =
          isWalk(tileAt(x + 1, y)) || isWalk(tileAt(x - 1, y)) || isWalk(tileAt(x, y + 1)) || isWalk(tileAt(x, y - 1));
        if (!touchesFloor) continue;
        if (decorAt.has(x + ',' + y)) continue;
        const h = hash2(x * 17 + 9, y * 11 + 4);
        if (h > 0.8) continue;
        b.yBias = 1.45;
        placeBackdropProp(b, kit, x + 0.5, 1.45, y + 0.5, hash2(x + 3, y + 29), sparkSpots);
        b.yBias = 0;
      }
    }
  }

  // Towns: canals, plazas and streets get lily pads, reeds, flower beds, barrels
  // and market dressing tucked along the edges of walkable areas.
  if (kit === 'hearthwatch' || kit === 'sunspire') {
    const desert = kit === 'sunspire';
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const t = tiles[y][x];
        const h = hash2(x * 7 + 13, y * 5 + 21);
        const px = x + 0.5, pz = y + 0.5;
        if (t === Tile.WATER) {
          if (h < 0.3) P.lilypad(b, px, pz, 0.9 + h, h < 0.12);
          continue;
        }
        if (!isWalk(t) || decorAt.has(x + ',' + y)) continue;
        let water = false, wall = false, road = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          if (tileAt(x + dx, y + dy) === Tile.WATER) water = true;
          if (tileAt(x + dx, y + dy) === Tile.WALL) wall = true;
        }
        for (const d of level.decor ?? []) {
          if ((d.key === 'road' || d.key === 'desert-road') && Math.abs(d.x - x) + Math.abs(d.y - y) === 1) { road = true; break; }
        }
        if (water && h < 0.55) {
          if (desert) P.reeds(b, px, pz, h, 0x7aa84e);
          else if (h < 0.3) P.reeds(b, px, pz, h);
          else P.flowers(b, px, pz, h, [0xffd84d, 0xffffff, 0xff9ec4]);
          continue;
        }
        if (wall && h < 0.55) {
          if (desert) {
            if (h < 0.1) P.urn(b, px, pz, 0.8, 0xc9784f);
            else if (h < 0.2) P.cactus(b, px, pz, 0.45);
            else P.barrel(b, px, pz, 0.7, 0xb5824a);
          } else {
            if (h < 0.1) P.flowerBed(b, px, pz, h * 8, h);
            else if (h < 0.18) { P.barrel(b, px, pz, 0.75); }
            else if (h < 0.24) P.crate(b, px, pz, 0.7, h * 3);
            else P.flowers(b, px, pz, h);
          }
          continue;
        }
        if (road && h < 0.12) {
          if (h < 0.05) P.flowers(b, px, pz, h * 6, desert ? [0xffd84d, 0xff9f43] : undefined);
          else P.cobbles(b, px, pz, h);
        }
      }
    }
  }

  // Overworld: biome-flavoured dressing along roadsides and biome edges.
  if (kit === 'wilds') {
    const roadSet = new Set<string>();
    for (const d of level.decor ?? []) if (d.key === 'road' || d.key === 'bridge-plank') roadSet.add(Math.round(d.x) + ',' + Math.round(d.y));
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const t = tiles[y][x];
        const h = hash2(x * 3 + 31, y * 9 + 7);
        const px = x + 0.5, pz = y + 0.5;
        if (t === Tile.WATER) {
          const shore = tileAt(x + 1, y) !== Tile.WATER || tileAt(x - 1, y) !== Tile.WATER || tileAt(x, y + 1) !== Tile.WATER || tileAt(x, y - 1) !== Tile.WATER;
          if (shore && h < 0.3) P.lilypad(b, px, pz, 0.8 + h, h < 0.1);
          continue;
        }
        if (!isWalk(t) || decorAt.has(x + ',' + y)) continue;
        const bm = biomeAt(x, y);
        let besideRoad = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (roadSet.has((x + dx) + ',' + (y + dy)) && !(dx === 0 && dy === 0)) besideRoad = true;
        let water = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (tileAt(x + dx, y + dy) === Tile.WATER) water = true;
        if (water && h < 0.5) { P.reeds(b, px, pz, h, bm === 'swamp' ? 0x6f8f5a : 0x5aa64e); continue; }
        if (besideRoad && h < 0.5) {
          if (bm === 'desert') { if (h < 0.14) P.cactus(b, px, pz, 0.45); else P.boulder(b, px, pz, 0.4, 0xc9a46e, false); }
          else if (bm === 'mountain') { if (h < 0.14) P.boulder(b, px, pz, 0.45, 0x8d99a6, false); else P.pine(b, px, pz, 0.42, 0x2c6f48, true); }
          else if (bm === 'swamp') { if (h < 0.14) P.mushroom(b, px, pz, 0.6, 0x9b59d0); else P.reeds(b, px, pz, h, 0x6f8f5a); }
          else if (bm === 'forest') { if (h < 0.14) P.mushroom(b, px, pz, 0.6, 0xe0483c); else P.flowers(b, px, pz, h); }
          else { if (h < 0.16) P.flowers(b, px, pz, h * 3); else if (h < 0.22) P.mushroom(b, px, pz, 0.55, 0xe0483c); else b.add('cone', 'clay', px, 0.1, pz, 0.1, 0.2, 0.1, 0x3da842, h * 6, 0, 0, false); }
          continue;
        }
        if (h < 0.035) {
          if (bm === 'desert') P.cactus(b, px, pz, 0.4);
          else if (bm === 'mountain') P.boulder(b, px, pz, 0.4, 0x8d99a6, false);
          else if (bm === 'swamp') P.mushroom(b, px, pz, 0.55, 0x9b59d0);
          else P.flowers(b, px, pz, h * 20);
        }
      }
    }
  }

  b.commit();

  // --- 5. Animated bits ---------------------------------------------------
  const anims = b.anims;
  for (const s of smokeSpots) {
    for (let i = 0; i < 4; i++) {
      const m = b.solo('sphere', 'smoke', 0xe8e4dc, 0.5);
      m.position.set(s.x, s.y, s.z);
      anims.push({ obj: m, kind: 'smoke', base: new THREE.Vector3(s.x, s.y, s.z), phase: i / 4, speed: 0.28, amp: 1.6, baseScale: 0.16 });
    }
  }
  for (const s of sparkSpots) {
    for (let i = 0; i < 3; i++) {
      const m = b.solo('sphere', 'glow', s.col);
      m.position.set(s.x, s.y, s.z);
      anims.push({ obj: m, kind: 'spark', base: new THREE.Vector3(s.x, s.y, s.z), phase: i / 3 + hash2(s.x, s.z), speed: 0.55, amp: 1.1, baseScale: 0.05 });
    }
  }
  // drifting ambient motes across the map
  const moteCount = interior ? 18 : 70;
  const moteCol = style.mote;
  for (let i = 0; i < moteCount; i++) {
    const mx = hash2(i, 101) * (W + 8) - 4;
    const mz = hash2(i, 202) * (H + 8) - 4;
    const my = 0.6 + hash2(i, 303) * 2.2;
    const m = b.solo('sphere', style.moteKind === 'snow' || style.moteKind === 'leaf' ? 'clay' : 'glow', style.moteKind === 'leaf' ? [0xd98c3a, 0xe0b84a, 0xc9563f][i % 3] : moteCol, style.moteKind === 'dust' ? 0.7 : undefined);
    const sc = style.moteKind === 'snow' ? 0.06 : style.moteKind === 'leaf' ? 0.07 : 0.045;
    m.scale.setScalar(sc);
    m.position.set(mx, my, mz);
    anims.push({ obj: m, kind: 'drift', base: new THREE.Vector3(mx, my, mz), phase: hash2(i, 404) * 10, speed: 0.3 + hash2(i, 505) * 0.4, amp: 0.5, baseScale: sc });
  }

  const update = (t: number): void => {
    for (const a of anims) {
      const k = (t * a.speed + a.phase) % 1;
      if (a.kind === 'smoke') {
        a.obj.position.set(a.base.x + Math.sin(t * 0.8 + a.phase * 6) * 0.15 + k * 0.5, a.base.y + k * a.amp, a.base.z);
        a.obj.scale.setScalar(a.baseScale * (0.6 + k * 1.6));
      } else if (a.kind === 'spark') {
        a.obj.position.set(a.base.x + Math.sin(t * 3 + a.phase * 9) * 0.12, a.base.y + k * a.amp, a.base.z + Math.cos(t * 2.6 + a.phase * 7) * 0.12);
        a.obj.scale.setScalar(a.baseScale * (1 - k));
      } else if (a.kind === 'drift') {
        const fall = style.moteKind === 'snow' || style.moteKind === 'leaf';
        a.obj.position.set(
          a.base.x + Math.sin(t * a.speed + a.phase) * 1.2 + (fall ? ((t * 0.3 + a.phase) % 6) : 0),
          fall ? a.base.y + 2.2 - ((t * 0.35 + a.phase) % 3) : a.base.y + Math.sin(t * 1.3 + a.phase * 2) * a.amp,
          a.base.z + Math.cos(t * a.speed * 0.8 + a.phase) * 1.0
        );
      }
    }
  };

  return {
    group: b.group,
    torchPositions: b.torchPositions,
    update,
    dispose: () => b.dispose(),
    stats: { instances: b.instances, batches: b.batches, kit },
  };
}
