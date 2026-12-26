import * as THREE from 'three';
import type { EnemyId, HeroClassId } from '../core/types';
import { getToyMaterial } from './palettes';
import { Models, type CharacterAnimHandle } from './ModelLibrary';

// Shared low-poly smooth geometries for crisp toy-diorama silhouettes
const GEO = {
  sphere: new THREE.SphereGeometry(1, 16, 12),
  sphereLow: new THREE.SphereGeometry(1, 10, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 12),
  torus: new THREE.TorusGeometry(1, 0.22, 8, 18),
  octa: new THREE.OctahedronGeometry(1, 0),
  shadowDisc: new THREE.CircleGeometry(0.46, 16),
  hpBg: new THREE.PlaneGeometry(0.95, 0.13),
  hpFill: new THREE.PlaneGeometry(0.89, 0.08),
};

const shadowMat = new THREE.MeshBasicMaterial({
  color: 0x101828,
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
});

const eyeMat = getToyMaterial(0x161925, { roughness: 0.12, clearcoat: 0.9, clearcoatRoughness: 0.08 });
const eyeHighlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const cheekMat = getToyMaterial(0xff9eb0, { roughness: 0.5, clearcoat: 0.2 });

export function makeShadowDisc(radius = 1): THREE.Mesh {
  const m = new THREE.Mesh(GEO.shadowDisc, shadowMat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.025;
  m.scale.setScalar(radius);
  return m;
}

function addCuteFace(headGroup: THREE.Group, skinColor: number, headR = 0.29): void {
  const head = new THREE.Mesh(GEO.sphere, getToyMaterial(skinColor, { roughness: 0.38, clearcoat: 0.45 }));
  head.scale.set(headR, headR * 0.96, headR * 0.95);
  head.castShadow = true;
  head.receiveShadow = true;
  headGroup.add(head);

  // Expressive shiny vinyl eyes (Echoes of Wisdom figurine style)
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(GEO.sphereLow, eyeMat);
    eye.scale.set(0.044, 0.062, 0.028);
    eye.position.set(side * 0.105, 0.015, headR * 0.88);
    headGroup.add(eye);

    const catchlight = new THREE.Mesh(GEO.sphereLow, eyeHighlightMat);
    catchlight.scale.setScalar(0.017);
    catchlight.position.set(side * 0.118, 0.036, headR * 0.93);
    headGroup.add(catchlight);

    const cheek = new THREE.Mesh(GEO.sphereLow, cheekMat);
    cheek.scale.set(0.048, 0.026, 0.02);
    cheek.position.set(side * 0.155, -0.055, headR * 0.82);
    headGroup.add(cheek);
  }
}

export interface HeroRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  leftFoot: THREE.Mesh;
  rightFoot: THREE.Mesh;
  weaponArm: THREE.Group;
  arrowMesh?: THREE.Group;
  bowGroup?: THREE.Group;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  classId: HeroClassId;
  hurtMatList: THREE.MeshPhysicalMaterial[];
  animHandle?: CharacterAnimHandle;
}

const HERO_STYLES: Record<HeroClassId, {
  tunic: number; trim: number; hair: number; skin: number; boot: number; accent: number;
}> = {
  warden:      { tunic: 0x2fb363, trim: 0xf4c542, hair: 0xe6b450, skin: 0xffd7b8, boot: 0x6b4428, accent: 0x8ef78f },
  vanguard:    { tunic: 0x3b82f6, trim: 0xe2e8f0, hair: 0x7a4b2a, skin: 0xffd5b5, boot: 0x475569, accent: 0x93c5fd },
  arcanist:    { tunic: 0x8b5cf6, trim: 0xfbbf24, hair: 0xfef3c7, skin: 0xffe0c8, boot: 0x4c1d95, accent: 0xd8b4fe },
  thief:       { tunic: 0x10b981, trim: 0x1f2937, hair: 0x292524, skin: 0xf7caa8, boot: 0x374151, accent: 0x6ee7b7 },
  necromancer: { tunic: 0x5b3a8c, trim: 0x38bdf8, hair: 0xcbd5e1, skin: 0xe5e0eb, boot: 0x1e1b4b, accent: 0x67e8f9 },
  bard:        { tunic: 0xf43f5e, trim: 0xfde047, hair: 0xd97706, skin: 0xffd9bd, boot: 0x78350f, accent: 0xfda4af },
  druid:       { tunic: 0x65a30d, trim: 0xd97706, hair: 0x5c3a21, skin: 0xfad2b4, boot: 0x4d331f, accent: 0xbef264 },
};

