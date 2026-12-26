import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  size: THREE.Vector3;
  center: THREE.Vector3;
  minY: number;
}

export interface CharacterAnimHandle {
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<'idle' | 'run' | 'attack', THREE.AnimationAction>>;
  current: 'idle' | 'run' | 'attack' | null;
  play: (state: 'idle' | 'run' | 'attack') => void;
}

export interface AttachOpts {
  /** Normalize so max(width, depth) or height matches this value in world tiles. */
  targetHeight?: number;
  targetFootprint?: number;
  rotY?: number;
  offsetY?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Optional placeholder group to hide once the real GLB/GLTF swaps in. */
  hideOnLoad?: THREE.Object3D;
}

class ModelLibraryImpl {
  private loader = new GLTFLoader();
  private cache = new Map<string, LoadedAsset>();
  private inflight = new Map<string, Promise<LoadedAsset | null>>();
  private failed = new Set<string>();

  private resolveUrl(relPath: string): string {
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
    const cleanBase = base.endsWith('/') ? base : base + '/';
    return `${cleanBase}assets/models/${relPath}`;
  }

  load(relPath: string): Promise<LoadedAsset | null> {
    const cached = this.cache.get(relPath);
    if (cached) return Promise.resolve(cached);
    if (this.failed.has(relPath)) return Promise.resolve(null);
    const pending = this.inflight.get(relPath);
    if (pending) return pending;

    const url = this.resolveUrl(relPath);
    const promise = new Promise<LoadedAsset | null>((resolve) => {
      this.loader.load(
        url,
        (gltf) => {
          const root = gltf.scene;
          root.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          // Ensure crisp storybook lighting & shadows on every mesh
          root.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const m = obj as THREE.Mesh;
              m.castShadow = true;
              m.receiveShadow = true;
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              for (const mat of mats) {
                if (mat && 'roughness' in mat) {
                  const std = mat as THREE.MeshStandardMaterial;
                  std.roughness = Math.min(0.75, std.roughness ?? 0.6);
                  std.metalness = Math.min(0.35, std.metalness ?? 0.08);
                }
              }
            }
          });

          const asset: LoadedAsset = {
            scene: root,
            animations: gltf.animations ?? [],
            size,
            center,
            minY: box.min.y,
          };
          this.cache.set(relPath, asset);
          this.inflight.delete(relPath);
          resolve(asset);
        },
        undefined,
        () => {
          this.failed.add(relPath);
          this.inflight.delete(relPath);
          resolve(null);
        },
      );
    });
    this.inflight.set(relPath, promise);
    return promise;
  }

  preload(relPaths: string[]): Promise<(LoadedAsset | null)[]> {
    return Promise.all(relPaths.map((p) => this.load(p)));
  }

  private normalizeClone(clone: THREE.Object3D, asset: LoadedAsset, opts: AttachOpts): THREE.Group {
    const holder = new THREE.Group();
    let scale = 1;
    if (opts.targetHeight && asset.size.y > 0.001) {
      scale = opts.targetHeight / asset.size.y;
    } else if (opts.targetFootprint) {
      const fp = Math.max(asset.size.x, asset.size.z);
      if (fp > 0.001) scale = opts.targetFootprint / fp;
    }
    clone.scale.setScalar(scale);
    clone.position.set(
      -asset.center.x * scale,
      -asset.minY * scale + (opts.offsetY ?? 0),
      -asset.center.z * scale,
    );
    if (opts.castShadow === false || opts.receiveShadow === false) {
      clone.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          if (opts.castShadow === false) o.castShadow = false;
          if (opts.receiveShadow === false) o.receiveShadow = false;
        }
      });
    }
    holder.add(clone);
    if (opts.rotY) holder.rotation.y = opts.rotY;
    return holder;
  }

  /** Attach a static GLB/GLTF prop or building to parent (sync if cached, async otherwise). */
  attachStatic(parent: THREE.Object3D, relPath: string, opts: AttachOpts = {}): void {
    const apply = (asset: LoadedAsset | null) => {
      if (!asset) return;
      const clone = asset.scene.clone(true);
      const holder = this.normalizeClone(clone, asset, opts);
      parent.add(holder);
      if (opts.hideOnLoad) opts.hideOnLoad.visible = false;
    };
    const cached = this.cache.get(relPath);
    if (cached) {
      apply(cached);
    } else {
      void this.load(relPath).then(apply);
    }
  }

  /** Attach a rigged KayKit GLB character with SkeletonUtils.clone + AnimationMixer. */
  attachCharacter(
    parent: THREE.Object3D,
    relPath: string,
    opts: AttachOpts & { onReady?: (handle: CharacterAnimHandle) => void } = {},
  ): void {
    const apply = (asset: LoadedAsset | null) => {
      if (!asset) return;
      const clone = SkeletonUtils.clone(asset.scene);
      const holder = this.normalizeClone(clone, asset, opts);
      parent.add(holder);
      if (opts.hideOnLoad) opts.hideOnLoad.visible = false;

      if (asset.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(clone);
        const findClip = (patterns: RegExp[]) => {
          for (const pat of patterns) {
            const found = asset.animations.find((c) => pat.test(c.name));
            if (found) return found;
          }
          return undefined;
        };
        const idleClip = findClip([/^Idle$/i, /^Idle_A$/i, /Idle/i]);
        const runClip = findClip([/^Running_A$/i, /^Walking_A$/i, /^Running/i, /^Walking/i]);
        const atkClip = findClip([
          /^1H_Melee_Attack_Chop$/i,
          /^1H_Ranged_Shoot$/i,
          /^Spellcast_Shoot$/i,
          /Attack/i,
        ]);

        const actions: CharacterAnimHandle['actions'] = {};
        if (idleClip) actions.idle = mixer.clipAction(idleClip);
        if (runClip) actions.run = mixer.clipAction(runClip);
        if (atkClip) actions.attack = mixer.clipAction(atkClip);

        const handle: CharacterAnimHandle = {
          mixer,
          actions,
          current: null,
          play(state) {
            if (this.current === state) return;
            const next = this.actions[state] ?? this.actions.idle;
            if (!next) return;
            const prev = this.current ? this.actions[this.current] : undefined;
            if (prev && prev !== next) prev.fadeOut(0.14);
            next.reset().fadeIn(0.14).play();
            this.current = state;
          },
        };
        handle.play('idle');
        opts.onReady?.(handle);
      }
    };

    const cached = this.cache.get(relPath);
    if (cached) {
      apply(cached);
    } else {
      void this.load(relPath).then(apply);
    }
  }
}

