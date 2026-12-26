import * as THREE from 'three';
import { GAME_HEIGHT, GAME_WIDTH, PLAY_AREA_WIDTH, PLAY_AREA_X, TILE_SIZE } from '../core/constants';
import type { HeroClassId, LevelData, ThemeId } from '../core/types';
import { CLASS_HUD_COLORS } from '../core/constants';
import { DIORAMA_THEMES, getToyMaterial } from './palettes';
import {
  createBreakableMesh,
  createChestMesh,
  createEnemyFigurine,
  createGeneratorMesh,
  createHeroFigurine,
  heroGlbFor,
  createLockedDoorMesh,
  createNpcFigurine,
  createPickupMesh,
  createPortalMesh,
  createProjectileMesh,
  createShrineMesh,
  type ChestRig,
  type EnemyRig,
  type HeroRig,
} from './meshes';
import { buildDioramaWorld, type BuiltWorld } from './worldBuilder';
import { CORE_DUNGEON_MODELS, CORE_TOWN_MODELS, Models, type CharacterAnimHandle } from './ModelLibrary';
import type { DioramaFrameState, DioramaMode } from './types';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const PARTICLE_GEO = new THREE.SphereGeometry(0.08, 6, 6);

export class DioramaEngine {
  private static instance: DioramaEngine | null = null;

  static get(): DioramaEngine {
    if (!DioramaEngine.instance) {
      DioramaEngine.instance = new DioramaEngine();
    }
    return DioramaEngine.instance;
  }

  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private torchLights: THREE.PointLight[] = [];

  private mode: DioramaMode = 'hidden';
  private rafId: number | null = null;
  private menuGroup: THREE.Group | null = null;
  private menuHero: HeroRig | null = null;
  private menuFireflies: THREE.Mesh[] = [];
  private menuWater: THREE.Mesh | null = null;
  private menuPortalSwirl: THREE.Mesh | null = null;
  private menuStartTime = performance.now();

  // Hero-select live 3D KayKit turntable diorama
  private heroSelectGroup: THREE.Group | null = null;
  private heroSelectTurntable: THREE.Group | null = null;
  private heroSelectModelSlot: THREE.Group | null = null;
  private heroSelectClass: HeroClassId = 'vanguard';
  private heroSelectAnim: CharacterAnimHandle | null = null;
  private heroSelectRingMat: THREE.MeshBasicMaterial | null = null;
  private heroSelectGlowLight: THREE.PointLight | null = null;
  private heroSelectRimLight: THREE.DirectionalLight | null = null;
  private heroSelectSwapBurst: THREE.Mesh | null = null;
  private heroSelectSwapT = 1;
  private heroSelectUserRot = 0;
  private heroSelectAutoRot = 0;
  private heroSelectLastDragAt = 0;
  private heroSelectPortalSwirl: THREE.Mesh | null = null;
  private heroSelectFireflies: THREE.Mesh[] = [];
  private heroSelectMotes: THREE.Mesh[] = [];
  private heroSelectLoadToken = 0;

  // Dungeon world & dynamic entity pools
  private builtWorld: BuiltWorld | null = null;
  private currentLevelId: string | null = null;
  private entityGroup = new THREE.Group();
  private heroes = new Map<string, HeroRig>();
  private enemies = new Map<string, EnemyRig>();
  private generators = new Map<string, ReturnType<typeof createGeneratorMesh>>();
  private npcs = new Map<string, THREE.Group>();
  private chests = new Map<string, ChestRig>();
  private shrines = new Map<string, { group: THREE.Group; crystal: THREE.Mesh }>();
  private doors = new Map<string, THREE.Group>();
  private pickups = new Map<string, THREE.Group>();
  private portals = new Map<string, { group: THREE.Group; swirl: THREE.Mesh; beacon: THREE.Mesh; outerRing: THREE.Mesh }>();
  private breakables = new Map<string, THREE.Group>();
  private projectiles = new Map<string, THREE.Group>();
  private groundZones = new Map<string, THREE.Mesh>();
  private particles: Particle[] = [];
  private lastTrailAt = 0;

  // Smooth camera tracking
  private camTarget = new THREE.Vector3(0, 0, 0);
  private camInitialized = false;
  private activeTheme: ThemeId = 'town';

  private constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'strongbow-3d-canvas';
    this.canvas.style.position = 'absolute';
    this.canvas.style.pointerEvents = 'none';
    this.canvas.style.zIndex = '0';
    this.canvas.style.display = 'none';