function makeHpBar(y: number, fillColor = 0x4ade80): { group: THREE.Group; fill: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(0, y, 0);
  const bg = new THREE.Mesh(
    GEO.hpBg,
    new THREE.MeshBasicMaterial({ color: 0x111827, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
  );
  const fill = new THREE.Mesh(
    GEO.hpFill,
    new THREE.MeshBasicMaterial({ color: fillColor, side: THREE.DoubleSide })
  );
  fill.position.z = 0.005;
  group.add(bg, fill);
  group.visible = false;
  return { group, fill };
}

export function heroGlbFor(classId: HeroClassId): string {
  switch (classId) {
    case 'vanguard':
      return 'chars/Knight.glb';
    case 'warden':
      return 'chars/Rogue_Hooded.glb';
    case 'arcanist':
    case 'necromancer':
    case 'druid':
      return 'chars/Mage.glb';
    case 'bard':
      return 'chars/Rogue.glb';
    default:
      return 'chars/Barbarian.glb';
  }
}

function enemyGlbFor(enemyId: EnemyId, isBoss: boolean): string {
  if (
    enemyId === 'grave_warden' ||
    enemyId === 'ghost' ||
    enemyId === 'frost_shade' ||
    enemyId === 'storm_wisp' ||
    enemyId.includes('mage') ||
    enemyId.includes('lich') ||
    enemyId.includes('wraith')
  ) {
    return 'chars/Skeleton_Mage.glb';
  }
  if (
    enemyId === 'bone_archer' ||
    enemyId === 'rime_archer' ||
    enemyId === 'shadow_stalker' ||
    enemyId.includes('archer') ||
    enemyId.includes('stalker')
  ) {
    return 'chars/Skeleton_Rogue.glb';
  }
  if (
    enemyId === 'imp' ||
    enemyId === 'spore_imp' ||
    enemyId === 'plague_ooze' ||
    enemyId.includes('hound') ||
    enemyId.includes('minion')
  ) {
    return 'chars/Skeleton_Minion.glb';
  }
  return isBoss ? 'chars/Skeleton_Mage.glb' : 'chars/Skeleton_Warrior.glb';
}

export function createHeroFigurine(classId: HeroClassId, isSummon = false): HeroRig {
  const style = HERO_STYLES[classId] ?? HERO_STYLES.warden;
  const group = new THREE.Group();
  group.add(makeShadowDisc(isSummon ? 0.85 : 1.05));

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const tunicMat = getToyMaterial(isSummon ? 0x94a3b8 : style.tunic, { roughness: 0.38, clearcoat: 0.45 });
  const trimMat = getToyMaterial(style.trim, { roughness: 0.28, metalness: 0.35, clearcoat: 0.6 });
  const bootMat = getToyMaterial(style.boot, { roughness: 0.45, clearcoat: 0.35 });
  const hairMat = getToyMaterial(style.hair, { roughness: 0.36, clearcoat: 0.4 });
  const skinMat = getToyMaterial(style.skin, { roughness: 0.38, clearcoat: 0.45 });

  // Little chunky boots
  const leftFoot = new THREE.Mesh(GEO.sphereLow, bootMat);
  leftFoot.scale.set(0.1, 0.085, 0.13);
  leftFoot.position.set(-0.12, 0.085, 0.02);
  leftFoot.castShadow = true;
  const rightFoot = new THREE.Mesh(GEO.sphereLow, bootMat);
  rightFoot.scale.set(0.1, 0.085, 0.13);
  rightFoot.position.set(0.12, 0.085, 0.02);
  rightFoot.castShadow = true;
  bodyGroup.add(leftFoot, rightFoot);

  // Chunky flared toy tunic
  const tunic = new THREE.Mesh(GEO.cyl, tunicMat);
  tunic.scale.set(0.24, 0.38, 0.22);
  tunic.position.set(0, 0.33, 0);
  tunic.castShadow = true;
  tunic.receiveShadow = true;
  bodyGroup.add(tunic);

  // Tunic skirt flare
  const skirt = new THREE.Mesh(GEO.cone, tunicMat);
  skirt.scale.set(0.29, 0.32, 0.27);
  skirt.position.set(0, 0.26, 0);
  skirt.castShadow = true;
  bodyGroup.add(skirt);

  // Flowing ranger cloak / cape + shoulder clasp so hero silhouette pops from tilted camera
  const capeColor =
    classId === 'warden' ? 0x15803d : classId === 'vanguard' ? 0xb91c1c : classId === 'arcanist' ? 0x1d4ed8 : style.tunic;
  const capeMat = getToyMaterial(capeColor, { roughness: 0.42, clearcoat: 0.35 });
  const cape = new THREE.Mesh(GEO.box, capeMat);
  cape.scale.set(0.38, 0.42, 0.08);
  cape.position.set(0, 0.34, -0.22);
  cape.rotation.x = 0.22;
  cape.castShadow = true;
  bodyGroup.add(cape);

  // Gold shoulder collar / rim highlight
  const collar = new THREE.Mesh(GEO.torus, trimMat);
  collar.scale.set(0.22, 0.22, 0.14);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.52, 0);
  bodyGroup.add(collar);

  // Glowing spectral aura ring + floating crystal for Pets / Summons, golden halo for Heroes
  if (isSummon) {
    const petHalo = new THREE.Mesh(
      GEO.torus,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 }),
    );
    petHalo.rotation.x = Math.PI / 2;
    petHalo.scale.set(0.42, 0.42, 0.12);
    petHalo.position.y = 0.03;
    group.add(petHalo);
    const petGem = new THREE.Mesh(GEO.octa, new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
    petGem.scale.set(0.09, 0.14, 0.09);
    petGem.position.set(0, 1.28, 0);
    bodyGroup.add(petGem);
  } else {
    const halo = new THREE.Mesh(
      GEO.torus,
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.42 }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.scale.set(0.46, 0.46, 0.12);
    halo.position.y = 0.03;
    group.add(halo);
  }

  // Belt + gold buckle
  const belt = new THREE.Mesh(GEO.cyl, bootMat);
  belt.scale.set(0.255, 0.075, 0.235);
  belt.position.set(0, 0.29, 0);
  bodyGroup.add(belt);
  const buckle = new THREE.Mesh(GEO.box, trimMat);
  buckle.scale.set(0.1, 0.09, 0.05);
  buckle.position.set(0, 0.29, 0.23);
  bodyGroup.add(buckle);

  // Cute round chibi head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.75, 0);
  bodyGroup.add(headGroup);
  addCuteFace(headGroup, isSummon ? 0xe2e8f0 : style.skin, 0.285);

  // Class-specific headwear & back gear
  if (classId === 'warden') {
    // Iconic forest archer pointed hood + bangs + leather quiver
    const hood = new THREE.Mesh(GEO.sphere, tunicMat);
    hood.scale.set(0.305, 0.28, 0.305);
    hood.position.set(0, 0.06, -0.04);
    hood.castShadow = true;
    headGroup.add(hood);

    const hoodTail = new THREE.Mesh(GEO.cone, tunicMat);
    hoodTail.scale.set(0.16, 0.34, 0.16);
    hoodTail.position.set(0, 0.08, -0.34);
    hoodTail.rotation.x = -Math.PI * 0.42;
    hoodTail.castShadow = true;
    headGroup.add(hoodTail);

    const bangs = new THREE.Mesh(GEO.sphereLow, hairMat);
    bangs.scale.set(0.24, 0.1, 0.12);
    bangs.position.set(0, 0.16, 0.2);
    headGroup.add(bangs);

    // Quiver with feathered arrows on back
    const quiver = new THREE.Mesh(GEO.cyl, bootMat);
    quiver.scale.set(0.085, 0.34, 0.085);
    quiver.position.set(-0.1, 0.46, -0.22);
    quiver.rotation.z = -0.32;
    quiver.rotation.x = 0.18;
    quiver.castShadow = true;
    bodyGroup.add(quiver);
    for (let i = 0; i < 3; i++) {
      const fletch = new THREE.Mesh(GEO.cone, getToyMaterial(i === 1 ? 0xffe066 : 0xffffff, { roughness: 0.3 }));
      fletch.scale.set(0.032, 0.09, 0.032);
      fletch.position.set(-0.16 + i * 0.035, 0.64, -0.24 + (i % 2) * 0.03);
      fletch.rotation.z = -0.32;
      bodyGroup.add(fletch);
    }
  } else if (classId === 'vanguard') {
    // Shiny knight helm with plume
    const helm = new THREE.Mesh(GEO.sphere, trimMat);
    helm.scale.set(0.305, 0.24, 0.3);
    helm.position.set(0, 0.11, -0.02);
    helm.castShadow = true;
    headGroup.add(helm);
    const plume = new THREE.Mesh(GEO.sphereLow, getToyMaterial(0xef4444, { roughness: 0.35, clearcoat: 0.5 }));
    plume.scale.set(0.07, 0.16, 0.22);
    plume.position.set(0, 0.34, -0.08);
    headGroup.add(plume);
    // Shield on left arm
    const shield = new THREE.Mesh(GEO.box, trimMat);
    shield.scale.set(0.08, 0.34, 0.26);
    shield.position.set(-0.3, 0.38, 0.12);
    shield.castShadow = true;
    bodyGroup.add(shield);
  } else if (classId === 'arcanist') {
    // Pointy wizard hat with gold band
    const brim = new THREE.Mesh(GEO.cyl, tunicMat);
    brim.scale.set(0.42, 0.05, 0.42);
    brim.position.set(0, 0.21, 0);
    brim.castShadow = true;
    headGroup.add(brim);
    const hatCone = new THREE.Mesh(GEO.cone, tunicMat);
    hatCone.scale.set(0.26, 0.48, 0.26);
    hatCone.position.set(0, 0.45, -0.05);
    hatCone.rotation.x = -0.18;
    hatCone.castShadow = true;
    headGroup.add(hatCone);
    const band = new THREE.Mesh(GEO.torus, trimMat);
    band.scale.set(0.24, 0.24, 0.16);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.25, 0);
    headGroup.add(band);
  } else if (classId === 'druid') {
    // Leafy hair + cute miniature antlers
    const hair = new THREE.Mesh(GEO.sphere, hairMat);
    hair.scale.set(0.3, 0.26, 0.3);
    hair.position.set(0, 0.07, -0.04);
    headGroup.add(hair);
    const antlerMat = getToyMaterial(0xd6b07c, { roughness: 0.45 });
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(GEO.cone, antlerMat);
      horn.scale.set(0.045, 0.24, 0.045);
      horn.position.set(s * 0.18, 0.32, 0);
      horn.rotation.z = -s * 0.45;
      headGroup.add(horn);
    }
  } else if (classId === 'bard') {
    // Jaunty feathered cap
    const cap = new THREE.Mesh(GEO.sphere, tunicMat);
    cap.scale.set(0.31, 0.2, 0.32);
    cap.position.set(0, 0.16, -0.03);
    headGroup.add(cap);
    const feather = new THREE.Mesh(GEO.cone, trimMat);
    feather.scale.set(0.05, 0.26, 0.03);
    feather.position.set(0.22, 0.3, -0.05);
    feather.rotation.z = -0.5;
    headGroup.add(feather);
  } else {
    // Thief / Necromancer cowl
    const cowl = new THREE.Mesh(GEO.sphere, tunicMat);
    cowl.scale.set(0.31, 0.29, 0.31);
    cowl.position.set(0, 0.05, -0.04);
    cowl.castShadow = true;
    headGroup.add(cowl);
  }

  // Left arm (simple cute mitten)
  const leftArm = new THREE.Mesh(GEO.sphereLow, skinMat);
  leftArm.scale.set(0.085, 0.085, 0.085);
  leftArm.position.set(-0.26, 0.38, 0.12);
  bodyGroup.add(leftArm);

  // Weapon arm (Right side / forward)
  const weaponArm = new THREE.Group();
  weaponArm.position.set(0.25, 0.39, 0.14);
  bodyGroup.add(weaponArm);

  const rightHand = new THREE.Mesh(GEO.sphereLow, skinMat);
  rightHand.scale.setScalar(0.085);
  weaponArm.add(rightHand);

  let bowGroup: THREE.Group | undefined;
  let arrowMesh: THREE.Group | undefined;

  if (classId === 'warden' || classId === 'thief') {
    // StrongBow curved toy bow + glowing string + nocked arrow
    bowGroup = new THREE.Group();
    bowGroup.position.set(-0.08, 0.02, 0.2);
    const bowWoodMat = getToyMaterial(0x9a5b2c, { roughness: 0.35, clearcoat: 0.55 });
    const bowArc = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.038, 8, 16, Math.PI * 1.15), bowWoodMat);
    bowArc.rotation.y = Math.PI / 2;
    bowArc.rotation.z = -Math.PI * 0.58;
    bowArc.castShadow = true;
    bowGroup.add(bowArc);

    const bowString = new THREE.Mesh(
      GEO.cyl,
      new THREE.MeshBasicMaterial({ color: 0xfff3c4 })
    );
    bowString.scale.set(0.008, 0.52, 0.008);
    bowString.position.set(0, 0, -0.06);
    bowGroup.add(bowString);

    // Nocked glowing arrow
    arrowMesh = createArrowMesh(style.accent);
    arrowMesh.position.set(0, 0, 0.12);
    arrowMesh.scale.setScalar(0.75);
    bowGroup.add(arrowMesh);

    weaponArm.add(bowGroup);
  } else if (classId === 'arcanist' || classId === 'necromancer' || classId === 'druid') {
    const staff = new THREE.Mesh(GEO.cyl, getToyMaterial(0x7c4a26, { roughness: 0.45 }));
    staff.scale.set(0.032, 0.72, 0.032);
    staff.position.set(0.04, 0.14, 0.12);
    staff.rotation.x = 0.25;
    staff.castShadow = true;
    weaponArm.add(staff);

    const orb = new THREE.Mesh(
      GEO.octa,
      getToyMaterial(style.accent, {
        roughness: 0.15,
        clearcoat: 0.9,
        emissive: style.accent,
        emissiveIntensity: 0.85,
      })
    );
    orb.scale.setScalar(0.11);
    orb.position.set(0.04, 0.5, 0.21);
    weaponArm.add(orb);
  } else if (classId === 'bard') {
    const luteBody = new THREE.Mesh(GEO.sphereLow, getToyMaterial(0xc97b36, { roughness: 0.35, clearcoat: 0.55 }));
    luteBody.scale.set(0.14, 0.16, 0.09);
    luteBody.position.set(-0.08, 0.0, 0.14);
    weaponArm.add(luteBody);
    const luteNeck = new THREE.Mesh(GEO.box, getToyMaterial(0x6b3e1d, { roughness: 0.4 }));
    luteNeck.scale.set(0.04, 0.28, 0.03);
    luteNeck.position.set(-0.18, 0.18, 0.14);
    luteNeck.rotation.z = 0.45;
    weaponArm.add(luteNeck);
  } else {
    // Vanguard glossy broadsword
    const blade = new THREE.Mesh(GEO.box, getToyMaterial(0xe2e8f0, { roughness: 0.2, metalness: 0.7, clearcoat: 0.8 }));
    blade.scale.set(0.06, 0.5, 0.025);
    blade.position.set(0.02, 0.22, 0.16);
    blade.rotation.x = 0.35;
    blade.castShadow = true;
    weaponArm.add(blade);
    const guard = new THREE.Mesh(GEO.box, trimMat);
    guard.scale.set(0.18, 0.04, 0.05);
    guard.position.set(0.02, 0.02, 0.08);
    weaponArm.add(guard);
  }

  const hp = makeHpBar(1.28, 0x4ade80);
  group.add(hp.group);

  if (isSummon) group.scale.setScalar(0.84);

  const rig: HeroRig = {
    group,
    bodyGroup,
    leftFoot,
    rightFoot,
    weaponArm,
    arrowMesh,
    bowGroup,
    hpBarGroup: hp.group,
    hpBarFill: hp.fill,
    classId,
    hurtMatList: [tunicMat],
  };
  const procHolder = new THREE.Group();
  while (bodyGroup.children.length > 0) procHolder.add(bodyGroup.children[0]);
  bodyGroup.add(procHolder);
  Models.attachCharacter(bodyGroup, heroGlbFor(classId), {
    targetHeight: isSummon ? 0.92 : 1.2,
    hideOnLoad: procHolder,
    onReady: (handle) => {
      rig.animHandle = handle;
    },
  });
  return rig;
}