export const Models = new ModelLibraryImpl();

export const CORE_TOWN_MODELS = [
  'chars/Knight.glb',
  'chars/Barbarian.glb',
  'chars/Mage.glb',
  'chars/Rogue.glb',
  'chars/Rogue_Hooded.glb',
  'town/building_barracks_red.gltf',
  'town/building_blacksmith_blue.gltf',
  'town/building_church_green.gltf',
  'town/building_tavern_yellow.gltf',
  'town/building_castle_blue.gltf',
  'town/building_market_red.gltf',
  'town/building_market_yellow.gltf',
  'town/building_home_A_blue.gltf',
  'town/building_home_A_red.gltf',
  'town/building_home_A_green.gltf',
  'town/building_home_B_yellow.gltf',
  'town/building_well_blue.gltf',
  'town/building_windmill_yellow.gltf',
  'town/building_lumbermill_red.gltf',
  'town/building_watermill_blue.gltf',
  'town/building_tower_A_blue.gltf',
  'town/building_archeryrange_red.gltf',
  'town/tree_single_A.gltf',
  'town/tree_single_B.gltf',
  'town/trees_A_medium.gltf',
  'town/rock_single_A.gltf',
  'town/fence_wood_straight.gltf',
  'town/wall_straight_gate.gltf',
  'town/weaponrack.gltf',
  'town/wheelbarrow.gltf',
  'town/target.gltf',
  'town/barrel.gltf',
  'town/crate_B_big.gltf',
  'town/flag_red.gltf',
  'town/flag_blue.gltf',
];

export const CORE_DUNGEON_MODELS = [
  'chars/Skeleton_Warrior.glb',
  'chars/Skeleton_Minion.glb',
  'chars/Skeleton_Rogue.glb',
  'chars/Skeleton_Mage.glb',
  'dungeon/wall.glb',
  'dungeon/wall_cracked.glb',
  'dungeon/wall_arched.glb',
  'dungeon/wall_gated.glb',
  'dungeon/wall_doorway.glb',
  'dungeon/pillar.glb',
  'dungeon/pillar_decorated.glb',
  'dungeon/chest.glb',
  'dungeon/chest_gold.glb',
  'dungeon/barrel_large.glb',
  'dungeon/box_small_decorated.glb',
  'dungeon/crates_stacked.glb',
  'dungeon/torch_lit.glb',
  'dungeon/torch_mounted.glb',
  'dungeon/candle_triple.glb',
  'dungeon/banner_red.glb',
  'dungeon/banner_blue.glb',
  'dungeon/banner_shield_red.glb',
  'dungeon/rubble_large.glb',
  'dungeon/floor_tile_big_spikes.glb',
  'dungeon/sword_shield_gold.glb',
  'dungeon/table_medium_decorated_A.glb',
  'dungeon/keg_decorated.glb',
  'dungeon/coin_stack_medium.glb',
  'dungeon/bottle_A_labeled_green.glb',
  'dungeon/bottle_A_labeled_brown.glb',
  'dungeon/key.glb',
  'dungeon/plate_food_A.glb',
];