    const app = document.getElementById('app') ?? document.body;
    app.style.position = 'relative';
    app.insertBefore(this.canvas, app.firstChild);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8fd6ff);
    this.scene.fog = new THREE.Fog(0xbce8ff, 26, 68);

    // Narrow 34° FOV tilted tabletop lens = unmistakable Echoes of Wisdom miniature diorama look
    this.camera = new THREE.PerspectiveCamera(33, 16 / 9, 0.5, 140);

    this.hemiLight = new THREE.HemisphereLight(0x9be2ff, 0x7bc96f, 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff3d1, 2.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 55;
    const d = 16;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 6 pooled warm torch/lantern PointLights dynamically placed at nearest torches
    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight(0xffb85c, 0, 9.5, 1.6);
      this.scene.add(pl);
      this.torchLights.push(pl);
    }

    this.scene.add(this.entityGroup);

    window.addEventListener('resize', () => this.syncViewport());
  }

  setMode(mode: DioramaMode): void {
    if (this.mode === mode) {
      this.syncViewport();
      return;
    }
    this.mode = mode;

    if (mode === 'hidden') {
      this.canvas.style.display = 'none';
      this.stopMenuLoop();
      this.clearHeroSelectDiorama();
      return;
    }

    this.canvas.style.display = 'block';
    this.syncViewport();

    if (mode === 'menu') {
      this.stopMenuLoop();
      this.clearDungeonWorld();
      this.clearHeroSelectDiorama();
      this.ensureMenuDiorama();
      this.applyTheme('town', false);
      this.startMenuLoop();
    } else if (mode === 'hero-select') {
      this.stopMenuLoop();
      this.clearDungeonWorld();
      this.clearMenuDiorama();
      this.ensureHeroSelectDiorama();
      this.applyTheme('town', false);
      this.startHeroSelectLoop();
    } else {
      this.stopMenuLoop();
      this.clearMenuDiorama();
      this.clearHeroSelectDiorama();
    }
  }

  /** Match the 3D canvas CSS rect cleanly to Phaser's canvas (full rect on Menu, play-area rect in Dungeon). */
  syncViewport(): void {
    const app = document.getElementById('app');
    if (!app) return;
    const phaserCanvas = Array.from(app.querySelectorAll('canvas')).find((c) => c.id !== 'strongbow-3d-canvas');
    if (!phaserCanvas) return;

    const appRect = app.getBoundingClientRect();
    const pRect = phaserCanvas.getBoundingClientRect();
    if (pRect.width <= 0 || pRect.height <= 0) return;

    let left = pRect.left - appRect.left;
    let top = pRect.top - appRect.top;
    let width = pRect.width;
    let height = pRect.height;

    if (this.mode === 'hero-select') {
      left = 0;
      top = 0;
      width = appRect.width;
      height = appRect.height;
    } else if (this.mode === 'dungeon') {
      const scaleX = pRect.width / GAME_WIDTH;
      left += PLAY_AREA_X * scaleX;
      width = PLAY_AREA_WIDTH * scaleX;
      // Keep full height of Phaser canvas
      height = (GAME_HEIGHT / GAME_HEIGHT) * pRect.height;
    }

    this.canvas.style.left = `${Math.round(left)}px`;
    this.canvas.style.top = `${Math.round(top)}px`;
    this.canvas.style.width = `${Math.round(width)}px`;
    this.canvas.style.height = `${Math.round(height)}px`;

    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private applyTheme(theme: ThemeId, isInterior: boolean): void {
    this.activeTheme = theme;
    const pal = DIORAMA_THEMES[theme] ?? DIORAMA_THEMES.crypt;
    this.scene.background = new THREE.Color(isInterior ? 0x2c221d : pal.skyBg);
    this.scene.fog = new THREE.Fog(isInterior ? 0x3b2e26 : pal.fogColor, pal.fogNear, pal.fogFar);
    this.sunLight.color.setHex(pal.sunColor);
    this.sunLight.intensity = isInterior ? 1.55 : pal.sunIntensity;
    this.hemiLight.color.setHex(pal.hemiSky);
    this.hemiLight.groundColor.setHex(pal.hemiGround);
    this.hemiLight.intensity = isInterior ? 1.05 : pal.hemiIntensity;
  }

  // =========================================================================
  // LIVE ECHOES-OF-WISDOM MENU DIORAMA
  // =========================================================================
  private ensureMenuDiorama(): void {
    if (this.menuGroup) return;
    const g = new THREE.Group();
    this.menuGroup = g;
    this.menuFireflies = [];

    // Miniature floating grassy tabletop island
    const islandTop = new THREE.Mesh(
      new THREE.CylinderGeometry(7.8, 7.2, 0.9, 28),
      getToyMaterial(0x56c959, { roughness: 0.48, clearcoat: 0.25 })
    );
    islandTop.position.y = -0.45;
    islandTop.receiveShadow = true;
    g.add(islandTop);

    const islandSoil = new THREE.Mesh(
      new THREE.CylinderGeometry(7.1, 4.4, 2.2, 24),
      getToyMaterial(0x9a6b47, { roughness: 0.65, clearcoat: 0.1 })
    );
    islandSoil.position.y = -2.0;
    g.add(islandSoil);

    // Cobblestone winding path
    const cobbleMat = getToyMaterial(0xe8dcc4, { roughness: 0.5, clearcoat: 0.2 });
    const pathPts: [number, number][] = [
      [-4.2, 1.8], [-2.8, 1.5], [-1.4, 1.1], [0, 0.9], [1.4, 1.2], [2.7, 1.6], [3.9, 1.2],
    ];
    for (const [px, pz] of pathPts) {
      const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.12, 10), cobbleMat);
      stone.position.set(px, 0.04, pz);
      stone.receiveShadow = true;
      g.add(stone);
    }

    // Sparkling translucent miniature pond with white foam rim & lilypads
    const pondFoam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.35, 2.35, 0.08, 24),
      new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.85 })
    );
    pondFoam.position.set(2.4, 0.02, -1.6);
    g.add(pondFoam);

    const pond = new THREE.Mesh(
      new THREE.CylinderGeometry(2.15, 2.15, 0.12, 24),
      new THREE.MeshPhysicalMaterial({
        color: 0x2ec4f6,
        roughness: 0.1,
        clearcoat: 0.95,
        transparent: true,
        opacity: 0.82,
      })
    );
    pond.position.set(2.4, 0.05, -1.6);
    pond.receiveShadow = true;
    g.add(pond);
    this.menuWater = pond;

    for (const [lx, lz] of [[1.8, -1.2], [2.9, -2.1], [3.2, -1.1]]) {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.04, 12),
        getToyMaterial(0x4ade80, { roughness: 0.35, clearcoat: 0.45 })
      );
      pad.position.set(lx, 0.12, lz);
      g.add(pad);
    }

    // Cozy pitched-roof Echoes-of-Wisdom cottage
    const cottage = new THREE.Group();
    cottage.position.set(-2.9, 0, -1.8);
    cottage.rotation.y = 0.42;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.5, 1.9), getToyMaterial(0xfff4df, { roughness: 0.48, clearcoat: 0.2 }));
    walls.position.y = 0.75;
    walls.castShadow = true;
    walls.receiveShadow = true;
    cottage.add(walls);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.35, 4), getToyMaterial(0xe06448, { roughness: 0.36, clearcoat: 0.45 }));
    roof.position.y = 2.12;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    cottage.add(roof);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.88, 0.12), getToyMaterial(0x8c5328, { roughness: 0.42 }));
    door.position.set(0, 0.44, 0.94);
    cottage.add(door);

    for (const wx of [-0.68, 0.68]) {
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.36, 0.1),
        getToyMaterial(0xffe066, { emissive: 0xffc845, emissiveIntensity: 1.1, roughness: 0.2 })
      );
      win.position.set(wx, 0.85, 0.93);
      cottage.add(win);
    }

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.95, 0.36), getToyMaterial(0x94a3b8, { roughness: 0.55 }));
    chimney.position.set(0.65, 2.15, -0.35);
    chimney.castShadow = true;
    cottage.add(chimney);
    g.add(cottage);

    // Chunky glossy multi-puff trees framing the diorama
    const treeSpecs: [number, number, number, number][] = [
      [-5.1, -0.8, 1.15, 0x3bc454],
      [-4.2, -3.5, 1.3, 0x2fb04a],
      [-0.8, -4.4, 1.25, 0x4fd462],
      [4.8, -2.9, 1.15, 0x3bc454],
      [5.3, 0.6, 1.05, 0x62cf55],
      [-4.8, 3.2, 0.95, 0x4fd462],
      [3.9, 3.4, 1.0, 0x2fb04a],
    ];
    for (const [tx, tz, sc, col] of treeSpecs) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * sc, 0.25 * sc, 1.1 * sc, 10), getToyMaterial(0x8c5530, { roughness: 0.5 }));
      trunk.position.set(tx, 0.55 * sc, tz);
      trunk.castShadow = true;
      g.add(trunk);

      const puff1 = new THREE.Mesh(new THREE.SphereGeometry(0.85 * sc, 14, 12), getToyMaterial(col, { roughness: 0.36, clearcoat: 0.38 }));
      puff1.position.set(tx, 1.45 * sc, tz);
      puff1.castShadow = true;
      g.add(puff1);

      const puff2 = new THREE.Mesh(new THREE.SphereGeometry(0.58 * sc, 12, 10), getToyMaterial(0x68e06c, { roughness: 0.34, clearcoat: 0.4 }));
      puff2.position.set(tx + 0.38 * sc, 1.28 * sc, tz + 0.25 * sc);
      puff2.castShadow = true;
      g.add(puff2);
    }

    // Glowing dungeon portal arch in background center-right
    const portal = createPortalMesh();
    portal.group.position.set(0.1, 0, -3.5);
    portal.group.scale.setScalar(1.35);
    g.add(portal.group);
    this.menuPortalSwirl = portal.swirl;

    // Treasure chest & wildflowers
    const chest = createChestMesh(false);
    chest.group.position.set(-1.1, 0, 2.5);
    chest.group.rotation.y = 0.5;
    g.add(chest.group);

    const flowerColors = [0xffe066, 0xff7aa2, 0xffffff, 0x7dd3fc];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = 2.8 + (i % 4) * 1.1;
      const fl = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 6),
        getToyMaterial(flowerColors[i % flowerColors.length], { roughness: 0.3, clearcoat: 0.5 })
      );
      fl.position.set(Math.cos(a) * r, 0.11, Math.sin(a) * r);
      g.add(fl);
    }

    // Hero Warden archer figurine standing proudly with StrongBow
    const hero = createHeroFigurine('warden');
    hero.group.position.set(-2.1, 0, 2.35);
    hero.group.scale.setScalar(1.38);
    hero.group.rotation.y = 0.55;
    g.add(hero.group);
    this.menuHero = hero;

    // Warm golden floating fireflies
    for (let i = 0; i < 16; i++) {
      const ff = new THREE.Mesh(
        PARTICLE_GEO,
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffe87a : 0x99f6ff })
      );
      ff.position.set((Math.random() - 0.5) * 9, 0.8 + Math.random() * 2.4, (Math.random() - 0.5) * 7);
      g.add(ff);
      this.menuFireflies.push(ff);
    }

    this.scene.add(g);
    this.sunLight.position.set(9, 16, 10);
    this.sunLight.target.position.set(0, 0, 0);
  }

  private clearMenuDiorama(): void {
    if (!this.menuGroup) return;
    this.scene.remove(this.menuGroup);
    this.menuGroup = null;
    this.menuHero = null;
    this.menuFireflies = [];
    this.menuWater = null;
    this.menuPortalSwirl = null;
  }

  private startMenuLoop(): void {
    if (this.rafId !== null) return;
    this.menuStartTime = performance.now();
    const tick = (now: number) => {
      if (this.mode !== 'menu') {
        this.rafId = null;
        return;
      }
      const t = (now - this.menuStartTime) * 0.001;
      const swayX = Math.sin(t * 0.32) * 2.6;
      const swayZ = 12.2 + Math.cos(t * 0.25) * 0.8;
      this.camera.position.set(swayX, 9.6, swayZ);
      this.camera.lookAt(0, 0.55, -0.4);

      if (this.menuHero) {
        this.menuHero.bodyGroup.position.y = Math.abs(Math.sin(t * 2.4)) * 0.07;
        this.menuHero.group.rotation.y = 0.55 + Math.sin(t * 0.9) * 0.22;
      }
      if (this.menuWater) {
        this.menuWater.position.y = 0.05 + Math.sin(t * 2.2) * 0.015;
      }
      if (this.menuPortalSwirl) {
        this.menuPortalSwirl.rotation.z = t * 1.4;
      }
      for (let i = 0; i < this.menuFireflies.length; i++) {
        const ff = this.menuFireflies[i];
        ff.position.y = 0.85 + Math.sin(t * 1.6 + i) * 0.45 + (i % 3) * 0.4;
        ff.position.x += Math.sin(t * 0.7 + i * 2) * 0.004;
      }

      // Animate expanding 3D spell/crit ground rings
    for (let i = this.activeRings.length - 1; i >= 0; i--) {
      const r = this.activeRings[i];
      r.life -= 0.016;
      if (r.life <= 0) {
        this.entityGroup.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.activeRings.splice(i, 1);
      } else {
        const prog = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(0.25 + prog * r.maxScale);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.85;
      }
    }
    this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopMenuLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  // =========================================================================
  // LIVE HEARTHWATCH HERO-SELECT 3D KAYKIT TURNTABLE DIORAMA
  // =========================================================================
  setHeroSelectClass(classId: HeroClassId): void {
    this.heroSelectClass = classId;
    if (this.mode !== 'hero-select') return;
    this.ensureHeroSelectDiorama();
    this.rebuildHeroSelectModel(classId);
  }

  nudgeHeroSelectRotation(deltaRad: number): void {
    this.heroSelectUserRot += deltaRad;
    this.heroSelectLastDragAt = performance.now();
  }

  private ensureHeroSelectDiorama(): void {
    if (this.heroSelectGroup) return;

    // Preload all 5 KayKit Adventurer models + Hearthwatch background cottages
    void Models.preload([
      'chars/Knight.glb',
      'chars/Barbarian.glb',
      'chars/Mage.glb',
      'chars/Rogue.glb',
      'chars/Rogue_Hooded.glb',
      'town/building_tavern_yellow.gltf',
      'town/building_home_A_blue.gltf',
      'town/building_home_A_red.gltf',
      'town/building_windmill_yellow.gltf',
      'town/building_tower_A_blue.gltf',
      'town/tree_single_A.gltf',
      'town/tree_single_B.gltf',
      'town/fence_wood_straight.gltf',
      'town/barrel.gltf',
      'town/flag_red.gltf',
      'town/flag_blue.gltf',
    ]);

    const g = new THREE.Group();
    this.heroSelectGroup = g;
    this.heroSelectFireflies = [];
    this.heroSelectMotes = [];

    // Sunlit Hearthwatch meadow ground plane extending behind the pedestal
    const meadow = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 16, 1.4, 36),
      getToyMaterial(0x58c95a, { roughness: 0.52, clearcoat: 0.2 })
    );
    meadow.position.y = -0.95;
    meadow.receiveShadow = true;
    g.add(meadow);

    // Subtle rolling sunny hills in the far background
    const hillSpecs: [number, number, number, number, number][] = [
      [-9.5, -8.5, 5.2, 2.2, 0x4cc052],
      [0.5, -11.5, 6.5, 2.8, 0x46b84c],
      [10.2, -7.8, 5.0, 2.1, 0x52c757],
    ];
    for (const [hx, hz, hr, hh, hc] of hillSpecs) {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(hr, 18, 12),
        getToyMaterial(hc, { roughness: 0.58, clearcoat: 0.12 })
      );
      hill.scale.set(1.25, hh / hr, 0.9);
      hill.position.set(hx, -0.5, hz);
      hill.receiveShadow = true;
      g.add(hill);
    }

    // Winding warm cobblestone path leading from the hero pedestal into Hearthwatch Town
    const pathCobbleMat = getToyMaterial(0xe7d9be, { roughness: 0.54, clearcoat: 0.16 });
    const pathStones: [number, number, number][] = [
      [0.0, -2.5, 0.72],
      [0.4, -3.5, 0.68],
      [-0.3, -4.5, 0.75],
      [0.2, -5.6, 0.7],
      [-0.5, -6.7, 0.65],
      [-2.6, -2.1, 0.58],
      [2.6, -2.0, 0.58],
    ];
    for (const [px, pz, pr] of pathStones) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr * 1.06, 0.12, 10), pathCobbleMat);
      st.position.set(px, -0.22, pz);
      st.receiveShadow = true;
      g.add(st);
    }

    // ---- CHARMING MINIATURE COBBLESTONE & GRASS HERO TURNTABLE PEDESTAL ----
    const turntable = new THREE.Group();
    turntable.position.set(0, 0, 0);
    g.add(turntable);
    this.heroSelectTurntable = turntable;

    // Chunky warm timber outer plinth
    const timberBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.08, 2.26, 0.36, 32),
      getToyMaterial(0x8c552b, { roughness: 0.48, clearcoat: 0.25 })
    );
    timberBase.position.y = -0.14;
    timberBase.castShadow = true;
    timberBase.receiveShadow = true;
    turntable.add(timberBase);

    // Carved warm sandstone curb ring
    const stoneCurb = new THREE.Mesh(
      new THREE.CylinderGeometry(1.88, 1.98, 0.26, 28),
      getToyMaterial(0xd9ccb2, { roughness: 0.52, clearcoat: 0.22 })
    );
    stoneCurb.position.y = 0.08;
    stoneCurb.castShadow = true;
    stoneCurb.receiveShadow = true;
    turntable.add(stoneCurb);

    // Mossy cobblestone top disc
    const topDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.66, 1.72, 0.16, 24),
      getToyMaterial(0xeae0c8, { roughness: 0.46, clearcoat: 0.24 })
    );
    topDisc.position.y = 0.18;
    topDisc.receiveShadow = true;
    turntable.add(topDisc);

    // Decorative individual cobblestone pavers around the pedestal top
    const paverMatA = getToyMaterial(0xdccfb4, { roughness: 0.5, clearcoat: 0.2 });
    const paverMatB = getToyMaterial(0xcabca0, { roughness: 0.54, clearcoat: 0.16 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const paver = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.31, 0.07, 7),
        i % 2 === 0 ? paverMatA : paverMatB
      );
      paver.position.set(Math.cos(a) * 1.18, 0.24, Math.sin(a) * 1.18);
      paver.rotation.y = a;
      paver.receiveShadow = true;
      turntable.add(paver);
    }

    // Lush grass tufts & colorful wildflowers hugging the cobblestone rim
    const tuftMat = getToyMaterial(0x4ade80, { roughness: 0.42, clearcoat: 0.28 });
    const flowerPalette = [0xffe066, 0xff7aa2, 0xffffff, 0x7dd3fc, 0xfbbf24];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.15;
      const r = 1.76 + (i % 2) * 0.16;
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), tuftMat);
      tuft.scale.set(1.2, 0.65, 1.0);
      tuft.position.set(Math.cos(a) * r, 0.12, Math.sin(a) * r);
      turntable.add(tuft);

      if (i % 2 === 0) {
        const fl = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 7, 6),
          getToyMaterial(flowerPalette[i % flowerPalette.length], { roughness: 0.25, clearcoat: 0.55 })
        );
        fl.position.set(Math.cos(a + 0.08) * (r + 0.05), 0.25, Math.sin(a + 0.08) * (r + 0.05));
        turntable.add(fl);
      }
    }

    // Glowing class-tinted magic ring inlaid on the pedestal
    const ringMat = new THREE.MeshBasicMaterial({
      color: CLASS_HUD_COLORS[this.heroSelectClass] ?? 0x60a5fa,
      transparent: true,
      opacity: 0.85,
    });
    this.heroSelectRingMat = ringMat;
    const magicRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.055, 10, 36), ringMat);
    magicRing.rotation.x = Math.PI / 2;
    magicRing.position.y = 0.27;
    turntable.add(magicRing);

    // Expanding swap burst ring (animates outward on hero change)
    const burstMat = new THREE.MeshBasicMaterial({
      color: 0xffe87a,
      transparent: true,
      opacity: 0,
    });
    const burst = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.06, 8, 32), burstMat);
    burst.rotation.x = Math.PI / 2;
    burst.position.y = 0.34;
    turntable.add(burst);
    this.heroSelectSwapBurst = burst;

    // Orbiting class-colored magical motes around the hero
    for (let i = 0; i < 6; i++) {
      const mote = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.075, 0),
        new THREE.MeshBasicMaterial({ color: 0xffe87a, transparent: true, opacity: 0.9 })
      );
      g.add(mote);
      this.heroSelectMotes.push(mote);
    }

    // Slot where the live KayKit 3D Hero stands on top of the cobblestone pedestal
    const modelSlot = new THREE.Group();
    modelSlot.position.set(0, 0.26, 0);
    turntable.add(modelSlot);
    this.heroSelectModelSlot = modelSlot;

    // ---- HEARTHWATCH TOWN SCENERY ARC IN THE BACKGROUND ----
    const townScenery: { path: string; x: number; z: number; rotY: number; h: number }[] = [
      { path: 'town/building_tavern_yellow.gltf', x: -5.4, z: -4.8, rotY: 0.55, h: 3.4 },
      { path: 'town/building_home_A_blue.gltf', x: -2.0, z: -7.2, rotY: 0.18, h: 2.8 },
      { path: 'town/building_windmill_yellow.gltf', x: 5.8, z: -6.4, rotY: -0.5, h: 4.5 },
      { path: 'town/building_tower_A_blue.gltf', x: -7.8, z: -2.2, rotY: 0.8, h: 4.0 },
      { path: 'town/tree_single_A.gltf', x: -3.6, z: -2.6, rotY: 0.4, h: 2.3 },
      { path: 'town/tree_single_B.gltf', x: 3.7, z: -3.1, rotY: -0.6, h: 2.4 },
      { path: 'town/tree_single_A.gltf', x: 6.8, z: -1.8, rotY: 1.1, h: 2.5 },
      { path: 'town/tree_single_B.gltf', x: -6.2, z: 0.6, rotY: -0.3, h: 2.2 },
      { path: 'town/fence_wood_straight.gltf', x: -2.8, z: -1.3, rotY: 0.45, h: 0.8 },
      { path: 'town/fence_wood_straight.gltf', x: 2.9, z: -1.4, rotY: -0.45, h: 0.8 },
      { path: 'town/barrel.gltf', x: -2.4, z: -0.5, rotY: 0.2, h: 0.72 },
      { path: 'town/flag_blue.gltf', x: -2.6, z: -3.6, rotY: 0.3, h: 1.9 },
      { path: 'town/flag_red.gltf', x: 2.6, z: -3.6, rotY: -0.3, h: 1.9 },
    ];
    for (const prop of townScenery) {
      const holder = new THREE.Group();
      holder.position.set(prop.x, -0.25, prop.z);
      g.add(holder);
      Models.attachStatic(holder, prop.path, { targetHeight: prop.h, rotY: prop.rotY });
    }

    // Glowing Hearthwatch Realm Portal softly swirling in the background
    const portal = createPortalMesh();
    portal.group.position.set(2.3, -0.25, -5.8);
    portal.group.rotation.y = -0.35;
    portal.group.scale.setScalar(1.15);
    g.add(portal.group);
    this.heroSelectPortalSwirl = portal.swirl;

    // Warm golden floating fireflies across the meadow
    for (let i = 0; i < 18; i++) {
      const ff = new THREE.Mesh(
        PARTICLE_GEO,
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffe87a : 0x99f6ff })
      );
      ff.position.set((Math.random() - 0.5) * 11, 0.7 + Math.random() * 2.8, -1.5 + (Math.random() - 0.5) * 7);
      g.add(ff);
      this.heroSelectFireflies.push(ff);
    }

    // Warm golden-hour rim backlight + soft pedestal glow light
    const rimLight = new THREE.DirectionalLight(0xffd27d, 1.8);
    rimLight.position.set(-5, 6.5, -5.5);
    g.add(rimLight);
    this.heroSelectRimLight = rimLight;

    const glowLight = new THREE.PointLight(CLASS_HUD_COLORS[this.heroSelectClass] ?? 0x60a5fa, 2.2, 6.5, 1.5);
    glowLight.position.set(0, 1.3, 1.4);
    g.add(glowLight);
    this.heroSelectGlowLight = glowLight;

    this.scene.add(g);
    this.sunLight.position.set(7.5, 13.5, 9.5);
    this.sunLight.target.position.set(0, 0.9, 0);

    this.rebuildHeroSelectModel(this.heroSelectClass);
  }

  private rebuildHeroSelectModel(classId: HeroClassId): void {
    if (!this.heroSelectModelSlot) return;
    const token = ++this.heroSelectLoadToken;

    // Clear previous hero model cleanly
    this.heroSelectAnim = null;
    while (this.heroSelectModelSlot.children.length > 0) {
      this.heroSelectModelSlot.remove(this.heroSelectModelSlot.children[0]);
    }

    const colorHex = CLASS_HUD_COLORS[classId] ?? 0x60a5fa;
    if (this.heroSelectRingMat) this.heroSelectRingMat.color.setHex(colorHex);
    if (this.heroSelectGlowLight) this.heroSelectGlowLight.color.setHex(colorHex);
    for (let i = 0; i < this.heroSelectMotes.length; i++) {
      const mat = this.heroSelectMotes[i].material as THREE.MeshBasicMaterial;
      mat.color.setHex(i % 2 === 0 ? colorHex : 0xffe87a);
    }
    if (this.heroSelectSwapBurst) {
      (this.heroSelectSwapBurst.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    }

    // Trigger smooth spring pop-in & sparkle ring burst
    this.heroSelectSwapT = 0;
    this.heroSelectModelSlot.scale.setScalar(0.68);

    // Instant cute figurine placeholder that hides automatically the moment KayKit GLB attaches
    const fallback = createHeroFigurine(classId);
    fallback.group.scale.setScalar(1.55);
    this.heroSelectModelSlot.add(fallback.group);

    const glbPath = heroGlbFor(classId);
    Models.attachCharacter(this.heroSelectModelSlot, glbPath, {
      targetHeight: 2.38,
      rotY: 0,
      hideOnLoad: fallback.group,
      onReady: (handle) => {
        if (token !== this.heroSelectLoadToken) return;
        this.heroSelectAnim = handle;
        handle.play('idle');
      },
    });
  }

  private startHeroSelectLoop(): void {
    if (this.rafId !== null) return;
    let lastTime = performance.now();
    this.menuStartTime = lastTime;

    const tick = (now: number) => {
      if (this.mode !== 'hero-select') {
        this.rafId = null;
        return;
      }
      const dt = Math.min(0.05, (now - lastTime) * 0.001);
      lastTime = now;
      const t = (now - this.menuStartTime) * 0.001;

      // Update KayKit character idle AnimationMixer
      if (this.heroSelectAnim) {
        this.heroSelectAnim.mixer.update(dt);
      }

      // Gentle auto-rotation unless the user just dragged the turntable
      if (now - this.heroSelectLastDragAt > 1400) {
        this.heroSelectAutoRot += dt * 0.38;
      }

      if (this.heroSelectModelSlot) {
        // Spring pop-in animation on hero switch
        if (this.heroSelectSwapT < 1) {
          this.heroSelectSwapT = Math.min(1, this.heroSelectSwapT + dt * 3.6);
          const p = this.heroSelectSwapT;
          // Overshoot ease-out
          const spring = 1 - Math.pow(1 - p, 3) * Math.cos(p * Math.PI * 1.35);
          this.heroSelectModelSlot.scale.setScalar(0.68 + 0.32 * spring);
        } else {
          this.heroSelectModelSlot.scale.setScalar(1);
        }
        // Subtle idle breathing / bobbing & turntable rotation
        this.heroSelectModelSlot.position.y = 0.26 + Math.sin(t * 2.5) * 0.045;
        this.heroSelectModelSlot.rotation.y =
          this.heroSelectUserRot + Math.sin(this.heroSelectAutoRot) * 0.65 + (1 - this.heroSelectSwapT) * 1.35;
      }

      // Expanding sparkle ring burst on hero swap
      if (this.heroSelectSwapBurst) {
        const bMat = this.heroSelectSwapBurst.material as THREE.MeshBasicMaterial;
        if (this.heroSelectSwapT < 1) {
          const p = this.heroSelectSwapT;
          this.heroSelectSwapBurst.scale.setScalar(0.6 + p * 1.25);
          bMat.opacity = (1 - p) * 0.9;
        } else {
          bMat.opacity = 0;
        }
      }

      // Orbiting class motes
      for (let i = 0; i < this.heroSelectMotes.length; i++) {
        const m = this.heroSelectMotes[i];
        const a = t * 1.25 + (i / this.heroSelectMotes.length) * Math.PI * 2;
        const r = 1.25 + Math.sin(t * 2 + i) * 0.12;
        m.position.set(Math.cos(a) * r, 0.7 + ((i % 3) * 0.55) + Math.sin(t * 2.4 + i) * 0.16, Math.sin(a) * r);
        m.rotation.y = t * 2.2 + i;
      }

      if (this.heroSelectPortalSwirl) {
        this.heroSelectPortalSwirl.rotation.z = t * 1.4;
      }

      for (let i = 0; i < this.heroSelectFireflies.length; i++) {
        const ff = this.heroSelectFireflies[i];
        ff.position.y = 0.9 + Math.sin(t * 1.4 + i) * 0.42 + (i % 3) * 0.45;
      }

      // Responsive camera framing:
      // Desktop/landscape frames the pedestal in left-center; portrait phone centers it in the upper showcase window
      const isLandscape = this.camera.aspect >= 1.12;
      if (isLandscape) {
        const swayX = Math.sin(t * 0.35) * 0.25;
        this.camera.position.set(1.45 + swayX, 3.05, 7.6);
        this.camera.lookAt(1.45, 0.98, 0);
      } else {
        const swayX = Math.sin(t * 0.35) * 0.18;
        this.camera.position.set(swayX, 3.65, 10.7);
        this.camera.lookAt(0, -0.82, 0);
      }

      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private clearHeroSelectDiorama(): void {
    this.heroSelectLoadToken++;
    this.heroSelectAnim = null;
    if (!this.heroSelectGroup) return;
    this.scene.remove(this.heroSelectGroup);
    this.heroSelectGroup = null;
    this.heroSelectTurntable = null;
    this.heroSelectModelSlot = null;
    this.heroSelectRingMat = null;
    this.heroSelectGlowLight = null;
    this.heroSelectRimLight = null;
    this.heroSelectSwapBurst = null;
    this.heroSelectPortalSwirl = null;
    this.heroSelectFireflies = [];
    this.heroSelectMotes = [];
  }

  // =========================================================================
  // LIVE GAMEPLAY DIORAMA
  // =========================================================================
  loadLevel(level: LevelData): void {
    void Models.preload(level.town || level.overworld ? CORE_TOWN_MODELS : CORE_DUNGEON_MODELS);
    this.setMode('dungeon');
    if (this.currentLevelId === level.id && this.builtWorld) return;

    this.clearDungeonWorld();
    this.currentLevelId = level.id;
    const theme: ThemeId = level.theme ?? (level.town || level.overworld ? 'town' : 'crypt');
    this.applyTheme(theme, !!level.interior);

    this.builtWorld = buildDioramaWorld(level);
    this.scene.add(this.builtWorld.group);
    this.camInitialized = false;
  }

  private clearDungeonWorld(): void {
    if (this.builtWorld) {
      this.scene.remove(this.builtWorld.group);
      this.builtWorld.dispose();
      this.builtWorld = null;
    }
    this.currentLevelId = null;
    this.entityGroup.clear();
    this.heroes.clear();
    this.enemies.clear();
    this.generators.clear();
    this.npcs.clear();
    this.chests.clear();
    this.shrines.clear();
    this.doors.clear();
    this.pickups.clear();
    this.portals.clear();
    this.breakables.clear();
    this.projectiles.clear();
    this.groundZones.clear();
    this.particles = [];
    for (const pl of this.torchLights) pl.intensity = 0;
  }

  private activeRings: { mesh: THREE.Mesh; life: number; maxLife: number; maxScale: number }[] = [];

  /** Project a 2D game-world coordinate (px) + 3D elevation (tiles) into Phaser logical screen coordinates. */
  public projectWorldToScreen(worldX: number, worldY: number, elevationY = 1.25): { x: number; y: number } {
    const v = new THREE.Vector3(worldX / TILE_SIZE, elevationY, worldY / TILE_SIZE);
    v.project(this.camera);
    const sx = ((v.x + 1) * 0.5) * PLAY_AREA_WIDTH;
    const sy = ((1 - v.y) * 0.5) * GAME_HEIGHT;
    return { x: sx, y: sy };
  }

  /** Public 3D particle burst for spells, arrows, sword slashes, crits, and dummy hits. */
  public spawnSpellBurst(worldX: number, worldY: number, color: number, count = 10, speed = 3.0): void {
    this.spawnBurst(worldX / TILE_SIZE, 0.55, worldY / TILE_SIZE, color, count, speed);
  }

  /** Expanding glowing 3D ground shockwave ring for spells, crits, and AoE casts. */
  public spawnRing(worldX: number, worldY: number, radiusTiles = 1.5, color = 0xffd24a): void {
    const geo = new THREE.RingGeometry(0.65, 1.0, 24);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(worldX / TILE_SIZE, 0.08, worldY / TILE_SIZE);
    mesh.scale.setScalar(0.2);
    this.entityGroup.add(mesh);
    this.activeRings.push({ mesh, life: 0.36, maxLife: 0.36, maxScale: radiusTiles });
  }

  private spawnBurst(x: number, y: number, z: number, color: number, count = 6, speed = 2.4): void {
    if (this.particles.length > 140) return;
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(PARTICLE_GEO, mat);
      m.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.entityGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(a) * sp,
        vy: 1.4 + Math.random() * 2.2,
        vz: Math.sin(a) * sp,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
      });
    }
  }

  renderFrame(state: DioramaFrameState): void {
    if (this.mode !== 'dungeon') return;
    const t = state.time * 0.001;
    const dt = Math.min(state.dt * 0.001, 0.05);

    // 1. Smooth tabletop Echoes-of-Wisdom camera follow (~52° pitch)
    const tx = state.camX / TILE_SIZE;
    const tz = state.camY / TILE_SIZE;
    if (!this.camInitialized) {
      this.camTarget.set(tx, 0, tz);
      this.camInitialized = true;
    } else {
      const lerp = 1 - Math.exp(-9 * dt);
      this.camTarget.x += (tx - this.camTarget.x) * lerp;
      this.camTarget.z += (tz - this.camTarget.z) * lerp;
    }

    const camHeight = 12.6;
    const camBack = 11.8;
    this.camera.position.set(this.camTarget.x, camHeight, this.camTarget.z + camBack);
    this.camera.lookAt(this.camTarget.x, 0.3, this.camTarget.z - 0.3);

    // Keep golden sun shadow frustum centered on the action
    this.sunLight.position.set(this.camTarget.x + 11, 20, this.camTarget.z + 10);
    this.sunLight.target.position.copy(this.camTarget);
    this.sunLight.target.updateMatrixWorld();

    // Update 6 nearest dynamic torch PointLights with warm cozy flicker
    if (this.builtWorld && this.builtWorld.torchPositions.length > 0) {
      const pal = DIORAMA_THEMES[this.activeTheme] ?? DIORAMA_THEMES.crypt;
      const sorted = this.builtWorld.torchPositions
        .map((p) => ({ p, d2: (p.x - this.camTarget.x) ** 2 + (p.z - this.camTarget.z) ** 2 }))
        .sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < this.torchLights.length; i++) {
        const pl = this.torchLights[i];
        const entry = sorted[i];
        if (entry && entry.d2 < 240) {
          pl.position.copy(entry.p);
          pl.color.setHex(pal.torchColor);
          pl.intensity = pal.torchIntensity * (0.9 + Math.sin(t * 9 + i * 2.1) * 0.12);
        } else {
          pl.intensity = 0;
        }
      }
    }

    // Gentle water & lava shimmer
    if (this.builtWorld) {
      for (const w of this.builtWorld.waterMeshes) {
        w.position.y = Math.sin(t * 2.4) * 0.02;
      }
      for (const l of this.builtWorld.lavaMeshes) {
        l.position.y = Math.sin(t * 3.1) * 0.022;
      }
      this.builtWorld.updateScenery?.(t);
    }

    // 2. Sync Heroes
    const seenHeroes = new Set<string>();
    for (const h of state.heroes) {
      seenHeroes.add(h.id);
      let rig = this.heroes.get(h.id);
      if (!rig || rig.classId !== h.classId) {
        if (rig) this.entityGroup.remove(rig.group);
        rig = createHeroFigurine(h.classId, h.isSummon);
        this.heroes.set(h.id, rig);
        this.entityGroup.add(rig.group);
      }
      const wx = h.x / TILE_SIZE;
      const wz = h.y / TILE_SIZE;
      rig.group.position.set(wx, 0, wz);
      rig.group.visible = h.alive;

      // Facing rotation
      let targetYaw = 0;
      if (h.aimAngle !== undefined) {
        targetYaw = Math.atan2(Math.cos(h.aimAngle), Math.sin(h.aimAngle));
      } else if (Math.hypot(h.vx, h.vy) > 6) {
        targetYaw = Math.atan2(h.vx, h.vy);
      } else {
        targetYaw = h.facing === 'up' ? Math.PI : h.facing === 'left' ? -Math.PI / 2 : h.facing === 'right' ? Math.PI / 2 : 0;
      }
      rig.group.rotation.y = targetYaw;

      // Bouncy toy walk bob, foot swing & dynamic dash/roll tilt
      const speed = Math.hypot(h.vx, h.vy);
      const moving = speed > 8;
      if (moving) {
        const phase = t * 14;
        rig.bodyGroup.position.y = Math.abs(Math.sin(phase)) * 0.12;
        rig.leftFoot.position.z = Math.sin(phase) * 0.12;
        rig.rightFoot.position.z = -Math.sin(phase) * 0.12;
        // Lean forward cleanly during sprint/dash + puff dust motes
        rig.bodyGroup.rotation.x = speed > 200 ? 0.34 : 0.09;
        if (speed > 200 && Math.random() < 0.35) {
          this.spawnBurst(wx, 0.12, wz, 0xfef3c7, 2, 1.2);
        }
      } else {
        rig.bodyGroup.position.y = Math.sin(t * 3.2) * 0.025;
        rig.leftFoot.position.z *= 0.8;
        rig.rightFoot.position.z *= 0.8;
        rig.bodyGroup.rotation.x *= 0.8;
      }

      // Bow pull / weapon swing feedback
      if (h.isAttacking) {
        const p = h.attackProgress ?? 0.5;
        if (rig.bowGroup && rig.arrowMesh) {
          rig.bowGroup.position.z = 0.24 - Math.sin(p * Math.PI) * 0.07;
          rig.arrowMesh.position.z = 0.12 - Math.sin(p * Math.PI) * 0.14;
        } else {
          rig.weaponArm.rotation.x = -Math.sin(p * Math.PI) * 1.15;
        }
      } else {
        rig.weaponArm.rotation.x *= 0.8;
        if (rig.bowGroup && rig.arrowMesh) {
          rig.bowGroup.position.z = 0.2;
          rig.arrowMesh.position.z = 0.12;
        }
      }

      // HP bar on damaged heroes/companions
      const ratio = h.maxHp > 0 ? Math.max(0, Math.min(1, h.hp / h.maxHp)) : 1;
      rig.hpBarGroup.visible = ratio < 0.99 && h.alive;
      if (rig.hpBarGroup.visible) {
        rig.hpBarGroup.lookAt(this.camera.position);
        rig.hpBarFill.scale.x = Math.max(0.01, ratio);
        rig.hpBarFill.position.x = -(1 - ratio) * 0.445;
      }
    }
    for (const [id, rig] of this.heroes) {
      if (!seenHeroes.has(id)) {
        this.entityGroup.remove(rig.group);
        this.heroes.delete(id);
      }
    }

    // 3. Sync Enemies & Bosses
    const seenEnemies = new Set<string>();
    for (const e of state.enemies) {
      if (!e.alive) continue;
      seenEnemies.add(e.id);
      let rig = this.enemies.get(e.id);
      if (!rig || rig.enemyId !== e.enemyId) {
        if (rig) this.entityGroup.remove(rig.group);
        rig = createEnemyFigurine(e.enemyId, e.isBoss, !!e.isDummy);
        this.enemies.set(e.id, rig);
        this.entityGroup.add(rig.group);
      }
      const wx = e.x / TILE_SIZE;
      const wz = e.y / TILE_SIZE;
      rig.group.position.set(wx, 0, wz);
      const eMoving = Math.hypot(e.vx, e.vy) > 4;
      if (eMoving) {
        rig.group.rotation.y = Math.atan2(e.vx, e.vy);
      }
      if (rig.animHandle) {
        rig.animHandle.play(eMoving ? 'run' : 'idle');
        rig.animHandle.mixer.update(dt);
      }
      rig.bodyGroup.position.y = rig.isFloater
        ? 0.18 + Math.sin(t * 4.5 + wx) * 0.12
        : Math.abs(Math.sin(t * 10 + wx)) * (Math.hypot(e.vx, e.vy) > 5 ? 0.1 : 0.02);
      const baseS = e.isBoss ? 1.65 : 0.96;
      if (e.hurtFlash) {
        rig.bodyGroup.scale.set(baseS * 1.26, baseS * 0.76, baseS * 1.26);
        rig.bodyGroup.rotation.z = Math.sin(t * 48) * (e.isDummy ? 0.28 : 0.14);
      } else {
        rig.bodyGroup.scale.x += (baseS - rig.bodyGroup.scale.x) * 0.25;
        rig.bodyGroup.scale.y += (baseS - rig.bodyGroup.scale.y) * 0.25;
        rig.bodyGroup.scale.z += (baseS - rig.bodyGroup.scale.z) * 0.25;
        rig.bodyGroup.rotation.z *= 0.8;
      }

      if (rig.bossRing) {
        rig.bossRing.rotation.z = t * 1.4;
      }

      const ratio = e.maxHp > 0 ? Math.max(0, Math.min(1, e.hp / e.maxHp)) : 1;
      rig.hpBarGroup.visible = e.isBoss || ratio < 0.99;
      if (rig.hpBarGroup.visible) {
        rig.hpBarGroup.lookAt(this.camera.position);
        rig.hpBarFill.scale.x = Math.max(0.01, ratio);
        rig.hpBarFill.position.x = -(1 - ratio) * 0.445;
      }
    }
    for (const [id, rig] of this.enemies) {
      if (!seenEnemies.has(id)) {
        // Sparkle burst on enemy defeat!
        this.spawnBurst(rig.group.position.x, 0.55, rig.group.position.z, 0xffe066, 8, 2.8);
        this.entityGroup.remove(rig.group);
        this.enemies.delete(id);
      }
    }

    // 4. Sync Generators
    const seenGens = new Set<string>();
    for (const g of state.generators) {
      if (!g.alive) continue;
      seenGens.add(g.id);
      let rig = this.generators.get(g.id);
      if (!rig) {
        rig = createGeneratorMesh();
        this.generators.set(g.id, rig);
        this.entityGroup.add(rig.group);
      }
      rig.group.position.set(g.x / TILE_SIZE, 0, g.y / TILE_SIZE);
      rig.ring.rotation.y = t * 2.2;
      rig.ring.rotation.x = Math.sin(t * 1.5) * 0.4;
      rig.core.rotation.y = -t * 1.8;
      rig.core.position.y = 0.82 + Math.sin(t * 3.5) * 0.08;
      const ratio = g.maxHp > 0 ? Math.max(0, Math.min(1, g.hp / g.maxHp)) : 1;
      rig.hpBarGroup.visible = ratio < 0.99;
      if (rig.hpBarGroup.visible) {
        rig.hpBarGroup.lookAt(this.camera.position);
        rig.hpBarFill.scale.x = Math.max(0.01, ratio);
        rig.hpBarFill.position.x = -(1 - ratio) * 0.445;
      }
    }
    for (const [id, rig] of this.generators) {
      if (!seenGens.has(id)) {
        this.spawnBurst(rig.group.position.x, 0.8, rig.group.position.z, 0xc084fc, 12, 3.2);
        this.entityGroup.remove(rig.group);
        this.generators.delete(id);
      }
    }

    // 5. Sync NPCs, Merchants, Birds, Butterflies, Wisp
    const seenNpcs = new Set<string>();
    for (const n of state.npcs) {
      seenNpcs.add(n.id);
      let mesh = this.npcs.get(n.id);
      if (!mesh) {
        mesh = createNpcFigurine(n.kind, n.variant);
        this.npcs.set(n.id, mesh);
        this.entityGroup.add(mesh);
      }
      const wx = n.x / TILE_SIZE;
      const wz = n.y / TILE_SIZE;
      mesh.position.set(wx, n.kind === 'butterfly' || n.kind === 'wisp' ? Math.sin(t * 6 + wx) * 0.14 : 0, wz);
      if (Math.hypot(n.vx, n.vy) > 2) {
        mesh.rotation.y = Math.atan2(n.vx, n.vy);
      }
    }
    for (const [id, mesh] of this.npcs) {
      if (!seenNpcs.has(id)) {
        this.entityGroup.remove(mesh);
        this.npcs.delete(id);
      }
    }

    // 6. Sync Chests (smooth hinged lid open + golden sparkle!)
    const seenChests = new Set<string>();
    for (const c of state.chests) {
      seenChests.add(c.id);
      let rig = this.chests.get(c.id);
      if (!rig) {
        rig = createChestMesh(c.locked);
        this.chests.set(c.id, rig);
        this.entityGroup.add(rig.group);
      }
      rig.group.position.set(c.x / TILE_SIZE, 0, c.y / TILE_SIZE);
      if (c.opened && !rig.opened) {
        rig.opened = true;
        this.spawnBurst(c.x / TILE_SIZE, 0.55, c.y / TILE_SIZE, 0xffd24a, 10, 2.6);
      }
      const targetAngle = c.opened ? -Math.PI * 0.65 : 0;
      rig.lidPivot.rotation.x += (targetAngle - rig.lidPivot.rotation.x) * Math.min(1, dt * 10);
    }
    for (const [id, rig] of this.chests) {
      if (!seenChests.has(id)) {
        this.entityGroup.remove(rig.group);
        this.chests.delete(id);
      }
    }

    // 7. Sync Shrines
    const seenShrines = new Set<string>();
    for (const s of state.shrines) {
      seenShrines.add(s.id);
      let rig = this.shrines.get(s.id);
      if (!rig) {
        rig = createShrineMesh();
        this.shrines.set(s.id, rig);
        this.entityGroup.add(rig.group);
      }
      rig.group.position.set(s.x / TILE_SIZE, 0, s.y / TILE_SIZE);
      rig.crystal.rotation.y = t * 1.8;
      rig.crystal.position.y = 1.08 + Math.sin(t * 3) * 0.08;
      rig.crystal.visible = !s.used;
    }
    for (const [id, rig] of this.shrines) {
      if (!seenShrines.has(id)) {
        this.entityGroup.remove(rig.group);
        this.shrines.delete(id);
      }
    }

    // 8. Sync Locked Doors
    const seenDoors = new Set<string>();
    for (const d of state.lockedDoors) {
      if (d.open) continue;
      seenDoors.add(d.id);
      let m = this.doors.get(d.id);
      if (!m) {
        m = createLockedDoorMesh();
        this.doors.set(d.id, m);
        this.entityGroup.add(m);
      }
      m.position.set(d.x / TILE_SIZE, 0, d.y / TILE_SIZE);
    }
    for (const [id, m] of this.doors) {
      if (!seenDoors.has(id)) {
        this.entityGroup.remove(m);
        this.doors.delete(id);
      }
    }

    // 9. Sync Pickups (floating & spinning glossy collectibles)
    const seenPickups = new Set<string>();
    for (const p of state.pickups) {
      seenPickups.add(p.id);
      let m = this.pickups.get(p.id);
      if (!m) {
        m = createPickupMesh(p.kind);
        this.pickups.set(p.id, m);
        this.entityGroup.add(m);
      }
      const wx = p.x / TILE_SIZE;
      const wz = p.y / TILE_SIZE;
      m.position.set(wx, Math.sin(t * 4.2 + wx) * 0.08, wz);
      m.rotation.y = t * 2.4;
    }
    for (const [id, m] of this.pickups) {
      if (!seenPickups.has(id)) {
        this.spawnBurst(m.position.x, 0.45, m.position.z, 0xffe066, 5, 2.0);
        this.entityGroup.remove(m);
        this.pickups.delete(id);
      }
    }

    // 10. Sync Portals (color-coded swirling vortex + floating crystal beacon + 3D realm plaque)
    const seenPortals = new Set<string>();
    for (const p of state.portals) {
      seenPortals.add(p.id);
      let rig = this.portals.get(p.id);
      if (!rig) {
        const plaque = p.isReturn
          ? '↑ HEARTHWATCH'
          : (p.numeral ? `${p.numeral} · ${p.label}` : p.label) + (p.cleared ? ' ✓' : '');
        rig = createPortalMesh(p.color ?? 0xa855f7, plaque);
        this.portals.set(p.id, rig);
        this.entityGroup.add(rig.group);
      }
      rig.group.position.set(p.x / TILE_SIZE, 0, p.y / TILE_SIZE);
      rig.swirl.rotation.z = t * 2.4;
      rig.outerRing.rotation.z = -t * 1.4;
      const s = 0.94 + Math.sin(t * 4 + p.x) * 0.06;
      rig.swirl.scale.set(s, s, 1);
      rig.beacon.rotation.y = t * 2.6;
      rig.beacon.position.y = 1.88 + Math.sin(t * 3.5 + p.x) * 0.1;
    }
    for (const [id, rig] of this.portals) {
      if (!seenPortals.has(id)) {
        this.entityGroup.remove(rig.group);
        this.portals.delete(id);
      }
    }

    // 10b. Sync Breakable Dungeon Props (barrels, crates, crypt urns)
    const seenBreak = new Set<string>();
    for (const b of state.breakables ?? []) {
      seenBreak.add(b.id);
      let mesh = this.breakables.get(b.id);
      if (!mesh) {
        mesh = createBreakableMesh(b.kind);
        this.breakables.set(b.id, mesh);
        this.entityGroup.add(mesh);
      }
      mesh.position.set(b.x / TILE_SIZE, 0, b.y / TILE_SIZE);
      if (b.hurtFlash) {
        mesh.scale.set(1.18, 0.82, 1.18);
        mesh.rotation.z = Math.sin(t * 50) * 0.2;
      } else {
        mesh.scale.x += (1 - mesh.scale.x) * 0.28;
        mesh.scale.y += (1 - mesh.scale.y) * 0.28;
        mesh.scale.z += (1 - mesh.scale.z) * 0.28;
        mesh.rotation.z *= 0.8;
      }
    }
    for (const [id, mesh] of this.breakables) {
      if (!seenBreak.has(id)) {
        this.spawnBurst(mesh.position.x, 0.42, mesh.position.z, 0xd4a373, 9, 2.8);
        this.entityGroup.remove(mesh);
        this.breakables.delete(id);
      }
    }

    // 11. Sync 3D Arrows & Projectiles + glowing sparkle trails
    const seenProj = new Set<string>();
    const emitTrail = state.time - this.lastTrailAt > 45;
    if (emitTrail && state.projectiles.length > 0) this.lastTrailAt = state.time;

    for (const pr of state.projectiles) {
      seenProj.add(pr.id);
      let m = this.projectiles.get(pr.id);
      if (!m) {
        m = createProjectileMesh(pr.kind, pr.color);
        this.projectiles.set(pr.id, m);
        this.entityGroup.add(m);
      }
      const wx = pr.x / TILE_SIZE;
      const wz = pr.y / TILE_SIZE;
      m.position.set(wx, 0.46, wz);
      if (Math.hypot(pr.vx, pr.vy) > 1) {
        m.rotation.y = Math.atan2(pr.vx, pr.vy);
      }
      if (emitTrail) {
        this.spawnBurst(wx, 0.46, wz, pr.isEnemy ? 0xf43f5e : 0xffe87a, 1, 0.55);
      }
    }
    for (const [id, m] of this.projectiles) {
      if (!seenProj.has(id)) {
        this.spawnBurst(m.position.x, 0.48, m.position.z, 0xffe87a, 4, 2.0);
        this.entityGroup.remove(m);
        this.projectiles.delete(id);
      }
    }

    // 12. Sync Ground Zones
    const seenZones = new Set<string>();
    for (const z of state.groundZones) {
      seenZones.add(z.id);
      let m = this.groundZones.get(z.id);
      if (!m) {
        const r = Math.max(0.5, z.radius / TILE_SIZE);
        m = new THREE.Mesh(
          new THREE.CircleGeometry(r, 24),
          new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0.34, side: THREE.DoubleSide })
        );
        m.rotation.x = -Math.PI / 2;
        this.groundZones.set(z.id, m);
        this.entityGroup.add(m);
      }
      m.position.set(z.x / TILE_SIZE, 0.04, z.y / TILE_SIZE);
    }
    for (const [id, m] of this.groundZones) {
      if (!seenZones.has(id)) {
        this.entityGroup.remove(m);
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
        this.groundZones.delete(id);
      }
    }

    // 13. Update 3D particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.entityGroup.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 6.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const s = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.01, s));
    }

    this.renderer.render(this.scene, this.camera);
  }
}