export interface EnemyRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  bossRing?: THREE.Mesh;
  isBoss: boolean;
  isFloater: boolean;
  enemyId: EnemyId;
  animHandle?: CharacterAnimHandle;
}

function enemyPalette(id: EnemyId): {
  body: number; head: number; accent: number; eye: number; archetype: 'skel' | 'brute' | 'imp' | 'ghost' | 'ooze' | 'mech';
} {
  if (id === 'bone_archer' || id === 'rime_archer' || id === 'grave_warden' || id === 'hollow_knight' || id === 'hollow_king') {
    const accent = id === 'rime_archer' ? 0x67e8f9 : id === 'hollow_king' ? 0xfbbf24 : id === 'grave_warden' ? 0x34d399 : 0x94a3b8;
    return { body: 0x475569, head: 0xf1f5f9, accent, eye: accent, archetype: 'skel' };
  }
  if (id === 'ghost' || id === 'frost_shade' || id === 'storm_wisp' || id === 'shadow_stalker' || id === 'umbral_devourer' || id === 'rime_cantor' || id === 'tempest_herald') {
    const body = id.includes('frost') || id.includes('rime') ? 0x7dd3fc : id.includes('storm') || id.includes('tempest') ? 0x93c5fd : 0xc084fc;
    return { body, head: body, accent: 0xffffff, eye: 0xfef08a, archetype: 'ghost' };
  }
  if (id === 'plague_ooze' || id === 'mire_lurker' || id === 'mire_leviathan' || id === 'rot_sovereign') {
    return { body: 0x4ade80, head: 0x86efac, accent: 0xd9f99d, eye: 0xfef08a, archetype: 'ooze' };
  }
  if (id === 'gear_knight' || id === 'brass_sentinel' || id === 'brass_magnus') {
    return { body: 0xd97706, head: 0xf59e0b, accent: 0x38bdf8, eye: 0x67e8f9, archetype: 'mech' };
  }
  if (id === 'imp' || id === 'demon' || id === 'spore_imp' || id === 'void_imp' || id === 'molten_colossus' || id === 'sky_lancer') {
    const body = id === 'spore_imp' ? 0x84cc16 : id === 'void_imp' ? 0x9333ea : id === 'sky_lancer' ? 0x38bdf8 : 0xef4444;
    return { body, head: body, accent: 0xfbbf24, eye: 0xfef08a, archetype: 'imp' };
  }
  // grunt, brute, gladiator, arena_champion
  const body = id === 'grunt' ? 0x4ea847 : 0xdc4c3e;
  return { body, head: body, accent: 0xf59e0b, eye: 0xfef08a, archetype: 'brute' };
}

export function createEnemyFigurine(enemyId: EnemyId, isBoss: boolean, isDummy = false): EnemyRig {
  if (isDummy) {
    const group = new THREE.Group();
    group.add(makeShadowDisc(1.05));
    const bodyGroup = new THREE.Group();
    group.add(bodyGroup);
    const woodMat = getToyMaterial(0x8c5630, { roughness: 0.48, clearcoat: 0.25 });
    const strawMat = getToyMaterial(0xeab656, { roughness: 0.55, clearcoat: 0.2 });
    const redMat = getToyMaterial(0xef4444, { roughness: 0.35, clearcoat: 0.4 });
    const whiteMat = getToyMaterial(0xfffbeb, { roughness: 0.35, clearcoat: 0.4 });

    const baseA = new THREE.Mesh(GEO.box, woodMat);
    baseA.scale.set(0.66, 0.08, 0.14);
    baseA.position.y = 0.05;
    const baseB = new THREE.Mesh(GEO.box, woodMat);
    baseB.scale.set(0.14, 0.08, 0.66);
    baseB.position.y = 0.05;
    const post = new THREE.Mesh(GEO.cyl, woodMat);
    post.scale.set(0.08, 1.05, 0.08);
    post.position.y = 0.52;
    post.castShadow = true;
    bodyGroup.add(baseA, baseB, post);

    const torso = new THREE.Mesh(GEO.cyl, strawMat);
    torso.scale.set(0.28, 0.48, 0.24);
    torso.position.y = 0.58;
    torso.castShadow = true;
    const arms = new THREE.Mesh(GEO.cyl, woodMat);
    arms.rotation.z = Math.PI / 2;
    arms.scale.set(0.055, 0.86, 0.055);
    arms.position.y = 0.68;
    arms.castShadow = true;
    bodyGroup.add(torso, arms);

    const ringOuter = new THREE.Mesh(GEO.cyl, redMat);
    ringOuter.rotation.x = Math.PI / 2;
    ringOuter.scale.set(0.22, 0.04, 0.22);
    ringOuter.position.set(0, 0.58, 0.23);
    const ringMid = new THREE.Mesh(GEO.cyl, whiteMat);
    ringMid.rotation.x = Math.PI / 2;
    ringMid.scale.set(0.14, 0.05, 0.14);
    ringMid.position.set(0, 0.58, 0.24);
    const bull = new THREE.Mesh(GEO.cyl, redMat);
    bull.rotation.x = Math.PI / 2;
    bull.scale.set(0.06, 0.06, 0.06);
    bull.position.set(0, 0.58, 0.25);
    bodyGroup.add(ringOuter, ringMid, bull);

    const head = new THREE.Mesh(GEO.sphere, strawMat);
    head.scale.set(0.22, 0.24, 0.22);
    head.position.y = 0.98;
    head.castShadow = true;
    bodyGroup.add(head);

    const hp = makeHpBar(1.38, 0xfbbf24);
    group.add(hp.group);
    return { group, bodyGroup, hpBarGroup: hp.group, hpBarFill: hp.fill, isBoss: false, isFloater: false, enemyId };
  }
  const pal = enemyPalette(enemyId);
  const group = new THREE.Group();
  const baseScale = isBoss ? 1.55 : 0.96;
  group.add(makeShadowDisc(isBoss ? 1.55 : 0.95));

  const bodyGroup = new THREE.Group();
  bodyGroup.scale.setScalar(baseScale);
  group.add(bodyGroup);

  const bodyMat = getToyMaterial(pal.body, {
    roughness: pal.archetype === 'mech' ? 0.24 : 0.36,
    metalness: pal.archetype === 'mech' ? 0.65 : 0.08,
    clearcoat: pal.archetype === 'ooze' ? 0.9 : 0.45,
    transparent: pal.archetype === 'ghost' || pal.archetype === 'ooze',
    opacity: pal.archetype === 'ghost' ? 0.82 : pal.archetype === 'ooze' ? 0.9 : 1,
  });
  const headMat = getToyMaterial(pal.head, { roughness: 0.34, clearcoat: 0.5 });
  const accentMat = getToyMaterial(pal.accent, {
    roughness: 0.25,
    metalness: 0.3,
    clearcoat: 0.6,
    emissive: pal.accent,
    emissiveIntensity: isBoss ? 0.5 : 0.25,
  });
  const glowEyeMat = new THREE.MeshBasicMaterial({ color: pal.eye });

  const isFloater = pal.archetype === 'ghost';

  if (pal.archetype === 'ooze') {
    const blob = new THREE.Mesh(GEO.sphere, bodyMat);
    blob.scale.set(0.38, 0.3, 0.38);
    blob.position.set(0, 0.26, 0);
    blob.castShadow = true;
    bodyGroup.add(blob);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(GEO.sphereLow, glowEyeMat);
      e.scale.setScalar(0.06);
      e.position.set(s * 0.13, 0.34, 0.3);
      bodyGroup.add(e);
    }
  } else if (pal.archetype === 'ghost') {
    const shroud = new THREE.Mesh(GEO.cone, bodyMat);
    shroud.scale.set(0.3, 0.68, 0.3);
    shroud.position.set(0, 0.56, 0);
    shroud.castShadow = true;
    bodyGroup.add(shroud);
    const top = new THREE.Mesh(GEO.sphere, bodyMat);
    top.scale.setScalar(0.26);
    top.position.set(0, 0.78, 0);
    bodyGroup.add(top);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(GEO.sphereLow, glowEyeMat);
      e.scale.setScalar(0.055);
      e.position.set(s * 0.1, 0.78, 0.22);
      bodyGroup.add(e);
    }
  } else {
    // Chunky biped figurine (skel / brute / imp / mech)
    const torso = new THREE.Mesh(GEO.cyl, bodyMat);
    torso.scale.set(pal.archetype === 'brute' ? 0.32 : 0.24, 0.38, pal.archetype === 'brute' ? 0.28 : 0.22);
    torso.position.set(0, 0.34, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyGroup.add(torso);

    const head = new THREE.Mesh(GEO.sphere, headMat);
    head.scale.setScalar(pal.archetype === 'brute' ? 0.27 : 0.25);
    head.position.set(0, 0.72, 0);
    head.castShadow = true;
    bodyGroup.add(head);

    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(GEO.sphereLow, glowEyeMat);
      e.scale.set(0.05, 0.055, 0.03);
      e.position.set(s * 0.095, 0.73, 0.22);
      bodyGroup.add(e);

      const foot = new THREE.Mesh(GEO.sphereLow, bodyMat);
      foot.scale.set(0.1, 0.08, 0.12);
      foot.position.set(s * 0.13, 0.08, 0.02);
      bodyGroup.add(foot);
    }

    if (pal.archetype === 'imp' || isBoss) {
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(GEO.cone, accentMat);
        horn.scale.set(0.06, 0.22, 0.06);
        horn.position.set(s * 0.17, 0.94, 0);
        horn.rotation.z = -s * 0.45;
        bodyGroup.add(horn);
      }
    }

    if (pal.archetype === 'mech') {
      const cog = new THREE.Mesh(GEO.torus, accentMat);
      cog.scale.setScalar(0.18);
      cog.position.set(0, 0.45, -0.24);
      bodyGroup.add(cog);
    }

    // Distinct per-archetype silhouette accessories & weapons
    if (pal.archetype === 'skel') {
      // Shoulder pauldrons + distinct weapon (curved bow + quiver for archers, soul scythe for Grave Warden, broadsword for grunts)
      for (const s of [-1, 1]) {
        const pauld = new THREE.Mesh(GEO.sphereLow, accentMat);
        pauld.scale.set(0.12, 0.09, 0.12);
        pauld.position.set(s * 0.26, 0.5, 0);
        bodyGroup.add(pauld);
      }
      if (enemyId === 'bone_archer' || enemyId === 'rime_archer') {
        const bowMat = getToyMaterial(enemyId === 'rime_archer' ? 0x7dd3fc : 0xb45309, { roughness: 0.35, clearcoat: 0.4 });
        const bowArc = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 6, 14, Math.PI), bowMat);
        bowArc.position.set(0.28, 0.48, 0.18);
        bowArc.rotation.y = Math.PI / 2;
        bowArc.rotation.z = -Math.PI / 2;
        bodyGroup.add(bowArc);
        const quiver = new THREE.Mesh(GEO.cyl, getToyMaterial(0x78350f, { roughness: 0.45 }));
        quiver.scale.set(0.07, 0.32, 0.07);
        quiver.position.set(-0.14, 0.52, -0.22);
        quiver.rotation.z = 0.28;
        bodyGroup.add(quiver);
      } else if (enemyId === 'grave_warden') {
        // Dungeon 1 Boss: Royal violet tattered cloak, glowing soul-core chest, oversized soul-scythe!
        const cloak = new THREE.Mesh(GEO.cone, getToyMaterial(0x4c1d95, { roughness: 0.5, clearcoat: 0.25 }));
        cloak.scale.set(0.42, 0.68, 0.24);
        cloak.position.set(0, 0.38, -0.18);
        cloak.castShadow = true;
        bodyGroup.add(cloak);
        const soulGem = new THREE.Mesh(
          GEO.octa,
          getToyMaterial(0x34d399, { roughness: 0.12, emissive: 0x10b981, emissiveIntensity: 1.1, clearcoat: 0.9 })
        );
        soulGem.scale.set(0.11, 0.16, 0.08);
        soulGem.position.set(0, 0.44, 0.23);
        bodyGroup.add(soulGem);
        const scytheShaft = new THREE.Mesh(GEO.cyl, getToyMaterial(0x334155, { roughness: 0.3, metalness: 0.5 }));
        scytheShaft.scale.set(0.04, 1.08, 0.04);
        scytheShaft.position.set(0.36, 0.54, 0.18);
        scytheShaft.rotation.x = 0.22;
        scytheShaft.castShadow = true;
        bodyGroup.add(scytheShaft);
        const scytheBlade = new THREE.Mesh(
          new THREE.TorusGeometry(0.28, 0.045, 6, 14, Math.PI * 0.72),
          getToyMaterial(0x6ee7b7, { roughness: 0.15, metalness: 0.6, emissive: 0x34d399, emissiveIntensity: 0.9 })
        );
        scytheBlade.position.set(0.24, 0.96, 0.34);
        scytheBlade.rotation.y = Math.PI / 2;
        scytheBlade.rotation.z = 0.45;
        bodyGroup.add(scytheBlade);
      } else {
        const blade = new THREE.Mesh(GEO.box, accentMat);
        blade.scale.set(0.06, 0.52, 0.1);
        blade.position.set(0.32, 0.46, 0.18);
        blade.rotation.x = 0.4;
        blade.castShadow = true;
        bodyGroup.add(blade);
      }
    } else if (pal.archetype === 'imp') {
      // Leathery bat wings on back + fiery trident
      const wingMat = getToyMaterial(0x7f1d1d, { roughness: 0.4, clearcoat: 0.3 });
      for (const s of [-1, 1]) {
        const wing = new THREE.Mesh(GEO.cone, wingMat);
        wing.scale.set(0.18, 0.36, 0.05);
        wing.position.set(s * 0.26, 0.5, -0.18);
        wing.rotation.z = -s * 0.7;
        wing.rotation.x = -0.25;
        bodyGroup.add(wing);
      }
      const staff = new THREE.Mesh(GEO.cyl, accentMat);
      staff.scale.set(0.045, 0.62, 0.045);
      staff.position.set(0.32, 0.48, 0.16);
      staff.rotation.x = 0.35;
      bodyGroup.add(staff);
    } else if (pal.archetype === 'mech') {
      // Glowing cyan chest core + brass pauldrons + heavy warhammer
      const core = new THREE.Mesh(GEO.sphereLow, glowEyeMat);
      core.scale.setScalar(0.1);
      core.position.set(0, 0.42, 0.24);
      bodyGroup.add(core);
      const hammer = new THREE.Mesh(GEO.box, accentMat);
      hammer.scale.set(0.16, 0.22, 0.28);
      hammer.position.set(0.34, 0.58, 0.24);
      hammer.castShadow = true;
      bodyGroup.add(hammer);
    } else {
      // Brute / Goblin / Knight: round shield on left + spiked axe/mace on right
      const shield = new THREE.Mesh(GEO.cyl, getToyMaterial(0x64748b, { roughness: 0.35, metalness: 0.4 }));
      shield.rotation.x = Math.PI / 2;
      shield.scale.set(0.22, 0.06, 0.22);
      shield.position.set(-0.32, 0.4, 0.16);
      shield.castShadow = true;
      bodyGroup.add(shield);

      const club = new THREE.Mesh(GEO.cyl, accentMat);
      club.scale.set(0.06, 0.48, 0.06);
      club.position.set(0.32, 0.46, 0.16);
      club.rotation.x = 0.45;
      club.castShadow = true;
      bodyGroup.add(club);
      const maceHead = new THREE.Mesh(GEO.sphereLow, accentMat);
      maceHead.scale.setScalar(0.13);
      maceHead.position.set(0.32, 0.64, 0.26);
      bodyGroup.add(maceHead);
    }
  }

  let bossRing: THREE.Mesh | undefined;
  if (isBoss) {
    const crown = new THREE.Mesh(GEO.torus, getToyMaterial(0xffd24a, { roughness: 0.2, metalness: 0.7, clearcoat: 0.8 }));
    crown.scale.set(0.22, 0.22, 0.15);
    crown.rotation.x = Math.PI / 2;
    crown.position.set(0, 0.98, 0);
    bodyGroup.add(crown);

    bossRing = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.88, 28),
      new THREE.MeshBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    bossRing.rotation.x = -Math.PI / 2;
    bossRing.position.y = 0.04;
    group.add(bossRing);
  }

  const hp = makeHpBar(isBoss ? 1.9 : 1.25, isBoss ? 0xf59e0b : 0xef4444);
  if (isBoss) hp.group.visible = true;
  group.add(hp.group);

  const rig: EnemyRig = { group, bodyGroup, hpBarGroup: hp.group, hpBarFill: hp.fill, bossRing, isBoss, isFloater, enemyId };
  const procHolder = new THREE.Group();
  while (bodyGroup.children.length > 0) procHolder.add(bodyGroup.children[0]);
  bodyGroup.add(procHolder);
  Models.attachCharacter(bodyGroup, enemyGlbFor(enemyId, isBoss), {
    targetHeight: isBoss ? 1.28 : 1.06,
    hideOnLoad: procHolder,
    onReady: (handle) => {
      rig.animHandle = handle;
    },
  });
  return rig;
}

export function createNpcFigurine(kind: 'merchant' | 'townsfolk' | 'bird' | 'butterfly' | 'wisp', variant: number): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'wisp') {
    const core = new THREE.Mesh(
      GEO.sphereLow,
      getToyMaterial(0x7ce8ff, { emissive: 0x38bdf8, emissiveIntensity: 1.4, roughness: 0.1 })
    );
    core.scale.setScalar(0.16);
    core.position.y = 0.82;
    g.add(core);
    const halo = new THREE.Mesh(
      GEO.sphereLow,
      new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.35 })
    );
    halo.scale.setScalar(0.28);
    halo.position.y = 0.82;
    g.add(halo);
    return g;
  }

  if (kind === 'butterfly') {
    const col = [0xf472b6, 0xfbbf24, 0x38bdf8, 0xa78bfa][variant % 4];
    const wingMat = getToyMaterial(col, { roughness: 0.3, emissive: col, emissiveIntensity: 0.2 });
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(GEO.sphereLow, wingMat);
      wing.scale.set(0.11, 0.02, 0.08);
      wing.position.set(s * 0.09, 0.72, 0);
      g.add(wing);
    }
    return g;
  }

  if (kind === 'bird') {
    g.add(makeShadowDisc(0.45));
    const col = [0x38bdf8, 0xf87171, 0xfbbf24, 0xfef08a][variant % 4];
    const body = new THREE.Mesh(GEO.sphereLow, getToyMaterial(col, { roughness: 0.35, clearcoat: 0.5 }));
    body.scale.set(0.14, 0.12, 0.18);
    body.position.y = 0.2;
    body.castShadow = true;
    g.add(body);
    const beak = new THREE.Mesh(GEO.cone, getToyMaterial(0xf59e0b, { roughness: 0.3 }));
    beak.scale.set(0.04, 0.09, 0.04);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.22, 0.19);
    g.add(beak);
    return g;
  }

  // Townsfolk / Merchant handcrafted Echoes-of-Wisdom villager figurines with distinct archetypes
  g.add(makeShadowDisc(0.95));
  const archetype = kind === 'merchant' ? 0 : variant % 5;
  // 0: Merchant (hat + pack), 1: Blacksmith (apron + hammer), 2: Guard (helm + spear),
  // 3: Elder/Mystic (robes + glowing staff), 4: Tavern Keeper / Bard (vest + feathered cap)
  const robeColors = [0xd97706, 0x7c2d12, 0x2563eb, 0x7c3aed, 0x10b981];
  const robeCol = robeColors[archetype];
  const robeMat = getToyMaterial(robeCol, { roughness: 0.38, clearcoat: 0.42 });
  const woodMat = getToyMaterial(0x7c4a24, { roughness: 0.45 });
  const steelMat = getToyMaterial(0xcbd5e1, { roughness: 0.25, metalness: 0.65, clearcoat: 0.6 });
  const goldMat = getToyMaterial(0xffd24a, { roughness: 0.25, metalness: 0.5, clearcoat: 0.7 });

  // Little boots
  for (const s of [-1, 1]) {
    const boot = new THREE.Mesh(GEO.sphereLow, woodMat);
    boot.scale.set(0.09, 0.08, 0.11);
    boot.position.set(s * 0.11, 0.08, 0.02);
    g.add(boot);
  }

  // Tunic / Robe body
  const body = new THREE.Mesh(GEO.cone, robeMat);
  body.scale.set(0.28, 0.52, 0.26);
  body.position.y = 0.28;
  body.castShadow = true;
  g.add(body);

  // Cute mittens
  const skinMat = getToyMaterial(0xffd7ba, { roughness: 0.4 });
  for (const s of [-1, 1]) {
    const hand = new THREE.Mesh(GEO.sphereLow, skinMat);
    hand.scale.setScalar(0.075);
    hand.position.set(s * 0.24, 0.36, 0.12);
    g.add(hand);
  }

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.7, 0);
  g.add(headGroup);
  addCuteFace(headGroup, 0xffd7ba, 0.26);

  if (archetype === 0) {
    // Merchant: wide brimmed hat + gold crown + leather travel pack
    const brim = new THREE.Mesh(GEO.cyl, getToyMaterial(0x7c2d12, { roughness: 0.42 }));
    brim.scale.set(0.36, 0.06, 0.36);
    brim.position.set(0, 0.2, 0);
    brim.castShadow = true;
    headGroup.add(brim);
    const hatTop = new THREE.Mesh(GEO.sphereLow, goldMat);
    hatTop.scale.set(0.21, 0.17, 0.21);
    hatTop.position.set(0, 0.28, 0);
    headGroup.add(hatTop);
    const pack = new THREE.Mesh(GEO.box, woodMat);
    pack.scale.set(0.32, 0.34, 0.2);
    pack.position.set(0, 0.38, -0.22);
    pack.castShadow = true;
    g.add(pack);
  } else if (archetype === 1) {
    // Blacksmith / Artisan: leather apron + iron hammer
    const apron = new THREE.Mesh(GEO.box, getToyMaterial(0x451a03, { roughness: 0.5 }));
    apron.scale.set(0.32, 0.38, 0.1);
    apron.position.set(0, 0.26, 0.2);
    g.add(apron);
    const cap = new THREE.Mesh(GEO.sphereLow, getToyMaterial(0x5c4033, { roughness: 0.45 }));
    cap.scale.set(0.28, 0.15, 0.28);
    cap.position.set(0, 0.18, -0.02);
    headGroup.add(cap);
    const handle = new THREE.Mesh(GEO.cyl, woodMat);
    handle.scale.set(0.04, 0.36, 0.04);
    handle.position.set(0.28, 0.4, 0.14);
    g.add(handle);
    const headM = new THREE.Mesh(GEO.box, steelMat);
    headM.scale.set(0.14, 0.12, 0.18);
    headM.position.set(0.28, 0.58, 0.14);
    g.add(headM);
  } else if (archetype === 2) {
    // Guard / Watchman: steel helm with crimson crest + upright spear
    const helm = new THREE.Mesh(GEO.sphere, steelMat);
    helm.scale.set(0.29, 0.22, 0.29);
    helm.position.set(0, 0.12, -0.02);
    helm.castShadow = true;
    headGroup.add(helm);
    const crest = new THREE.Mesh(GEO.box, getToyMaterial(0xef4444, { roughness: 0.35 }));
    crest.scale.set(0.06, 0.18, 0.24);
    crest.position.set(0, 0.3, -0.04);
    headGroup.add(crest);
    const spear = new THREE.Mesh(GEO.cyl, woodMat);
    spear.scale.set(0.038, 1.05, 0.038);
    spear.position.set(0.28, 0.55, 0.1);
    g.add(spear);
    const tip = new THREE.Mesh(GEO.cone, steelMat);
    tip.scale.set(0.07, 0.2, 0.07);
    tip.position.set(0.28, 1.14, 0.1);
    g.add(tip);
  } else if (archetype === 3) {
    // Elder / Mystic: pointed wizard hood + crystal staff
    const hood = new THREE.Mesh(GEO.cone, robeMat);
    hood.scale.set(0.28, 0.42, 0.28);
    hood.position.set(0, 0.34, -0.03);
    headGroup.add(hood);
    const staff = new THREE.Mesh(GEO.cyl, woodMat);
    staff.scale.set(0.04, 0.88, 0.04);
    staff.position.set(0.28, 0.46, 0.12);
    g.add(staff);
    const orb = new THREE.Mesh(GEO.sphereLow, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    orb.scale.setScalar(0.1);
    orb.position.set(0.28, 0.94, 0.12);
    g.add(orb);
  } else {
    // Tavern Keeper / Bard: jaunty feathered cap + bright vest collar
    const cap = new THREE.Mesh(GEO.sphere, getToyMaterial(0xbe123c, { roughness: 0.38 }));
    cap.scale.set(0.29, 0.17, 0.3);
    cap.position.set(0, 0.16, -0.02);
    headGroup.add(cap);
    const feather = new THREE.Mesh(GEO.cone, goldMat);
    feather.scale.set(0.045, 0.24, 0.03);
    feather.position.set(0.2, 0.28, -0.04);
    feather.rotation.z = -0.48;
    headGroup.add(feather);
  }

  // Floating friendly golden interact cue badge above town NPCs (visible from tilted camera!)
  const cue = new THREE.Mesh(
    GEO.octa,
    new THREE.MeshBasicMaterial({ color: kind === 'merchant' ? 0xffe066 : 0x7dd3fc }),
  );
  cue.name = 'npc-cue';
  cue.scale.set(0.11, 0.16, 0.11);
  cue.position.set(0, 1.38, 0);
  g.add(cue);

  if (kind === 'merchant' || kind === 'townsfolk') {
    const npcModels = ['chars/Rogue.glb', 'chars/Mage.glb', 'chars/Knight.glb', 'chars/Barbarian.glb', 'chars/Rogue_Hooded.glb'];
    const procHolder = new THREE.Group();
    while (g.children.length > 1) procHolder.add(g.children[1]);
    g.add(procHolder);
    Models.attachCharacter(g, npcModels[Math.abs(variant) % npcModels.length], {
      targetHeight: 1.08,
      hideOnLoad: procHolder,
    });
  }
  return g;
}

export interface ChestRig {
  group: THREE.Group;
  lidPivot: THREE.Group;
  opened: boolean;
}

export function createChestMesh(locked: boolean): ChestRig {
  const group = new THREE.Group();
  group.add(makeShadowDisc(1.1));
  const woodMat = getToyMaterial(locked ? 0x6b4c35 : 0x9c5a2b, { roughness: 0.38, clearcoat: 0.45 });
  const bandMat = getToyMaterial(locked ? 0x94a3b8 : 0xfbbf24, { roughness: 0.25, metalness: 0.6, clearcoat: 0.7 });

  const base = new THREE.Mesh(GEO.box, woodMat);
  base.scale.set(0.68, 0.36, 0.48);
  base.position.y = 0.2;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const clasp = new THREE.Mesh(GEO.box, bandMat);
  clasp.scale.set(0.14, 0.16, 0.06);
  clasp.position.set(0, 0.34, 0.25);
  group.add(clasp);

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.38, -0.24);
  const lid = new THREE.Mesh(GEO.cyl, woodMat);
  lid.rotation.z = Math.PI / 2;
  lid.scale.set(0.24, 0.68, 0.24);
  lid.position.set(0, 0.04, 0.24);
  lid.castShadow = true;
  lidPivot.add(lid);

  for (const x of [-0.22, 0.22]) {
    const strap = new THREE.Mesh(GEO.box, bandMat);
    strap.scale.set(0.07, 0.26, 0.5);
    strap.position.set(x, 0.06, 0.24);
    lidPivot.add(strap);
  }
  // Gleaming treasure hoard visible when lid opens
  const goldMat = getToyMaterial(0xffd24a, { roughness: 0.18, metalness: 0.75, clearcoat: 0.9, emissive: 0xd97706, emissiveIntensity: 0.35 });
  const hoard = new THREE.Mesh(GEO.sphereLow, goldMat);
  hoard.scale.set(0.28, 0.12, 0.2);
  hoard.position.set(0, 0.36, 0);
  group.add(hoard);
  const gemMat = getToyMaterial(0x38bdf8, { roughness: 0.12, emissive: 0x38bdf8, emissiveIntensity: 0.85 });
  const gem = new THREE.Mesh(GEO.octa, gemMat);
  gem.scale.set(0.08, 0.11, 0.08);
  gem.position.set(0.11, 0.42, 0.03);
  group.add(gem);

  group.add(lidPivot);
  const chestProc = new THREE.Group();
  for (const ch of [...group.children]) {
    if (ch !== lidPivot && ch !== group.children[0]) chestProc.add(ch);
  }
  group.add(chestProc);
  Models.attachStatic(group, locked ? 'dungeon/chest.glb' : 'dungeon/chest_gold.glb', {
    targetFootprint: 0.92,
    hideOnLoad: chestProc,
  });
  return { group, lidPivot, opened: false };
}

export function createShrineMesh(): { group: THREE.Group; crystal: THREE.Mesh } {
  const group = new THREE.Group();
  const stoneMat = getToyMaterial(0xcbd5e1, { roughness: 0.48, clearcoat: 0.25 });
  const base = new THREE.Mesh(GEO.cyl, stoneMat);
  base.scale.set(0.45, 0.28, 0.45);
  base.position.y = 0.14;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const pillar = new THREE.Mesh(GEO.cyl, stoneMat);
  pillar.scale.set(0.26, 0.46, 0.26);
  pillar.position.y = 0.48;
  pillar.castShadow = true;
  group.add(pillar);

  const crystal = new THREE.Mesh(
    GEO.octa,
    getToyMaterial(0x38bdf8, { roughness: 0.12, clearcoat: 0.9, emissive: 0x38bdf8, emissiveIntensity: 0.9 })
  );
  crystal.scale.set(0.2, 0.34, 0.2);
  crystal.position.y = 1.08;
  crystal.castShadow = true;
  group.add(crystal);
  return { group, crystal };
}

export function createGeneratorMesh(): { group: THREE.Group; ring: THREE.Mesh; core: THREE.Mesh; hpBarGroup: THREE.Group; hpBarFill: THREE.Mesh } {
  const group = new THREE.Group();
  const stoneMat = getToyMaterial(0x475569, { roughness: 0.48, clearcoat: 0.25 });
  const plinth = new THREE.Mesh(GEO.cyl, stoneMat);
  plinth.scale.set(0.55, 0.34, 0.55);
  plinth.position.y = 0.17;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const ring = new THREE.Mesh(
    GEO.torus,
    getToyMaterial(0xc084fc, { roughness: 0.2, emissive: 0xa855f7, emissiveIntensity: 0.85, clearcoat: 0.7 })
  );
  ring.scale.setScalar(0.36);
  ring.position.y = 0.82;
  group.add(ring);

  const core = new THREE.Mesh(
    GEO.octa,
    getToyMaterial(0xf43f5e, { roughness: 0.15, emissive: 0xf43f5e, emissiveIntensity: 1.0, clearcoat: 0.85 })
  );
  core.scale.set(0.22, 0.32, 0.22);
  core.position.y = 0.82;
  core.castShadow = true;
  group.add(core);

  const hp = makeHpBar(1.5, 0xc084fc);
  group.add(hp.group);
  return { group, ring, core, hpBarGroup: hp.group, hpBarFill: hp.fill };
}

function makePortalSignTexture(title: string, accentHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const hexStr = '#' + accentHex.toString(16).padStart(6, '0');
  // Rounded warm walnut storybook plaque with gold border
  ctx.fillStyle = 'rgba(34, 22, 14, 0.90)';
  ctx.beginPath();
  ctx.roundRect(8, 10, 368, 76, 18);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = hexStr;
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffd98a';
  ctx.beginPath();
  ctx.roundRect(14, 16, 356, 64, 13);
  ctx.stroke();
  ctx.font = 'bold 28px Georgia, "Trebuchet MS", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff5dc';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 4;
  ctx.fillText(title.slice(0, 24), 192, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPortalMesh(
  colorHex = 0xa855f7,
  plaqueText = '',
): { group: THREE.Group; swirl: THREE.Mesh; beacon: THREE.Mesh; outerRing: THREE.Mesh } {
  const group = new THREE.Group();
  const stoneMat = getToyMaterial(0x9aa7b8, { roughness: 0.44, clearcoat: 0.25 });
  const trimMat = getToyMaterial(0xcbd5e1, { roughness: 0.36, clearcoat: 0.35 });
  const glowMat = getToyMaterial(colorHex, {
    roughness: 0.14,
    emissive: colorHex,
    emissiveIntensity: 1.05,
    clearcoat: 0.9,
  });

  // Stepped circular stone dais
  const dais = new THREE.Mesh(GEO.cyl, stoneMat);
  dais.scale.set(0.86, 0.12, 0.56);
  dais.position.y = 0.06;
  dais.receiveShadow = true;
  dais.castShadow = true;
  group.add(dais);

  // Twin carved pillars with plinths & glowing crystal sconces
  for (const s of [-1, 1]) {
    const plinth = new THREE.Mesh(GEO.box, trimMat);
    plinth.scale.set(0.28, 0.18, 0.28);
    plinth.position.set(s * 0.66, 0.18, 0);
    plinth.castShadow = true;
    group.add(plinth);

    const col = new THREE.Mesh(GEO.cyl, stoneMat);
    col.scale.set(0.14, 0.72, 0.14);
    col.position.set(s * 0.66, 0.56, 0);
    col.castShadow = true;
    group.add(col);

    const sconce = new THREE.Mesh(GEO.octa, glowMat);
    sconce.scale.set(0.09, 0.14, 0.09);
    sconce.position.set(s * 0.66, 0.96, 0.12);
    group.add(sconce);
  }

  // Grand arched keystone gateway
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.135, 10, 22, Math.PI), stoneMat);
  arch.position.y = 0.88;
  arch.castShadow = true;
  group.add(arch);

  const keystone = new THREE.Mesh(GEO.box, trimMat);
  keystone.scale.set(0.24, 0.26, 0.3);
  keystone.position.set(0, 1.56, 0);
  keystone.castShadow = true;
  group.add(keystone);

  // Floating diamond crystal beacon at the apex
  const beacon = new THREE.Mesh(GEO.octa, glowMat);
  beacon.scale.set(0.14, 0.24, 0.14);
  beacon.position.set(0, 1.88, 0);
  group.add(beacon);

  // Glowing inner energy ring
  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.045, 8, 24),
    glowMat
  );
  outerRing.position.y = 0.84;
  group.add(outerRing);

  // Swirling portal vortex core
  const swirl = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 24),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.76, side: THREE.DoubleSide })
  );
  swirl.position.y = 0.84;
  group.add(swirl);

  // Ground arcane glow pool
  const pool = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.82, 24),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.13;
  group.add(pool);

  // Crisp 3D floating realm plaque hovering above the crystal beacon
  if (plaqueText) {
    const tex = makePortalSignTexture(plaqueText, colorHex);
    const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(2.3, 0.58, 1);
    sprite.position.set(0, 2.38, 0);
    sprite.renderOrder = 20;
    group.add(sprite);
  }

  return { group, swirl, beacon, outerRing };
}

export function createLockedDoorMesh(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getToyMaterial(0x64748b, { roughness: 0.48, clearcoat: 0.25 });
  const woodMat = getToyMaterial(0x6d3f20, { roughness: 0.44, clearcoat: 0.3 });
  const ironMat = getToyMaterial(0x334155, { roughness: 0.3, metalness: 0.7, clearcoat: 0.5 });
  const goldMat = getToyMaterial(0xffd24a, { roughness: 0.2, metalness: 0.75, clearcoat: 0.85, emissive: 0xd97706, emissiveIntensity: 0.45 });

  // Stone jambs & lintel
  for (const s of [-1, 1]) {
    const jamb = new THREE.Mesh(GEO.box, stoneMat);
    jamb.scale.set(0.18, 1.32, 0.5);
    jamb.position.set(s * 0.44, 0.66, 0);
    jamb.castShadow = true;
    g.add(jamb);
  }
  const lintel = new THREE.Mesh(GEO.box, stoneMat);
  lintel.scale.set(1.06, 0.2, 0.52);
  lintel.position.set(0, 1.3, 0);
  lintel.castShadow = true;
  g.add(lintel);

  // Heavy oak door panel + iron cross-straps
  const wood = new THREE.Mesh(GEO.box, woodMat);
  wood.scale.set(0.84, 1.18, 0.32);
  wood.position.y = 0.6;
  wood.castShadow = true;
  g.add(wood);

  for (const hy of [0.3, 0.92]) {
    const strap = new THREE.Mesh(GEO.box, ironMat);
    strap.scale.set(0.86, 0.09, 0.36);
    strap.position.set(0, hy, 0);
    g.add(strap);
  }

  // Oversized glowing golden boss-key padlock
  const padlock = new THREE.Mesh(GEO.box, goldMat);
  padlock.scale.set(0.28, 0.3, 0.42);
  padlock.position.set(0, 0.6, 0);
  g.add(padlock);
  const shackle = new THREE.Mesh(GEO.torus, goldMat);
  shackle.scale.setScalar(0.12);
  shackle.position.set(0, 0.78, 0);
  g.add(shackle);
  return g;
}

export function createBreakableMesh(kind: 'barrel' | 'crate' | 'urn'): THREE.Group {
  const g = new THREE.Group();
  g.add(makeShadowDisc(0.75));
  if (kind === 'barrel') {
    const wood = getToyMaterial(0x9a5b2c, { roughness: 0.44, clearcoat: 0.3 });
    const band = getToyMaterial(0x475569, { roughness: 0.3, metalness: 0.65 });
    const body = new THREE.Mesh(GEO.cyl, wood);
    body.scale.set(0.32, 0.62, 0.32);
    body.position.y = 0.31;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    for (const hy of [0.18, 0.44]) {
      const hoop = new THREE.Mesh(GEO.cyl, band);
      hoop.scale.set(0.34, 0.06, 0.34);
      hoop.position.y = hy;
      g.add(hoop);
    }
  } else if (kind === 'urn') {
    const clay = getToyMaterial(0xc87d55, { roughness: 0.34, clearcoat: 0.55 });
    const gold = getToyMaterial(0xfbbf24, { roughness: 0.25, metalness: 0.65 });
    const belly = new THREE.Mesh(GEO.sphere, clay);
    belly.scale.set(0.28, 0.34, 0.28);
    belly.position.y = 0.32;
    belly.castShadow = true;
    g.add(belly);
    const neck = new THREE.Mesh(GEO.cyl, clay);
    neck.scale.set(0.14, 0.22, 0.14);
    neck.position.y = 0.62;
    g.add(neck);
    const rim = new THREE.Mesh(GEO.torus, gold);
    rim.rotation.x = Math.PI / 2;
    rim.scale.setScalar(0.14);
    rim.position.y = 0.72;
    g.add(rim);
  } else {
    const wood = getToyMaterial(0xb0723b, { roughness: 0.46, clearcoat: 0.28 });
    const frame = getToyMaterial(0x7c4a24, { roughness: 0.48 });
    const box = new THREE.Mesh(GEO.box, wood);
    box.scale.set(0.58, 0.56, 0.58);
    box.position.y = 0.28;
    box.castShadow = true;
    box.receiveShadow = true;
    g.add(box);
    const cross = new THREE.Mesh(GEO.box, frame);
    cross.scale.set(0.62, 0.1, 0.62);
    cross.position.y = 0.28;
    g.add(cross);
  }
  const brkGlb =
    kind === 'barrel'
      ? 'dungeon/barrel_large.glb'
      : kind === 'urn'
        ? 'dungeon/keg_decorated.glb'
        : 'dungeon/box_small_decorated.glb';
  const brkProc = new THREE.Group();
  while (g.children.length > 1) brkProc.add(g.children[1]);
  g.add(brkProc);
  Models.attachStatic(g, brkGlb, {
    targetHeight: 0.72,
    hideOnLoad: brkProc,
  });
  return g;
}

export function createPickupMesh(kind: 'coin' | 'food' | 'potion' | 'key' | 'item'): THREE.Group {
  const g = new THREE.Group();
  g.add(makeShadowDisc(0.55));
  if (kind === 'coin') {
    const coin = new THREE.Mesh(GEO.cyl, getToyMaterial(0xffd24a, { roughness: 0.18, metalness: 0.7, clearcoat: 0.85, emissive: 0xd97706, emissiveIntensity: 0.25 }));
    coin.rotation.x = Math.PI / 2;
    coin.scale.set(0.2, 0.06, 0.2);
    coin.position.y = 0.38;
    coin.castShadow = true;
    g.add(coin);
  } else if (kind === 'potion') {
    const bottle = new THREE.Mesh(GEO.sphereLow, getToyMaterial(0xf43f5e, { roughness: 0.12, clearcoat: 0.95, emissive: 0xe11d48, emissiveIntensity: 0.45 }));
    bottle.scale.set(0.18, 0.22, 0.18);
    bottle.position.y = 0.36;
    bottle.castShadow = true;
    g.add(bottle);
    const cork = new THREE.Mesh(GEO.cyl, getToyMaterial(0xd6a56c, { roughness: 0.5 }));
    cork.scale.set(0.06, 0.1, 0.06);
    cork.position.y = 0.58;
    g.add(cork);
  } else if (kind === 'food') {
    const apple = new THREE.Mesh(GEO.sphereLow, getToyMaterial(0xef4444, { roughness: 0.25, clearcoat: 0.75 }));
    apple.scale.set(0.2, 0.18, 0.2);
    apple.position.y = 0.34;
    apple.castShadow = true;
    g.add(apple);
    const leaf = new THREE.Mesh(GEO.sphereLow, getToyMaterial(0x4ade80, { roughness: 0.3 }));
    leaf.scale.set(0.09, 0.04, 0.05);
    leaf.position.set(0.07, 0.5, 0);
    g.add(leaf);
  } else if (kind === 'key') {
    const bow = new THREE.Mesh(GEO.torus, getToyMaterial(0xfde047, { roughness: 0.2, metalness: 0.75, clearcoat: 0.85, emissive: 0xeab308, emissiveIntensity: 0.35 }));
    bow.scale.setScalar(0.13);
    bow.position.set(0, 0.52, 0);
    g.add(bow);
    const shaft = new THREE.Mesh(GEO.cyl, getToyMaterial(0xfde047, { roughness: 0.2, metalness: 0.75 }));
    shaft.scale.set(0.035, 0.3, 0.035);
    shaft.position.set(0, 0.32, 0);
    g.add(shaft);
  } else {
    const gem = new THREE.Mesh(GEO.octa, getToyMaterial(0xc084fc, { roughness: 0.12, clearcoat: 0.95, emissive: 0xa855f7, emissiveIntensity: 0.65 }));
    gem.scale.set(0.2, 0.28, 0.2);
    gem.position.y = 0.42;
    gem.castShadow = true;
    g.add(gem);
  }
  const pickupGlb =
    kind === 'coin'
      ? 'dungeon/coin_stack_medium.glb'
      : kind === 'potion'
        ? 'dungeon/bottle_A_labeled_green.glb'
        : kind === 'key'
          ? 'dungeon/key.glb'
          : kind === 'food'
            ? 'dungeon/plate_food_A.glb'
            : null;
  if (pickupGlb) {
    const ph = new THREE.Group();
    while (g.children.length > 1) ph.add(g.children[1]);
    g.add(ph);
    Models.attachStatic(g, pickupGlb, {
      targetHeight: kind === 'key' ? 0.56 : 0.46,
      offsetY: 0.14,
      hideOnLoad: ph,
    });
  }
  return g;
}

export function createArrowMesh(glowColor = 0xffe066): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(GEO.cyl, getToyMaterial(0xa16236, { roughness: 0.4 }));
  shaft.rotation.x = Math.PI / 2;
  shaft.scale.set(0.028, 0.66, 0.028);
  g.add(shaft);

  const tip = new THREE.Mesh(
    GEO.cone,
    getToyMaterial(glowColor, { roughness: 0.18, metalness: 0.4, emissive: glowColor, emissiveIntensity: 0.85 })
  );
  tip.rotation.x = Math.PI / 2;
  tip.scale.set(0.068, 0.18, 0.068);
  tip.position.z = 0.36;
  g.add(tip);

  const fletchMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
  for (const rot of [0, Math.PI / 2]) {
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.18), fletchMat);
    fin.position.z = -0.26;
    fin.rotation.y = Math.PI / 2;
    fin.rotation.x = rot;
    g.add(fin);
  }
  return g;
}

export function createProjectileMesh(kind: 'arrow' | 'magic' | 'enemy', color?: number): THREE.Group {
  if (kind === 'arrow') {
    const g = createArrowMesh(color ?? 0xffe066);
    g.position.y = 0.46;
    return g;
  }
  const g = new THREE.Group();
  const col = color ?? (kind === 'enemy' ? 0xf43f5e : 0x38bdf8);
  const orb = new THREE.Mesh(
    GEO.sphereLow,
    getToyMaterial(col, { roughness: 0.1, emissive: col, emissiveIntensity: 1.2, clearcoat: 0.9 })
  );
  orb.scale.setScalar(kind === 'enemy' ? 0.16 : 0.19);
  orb.position.y = 0.46;
  g.add(orb);

  const halo = new THREE.Mesh(
    GEO.sphereLow,
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.32 })
  );
  halo.scale.setScalar(kind === 'enemy' ? 0.28 : 0.34);
  halo.position.y = 0.46;
  g.add(halo);
  return g;
}
