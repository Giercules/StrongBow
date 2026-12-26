import { C, DEFAULT_WALL, DEFAULT_FLOOR } from './Palette';
import type { HeroRamp, MonsterRamp, WallColors, FloorColors } from './Palette';
import type { ThemeId } from '../core/types';

// ----------------------------------------------------------------------------
// spriteArt — pure 2D-canvas pixel drawing routines.
// NO Phaser / DOM dependencies (only a CanvasRenderingContext2D), so these can
// be rendered both in-browser (TextureFactory) and headless in Node (art QA).
// ----------------------------------------------------------------------------

export type Ctx = CanvasRenderingContext2D;
export type Facing = 'down' | 'up' | 'side';

// Heroes render at 2x detail (HD): a 40x48 frame with finely shaded pixel art.
// Hero.ts halves its base display scale to keep on-screen size unchanged.
export const HERO_FW = 40;
export const HERO_FH = 48;
/**
 * Poses per facing: 0 idle · 1 walk-A · 2 walk-B · 3 wind-up · 4 strike.
 *
 * The attack used to be a single held frame, which meant every hero's swing was
 * a pop with no anticipation — the one place animation matters most in a brawler
 * and the game had none. Splitting it into wind-up + strike costs three frames
 * per hero and is the difference between "the sprite changed" and "they swung".
 */
export const HERO_POSES = 5;
export const HERO_FRAMES = HERO_POSES * 3; // × down / up / side

/**
 * Horizontal body lean for the attack poses: back on the wind-up, forward on the
 * strike. Every layer (body, weapon, cloak) reads this so the whole figure coils
 * and then commits as one piece instead of only the weapon moving.
 */
export function attackLean(pose: number): number {
  return pose === 3 ? -3 : pose === 4 ? 3 : 0;
}
export const MON_FW = 44;
export const MON_FH = 44;
export const BOSS_FW = 80;
export const BOSS_FH = 80;

export const R = (ctx: Ctx, x: number, y: number, w: number, h: number, c: string) => {
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w, h);
};
export const PX = (ctx: Ctx, x: number, y: number, c: string) => {
  ctx.fillStyle = c;
  ctx.fillRect(x, y, 1, 1);
};

/**
 * Draw a 1px dark outline around the opaque pixels in a region. Operates at 1:1
 * device pixels (call from un-transformed contexts only). Gives sprites a bold
 * arcade silhouette that pops against the floor.
 */
export function outlineRegion(ctx: Ctx, x: number, y: number, w: number, h: number, color = '#05050c'): void {
  // Bold 1px silhouette so characters pop on busy floors (arcade cabinet read).
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  const a = (px: number, py: number): boolean =>
    px >= 0 && py >= 0 && px < w && py < h && d[(py * w + px) * 4 + 3] > 36;
  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  const todo: number[] = [];
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const i = (py * w + px) * 4;
      if (d[i + 3] > 36) continue;
      // include diagonals for a slightly thicker, more "sticker" arcade edge
      if (
        a(px - 1, py) || a(px + 1, py) || a(px, py - 1) || a(px, py + 1) ||
        a(px - 1, py - 1) || a(px + 1, py - 1) || a(px - 1, py + 1) || a(px + 1, py + 1)
      ) todo.push(i);
    }
  }
  for (const i of todo) {
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, x, y);
}

/**
 * Soft shading pass: rim-lights the upper-left edge of a sprite and deepens the
 * lower-right + bottom into a form shadow, giving flat pixel art a rounder, more
 * dimensional look. Run BEFORE outlineRegion. Pure pixel op (safe, cosmetic).
 */
export function softShade(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  const a = (px: number, py: number): boolean => px >= 0 && py >= 0 && px < w && py < h && d[(py * w + px) * 4 + 3] > 40;
  const src = new Uint8ClampedArray(d);
  const clamp = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const i = (py * w + px) * 4;
      if (src[i + 3] <= 40) continue;
      let f = 0;
      // Hot upper-left rim + deep form shadow = arcade cabinet sticker depth
      if (!a(px, py - 1) || !a(px - 1, py)) f += 0.34;
      if (!a(px - 1, py - 1)) f += 0.12; // diagonal highlight pip
      if (!a(px, py + 1) || !a(px + 1, py)) f -= 0.28;
      f -= (py / h) * 0.1; // gentle vertical falloff
      if (f !== 0) {
        d[i] = clamp(src[i] * (1 + f));
        d[i + 1] = clamp(src[i + 1] * (1 + f));
        d[i + 2] = clamp(src[i + 2] * (1 + f));
      }
    }
  }
  ctx.putImageData(img, x, y);
}

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ============================================================================
// TILES
// ============================================================================
export function drawFloor(ctx: Ctx, ox: number, oy: number, seed: number, fp: FloorColors = DEFAULT_FLOOR, theme: ThemeId = 'crypt'): void {
  const r = rng(seed);
  /* town-organic-meadow */
  if (theme === 'town') {
    const tx = ox / 16, ty = oy / 16;
    const wave = Math.sin(tx * 0.34 + ty * 0.21) * 0.5 + Math.cos(tx * 0.19 - ty * 0.37) * 0.5;
    R(ctx, ox, oy, 16, 16, wave > 0.3 ? fp.f2 : wave < -0.3 ? fp.f0 : fp.f1);
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(r() * 14), y = Math.floor(r() * 14);
      R(ctx, ox + x, oy + y, 2, 2, r() < 0.5 ? fp.f2 : fp.f0);
    }
    for (let i = 0; i < 2; i++) {
      const bx = ox + 2 + Math.floor(r() * 12), by = oy + 5 + Math.floor(r() * 9);
      PX(ctx, bx, by, fp.f0);
      PX(ctx, bx, by - 1, fp.f3);
      PX(ctx, bx + (r() < 0.5 ? -1 : 1), by - 2, fp.hi);
    }
    const fl = r();
    if (fl < 0.14) {
      const fx = ox + 3 + Math.floor(r() * 10), fy = oy + 3 + Math.floor(r() * 10);
      PX(ctx, fx, fy + 1, fp.f0);
      PX(ctx, fx, fy, fl < 0.05 ? '#f2d96b' : fl < 0.10 ? '#f4f1df' : '#9cc2f2');
    }
    return;
  }
  // Subtle spatial stone variation so wide halls read as hand-laid slabs, not tiled noise
  const tx = ox / 16, ty = oy / 16;
  const wave = Math.sin(tx * 0.42 + ty * 0.31) * 0.5 + Math.cos(tx * 0.27 - ty * 0.45) * 0.5;
  const baseCol = wave > 0.3 ? fp.f2 : wave < -0.35 ? fp.f0 : fp.f1;
  R(ctx, ox, oy, 16, 16, baseCol);

  // Hand-laid running-bond flagstone slabs (2 staggered courses per 16x16 tile)
  const rowSplit = 8;
  const j1 = 6 + (Math.abs(Math.floor(tx * 3 + ty * 5)) % 5);
  const j2 = 2 + (Math.abs(Math.floor(tx * 7 + ty * 3)) % 5);
  const slabCols = [fp.f1, fp.f2, fp.f1, fp.f3];
  const sA = slabCols[Math.floor(r() * slabCols.length)];
  const sB = slabCols[Math.floor(r() * slabCols.length)];
  const sC = slabCols[Math.floor(r() * slabCols.length)];
  const sD = slabCols[Math.floor(r() * slabCols.length)];
  R(ctx, ox + 1, oy + 1, j1 - 1, rowSplit - 1, sA);
  R(ctx, ox + j1 + 1, oy + 1, 15 - j1, rowSplit - 1, sB);
  R(ctx, ox + 1, oy + rowSplit + 1, j2 - 1, 15 - rowSplit, sC);
  R(ctx, ox + j2 + 1, oy + rowSplit + 1, 15 - j2, 15 - rowSplit, sD);

  // Crisp top-left stone bevel highlights so torchlight catches slab edges
  ctx.fillStyle = fp.hi;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(ox + 1, oy + 1, j1 - 2, 1);
  ctx.fillRect(ox + j1 + 1, oy + 1, Math.max(0, 14 - j1), 1);
  ctx.fillRect(ox + 1, oy + rowSplit + 1, Math.max(0, j2 - 2), 1);
  ctx.fillRect(ox + j2 + 1, oy + rowSplit + 1, Math.max(0, 14 - j2), 1);
  ctx.globalAlpha = 1;

  // Deep recessed mortar grooves between slabs
  const seamA = theme === 'clockwork' || theme === 'arena' || theme === 'sanctum' ? 0.72 : 0.52;
  ctx.globalAlpha = seamA;
  R(ctx, ox, oy, 16, 1, fp.f0);
  R(ctx, ox, oy + rowSplit, 16, 1, fp.f0);
  R(ctx, ox + j1, oy, 1, rowSplit, fp.f0);
  R(ctx, ox + j2, oy + rowSplit, 1, 16 - rowSplit, fp.f0);
  ctx.globalAlpha = 1;

  // Subtle mineral speckle (low density so sprites always pop)
  const dens = 0.16;
  for (let i = 0; i < 18; i++) {
    const n = r();
    if (n > dens) continue;
    const x = 1 + Math.floor(r() * 14);
    const y = 1 + Math.floor(r() * 14);
    PX(ctx, ox + x, oy + y, n < dens * 0.55 ? fp.f0 : fp.f3);
  }

  // Shared crack / gravel base deco, then theme overlays
  const deco = r();
  if (deco < 0.12) {
    const pcx = ox + 4 + Math.floor(r() * 7);
    const pcy = oy + 6 + Math.floor(r() * 5);
    const puddle =
      theme === 'molten' ? 'rgba(90,20,0,0.55)'
      : theme === 'toxic' ? 'rgba(30,70,20,0.55)'
      : theme === 'frost' ? 'rgba(40,80,110,0.5)'
      : theme === 'shadow' ? 'rgba(20,10,40,0.55)'
      : 'rgba(18,30,50,0.6)';
    ctx.fillStyle = puddle;
    ctx.beginPath();
    ctx.ellipse(pcx, pcy, 4, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    PX(ctx, pcx - 1, pcy - 1, theme === 'molten' ? '#ff8a1e' : theme === 'toxic' ? '#8ce05a' : '#5f7ea6');
  } else if (deco < 0.26) {
    for (let i = 0; i < 6; i++) {
      const gx = ox + 2 + Math.floor(r() * 12);
      const gy = oy + 2 + Math.floor(r() * 12);
      PX(ctx, gx, gy, r() < 0.5 ? fp.f0 : fp.hi);
    }
  } else if (deco < 0.34) {
    ctx.globalAlpha = 0.6;
    R(ctx, ox + 8, oy + 1, 1, 14, fp.crack);
    R(ctx, ox + 1, oy + 8, 14, 1, fp.crack);
    ctx.globalAlpha = 0.3;
    R(ctx, ox + 9, oy + 1, 1, 14, fp.hi);
    ctx.globalAlpha = 1;
  } else if (deco < 0.48) {
    let cx = ox + 3 + Math.floor(r() * 9);
    let cy = oy + 3 + Math.floor(r() * 9);
    for (let i = 0; i < 5; i++) {
      PX(ctx, cx, cy, fp.crack);
      cx += r() < 0.5 ? 1 : 0;
      cy += r() < 0.5 ? 1 : -1;
    }
  } else if (deco < 0.6) {
    const mx = ox + 2 + Math.floor(r() * 11);
    const my = oy + 2 + Math.floor(r() * 11);
    PX(ctx, mx, my, fp.moss);
    PX(ctx, mx + 1, my, fp.moss);
    PX(ctx, mx, my + 1, fp.moss);
    PX(ctx, mx + 1, my + 1, fp.moss);
  }

  // Theme-specific flourishes so every realm's floor is instantly readable
  drawFloorThemeAccent(ctx, ox, oy, theme, r);
}

/** Extra floor paint layered after base dither — embers, frost, gears, etc. */
function drawFloorThemeAccent(ctx: Ctx, ox: number, oy: number, theme: ThemeId, r: () => number): void {
  switch (theme) {
    case 'molten':
      if (r() < 0.45) {
        const x = ox + 2 + Math.floor(r() * 11);
        const y = oy + 2 + Math.floor(r() * 11);
        PX(ctx, x, y, '#c43c06');
        PX(ctx, x + 1, y, '#ff8a1e');
        if (r() < 0.4) PX(ctx, x, y + 1, '#ffd98a');
      }
      if (r() < 0.2) {
        R(ctx, ox + 3 + Math.floor(r() * 8), oy + 10, 4, 1, '#5a1500');
      }
      break;
    case 'frost':
      for (let i = 0; i < 4; i++) {
        if (r() < 0.55) PX(ctx, ox + 1 + Math.floor(r() * 14), oy + 1 + Math.floor(r() * 14), '#eaf6ff');
      }
      if (r() < 0.3) {
        const x = ox + 4 + Math.floor(r() * 8);
        const y = oy + 4 + Math.floor(r() * 8);
        R(ctx, x, y, 3, 1, '#bfe9ff');
        R(ctx, x + 1, y - 1, 1, 3, '#bfe9ff');
      }
      break;
    case 'toxic':
      if (r() < 0.4) {
        const x = ox + 3 + Math.floor(r() * 10);
        const y = oy + 3 + Math.floor(r() * 10);
        PX(ctx, x, y, '#8ce05a');
        PX(ctx, x + 1, y, '#3f8a3a');
        PX(ctx, x, y + 1, '#b6f06a');
      }
      if (r() < 0.25) R(ctx, ox + 6, oy + 12, 1, 3, '#6fae3a');
      break;
    case 'clockwork':
      if (r() < 0.35) {
        const x = ox + 4 + Math.floor(r() * 8);
        const y = oy + 4 + Math.floor(r() * 8);
        PX(ctx, x, y, '#e6c264');
        PX(ctx, x + 1, y, '#9a7b3a');
        PX(ctx, x, y + 1, '#9a7b3a');
        PX(ctx, x + 1, y + 1, '#e6c264');
      }
      if (r() < 0.25) {
        ctx.globalAlpha = 0.45;
        R(ctx, ox + 2, oy + 7, 12, 1, '#4a3812');
        ctx.globalAlpha = 1;
      }
      break;
    case 'arena':
      if (r() < 0.3) {
        for (let i = 0; i < 3; i++) PX(ctx, ox + 3 + Math.floor(r() * 10), oy + 4 + Math.floor(r() * 8), '#9c1818');
      }
      if (r() < 0.2) {
        R(ctx, ox + 2, oy + 2, 12, 1, '#d8b87a');
        R(ctx, ox + 2, oy + 13, 12, 1, '#d8b87a');
      }
      break;
    case 'bog':
      if (r() < 0.5) {
        const x = ox + 2 + Math.floor(r() * 12);
        const y = oy + 2 + Math.floor(r() * 12);
        PX(ctx, x, y, '#4a7a38');
        PX(ctx, x + 1, y, '#3f7a34');
        PX(ctx, x, y + 1, '#244d1e');
      }
      if (r() < 0.22) {
        ctx.fillStyle = 'rgba(20,40,18,0.45)';
        ctx.beginPath();
        ctx.ellipse(ox + 8, oy + 10, 5, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'storm':
      for (let i = 0; i < 3; i++) {
        if (r() < 0.5) PX(ctx, ox + 1 + Math.floor(r() * 14), oy + 1 + Math.floor(r() * 14), '#b0c8ff');
      }
      if (r() < 0.22) {
        const x = ox + 5 + Math.floor(r() * 6);
        const y = oy + 3 + Math.floor(r() * 8);
        R(ctx, x, y, 1, 4, '#cfe0ff');
        R(ctx, x - 1, y + 1, 3, 1, '#eaf4ff');
      }
      break;
    case 'shadow':
      if (r() < 0.4) {
        ctx.globalAlpha = 0.5;
        R(ctx, ox + 2 + Math.floor(r() * 8), oy + 2 + Math.floor(r() * 8), 4, 3, '#0c0814');
        ctx.globalAlpha = 1;
      }
      if (r() < 0.28) {
        PX(ctx, ox + 4 + Math.floor(r() * 8), oy + 4 + Math.floor(r() * 8), '#8a6ab0');
        PX(ctx, ox + 5 + Math.floor(r() * 6), oy + 6 + Math.floor(r() * 6), '#b58aff');
      }
      break;
    case 'sanctum':
      if (r() < 0.35) {
        const x = ox + 5 + Math.floor(r() * 6);
        const y = oy + 5 + Math.floor(r() * 6);
        R(ctx, x, y, 3, 1, '#e6c264');
        R(ctx, x + 1, y - 1, 1, 3, '#e6c264');
        PX(ctx, x + 1, y, '#fff0b0');
      }
      if (r() < 0.2) {
        for (const [dx, dy] of [[2, 2], [13, 2], [2, 13], [13, 13]] as [number, number][]) {
          PX(ctx, ox + dx, oy + dy, '#ecdca6');
        }
      }
      break;
    case 'town':
      if (r() < 0.3) {
        PX(ctx, ox + 3 + Math.floor(r() * 10), oy + 4 + Math.floor(r() * 8), '#7fb84a');
        PX(ctx, ox + 4 + Math.floor(r() * 8), oy + 6 + Math.floor(r() * 6), '#6fa050');
      }
      break;
    default: // crypt
      if (r() < 0.25) {
        for (let i = 0; i < 2; i++) PX(ctx, ox + 3 + Math.floor(r() * 10), oy + 4 + Math.floor(r() * 8), '#3a4566');
      }
      if (r() < 0.12) {
        R(ctx, ox + 5, oy + 11, 6, 1, '#1c130b');
      }
      break;
  }
}

export function drawWall(ctx: Ctx, ox: number, oy: number, cap: boolean, seed = 0, wp: WallColors = DEFAULT_WALL): void {
  const r = rng(seed * 2654435761 + 11);
  R(ctx, ox, oy, 16, 16, wp.mortar);
  const rows = [0, 4, 8, 12];
  for (let i = 0; i < rows.length; i++) {
    const ry = rows[i];
    const offset = i % 2 === 0 ? 0 : 8;
    R(ctx, ox, oy + ry, 16, 1, wp.mortar);
    for (let bx = 0; bx < 16; bx += 8) {
      const x = ox + ((bx + offset) % 16);
      // A brick face is only 3px tall, so a full-width highlight row would make
      // a THIRD of the wall read as the highlight colour and blow the whole
      // surface out. The lighting instead goes: 1px lit top edge, mid body, 1px
      // dark bottom — with a 2px specular *pip* at the upper-left corner as the
      // only place the true highlight appears. Same light direction, far less
      // luminance, and the brick pattern survives at a distance.
      const v = r();
      const face = v < 0.34 ? wp.base : v < 0.74 ? wp.mid : wp.base;
      R(ctx, x, oy + ry + 1, 7, 3, face);
      R(ctx, x, oy + ry + 1, 7, 1, wp.lit); // lit top edge
      R(ctx, x, oy + ry + 1, 2, 1, wp.hi); // upper-left specular pip
      R(ctx, x, oy + ry + 2, 1, 2, wp.mid); // softly lit left face
      R(ctx, x, oy + ry + 3, 7, 1, wp.dark); // grounded bottom edge
      R(ctx, x + 6, oy + ry + 1, 1, 3, wp.dark); // shadowed right face
      R(ctx, x + 7, oy + ry + 1, 1, 3, wp.mortar); // vertical mortar groove
      // weathering: a chip, a pit, or a glint of quartz — one per brick at most
      const w = r();
      if (w < 0.14) PX(ctx, x + 1 + Math.floor(r() * 4), oy + ry + 2, wp.mortar);
      else if (w < 0.24) PX(ctx, x + 2 + Math.floor(r() * 3), oy + ry + 2, wp.dark);
      else if (w < 0.29) PX(ctx, x + 3 + Math.floor(r() * 2), oy + ry + 2, wp.lit);
    }
  }
  // grounding shadow at the very bottom edge
  ctx.globalAlpha = 0.5;
  R(ctx, ox, oy + 14, 16, 2, wp.dark);
  ctx.globalAlpha = 1;
  if (cap) {
    // The cap is the lit top surface seen from above — this IS where the wall is
    // allowed to be bright, because it's the plane facing the light.
    R(ctx, ox, oy, 16, 3, wp.topLit);
    R(ctx, ox, oy, 16, 1, wp.hi);
    R(ctx, ox, oy + 3, 16, 1, wp.topDark);
    ctx.globalAlpha = 0.22;
    R(ctx, ox, oy + 4, 16, 2, wp.hi);
    ctx.globalAlpha = 1;
  }
}

/**
 * Theme-specific decoration painted over the top of a wall tile so each level's
 * wall *tops* (the "roof" you see from above) look distinct — not just recolored.
 * Kept light so the brick still reads through.
 */
export function drawWallRoof(ctx: Ctx, ox: number, oy: number, theme: ThemeId, seed: number): void {
  const r = rng(seed * 8161 + 17);
  const dots = (color: string, n: number) => {
    for (let i = 0; i < n; i++) PX(ctx, ox + Math.floor(r() * 16), oy + Math.floor(r() * 16), color);
  };
  const blob = (color: string, n: number) => {
    for (let i = 0; i < n; i++) R(ctx, ox + 1 + Math.floor(r() * 13), oy + 1 + Math.floor(r() * 13), 2, 2, color);
  };
  switch (theme) {
    case 'molten':
      blob('#7a1a06', 3);
      dots('#ff8a1e', 8);
      dots('#ffd98a', 3);
      if (r() < 0.45) R(ctx, ox + 2 + Math.floor(r() * 10), oy + 12, 3, 2, '#c43c06');
      break;
    case 'frost':
      dots('#dff1ff', 9);
      dots('#bfe9ff', 5);
      blob('#eaf6ff', 3);
      if (r() < 0.4) {
        R(ctx, ox + 3, oy + 2, 1, 5, '#cfeaff');
        R(ctx, ox + 12, oy + 6, 1, 6, '#bfe9ff');
      }
      break;
    case 'toxic':
      blob('#3f8a3a', 4);
      dots('#8ce05a', 6);
      R(ctx, ox + 4 + Math.floor(r() * 8), oy + 8, 1, 5, '#6fae3a');
      if (r() < 0.35) {
        PX(ctx, ox + 6, oy + 4, '#b6f06a');
        PX(ctx, ox + 10, oy + 10, '#eaff8a');
      }
      break;
    case 'clockwork':
      for (const [dx, dy] of [[3, 3], [12, 3], [3, 12], [12, 12], [8, 8]] as [number, number][]) {
        PX(ctx, ox + dx, oy + dy, '#e6c264');
        PX(ctx, ox + dx, oy + dy + 1, '#7a5e2a');
      }
      ctx.globalAlpha = 0.55;
      R(ctx, ox, oy + 8, 16, 1, '#2a2214');
      R(ctx, ox + 8, oy, 1, 16, '#2a2214');
      ctx.globalAlpha = 1;
      break;
    case 'arena':
      blob('#9c1818', 3);
      dots('#5a0e0e', 4);
      dots('#caa56a', 4);
      if (r() < 0.4) {
        R(ctx, ox + 1, oy + 1, 14, 1, '#d8b87a');
        R(ctx, ox + 1, oy + 14, 14, 1, '#d8b87a');
      }
      break;
    case 'bog':
      blob('#3f7a34', 5);
      blob('#244d1e', 3);
      dots('#7fce58', 5);
      if (r() < 0.4) R(ctx, ox + 5 + Math.floor(r() * 6), oy + 2, 1, 6, '#5e8a3a');
      break;
    case 'storm':
      dots('#b0c8ff', 7);
      dots('#ffffff', 3);
      if (r() < 0.55) {
        const x = ox + 4 + Math.floor(r() * 8);
        const y = oy + 3 + Math.floor(r() * 8);
        R(ctx, x - 1, y, 3, 1, '#cfe0ff');
        R(ctx, x, y - 1, 1, 5, '#eaf4ff');
        R(ctx, x + 1, y + 2, 2, 1, '#ffffff');
      }
      break;
    case 'shadow':
      blob('#0c0814', 4);
      dots('#8a6ab0', 5);
      if (r() < 0.4) {
        PX(ctx, ox + 7, oy + 7, '#c79bff');
        PX(ctx, ox + 8, oy + 8, '#b58aff');
      }
      break;
    case 'sanctum':
      dots('#ffd24a', 5);
      dots('#ecdca6', 5);
      if (r() < 0.55) {
        const x = ox + 5 + Math.floor(r() * 6);
        const y = oy + 5 + Math.floor(r() * 6);
        R(ctx, x, y, 3, 1, '#e6c264');
        R(ctx, x + 1, y - 1, 1, 3, '#e6c264');
        PX(ctx, x + 1, y, '#fff0b0');
      }
      break;
    case 'town':
      dots('#e0bd84', 3);
      dots('#6fa050', 2);
      break;
    default: // crypt
      dots('#3a4566', 4);
      dots('#1b2a55', 2);
      if (r() < 0.3) blob('#0c1430', 1);
      break;
  }
}

// A carved, glowing wall decoration — themed per realm, with several motifs
// (rune ring, diamond sigil, barred window, gargoyle, mounted shield) so the
// dungeon walls feel richly decorated rather than repetitive.
export function drawWallArt(ctx: Ctx, ox: number, oy: number, theme: ThemeId, seed: number): void {
  const accents: Record<ThemeId, string> = {
    crypt: '#9ab0e8',
    molten: '#ff9a3a',
    frost: '#cfeaff',
    toxic: '#a8e05a',
    clockwork: '#f0cc66',
    arena: '#ff8a4a',
    bog: '#92b86a',
    storm: '#c0d4ff',
    shadow: '#c79bff',
    sanctum: '#ffe07a',
    town: '#e0bd84',
  };
  const col = accents[theme] ?? '#9ab0e8';
  const cx = ox + 8;
  const cy = oy + 7;
  const r = rng(seed * 2654435761 + 7);
  // Prefer theme-signature motifs (0–2) over shared (3–6)
  const motifPool =
    theme === 'molten' ? [0, 1, 5]
    : theme === 'frost' ? [0, 1, 6]
    : theme === 'toxic' ? [0, 2, 5]
    : theme === 'clockwork' ? [1, 4, 5]
    : theme === 'storm' ? [0, 2, 6]
    : theme === 'shadow' ? [0, 1, 3]
    : theme === 'sanctum' ? [0, 1, 4]
    : theme === 'arena' ? [2, 3, 4]
    : theme === 'bog' ? [2, 3, 5]
    : [0, 1, 2, 3, 4];
  const motif = motifPool[Math.floor(r() * motifPool.length)];

  // carved recess + lit top edge (common to all motifs)
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(ox + 2, oy + 1, 12, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(ox + 2, oy + 1, 12, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(ox + 2, oy + 12, 12, 1);
  // thin gold/accent frame
  ctx.globalAlpha = 0.55;
  R(ctx, ox + 2, oy + 1, 12, 1, col);
  R(ctx, ox + 2, oy + 1, 1, 12, col);
  R(ctx, ox + 13, oy + 1, 1, 12, col);
  ctx.globalAlpha = 1;

  if (motif === 0) {
    // rune ring + cross sigil
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    ctx.stroke();
    R(ctx, cx - 2, cy, 5, 1, col);
    R(ctx, cx, cy - 2, 1, 5, col);
    PX(ctx, cx, cy, '#ffffff');
    for (const [dx, dy] of [[-3, -3], [3, -3], [-3, 3], [3, 3]] as [number, number][]) PX(ctx, cx + dx, cy + dy, col);
  } else if (motif === 1) {
    // diamond sigil with a gem
    for (const [dx, dy] of [[0, -4], [-2, -2], [2, -2], [-4, 0], [4, 0], [-2, 2], [2, 2], [0, 4]] as [number, number][]) PX(ctx, cx + dx, cy + dy, col);
    R(ctx, cx - 1, cy - 1, 2, 2, col);
    PX(ctx, cx, cy, '#ffffff');
  } else if (motif === 2) {
    // barred arrow-slit window
    R(ctx, cx - 3, cy - 4, 7, 1, col);
    R(ctx, cx - 3, cy + 4, 7, 1, col);
    for (const bx of [-3, -1, 1, 3]) R(ctx, cx + bx, cy - 3, 1, 7, col);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(cx - 2, cy - 3, 1, 7);
  } else if (motif === 3) {
    // gargoyle visage with glowing eyes
    R(ctx, cx - 3, cy - 2, 6, 1, col);
    R(ctx, cx - 2, cy - 1, 1, 2, col);
    R(ctx, cx + 1, cy - 1, 1, 2, col);
    PX(ctx, cx - 2, cy - 1, '#ffffff');
    PX(ctx, cx + 1, cy - 1, '#ffffff');
    R(ctx, cx - 2, cy + 2, 4, 1, col);
    PX(ctx, cx - 2, cy + 3, col);
    PX(ctx, cx + 1, cy + 3, col);
  } else if (motif === 4) {
    // mounted round shield / boss with rivets
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.stroke();
    R(ctx, cx - 1, cy - 1, 2, 2, col);
    PX(ctx, cx, cy, '#ffffff');
    for (const [dx, dy] of [[0, -4], [0, 4], [-4, 0], [4, 0]] as [number, number][]) PX(ctx, cx + dx, cy + dy, col);
  } else if (motif === 5) {
    // theme-specific: flame / spore / cog
    if (theme === 'molten') {
      R(ctx, cx - 1, cy + 2, 2, 3, col);
      R(ctx, cx - 2, cy, 4, 2, col);
      R(ctx, cx - 1, cy - 2, 2, 2, '#ffffff');
      PX(ctx, cx, cy - 3, '#ffd98a');
    } else if (theme === 'toxic' || theme === 'bog') {
      R(ctx, cx - 2, cy + 1, 4, 2, col);
      PX(ctx, cx - 1, cy, col);
      PX(ctx, cx + 1, cy, col);
      PX(ctx, cx, cy - 1, '#ffffff');
      PX(ctx, cx - 2, cy + 3, col);
      PX(ctx, cx + 2, cy + 3, col);
    } else {
      // cog teeth
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        PX(ctx, cx + Math.round(Math.cos(ang) * 4), cy + Math.round(Math.sin(ang) * 4), col);
      }
      R(ctx, cx - 1, cy - 1, 2, 2, '#ffffff');
    }
  } else {
    // bolt / icicle / spark
    if (theme === 'frost') {
      R(ctx, cx, cy - 4, 1, 8, col);
      R(ctx, cx - 1, cy - 2, 3, 1, col);
      R(ctx, cx - 2, cy, 5, 1, '#ffffff');
    } else {
      R(ctx, cx, cy - 4, 1, 3, col);
      R(ctx, cx - 1, cy - 1, 3, 1, col);
      R(ctx, cx + 1, cy, 1, 4, col);
      PX(ctx, cx + 1, cy + 4, '#ffffff');
    }
  }
}

export function drawDoor(ctx: Ctx, ox: number, oy: number, locked: boolean): void {
  R(ctx, ox, oy, 16, 16, C.wallDark);
  R(ctx, ox + 1, oy, 14, 16, C.wallMid);
  R(ctx, ox + 2, oy + 1, 12, 14, C.doorWood);
  for (let x = ox + 3; x < ox + 14; x += 4) R(ctx, x, oy + 1, 1, 14, C.doorWoodHi);
  R(ctx, ox + 2, oy + 4, 12, 2, C.doorIron);
  R(ctx, ox + 2, oy + 10, 12, 2, C.doorIron);
  for (let x = ox + 3; x < ox + 14; x += 3) {
    PX(ctx, x, oy + 4, C.wallHi);
    PX(ctx, x, oy + 10, C.wallHi);
  }
  if (locked) {
    R(ctx, ox + 6, oy + 6, 4, 5, C.doorLockDark);
    R(ctx, ox + 6, oy + 6, 4, 1, C.doorLock);
    PX(ctx, ox + 7, oy + 8, C.doorLock);
    PX(ctx, ox + 8, oy + 8, C.doorLock);
  } else {
    R(ctx, ox + 11, oy + 7, 2, 2, C.doorLock);
  }
}

export function drawWater(ctx: Ctx, ox: number, frame: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, 16);
  g.addColorStop(0, '#0d3659');
  g.addColorStop(0.5, '#124a74');
  g.addColorStop(1, '#0b2f4f');
  ctx.fillStyle = g;
  ctx.fillRect(ox, 0, 16, 16);

  const phase = frame * 4;
  for (let row = 0; row < 4; row++) {
    const y = (row * 4 + (frame % 2)) % 16;
    const x0 = (row * 5 + phase) % 16;
    ctx.fillStyle = 'rgba(26,108,156,0.55)';
    ctx.fillRect(ox + x0, y, Math.min(7, 16 - x0), 2);
    if (x0 + 7 > 16) ctx.fillRect(ox, y, x0 + 7 - 16, 2);
    const hx = (x0 + 1) % 16;
    ctx.fillStyle = 'rgba(104,198,242,0.52)';
    ctx.fillRect(ox + hx, y, Math.min(4, 16 - hx), 1);
    if (hx + 4 > 16) ctx.fillRect(ox, y, hx + 4 - 16, 1);
  }
  const sx = (frame * 4 + 3) % 14;
  const sy = (frame * 3 + 5) % 13;
  PX(ctx, ox + sx, sy, 'rgba(214,244,255,0.85)');
  PX(ctx, ox + ((sx + 8) % 14), (sy + 7) % 14, 'rgba(176,232,255,0.65)');
}

export function drawLava(ctx: Ctx, ox: number, frame: number): void {
  R(ctx, ox, 0, 16, 16, C.lavaDark);
  const r = rng(7);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      if (r() < 0.4) PX(ctx, ox + x, y, C.lavaMid);
    }
  const cracks = [
    [2, 3, 6],
    [9, 2, 5],
    [4, 9, 7],
    [10, 11, 4],
  ];
  for (const [cx, cy, len] of cracks) {
    for (let i = 0; i < len; i++) {
      const c = (i + frame) % 3 === 0 ? C.lavaWhite : C.lavaHi;
      PX(ctx, ox + cx + i, cy + ((i + frame) % 2), c);
    }
  }
  const bx = (frame * 5 + 3) % 13;
  R(ctx, ox + bx, 12 - frame, 2, 2, C.lavaHi);
  PX(ctx, ox + bx, 12 - frame, C.lavaWhite);
}

// Neutral (greyscale) portal so it tints cleanly to a per-level colour.
export function drawPortal(ctx: Ctx, ox: number, frame: number): void {
  R(ctx, ox, 0, 16, 16, '#101018');
  const cx = ox + 8;
  const cy = 8;
  const rings = [
    [7, '#6a6a7a'],
    [5.5, '#b4b4c4'],
    [4, '#e8e8f2'],
  ];
  for (const [rad, col] of rings as [number, string][]) {
    ctx.strokeStyle = col as string;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rad as number, (rad as number) - 1, (frame / 6) * Math.PI, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + (frame / 6) * Math.PI;
    const rad = 2 + ((i + frame) % 5);
    PX(ctx, Math.round(cx + Math.cos(a) * rad), Math.round(cy + Math.sin(a) * rad), '#dfe0ee');
  }
  R(ctx, cx - 1, cy - 1, 2, 2, '#ffffff');
}

// Frozen sheet — static, baked over a floor tile. Cracked, glassy, with a sheen.
export function drawIce(ctx: Ctx, ox: number, oy: number, seed: number): void {
  const r = rng(seed * 2246822519 + 3);
  ctx.globalAlpha = 0.82;
  R(ctx, ox, oy, 16, 16, C.iceMid);
  ctx.globalAlpha = 1;
  // frosted mottling
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const n = r();
      if (n < 0.12) PX(ctx, ox + x, oy + y, C.iceDark);
      else if (n < 0.2) PX(ctx, ox + x, oy + y, C.iceHi);
    }
  // diagonal cracks
  let cx = ox + 2 + Math.floor(r() * 6);
  let cy = oy + 2 + Math.floor(r() * 4);
  for (let i = 0; i < 9; i++) {
    PX(ctx, cx, cy, C.iceDark);
    PX(ctx, cx, cy + 1, C.iceWhite);
    cx += 1;
    cy += r() < 0.5 ? 1 : 0;
    if (cy > oy + 14) break;
  }
  // glossy highlight streak (light from upper-left)
  ctx.globalAlpha = 0.5;
  R(ctx, ox + 1, oy + 1, 7, 1, C.iceWhite);
  R(ctx, ox + 1, oy + 1, 1, 6, C.iceWhite);
  ctx.globalAlpha = 1;
  PX(ctx, ox + 11, oy + 3, C.iceWhite);
  PX(ctx, ox + 4, oy + 11, C.iceHi);
}

// Toxic sludge — animated bubbling pool (4-frame sheet, y baked at 0).
export function drawPoison(ctx: Ctx, ox: number, frame: number): void {
  R(ctx, ox, 0, 16, 16, C.poisonDark);
  const r = rng(29);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) if (r() < 0.34) PX(ctx, ox + x, y, C.poisonMid);
  // drifting surface scum
  for (let i = 0; i < 3; i++) {
    const y = (i * 5 + frame * 2) % 16;
    ctx.globalAlpha = 0.7;
    R(ctx, ox + 2, y, 5, 1, C.poisonHi);
    R(ctx, ox + 9, (y + 7) % 16, 4, 1, C.poisonHi);
    ctx.globalAlpha = 1;
  }
  // rising bubbles that pop on the last frame
  const bubbles = [
    [4, 11, 0],
    [11, 8, 1],
    [7, 13, 2],
  ];
  for (const [bx, by, ph] of bubbles) {
    const f = (frame + ph) % 4;
    const yy = by - f * 2;
    if (f === 3) {
      PX(ctx, ox + bx - 1, yy, C.poisonGas);
      PX(ctx, ox + bx + 1, yy, C.poisonGas);
    } else {
      R(ctx, ox + bx, yy, 2, 2, C.poisonHi);
      PX(ctx, ox + bx, yy, C.poisonGas);
    }
  }
}

// Spike trap — telegraphed retract/extend cycle (4-frame sheet, y baked at 0).
// frame 0 = flush plate (safe-looking), 3 = fully extended steel.
export function drawSpikes(ctx: Ctx, ox: number, frame: number): void {
  // recessed floor plate
  R(ctx, ox, 0, 16, 16, C.spikeBase);
  R(ctx, ox + 1, 1, 14, 14, '#222a3c');
  // bolt holes
  PX(ctx, ox + 2, 2, '#0a0e18');
  PX(ctx, ox + 13, 2, '#0a0e18');
  PX(ctx, ox + 2, 13, '#0a0e18');
  PX(ctx, ox + 13, 13, '#0a0e18');
  const ext = [0, 3, 6, 8][frame % 4]; // how far spikes protrude
  if (ext === 0) {
    // flush — a faint warning grid
    ctx.globalAlpha = 0.5;
    for (let x = 3; x < 14; x += 4) R(ctx, ox + x, 3, 1, 10, '#39435c');
    ctx.globalAlpha = 1;
    return;
  }
  const cols = [3, 7, 11];
  for (const c of cols) {
    const topY = 14 - ext;
    // triangular spike
    for (let i = 0; i < ext; i++) {
      const w = Math.max(1, Math.round((i / ext) * 3));
      R(ctx, ox + c - (w >> 1) + 1, 14 - i, w, 1, C.spikeSteel);
    }
    PX(ctx, ox + c + 1, topY, C.spikeHi);
    if (frame === 3) PX(ctx, ox + c + 1, 14, C.spikeBlood);
  }
}

// ============================================================================
// OBJECTS / DECOR
// ============================================================================
// Neutral (greyscale) flame so the sprite tints cleanly to any element colour.
export function drawTorch(ctx: Ctx, ox: number, frame: number): void {
  R(ctx, ox + 7, 9, 2, 6, '#544c44'); // bracket (neutral)
  R(ctx, ox + 6, 14, 4, 1, '#544c44');
  const sway = [0, 1, 0, -1][frame % 4];
  R(ctx, ox + 6 + sway, 6, 4, 4, '#b9b9c8'); // flame edge
  R(ctx, ox + 6 + sway, 4, 3, 4, '#e6e6f0'); // flame mid
  R(ctx, ox + 7 + sway, 2, 2, 3, '#ffffff'); // flame core
  PX(ctx, ox + 7 + sway, 2, '#ffffff');
  PX(ctx, ox + 8 + sway, 0 + (frame % 2), '#eaeaf2');
}

// A 24x24 arcane summoning rift: a runed stone altar flanked by obelisks, with a
// swirling portal core orbited by rune-motes. Four frames pulse + rotate it.
export function drawGenerator(ctx: Ctx, ox: number, frame: number): void {
  const cx = ox + 12;
  const pulse = [0, 1, 2, 1][frame % 4];
  const rot = (frame / 4) * Math.PI;

  // ---- stone plinth ----
  R(ctx, cx - 8, 17, 16, 5, '#241f38');
  R(ctx, cx - 8, 17, 16, 1, '#4a4068');
  R(ctx, cx - 8, 21, 16, 1, '#120e20');
  R(ctx, cx - 8, 17, 1, 5, '#3a3056');
  R(ctx, cx + 7, 17, 1, 5, '#120e20');
  for (let i = -2; i <= 2; i++) PX(ctx, cx + i * 3, 19, i % 2 === 0 ? '#c79bff' : '#7fe4ff'); // rune row

  // ---- flanking obelisks with glyph glints ----
  R(ctx, cx - 11, 7, 3, 11, '#1c1830');
  R(ctx, cx - 11, 7, 1, 11, '#3a3056');
  R(ctx, cx + 8, 7, 3, 11, '#1c1830');
  R(ctx, cx + 10, 7, 1, 11, '#120e20');
  PX(ctx, cx - 10, 10, '#7fe4ff');
  PX(ctx, cx + 9, 10, '#7fe4ff');
  PX(ctx, cx - 10, 14, '#c79bff');
  PX(ctx, cx + 9, 14, '#c79bff');

  // ---- swirling rift core ----
  const ccy = 10;
  ctx.save();
  ctx.strokeStyle = '#4a18a8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, ccy, 6 + pulse, 6 + pulse, rot, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#8a3cff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(cx, ccy, 4 + pulse * 0.5, 5 + pulse * 0.5, rot + 1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#c79bff';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(cx, ccy, 2.5, 3.5, rot, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  R(ctx, cx - 1, ccy - 1, 2, 2, '#ffffff'); // bright core

  // ---- orbiting rune motes ----
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + (frame / 4) * Math.PI * 2;
    PX(ctx, Math.round(cx + Math.cos(a) * 8), Math.round(ccy + Math.sin(a) * 7), i % 2 ? '#7fe4ff' : '#c79bff');
  }
  PX(ctx, cx + [-2, 1, 0, 2][frame % 4], 4 - (frame % 2), '#dffaff'); // rising spark
}

export function drawChest(ctx: Ctx, ox: number, oy: number, open: boolean): void {
  R(ctx, ox + 2, oy + 7, 12, 7, C.doorWood);
  R(ctx, ox + 2, oy + 7, 12, 1, C.doorWoodHi);
  R(ctx, ox + 2, oy + 10, 12, 2, C.coinDark);
  R(ctx, ox + 7, oy + 7, 2, 7, C.coinDark);
  if (!open) {
    R(ctx, ox + 2, oy + 4, 12, 4, C.doorWoodHi);
    R(ctx, ox + 2, oy + 4, 12, 1, '#9a6a30');
    R(ctx, ox + 7, oy + 4, 2, 4, C.coinMid);
    PX(ctx, ox + 7, oy + 8, C.coinHi);
  } else {
    R(ctx, ox + 2, oy + 2, 12, 3, C.doorWood);
    R(ctx, ox + 4, oy + 6, 8, 3, C.coinHi);
    PX(ctx, ox + 5, oy + 6, C.portalCore);
    PX(ctx, ox + 9, oy + 7, C.portalCore);
  }
}

export function drawShrine(ctx: Ctx, ox: number, oy: number, lit: boolean): void {
  R(ctx, ox + 4, oy + 11, 8, 4, C.wallMid);
  R(ctx, ox + 3, oy + 14, 10, 2, C.wallDark);
  R(ctx, ox + 5, oy + 5, 6, 7, C.wallLit);
  R(ctx, ox + 5, oy + 5, 6, 1, C.wallHi);
  R(ctx, ox + 5, oy + 4, 6, 2, C.wallDark);
  if (lit) {
    R(ctx, ox + 6, oy + 1, 4, 4, C.fireMid);
    R(ctx, ox + 7, oy, 2, 3, C.fireCore);
    PX(ctx, ox + 7, oy, C.portalCore);
  } else {
    R(ctx, ox + 6, oy + 3, 4, 1, C.coinDark);
  }
}

export function drawPillar(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 8, oy, 16, 32, C.wallBase);
  R(ctx, ox + 8, oy, 4, 32, C.wallLit);
  R(ctx, ox + 20, oy, 4, 32, C.wallDark);
  R(ctx, ox + 6, oy, 20, 4, C.wallMid); // capital
  R(ctx, ox + 6, oy + 28, 20, 4, C.wallMid); // base
  R(ctx, ox + 8, oy, 16, 2, C.wallHi);
  R(ctx, ox + 12, oy + 6, 1, 20, 'rgba(0,0,0,0.16)'); // flute grooves
  R(ctx, ox + 19, oy + 6, 1, 20, 'rgba(0,0,0,0.16)');
  R(ctx, ox + 15, oy + 6, 2, 20, 'rgba(255,255,255,0.06)');
}

export function drawBones(ctx: Ctx, ox: number, oy: number): void {
  const b = '#cdd2e0';
  const d = '#7d839a';
  R(ctx, ox + 6, oy + 22, 16, 2, b);
  R(ctx, ox + 5, oy + 21, 2, 4, b); R(ctx, ox + 21, oy + 21, 2, 4, b); // bone ends
  R(ctx, ox + 8, oy + 27, 12, 2, b);
  R(ctx, ox + 20, oy + 24, 2, 2, d);
  R(ctx, ox + 12, oy + 15, 8, 7, b); // skull
  R(ctx, ox + 12, oy + 15, 8, 1, '#eef0f6');
  R(ctx, ox + 14, oy + 18, 2, 2, '#202433'); // eyes
  R(ctx, ox + 17, oy + 18, 2, 2, '#202433');
  R(ctx, ox + 15, oy + 21, 2, 1, d); // jaw
}

export function drawRubble(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 8, oy + 20, 9, 7, C.wallMid);
  R(ctx, ox + 16, oy + 22, 7, 5, C.wallDark);
  R(ctx, ox + 11, oy + 17, 5, 4, C.wallLit);
  R(ctx, ox + 8, oy + 20, 9, 1, C.wallHi);
  R(ctx, ox + 11, oy + 17, 5, 1, C.wallHi);
  PX(ctx, ox + 10, oy + 26, C.wallHi);
  PX(ctx, ox + 19, oy + 25, C.wallBase);
}

export function drawBanner(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 10, oy + 2, 12, 22, '#2b59b0');
  R(ctx, ox + 10, oy + 2, 12, 2, C.coinMid); // gold rod
  R(ctx, ox + 10, oy + 2, 3, 22, '#3f72d0'); // lit fold
  R(ctx, ox + 19, oy + 2, 3, 22, '#1d3f86'); // shadow fold
  R(ctx, ox + 14, oy + 6, 4, 10, C.coinHi); // sigil bar
  R(ctx, ox + 13, oy + 9, 6, 3, C.coinHi);
  R(ctx, ox + 10, oy + 24, 4, 4, C.hudBg); // swallowtail
  R(ctx, ox + 18, oy + 24, 4, 4, C.hudBg);
}

export function drawCrystal(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 18, oy + 10, 4, 18, C.crystalDk); // back shard
  R(ctx, ox + 18, oy + 8, 4, 4, C.crystal);
  R(ctx, ox + 10, oy + 12, 6, 16, C.crystal); // main shard
  R(ctx, ox + 10, oy + 12, 2, 16, C.crystalHi);
  R(ctx, ox + 12, oy + 6, 2, 8, C.crystal);
  R(ctx, ox + 12, oy + 6, 1, 8, C.crystalHi);
  PX(ctx, ox + 12, oy + 5, C.crystalHi);
  R(ctx, ox + 6, oy + 20, 4, 8, C.crystalDk); // small shard
  PX(ctx, ox + 6, oy + 19, C.crystal);
  ctx.globalAlpha = 0.6;
  R(ctx, ox + 4, oy + 26, 22, 3, C.iceHi); // frost base
  ctx.globalAlpha = 1;
}

export function drawCog(ctx: Ctx, ox: number, oy: number): void {
  const cx = ox + 16;
  const cy = oy + 16;
  for (let a = 0; a < 10; a++) {
    const ang = (a / 10) * Math.PI * 2;
    R(ctx, Math.round(cx + Math.cos(ang) * 12) - 2, Math.round(cy + Math.sin(ang) * 12) - 2, 4, 4, C.cog);
  }
  ctx.fillStyle = C.cog; ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.cogHi; ctx.beginPath(); ctx.arc(cx - 2, cy - 2, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.cogDk; ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  PX(ctx, cx - 3, cy - 3, '#fff0c0');
}

export function drawVines(ctx: Ctx, ox: number, oy: number): void {
  for (const [vx, len] of [[8, 22], [16, 28], [24, 18]] as [number, number][]) {
    for (let i = 0; i < len; i += 2) {
      R(ctx, ox + vx + (i % 4 === 0 ? 0 : 2), oy + i, 2, 2, i % 6 === 0 ? C.vineHi : C.vine);
    }
    R(ctx, ox + vx - 2, oy + len - 2, 6, 4, C.vineHi); // leaf
    R(ctx, ox + vx - 1, oy + len - 1, 4, 2, C.vine);
  }
}

export function drawBloodStain(ctx: Ctx, ox: number, oy: number): void {
  ctx.fillStyle = C.bloodDark; ctx.beginPath(); ctx.ellipse(ox + 16, oy + 18, 11, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.bloodMid; ctx.beginPath(); ctx.ellipse(ox + 14, oy + 16, 6, 3.6, 0, 0, Math.PI * 2); ctx.fill();
  R(ctx, ox + 25, oy + 11, 2, 2, C.bloodMid); // splatter
  R(ctx, ox + 6, oy + 24, 2, 2, C.bloodDark);
  R(ctx, ox + 24, oy + 24, 2, 2, C.bloodDark);
  PX(ctx, ox + 13, oy + 15, '#c44');
}

export function drawSkullPike(ctx: Ctx, ox: number, oy: number): void {
  const b = '#d8dce8';
  R(ctx, ox + 14, oy + 12, 4, 18, '#5a4a2a'); // pole
  R(ctx, ox + 14, oy + 12, 1, 18, '#7a6238');
  R(ctx, ox + 10, oy + 4, 12, 10, b); // cranium
  R(ctx, ox + 10, oy + 4, 12, 2, '#f2f4fa');
  R(ctx, ox + 12, oy + 14, 8, 4, b); // jaw
  R(ctx, ox + 12, oy + 8, 3, 3, '#202433'); // eyes
  R(ctx, ox + 18, oy + 8, 3, 3, '#202433');
  R(ctx, ox + 15, oy + 12, 2, 2, '#202433'); // nose
  for (let i = 0; i < 3; i++) PX(ctx, ox + 13 + i * 3, oy + 17, '#5a5f70'); // teeth gaps
}

export function drawBogStump(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 8, oy + 14, 16, 14, '#3a2a1a');
  R(ctx, ox + 8, oy + 14, 16, 3, '#3f6a2e'); // moss cap
  R(ctx, ox + 8, oy + 14, 4, 14, '#4e3a22'); // lit side
  R(ctx, ox + 20, oy + 14, 4, 14, '#241a10'); // shade
  PX(ctx, ox + 12, oy + 14, '#7fce58'); PX(ctx, ox + 18, oy + 15, '#7fce58');
  R(ctx, ox + 12, oy + 18, 2, 8, '#241a10'); // bark cracks
  R(ctx, ox + 18, oy + 18, 2, 8, '#241a10');
  R(ctx, ox + 4, oy + 26, 8, 2, '#2a1e12'); // roots
  R(ctx, ox + 20, oy + 26, 8, 2, '#2a1e12');
}

export function drawLilypad(ctx: Ctx, ox: number, oy: number): void {
  ctx.fillStyle = '#2f6a34'; ctx.beginPath(); ctx.ellipse(ox + 16, oy + 18, 12, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3f8a3a'; ctx.beginPath(); ctx.ellipse(ox + 14, oy + 16, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
  R(ctx, ox + 16, oy + 18, 8, 2, '#16331c'); // wedge cut
  R(ctx, ox + 11, oy + 13, 5, 4, '#e8c0e0'); // bloom
  R(ctx, ox + 12, oy + 14, 3, 2, '#fff0fa');
}

export function drawStormRod(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 14, oy + 8, 4, 22, '#8b94a8'); // pole
  R(ctx, ox + 14, oy + 8, 1, 22, '#cfe0ff');
  R(ctx, ox + 10, oy + 26, 12, 4, '#444b60'); // base
  ctx.fillStyle = '#b0c8ff'; ctx.beginPath(); ctx.arc(ox + 16, oy + 5, 5, 0, Math.PI * 2); ctx.fill();
  PX(ctx, ox + 16, oy + 1, '#ffffff');
  PX(ctx, ox + 10, oy + 4, '#7fd0ff'); PX(ctx, ox + 21, oy + 4, '#7fd0ff');
  R(ctx, ox + 15, oy + 10, 2, 4, '#eaf4ff'); // crackle down pole
}

export function drawSkyCrystal(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 14, oy + 6, 4, 20, '#6fb0d8');
  R(ctx, ox + 12, oy + 10, 8, 12, '#9fd8ff');
  R(ctx, ox + 14, oy + 8, 4, 16, '#cfeeff');
  R(ctx, ox + 15, oy + 8, 1, 14, '#ffffff');
  PX(ctx, ox + 16, oy + 9, '#ffffff');
  R(ctx, ox + 12, oy + 16, 2, 3, '#4a8ab0'); R(ctx, ox + 18, oy + 18, 2, 3, '#4a8ab0');
}

export function drawVoidRift(ctx: Ctx, ox: number, oy: number): void {
  ctx.fillStyle = '#0c0814'; ctx.beginPath(); ctx.ellipse(ox + 16, oy + 16, 10, 12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#241636'; ctx.beginPath(); ctx.ellipse(ox + 16, oy + 16, 6, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2456'; ctx.beginPath(); ctx.ellipse(ox + 16, oy + 16, 3, 4, 0, 0, Math.PI * 2); ctx.fill();
  PX(ctx, ox + 16, oy + 9, '#8a6ab0');
  R(ctx, ox + 14, oy + 18, 2, 2, '#b58aff');
  PX(ctx, ox + 18, oy + 22, '#6a4f9a');
}

export function drawSanctumGlyph(ctx: Ctx, ox: number, oy: number): void {
  const g = '#ecdca6';
  R(ctx, ox + 8, oy + 16, 16, 2, g);
  R(ctx, ox + 16, oy + 8, 2, 16, g);
  R(ctx, ox + 16, oy + 7, 2, 2, '#fff4cf'); // points
  R(ctx, ox + 7, oy + 16, 2, 2, g); R(ctx, ox + 23, oy + 16, 2, 2, g); R(ctx, ox + 16, oy + 23, 2, 2, g);
  ctx.strokeStyle = '#b0962e'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ox + 16, oy + 16, 7, 0, Math.PI * 2); ctx.stroke();
  PX(ctx, ox + 12, oy + 12, '#fff4cf'); PX(ctx, ox + 20, oy + 20, '#fff4cf');
}

export function drawBrazier(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 12, oy + 18, 8, 10, '#7a5e2a'); // stem
  R(ctx, ox + 12, oy + 18, 2, 10, '#a07e36');
  R(ctx, ox + 10, oy + 26, 12, 2, '#4a3812'); // foot
  R(ctx, ox + 8, oy + 14, 16, 6, '#e6c264'); // bowl
  R(ctx, ox + 8, oy + 14, 16, 2, '#fff0b0');
  R(ctx, ox + 8, oy + 18, 16, 2, '#a07e36');
  R(ctx, ox + 12, oy + 8, 8, 6, C.fireMid); // flame
  R(ctx, ox + 14, oy + 4, 4, 6, C.fireCore);
  PX(ctx, ox + 16, oy + 2, '#fff2b0');
}

export function drawGravestone(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 10, oy + 6, 12, 22, '#6a7388');
  R(ctx, ox + 12, oy + 4, 8, 4, '#6a7388'); // rounded top
  R(ctx, ox + 10, oy + 6, 12, 2, '#9aa0b4'); // lit
  R(ctx, ox + 20, oy + 6, 2, 22, '#4a5168'); // shade
  R(ctx, ox + 14, oy + 12, 4, 10, '#3a3f52'); // cross
  R(ctx, ox + 12, oy + 14, 8, 2, '#3a3f52');
  R(ctx, ox + 6, oy + 26, 20, 4, '#2a1d12'); // mound
  PX(ctx, ox + 8, oy + 25, '#3c4a26'); PX(ctx, ox + 20, oy + 24, '#3c4a26');
}

export function drawCandle(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 13, oy + 14, 6, 14, '#e0dcc0');
  R(ctx, ox + 13, oy + 14, 2, 14, '#ffffff'); // lit side
  R(ctx, ox + 18, oy + 14, 1, 14, '#b8b49a'); // shade
  R(ctx, ox + 11, oy + 26, 10, 2, '#5a3a1c'); // holder
  R(ctx, ox + 14, oy + 8, 4, 6, '#c87828'); // flame
  R(ctx, ox + 15, oy + 5, 2, 4, '#e8a040');
  PX(ctx, ox + 15, oy + 4, '#ffd878');
}

export function drawLavaCrack(ctx: Ctx, ox: number, oy: number): void {
  ctx.strokeStyle = '#ff8a1e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(ox + 4, oy + 18); ctx.lineTo(ox + 12, oy + 12); ctx.lineTo(ox + 18, oy + 22); ctx.lineTo(ox + 28, oy + 16); ctx.stroke();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 1; ctx.stroke();
  R(ctx, ox + 11, oy + 11, 3, 3, '#fff2b0');
  R(ctx, ox + 17, oy + 21, 3, 3, '#fff2b0');
}

export function drawObsidian(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 8, oy + 14, 16, 14, '#1a1018');
  R(ctx, ox + 12, oy + 10, 8, 6, '#241624');
  R(ctx, ox + 8, oy + 14, 16, 2, '#3a2a3a'); // sheen
  R(ctx, ox + 9, oy + 16, 3, 8, '#2e1e2e');
  PX(ctx, ox + 14, oy + 18, '#c4451c'); // embers
  R(ctx, ox + 17, oy + 21, 2, 2, '#ff8a1e');
  PX(ctx, ox + 12, oy + 24, '#c4451c');
}

export function drawIcicle(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 6, oy, 22, 2, '#cfeeff');
  for (const [x, len] of [[10, 14], [16, 20], [22, 12]] as [number, number][]) {
    for (let i = 0; i < len; i++) {
      const w = Math.max(1, Math.round((1 - i / len) * 4));
      R(ctx, ox + x - (w >> 1), oy + i, w, 1, i < 4 ? '#eaf6ff' : '#9fd8ff');
    }
    PX(ctx, ox + x, oy + 2, '#ffffff');
  }
}

export function drawFrostBanner(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 10, oy + 2, 12, 24, '#3a6a9a');
  R(ctx, ox + 10, oy + 2, 12, 2, '#cfeaff'); // rod
  R(ctx, ox + 10, oy + 2, 3, 24, '#5a8ec0'); // lit fold
  R(ctx, ox + 19, oy + 2, 3, 24, '#2a527a'); // shade
  R(ctx, ox + 14, oy + 8, 4, 4, '#cfeaff'); // snowflake
  R(ctx, ox + 12, oy + 13, 8, 2, '#cfeaff');
  R(ctx, ox + 10, oy + 26, 3, 3, '#3a6a9a'); R(ctx, ox + 16, oy + 26, 3, 3, '#3a6a9a'); R(ctx, ox + 20, oy + 26, 2, 3, '#3a6a9a');
}

export function drawToxicMushroom(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 12, oy + 18, 4, 10, '#cfc0a0'); // stalk
  R(ctx, ox + 12, oy + 18, 1, 10, '#e8dcc0');
  R(ctx, ox + 8, oy + 12, 12, 6, '#6a2c8a'); // cap
  R(ctx, ox + 8, oy + 12, 12, 2, '#9a4cc0');
  R(ctx, ox + 12, oy + 14, 3, 2, '#e0b0ff'); R(ctx, ox + 17, oy + 16, 3, 2, '#e0b0ff'); // spots
  R(ctx, ox + 19, oy + 21, 4, 7, '#cfc0a0'); // small one
  R(ctx, ox + 17, oy + 17, 8, 5, '#7a3a9a');
  R(ctx, ox + 17, oy + 17, 8, 1, '#9a4cc0');
  R(ctx, ox + 8, oy + 26, 16, 2, '#3f8a3a'); // moss
}

export function drawPipe(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 4, oy + 12, 24, 8, '#5a4a28');
  R(ctx, ox + 4, oy + 12, 24, 2, '#8a6e34'); // lit
  R(ctx, ox + 4, oy + 18, 24, 2, '#2a2214'); // shade
  R(ctx, ox + 2, oy + 10, 6, 12, '#7a5e2a'); // flanges
  R(ctx, ox + 24, oy + 10, 6, 12, '#7a5e2a');
  R(ctx, ox + 2, oy + 10, 6, 2, '#a07e36');
  R(ctx, ox + 24, oy + 10, 6, 2, '#a07e36');
  PX(ctx, ox + 6, oy + 14, '#e6c264'); PX(ctx, ox + 26, oy + 14, '#e6c264');
}

export function drawGauge(ctx: Ctx, ox: number, oy: number): void {
  ctx.fillStyle = '#2a2214'; ctx.beginPath(); ctx.arc(ox + 16, oy + 16, 10, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e6c264'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ox + 16, oy + 16, 10, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#1a160c'; ctx.beginPath(); ctx.arc(ox + 16, oy + 16, 7, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; PX(ctx, Math.round(ox + 16 + Math.cos(a) * 7), Math.round(oy + 16 + Math.sin(a) * 7), '#e6c264'); }
  ctx.strokeStyle = '#ff5a3a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ox + 16, oy + 16); ctx.lineTo(ox + 22, oy + 10); ctx.stroke();
  R(ctx, ox + 15, oy + 15, 2, 2, '#fff4cf');
}

export function drawWeaponRack(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 4, oy + 26, 24, 2, '#3a2614'); // base
  R(ctx, ox + 4, oy + 4, 2, 24, '#5a3a1c'); // frame
  R(ctx, ox + 26, oy + 4, 2, 24, '#5a3a1c');
  R(ctx, ox + 4, oy + 4, 24, 2, '#5a3a1c');
  R(ctx, ox + 4, oy + 4, 24, 1, '#7a5128');
  R(ctx, ox + 10, oy + 6, 2, 18, '#b9c4dd'); // sword
  R(ctx, ox + 8, oy + 22, 6, 2, '#caa56a');
  R(ctx, ox + 17, oy + 5, 2, 21, '#caa56a'); // spear
  R(ctx, ox + 17, oy + 3, 2, 4, '#dfe6ff');
  R(ctx, ox + 22, oy + 8, 2, 16, '#8a5a30'); // axe haft
  R(ctx, ox + 21, oy + 7, 5, 4, '#b9c4dd');
}

export function drawDeadTree(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 14, oy + 12, 4, 16, '#2a1e12'); // trunk
  R(ctx, ox + 14, oy + 12, 2, 16, '#3a2a18');
  R(ctx, ox + 8, oy + 10, 6, 2, '#2a1e12'); // branches
  R(ctx, ox + 6, oy + 6, 3, 4, '#2a1e12');
  R(ctx, ox + 18, oy + 8, 6, 2, '#2a1e12');
  R(ctx, ox + 22, oy + 4, 3, 4, '#2a1e12');
  R(ctx, ox + 15, oy + 4, 2, 8, '#2a1e12'); // top
  PX(ctx, ox + 7, oy + 7, '#3f6a2e'); PX(ctx, ox + 23, oy + 5, '#3f6a2e'); // moss
  R(ctx, ox + 11, oy + 26, 10, 2, '#16240f');
}

export function drawCattail(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 10, oy + 8, 2, 20, '#3f7a34'); // reeds
  R(ctx, ox + 18, oy + 6, 2, 22, '#3f7a34');
  R(ctx, ox + 22, oy + 12, 2, 16, '#3f7a34');
  R(ctx, ox + 8, oy + 12, 4, 6, '#5a3a1c'); // heads
  R(ctx, ox + 16, oy + 10, 4, 6, '#5a3a1c');
  R(ctx, ox + 8, oy + 12, 2, 6, '#6e4a24');
  PX(ctx, ox + 10, oy + 6, '#7fce58'); PX(ctx, ox + 18, oy + 4, '#7fce58');
}

export function drawStormOrb(ctx: Ctx, ox: number, oy: number): void {
  ctx.fillStyle = '#3a4a90'; ctx.beginPath(); ctx.arc(ox + 16, oy + 14, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7f9aff'; ctx.beginPath(); ctx.arc(ox + 16, oy + 14, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#cfe0ff'; ctx.beginPath(); ctx.arc(ox + 15, oy + 13, 2.4, 0, Math.PI * 2); ctx.fill();
  PX(ctx, ox + 16, oy + 14, '#ffffff');
  for (const [dx, dy] of [[-9, -4], [9, 4], [-7, 7], [7, -7]] as [number, number][]) R(ctx, ox + 16 + dx, oy + 14 + dy, 2, 2, '#cfe0ff');
  R(ctx, ox + 12, oy + 26, 8, 2, '#2a2e4a'); // stand
}

export function drawBonePile(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 6, oy + 22, 20, 6, '#c9c2a6');
  R(ctx, ox + 6, oy + 22, 20, 2, '#efe9cf');
  R(ctx, ox + 12, oy + 16, 8, 8, '#efe9cf'); // skull
  R(ctx, ox + 14, oy + 20, 2, 2, '#3a3020'); R(ctx, ox + 18, oy + 20, 2, 2, '#3a3020'); // eyes
  R(ctx, ox + 8, oy + 18, 2, 6, '#c9c2a6'); R(ctx, ox + 22, oy + 18, 2, 6, '#c9c2a6'); // ribs
  R(ctx, ox + 10, oy + 25, 12, 1, '#9a957e');
  PX(ctx, ox + 16, oy + 26, '#8a6ab0');
}

export function drawRuneCircle(ctx: Ctx, ox: number, oy: number): void {
  ctx.strokeStyle = '#8a6ab0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ox + 16, oy + 16, 10, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#5a4080'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ox + 16, oy + 16, 6, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; R(ctx, Math.round(ox + 16 + Math.cos(a) * 10) - 1, Math.round(oy + 16 + Math.sin(a) * 10) - 1, 2, 2, '#c79bff'); }
  R(ctx, ox + 14, oy + 14, 4, 4, '#b58aff');
  PX(ctx, ox + 15, oy + 15, '#e8d0ff');
}

export function drawIdol(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 10, oy + 24, 12, 4, '#7a5e2a'); // base
  R(ctx, ox + 12, oy + 8, 8, 16, '#e6c264'); // body
  R(ctx, ox + 12, oy + 8, 3, 16, '#fff4cf'); // lit
  R(ctx, ox + 18, oy + 8, 2, 16, '#a07e36'); // shade
  R(ctx, ox + 10, oy + 6, 12, 6, '#e6c264'); // head
  R(ctx, ox + 10, oy + 6, 12, 1, '#fff4cf');
  R(ctx, ox + 13, oy + 9, 2, 2, '#3a2a10'); R(ctx, ox + 17, oy + 9, 2, 2, '#3a2a10'); // eyes
  R(ctx, ox + 14, oy + 15, 4, 4, '#fff4cf'); // chest gem
  PX(ctx, ox + 15, oy + 16, '#ffffff');
}

export function drawAltar(ctx: Ctx, ox: number, oy: number): void {
  R(ctx, ox + 6, oy + 18, 20, 10, '#a89c78'); // slab
  R(ctx, ox + 6, oy + 18, 20, 2, '#ecdca6'); // lit top
  R(ctx, ox + 22, oy + 18, 4, 10, '#7a6e50'); // shade
  R(ctx, ox + 8, oy + 26, 16, 2, '#3a3426'); // shadow
  R(ctx, ox + 10, oy + 12, 12, 6, '#8a7e5e'); // pedestal
  R(ctx, ox + 10, oy + 12, 12, 1, '#b0a47e');
  R(ctx, ox + 13, oy + 14, 6, 3, '#ffd24a'); // glyph
  PX(ctx, ox + 14, oy + 15, '#fff4cf'); PX(ctx, ox + 17, oy + 15, '#fff4cf');
}

// ============================================================================
// PICKUPS / ITEMS
// ============================================================================
export function drawCoin(ctx: Ctx, ox: number, frame: number): void {
  const widths = [8, 5, 2, 5];
  const w = widths[frame % 4];
  const x = ox + 8 - w / 2;
  R(ctx, x, 4, w, 8, C.coinMid);
  R(ctx, x, 4, w, 2, C.coinHi);
  R(ctx, x, 11, w, 1, C.coinDark);
  if (w >= 5) {
    R(ctx, ox + 7, 6, 2, 4, '#b8860f');
    PX(ctx, ox + 7, 6, C.coinHi);
    PX(ctx, ox + 8, 9, C.coinDark);
  }
}

export function drawGem(ctx: Ctx): void {
  R(ctx, 7, 3, 2, 2, C.gem);
  R(ctx, 5, 5, 6, 3, C.gem);
  R(ctx, 6, 8, 4, 2, C.gem);
  R(ctx, 7, 10, 2, 1, C.gem);
  R(ctx, 7, 3, 1, 6, '#bafff6');
  R(ctx, 5, 5, 6, 1, '#7af0e4');
  R(ctx, 9, 6, 2, 3, '#1aa094');
  PX(ctx, 7, 5, '#ffffff');
}

export function drawFood(ctx: Ctx): void {
  R(ctx, 4, 5, 6, 6, '#9c4e22');
  R(ctx, 4, 5, 6, 1, '#c87a3a');
  R(ctx, 4, 5, 1, 6, '#b8632a');
  R(ctx, 8, 5, 2, 6, '#6e3416');
  PX(ctx, 6, 7, '#c87a3a');
  PX(ctx, 5, 9, '#7a3a18');
  R(ctx, 9, 10, 4, 3, '#e7d8b0');
  R(ctx, 9, 10, 4, 1, '#fff3d0');
  PX(ctx, 12, 12, '#fff3d0');
}

export function drawPotion(ctx: Ctx, color: string, hi: string): void {
  R(ctx, 6, 2, 4, 2, '#7a5a3a');
  R(ctx, 6, 2, 4, 1, '#9a7a52');
  R(ctx, 7, 4, 2, 1, '#cdd2e0');
  R(ctx, 4, 5, 8, 9, '#10141e');
  R(ctx, 5, 6, 6, 7, color);
  R(ctx, 5, 6, 2, 7, hi);
  R(ctx, 9, 6, 2, 7, 'rgba(0,0,0,0.28)');
  R(ctx, 5, 9, 6, 1, hi);
  PX(ctx, 6, 7, '#ffffff');
  PX(ctx, 8, 11, hi);
  PX(ctx, 7, 12, hi);
}

export function drawKey(ctx: Ctx): void {
  ctx.strokeStyle = C.coinMid;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(5, 7, 2.6, 0, Math.PI * 2);
  ctx.stroke();
  PX(ctx, 5, 7, C.portal0);
  PX(ctx, 4, 6, C.coinHi);
  R(ctx, 7, 6, 6, 2, C.coinMid);
  R(ctx, 7, 6, 6, 1, C.coinHi);
  R(ctx, 11, 8, 1, 3, C.coinMid);
  R(ctx, 9, 8, 1, 2, C.coinMid);
}

export function drawIconSword(ctx: Ctx): void {
  R(ctx, 7, 1, 2, 10, '#cfd6e8');
  R(ctx, 7, 1, 1, 10, '#ffffff');
  R(ctx, 8, 2, 1, 8, '#9aa0b4');
  PX(ctx, 7, 1, '#ffffff');
  R(ctx, 5, 11, 6, 1, C.coinMid);
  PX(ctx, 5, 11, C.coinHi);
  PX(ctx, 10, 11, C.coinHi);
  R(ctx, 7, 12, 2, 3, '#5a3a1c');
  R(ctx, 6, 14, 4, 1, C.coinMid);
}
export function drawIconBow(ctx: Ctx): void {
  ctx.strokeStyle = C.doorWoodHi;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(6, 8, 6, -1.15, 1.15);
  ctx.stroke();
  PX(ctx, 8, 2, C.coinMid);
  PX(ctx, 8, 14, C.coinMid);
  R(ctx, 9, 3, 1, 11, '#e7e2d0');
  R(ctx, 3, 8, 10, 1, '#d8c090');
  R(ctx, 1, 7, 3, 3, '#cfd6ff');
  R(ctx, 12, 7, 1, 3, C.fireMid);
}
export function drawIconStaff(ctx: Ctx): void {
  R(ctx, 7, 5, 2, 10, C.doorWood);
  R(ctx, 7, 5, 1, 10, C.doorWoodHi);
  ctx.fillStyle = C.magicMid;
  ctx.beginPath();
  ctx.arc(8, 4, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.magicHot;
  ctx.beginPath();
  ctx.arc(8, 4, 1.6, 0, Math.PI * 2);
  ctx.fill();
  PX(ctx, 7, 3, '#ffffff');
  PX(ctx, 4, 3, C.magicHot);
  PX(ctx, 12, 4, C.magicHot);
}
export function drawIconMace(ctx: Ctx): void {
  R(ctx, 7, 8, 2, 7, C.doorWood);
  R(ctx, 7, 8, 1, 7, C.doorWoodHi);
  R(ctx, 5, 3, 6, 5, '#aeb6cc');
  R(ctx, 5, 3, 6, 1, '#ffffff');
  R(ctx, 9, 3, 2, 5, '#6e7488');
  R(ctx, 4, 4, 1, 3, '#aeb6cc');
  R(ctx, 11, 4, 1, 3, '#aeb6cc');
  PX(ctx, 6, 5, '#ffffff');
}
export function drawIconArmor(ctx: Ctx): void {
  R(ctx, 4, 4, 8, 9, '#5a73c0');
  R(ctx, 4, 4, 8, 2, '#a9c4ff');
  R(ctx, 4, 4, 1, 9, '#a9c4ff');
  R(ctx, 11, 4, 1, 9, '#2a3b6a');
  R(ctx, 3, 4, 2, 3, '#7a8fd0');
  R(ctx, 11, 4, 2, 3, '#7a8fd0');
  R(ctx, 7, 6, 2, 6, '#2a3b6a');
  PX(ctx, 6, 6, '#cfe0ff');
  PX(ctx, 9, 6, '#cfe0ff');
  R(ctx, 5, 12, 6, 1, '#2a3b6a');
}
export function drawIconRing(ctx: Ctx): void {
  ctx.strokeStyle = C.coinDark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(8, 10, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = C.coinMid;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(8, 10, 4, 0, Math.PI * 2);
  ctx.stroke();
  R(ctx, 6, 2, 4, 4, C.gem);
  R(ctx, 6, 2, 4, 1, '#bafff6');
  PX(ctx, 7, 3, '#ffffff');
}
export function drawIconAmulet(ctx: Ctx): void {
  ctx.strokeStyle = C.coinMid;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(8, 5, 4, 0.15, Math.PI - 0.15);
  ctx.stroke();
  R(ctx, 5, 8, 6, 5, C.magicMid);
  R(ctx, 5, 8, 6, 1, C.magicHot);
  R(ctx, 9, 8, 2, 5, C.magicEdge);
  PX(ctx, 7, 10, '#ffffff');
  PX(ctx, 6, 9, C.magicCore);
}

export function drawIconShield(ctx: Ctx): void {
  const st = '#7d8aa8', hi = '#b9c4dd', dk = '#444f6e', rim = '#c9a24a';
  R(ctx, 3, 2, 10, 2, rim);
  R(ctx, 3, 4, 10, 3, st); R(ctx, 4, 7, 8, 3, st); R(ctx, 5, 10, 6, 2, st);
  R(ctx, 6, 12, 4, 1, st); R(ctx, 7, 13, 2, 1, st);
  R(ctx, 3, 4, 1, 5, hi); R(ctx, 12, 4, 1, 5, dk); R(ctx, 5, 9, 1, 2, hi); R(ctx, 11, 9, 1, 2, dk);
  R(ctx, 7, 4, 2, 7, rim); R(ctx, 5, 6, 6, 2, rim);
  PX(ctx, 8, 3, '#ffffff');
}
export function drawIconHelm(ctx: Ctx): void {
  const st = '#9aa0b4', hi = '#d6dbe8', dk = '#5a6075';
  R(ctx, 4, 3, 8, 7, st); R(ctx, 4, 3, 8, 1, hi);
  R(ctx, 4, 3, 1, 7, hi); R(ctx, 11, 3, 1, 7, dk);
  R(ctx, 4, 5, 8, 1, dk);
  R(ctx, 5, 6, 6, 2, '#1a1c24'); R(ctx, 6, 6, 1, 2, '#3a4256'); R(ctx, 9, 6, 1, 2, '#3a4256');
  R(ctx, 4, 10, 8, 2, dk);
  R(ctx, 7, 1, 2, 2, '#c9a24a'); PX(ctx, 8, 0, C.fireMid);
}
export function drawIconLegs(ctx: Ctx): void {
  const st = '#9aa0b4', hi = '#d6dbe8', dk = '#5a6075';
  R(ctx, 4, 3, 3, 11, st); R(ctx, 9, 3, 3, 11, st);
  R(ctx, 4, 3, 1, 11, hi); R(ctx, 9, 3, 1, 11, hi);
  R(ctx, 6, 3, 1, 11, dk); R(ctx, 11, 3, 1, 11, dk);
  R(ctx, 4, 3, 3, 1, hi); R(ctx, 9, 3, 3, 1, hi);
  R(ctx, 4, 8, 3, 1, dk); R(ctx, 9, 8, 3, 1, dk);
  R(ctx, 4, 13, 3, 1, dk); R(ctx, 9, 13, 3, 1, dk);
}
export function drawIconGloves(ctx: Ctx): void {
  const lth = '#7a5a34', hi = '#a07a48', dk = '#4e3a20', steel = '#b9c4dd';
  R(ctx, 5, 9, 6, 4, lth); R(ctx, 5, 9, 6, 1, hi); R(ctx, 5, 12, 6, 1, dk);
  R(ctx, 5, 4, 6, 5, lth); R(ctx, 5, 4, 6, 1, hi);
  R(ctx, 5, 3, 1, 3, lth); R(ctx, 7, 3, 1, 3, lth); R(ctx, 9, 3, 1, 3, lth); R(ctx, 11, 4, 1, 3, lth);
  R(ctx, 4, 6, 1, 3, lth);
  R(ctx, 5, 5, 6, 1, steel); PX(ctx, 6, 5, '#ffffff');
}
export function drawIconBoots(ctx: Ctx): void {
  const lth = '#6a4a2a', hi = '#9a6e3e', dk = '#3e2a16', sole = '#241b12';
  R(ctx, 5, 2, 5, 8, lth); R(ctx, 5, 2, 1, 8, hi); R(ctx, 9, 2, 1, 8, dk);
  R(ctx, 3, 10, 9, 3, lth); R(ctx, 3, 10, 9, 1, hi);
  R(ctx, 3, 13, 10, 1, sole);
  R(ctx, 5, 5, 5, 1, dk); PX(ctx, 6, 3, '#caa46a');
}

export function drawIconScroll(ctx: Ctx): void {
  const p = '#e8dcb0', pHi = '#f6efd0', pDk = '#bcaa78', rib = '#b03030';
  R(ctx, 4, 3, 8, 10, p);
  R(ctx, 4, 3, 8, 1, pHi);
  R(ctx, 3, 2, 10, 2, pDk); R(ctx, 3, 2, 10, 1, p);
  R(ctx, 3, 12, 10, 2, pDk); R(ctx, 3, 13, 10, 1, p);
  R(ctx, 6, 6, 4, 1, pDk); R(ctx, 6, 8, 5, 1, pDk); R(ctx, 6, 10, 3, 1, pDk);
  R(ctx, 7, 1, 2, 14, rib); PX(ctx, 7, 7, '#ff6a6a');
}

// ============================================================================
// FX
// ============================================================================
export function drawMagicBurst(ctx: Ctx, ox: number, frame: number): void {
  const cx = ox + 16;
  const cy = 16;
  const rad = 3 + frame * 3;
  const alpha = 1 - frame * 0.18;
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.strokeStyle = C.magicMid;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = C.magicHot;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(0, rad - 2), 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + frame;
    PX(ctx, Math.round(cx + Math.cos(a) * rad), Math.round(cy + Math.sin(a) * rad), C.magicCore);
  }
  if (frame === 0) R(ctx, cx - 2, cy - 2, 4, 4, C.magicCore);
  ctx.globalAlpha = 1;
}

export function drawSlash(ctx: Ctx, ox: number, frame: number): void {
  ctx.globalAlpha = 1 - frame * 0.3;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const a0 = -0.6 + frame * 0.5;
  ctx.arc(ox + 4, 12, 9 + frame, a0, a0 + 1.4);
  ctx.stroke();
  ctx.strokeStyle = C.spark;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(ox + 4, 12, 7 + frame, a0, a0 + 1.4);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function drawFire(ctx: Ctx, ox: number, frame: number): void {
  const cx = ox + 8;
  const h = 6 + frame * 2;
  ctx.globalAlpha = 1 - frame * 0.2;
  R(ctx, cx - 4, 14 - h, 8, h, C.fireEdge);
  R(ctx, cx - 3, 15 - h, 6, h, C.fireMid);
  R(ctx, cx - 1, 16 - h, 2, h - 1, C.fireCore);
  PX(ctx, cx, 16 - h, C.portalCore);
  ctx.globalAlpha = 1;
}

export function drawShadow(ctx: Ctx): void {
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(12, 4, 11, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(12, 4, 8, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawAura(ctx: Ctx, color: string): void {
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(14, 14, 12, 6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(14, 14, 9, 4, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function drawHitStar(ctx: Ctx): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(7, 2, 2, 12);
  ctx.fillRect(2, 7, 12, 2);
  ctx.fillStyle = C.spark;
  ctx.fillRect(5, 5, 6, 6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(7, 7, 2, 2);
}

export function drawRing(ctx: Ctx, ox: number, frame: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.globalAlpha = 1 - frame * 0.22;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(ox + 16, 24, 4 + frame * 4, 2 + frame * 2, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function drawGlowDot(ctx: Ctx, color: string): void {
  const mid = color.replace(/,\s*[\d.]+\)$/, ',0.55)');
  const g = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, color);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 16);
}

/** Smooth high-res radial bloom (128x128) so large torch/portal/lamp halos never pixelate. */
export function drawGlowDotHD(ctx: Ctx, size: number, color: string): void {
  const c = size / 2;
  const mid = color.replace(/,\s*[\d.]+\)$/, ',0.42)');
  const soft = color.replace(/,\s*[\d.]+\)$/, ',0.12)');
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255,252,240,0.95)');
  g.addColorStop(0.18, color);
  g.addColorStop(0.48, mid);
  g.addColorStop(0.76, soft);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

export function drawVignette(ctx: Ctx, w: number, h: number): void {
  // Cabinet CRT vignette — clear playfield centre, deep navy-black edges.
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.18, w / 2, h / 2, h * 0.92);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.42, 'rgba(0,0,0,0.08)');
  g.addColorStop(0.68, 'rgba(0,0,0,0.28)');
  g.addColorStop(0.86, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(2,3,10,0.98)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Soft horizontal film grain strips near top/bottom (arcade monitor bezel)
  const edge = ctx.createLinearGradient(0, 0, 0, h);
  edge.addColorStop(0, 'rgba(0,0,0,0.35)');
  edge.addColorStop(0.08, 'rgba(0,0,0,0)');
  edge.addColorStop(0.92, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.4)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);
}

// White-edged radial (transparent centre) — tints cleanly to give each level a
// coloured screen-edge grade layered over the dark vignette.
export function drawEdgeTint(ctx: Ctx, w: number, h: number): void {
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.28, w / 2, h / 2, h * 0.96);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.04)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.16)');
  g.addColorStop(0.92, 'rgba(255,255,255,0.38)');
  g.addColorStop(1, 'rgba(255,255,255,0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function drawBoneArcher(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = frame === 1 || frame === 2 ? -2 : 0;
  const draw = frame === 3;
  const D = 'rgba(0,0,0,0.22)';
  R(ctx, cx - 6, 8 + bob, 12, 10, r.body2);
  R(ctx, cx - 6, 8 + bob, 12, 2, r.body1);
  R(ctx, cx + 4, 9 + bob, 2, 9, D);
  R(ctx, cx - 4, 12 + bob, 4, 4, r.detail);
  R(ctx, cx + 1, 12 + bob, 4, 4, r.detail);
  R(ctx, cx - 3, 13 + bob, 2, 2, r.eye);
  R(ctx, cx + 2, 13 + bob, 2, 2, r.eye);
  R(ctx, cx - 1, 16 + bob, 2, 2, D);
  R(ctx, cx - 4, 18 + bob, 8, 2, r.body1);
  for (let i = 0; i < 4; i++) PX(ctx, cx - 3 + i * 2, 19 + bob, r.body2);
  R(ctx, cx - 1, 20 + bob, 2, 14, r.body0);
  R(ctx, cx - 8, 21 + bob, 16, 12, r.body1);
  R(ctx, cx - 8, 21 + bob, 16, 1, r.body2);
  R(ctx, cx + 6, 21 + bob, 2, 12, D);
  for (let i = 0; i < 4; i++) { R(ctx, cx - 7, 23 + bob + i * 3, 6, 2, r.detail); R(ctx, cx + 1, 23 + bob + i * 3, 6, 2, r.detail); }
  R(ctx, cx - 5, 34 + bob, 4, 6, r.body0);
  R(ctx, cx + 1, 34 + bob, 4, 6, r.body0);
  R(ctx, cx - 5, 34 + bob, 1, 6, r.body1);
  const bx = cx - 12;
  ctx.strokeStyle = r.accent; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(bx + 4, 26 + bob, 12, 2.0, 4.28); ctx.stroke();
  R(ctx, bx + 1, 16 + bob, 1, 20, '#e6dfba');
  if (draw) { R(ctx, bx + 1, 25 + bob, 16, 2, '#e6dfba'); R(ctx, bx + 16, 24 + bob, 3, 3, r.eye); }
  else R(ctx, bx + 1, 25 + bob, 8, 2, '#e6dfba');
}

/** Small-mob frame size — matches dungeon Bone Archer PNGs (gen_monsters.py). */
export const SMALL_MOB_FW = 22;
export const SMALL_MOB_FH = 22;

/** Bone Archer body shared by enemy + necromancer skeleton pets (22×22 layout). */
function drawBoneSkeletonBody(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): { cx: number; bob: number } {
  const cx = ox + 10;
  const bob = frame === 1 || frame === 2 ? -1 : 0;
  R(ctx, ox + 8, 15 + bob, 2, 5, r.body1);
  R(ctx, ox + 12, 15 + bob, 2, 5, r.body1);
  R(ctx, cx - 3, 9 + bob, 6, 7, r.body1);
  for (let ry = 10; ry < 16; ry += 2) R(ctx, cx - 3, ry + bob, 6, 1, r.detail);
  ctx.fillStyle = r.body2;
  ctx.beginPath();
  ctx.arc(cx, 6 + bob, 4, 0, Math.PI * 2);
  ctx.fill();
  PX(ctx, cx - 2, 5 + bob, r.detail);
  PX(ctx, cx + 2, 5 + bob, r.detail);
  R(ctx, cx - 1, 8 + bob, 3, 1, r.detail);
  return { cx, bob };
}

export function drawSkeletonServant(ctx: Ctx, ox: number, frame: number, r: MonsterRamp, role: 'tank' | 'archer' | 'mage' | 'thief'): void {
  const { cx, bob } = drawBoneSkeletonBody(ctx, ox, frame, r);
  const ac = r.accent;
  const atk = frame === 3;
  PX(ctx, cx - 2, 5 + bob, r.eye);
  PX(ctx, cx + 2, 5 + bob, r.eye);
  if (role === 'tank') {
    R(ctx, cx - 3, 3 + bob, 6, 2, ac);
    ctx.fillStyle = ac;
    ctx.beginPath();
    ctx.arc(ox + 4, 12 + bob, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = r.detail;
    ctx.beginPath();
    ctx.arc(ox + 4, 12 + bob, 2, 0, Math.PI * 2);
    ctx.fill();
    PX(ctx, ox + 3, 11 + bob, '#e8ffe8');
    const sy = atk ? 5 + bob : 9 + bob;
    R(ctx, ox + 17, sy, 1, 9, r.body2);
    R(ctx, ox + 16, sy + 2, 2, 2, ac);
    if (atk) R(ctx, ox + 18, sy - 1, 4, 1, r.body2);
  } else if (role === 'archer') {
    const bx = ox + 16;
    R(ctx, bx, 4 + bob, 1, 12, ac);
    PX(ctx, bx - 1, 3 + bob, ac);
    PX(ctx, bx - 1, 16 + bob, ac);
    if (atk) R(ctx, cx + 3, 9 + bob, bx - cx - 2, 1, '#e8e8e8');
    else PX(ctx, bx - 1, 9 + bob, '#e8e8e8');
  } else if (role === 'mage') {
    R(ctx, cx - 4, 2 + bob, 8, 4, '#2a1838');
    R(ctx, cx - 4, 2 + bob, 8, 1, ac);
    PX(ctx, cx - 4, 3 + bob, ac);
    PX(ctx, cx + 3, 3 + bob, ac);
    const sy = 3 + bob;
    R(ctx, ox + 17, sy, 1, 13, '#2a1838');
    PX(ctx, ox + 17, sy, ac);
    const orb = atk ? '#e8ffe8' : ac;
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(ox + 18, sy - 1, 2, 0, Math.PI * 2);
    ctx.fill();
    if (atk) for (let i = 0; i < 3; i++) PX(ctx, ox + 19 + i, sy - 2, '#e8ffe8');
  } else {
    R(ctx, cx - 4, 3 + bob, 8, 3, '#2a2038');
    R(ctx, cx - 4, 3 + bob, 8, 1, ac);
    const lunge = atk ? 1 : 0;
    R(ctx, ox + 16 + lunge, 11 + bob, 1, 5, r.body2);
    PX(ctx, ox + 15 + lunge, 14 + bob, ac);
    R(ctx, ox + 3 - lunge, 13 + bob, 1, 5, r.body2);
    PX(ctx, ox + 3 - lunge, 16 + bob, ac);
    if (atk) {
      R(ctx, ox + 17 + lunge, 10 + bob, 3, 1, r.body2);
      R(ctx, ox + 1 - lunge, 12 + bob, 3, 1, r.body2);
    }
  }
}

export function drawBrute(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = frame === 1 ? -2 : 0;
  const lunge = frame === 3 ? 4 : 0;
  const D = 'rgba(0,0,0,0.26)';
  R(ctx, cx - 14, 16 + bob, 28, 20, r.body1);
  R(ctx, cx - 14, 16 + bob, 28, 3, r.body2);
  R(ctx, cx - 14, 16 + bob, 4, 20, r.body2);
  R(ctx, cx + 10, 16 + bob, 4, 20, D);
  R(ctx, cx - 8, 22 + bob, 16, 10, r.detail);
  R(ctx, cx - 8, 22 + bob, 16, 2, r.accent);
  for (const sx of [-6, 0, 6]) { PX(ctx, cx + sx, 24 + bob, r.accent); PX(ctx, cx + sx, 30 + bob, r.accent); }
  R(ctx, cx - 6, 8 + bob, 12, 10, r.body2);
  R(ctx, cx - 6, 8 + bob, 12, 1, r.body1);
  R(ctx, cx - 4, 12 + bob, 4, 3, r.eye);
  R(ctx, cx + 1, 12 + bob, 4, 3, r.eye);
  R(ctx, cx - 9, 5 + bob, 3, 4, r.detail);
  R(ctx, cx + 6, 5 + bob, 3, 4, r.detail);
  R(ctx, cx - 4, 16 + bob, 8, 2, r.body0);
  R(ctx, cx - 18 - lunge, 24 + bob, 6, 10, r.body1);
  R(ctx, cx + 12 + lunge, 24 + bob, 6, 10, r.body1);
  R(ctx, cx - 18 - lunge, 32 + bob, 6, 4, r.accent);
  R(ctx, cx + 12 + lunge, 32 + bob, 6, 4, r.accent);
  R(ctx, cx - 8, 36 + bob, 6, 6, r.body0);
  R(ctx, cx + 2, 36 + bob, 6, 6, r.body0);
  if (frame === 3) R(ctx, cx - 4, 20 + bob, 8, 2, '#ffffff');
}

export function drawImp(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = [0, -4, -2, -4][frame % 4];
  const wing = frame % 2 === 0 ? 4 : 0;
  for (const s of [-1, 1]) {
    const wx = cx + s * (8 + wing);
    R(ctx, wx - (s < 0 ? 6 : 0), 14 + bob, 6, 10, r.body0);
    R(ctx, wx - (s < 0 ? 6 : -4), 13 + bob, 2, 12, r.detail);
    PX(ctx, wx + (s < 0 ? -6 : 6), 12 + bob, r.detail);
  }
  R(ctx, cx - 6, 18 + bob, 12, 12, r.body1);
  R(ctx, cx - 6, 18 + bob, 12, 2, r.body2);
  R(ctx, cx + 4, 18 + bob, 2, 12, 'rgba(0,0,0,0.22)');
  R(ctx, cx - 4, 22 + bob, 8, 6, r.accent);
  R(ctx, cx - 6, 9 + bob, 12, 9, r.body2);
  R(ctx, cx - 6, 9 + bob, 12, 1, r.body1);
  R(ctx, cx - 7, 5 + bob, 3, 5, r.detail);
  R(ctx, cx + 4, 5 + bob, 3, 5, r.detail);
  R(ctx, cx - 4, 12 + bob, 3, 2, r.eye);
  R(ctx, cx + 2, 12 + bob, 3, 2, r.eye);
  PX(ctx, cx - 3, 12 + bob, '#ffffff');
  PX(ctx, cx + 3, 12 + bob, '#ffffff');
  R(ctx, cx - 3, 16 + bob, 6, 1, r.detail);
  R(ctx, cx + 5, 28 + bob, 6, 2, r.body0);
  R(ctx, cx + 10, 26 + bob, 2, 3, r.accent);
  R(ctx, cx - 4, 30 + bob, 3, 5, r.body0);
  R(ctx, cx + 2, 30 + bob, 3, 5, r.body0);
}

export function drawColossus(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + BOSS_FW / 2;
  const bob = [0, -2, -4, 0][frame % 4];
  const cast = frame === 3;
  const D = 'rgba(0,0,0,0.3)';
  R(ctx, cx - 18, 60 + bob, 12, 16, r.body0);
  R(ctx, cx + 6, 60 + bob, 12, 16, r.body0);
  R(ctx, cx - 18, 60 + bob, 3, 16, r.body1);
  R(ctx, cx - 24, 24 + bob, 48, 40, r.body1);
  R(ctx, cx - 24, 24 + bob, 48, 4, r.body2);
  R(ctx, cx - 24, 24 + bob, 6, 40, r.body2);
  R(ctx, cx + 18, 24 + bob, 6, 40, D);
  for (let i = 0; i < 6; i++) R(ctx, cx - 18 + i * 6, 32 + bob + (i % 2) * 8, 3, 12, r.accent);
  R(ctx, cx - 12, 44 + bob, 24, 4, C.fireCore);
  R(ctx, cx - 12, 44 + bob, 24, 1, '#fff4cf');
  R(ctx, cx - 32, 28 + bob, 10, 20, r.body0);
  R(ctx, cx + 22, 28 + bob, 10, 20, r.body0);
  R(ctx, cx - 32, 46 + bob, 10, 6, r.accent);
  R(ctx, cx + 22, 46 + bob, 10, 6, r.accent);
  R(ctx, cx - 10, 8 + bob, 20, 18, r.body2);
  R(ctx, cx - 10, 8 + bob, 20, 2, '#ffffff');
  R(ctx, cx - 8, 14 + bob, 6, 6, r.detail);
  R(ctx, cx + 2, 14 + bob, 6, 6, r.detail);
  R(ctx, cx - 8, 14 + bob, 6, 4, r.eye);
  R(ctx, cx + 2, 14 + bob, 6, 4, r.eye);
  R(ctx, cx - 6, 22 + bob, 12, 3, C.fireCore);
  for (let i = 0; i < 5; i++) PX(ctx, cx - 5 + i * 2.5, 23 + bob, r.body2);
  if (cast) {
    for (let i = 0; i < 7; i++) R(ctx, cx - 10 + i * 3, 2 + bob, 2, 6, C.fireCore);
    R(ctx, cx - 30, 36 + bob, 8, 8, r.accent);
    R(ctx, cx + 22, 36 + bob, 8, 8, r.accent);
  }
}

// --- bespoke themed monsters ------------------------------------------------

export function drawOoze(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const squish = [0, 2, 4, 2][frame % 4];
  const w = 26 + squish;
  const h = 26 - squish;
  const top = 38 - h;
  ctx.fillStyle = r.body1;
  ctx.beginPath(); ctx.ellipse(cx, top + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = r.body2;
  ctx.beginPath(); ctx.ellipse(cx - 2, top + h / 2 - 2, w / 2 - 4, h / 2 - 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = r.body0;
  ctx.beginPath(); ctx.ellipse(cx, top + h - 3, w / 2 - 2, 4, 0, 0, Math.PI * 2); ctx.fill();
  R(ctx, cx - 8, top + 3, 6, 4, r.accent);
  R(ctx, cx - 7, top + h / 2, 5, 5, r.eye);
  R(ctx, cx + 2, top + h / 2, 5, 5, r.eye);
  PX(ctx, cx - 6, top + h / 2 + 1, r.detail);
  PX(ctx, cx + 3, top + h / 2 + 1, r.detail);
  for (const dx of [-9, -3, 5, 9]) PX(ctx, cx + dx, top + h - 1, r.body0);
  if (frame === 3) R(ctx, cx - 2, top - 4, 4, 6, r.accent);
}

export function drawConstruct(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = frame === 1 ? -2 : 0;
  const fire = frame === 3;
  const D = 'rgba(0,0,0,0.28)';
  R(ctx, cx - 8, 34 + bob, 6, 8, r.body0);
  R(ctx, cx + 2, 34 + bob, 6, 8, r.body0);
  R(ctx, cx - 10, 16 + bob, 20, 18, r.body1);
  R(ctx, cx - 10, 16 + bob, 20, 2, r.body2);
  R(ctx, cx - 10, 16 + bob, 2, 18, r.body2);
  R(ctx, cx + 8, 16 + bob, 2, 18, D);
  for (const c of [[-8, 18], [6, 18], [-8, 30], [6, 30]]) { R(ctx, cx + c[0], bob + c[1], 2, 2, r.accent); }
  R(ctx, cx - 4, 22 + bob, 8, 6, r.eye);
  R(ctx, cx - 2, 24 + bob, 4, 2, '#ffffff');
  R(ctx, cx - 6, 6 + bob, 12, 10, r.body2);
  R(ctx, cx - 6, 6 + bob, 12, 1, r.body1);
  R(ctx, cx - 4, 10 + bob, 8, 2, r.eye);
  R(ctx, cx - 14, 18 + bob, 4, 12, r.body1);
  R(ctx, cx + 10, 18 + bob, 4, 12, r.body1);
  if (fire) R(ctx, cx + 14, 22 + bob, 6, 2, r.eye);
}

export function drawWisp(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = [0, -4, -2, -4][frame % 4];
  const cy = 18 + bob;
  for (const [rad, col] of [[12, r.body0], [9, r.body1], [6, r.body2]] as [number, string][]) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(cx, cy, rad, rad, 0, 0, Math.PI * 2); ctx.fill();
  }
  R(ctx, cx - 2, cy - 2, 4, 4, r.eye);
  PX(ctx, cx - 1, cy - 1, '#ffffff');
  for (const [dx, dy] of [[-12, -6], [12, 4], [-10, 8], [10, -8], [0, -13]] as [number, number][]) {
    R(ctx, cx + dx, cy + dy, 2, 2, r.accent);
  }
  R(ctx, cx - 2, cy + 10, 4, 8, r.body1);
  if (frame === 3) { R(ctx, cx - 2, cy - 16, 4, 6, r.eye); R(ctx, cx - 14, cy, 6, 2, r.accent); }
}

export function drawStalker(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = frame === 1 ? -2 : 0;
  const lunge = frame === 3 ? 4 : 0;
  ctx.fillStyle = r.body1;
  ctx.beginPath(); ctx.ellipse(cx, 24 + bob, 10, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = r.body0;
  ctx.beginPath(); ctx.ellipse(cx, 30 + bob, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = r.body2;
  ctx.beginPath(); ctx.ellipse(cx, 14 + bob, 7, 8, 0, 0, Math.PI * 2); ctx.fill();
  R(ctx, cx - 4, 12 + bob, 3, 2, r.eye);
  R(ctx, cx + 2, 12 + bob, 3, 2, r.eye);
  PX(ctx, cx - 3, 12 + bob, '#ffffff');
  PX(ctx, cx + 3, 12 + bob, '#ffffff');
  R(ctx, cx - 13 - lunge, 22 + bob, 4, 9, r.accent);
  R(ctx, cx + 9 + lunge, 22 + bob, 4, 9, r.accent);
  R(ctx, cx - 14 - lunge, 30 + bob, 3, 3, r.accent);
  R(ctx, cx + 11 + lunge, 30 + bob, 3, 3, r.accent);
  R(ctx, cx - 5, 36 + bob, 3, 6, r.body0);
  R(ctx, cx + 2, 36 + bob, 3, 6, r.body0);
  for (const [dx, dy] of [[-10, 18], [10, 22], [0, 6]] as [number, number][]) PX(ctx, cx + dx, dy + bob, r.detail);
}

export function drawRadialLight(ctx: Ctx, w: number, h: number, inner = 'rgba(255,218,148,0.92)', outer = 'rgba(255,140,36,0)'): void {
  const cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, inner);
  g.addColorStop(0.28, 'rgba(255,188,92,0.52)');
  g.addColorStop(0.62, 'rgba(255,146,48,0.16)');
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function drawIconFish(ctx: Ctx): void {
  const body = '#7fb8d8', hi = '#cfeaff', dk = '#3a6a8a', fin = '#5a94b8';
  // body
  R(ctx, 3, 6, 8, 4, body);
  R(ctx, 4, 5, 6, 1, hi);
  R(ctx, 4, 10, 6, 1, dk);
  PX(ctx, 2, 7, body);
  PX(ctx, 2, 8, body);
  // tail
  R(ctx, 11, 5, 2, 2, fin);
  R(ctx, 11, 9, 2, 2, fin);
  PX(ctx, 12, 7, fin);
  PX(ctx, 12, 8, fin);
  // dorsal + belly fins
  PX(ctx, 6, 4, fin);
  PX(ctx, 7, 4, fin);
  PX(ctx, 6, 11, fin);
  // eye + gill + shine
  PX(ctx, 4, 7, '#0a0a14');
  PX(ctx, 6, 7, dk);
  PX(ctx, 5, 6, '#ffffff');
}

export function drawArrow(ctx: Ctx, ox = 0): void {
  R(ctx, ox + 2, 2, 8, 2, '#7d4f22');
  R(ctx, ox + 2, 2, 8, 1, '#c89b5a');
  R(ctx, ox + 9, 1, 3, 4, '#9aa6be');
  R(ctx, ox + 10, 1, 2, 2, '#dde5f6');
  PX(ctx, ox + 12, 2, '#ffffff');
  PX(ctx, ox + 12, 3, '#e4ecff');
  PX(ctx, ox + 13, 2, '#ffffff');
  R(ctx, ox + 0, 1, 3, 1, '#d83f2e');
  R(ctx, ox + 0, 4, 3, 1, '#b82e20');
  PX(ctx, ox + 1, 0, '#ff745c');
  PX(ctx, ox + 1, 5, '#e8503c');
  PX(ctx, ox + 2, 2, '#f5ecd4');
}

export function drawBolt(ctx: Ctx): void {
  const g = ctx.createRadialGradient(5, 5, 0, 5, 5, 5);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.4, '#c79bff');
  g.addColorStop(1, 'rgba(80,40,200,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 10, 10);
  R(ctx, 4, 4, 2, 2, '#ffffff');
}

// ============================================================================
// HEROES (parametric humanoid)
// ============================================================================
export function legShift(pose: number): [number, number] {
  if (pose === 1) return [-2, 2];
  if (pose === 2) return [2, -2];
  if (pose === 3) return [2, -2]; // wind-up: weight shifts onto the back foot
  if (pose === 4) return [-3, 3]; // strike: front foot plants into a lunge
  return [0, 0];
}

/**
 * A crisp diagonal bar: a rotated rectangle without the anti-aliasing.
 *
 * `ctx.rotate()` would be one line, but canvas rotation feathers every edge, and
 * a soft-edged sword in a hard-edged game is instantly obvious. Stepping integer
 * pixels along the dominant axis gives a clean staircase instead — the way a
 * pixel artist would actually draw the same line.
 */
export function stepBar(
  ctx: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thick: number,
  color: string,
  hi?: string
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.round(Math.max(Math.abs(dx), Math.abs(dy))));
  // Runs are laid perpendicular to the dominant axis so the bar keeps an even
  // apparent thickness whether it is mostly vertical or mostly horizontal.
  const vertical = Math.abs(dy) >= Math.abs(dx);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + (dx * i) / steps);
    const y = Math.round(y0 + (dy * i) / steps);
    if (vertical) {
      R(ctx, x, y, thick, 1, color);
      if (hi) PX(ctx, x, y, hi);
    } else {
      R(ctx, x, y, 1, thick, color);
      if (hi) PX(ctx, x, y, hi);
    }
  }
}

/**
 * The wind-up weapon: hauled up and back over the trailing shoulder.
 *
 * Drawn as its own pose rather than a transform of the idle one — the weapon has
 * to cross the body diagonally, which no offset of the vertical idle pose can
 * express. Every class shares the same gesture (hand low and forward, tip high
 * and back) so the party's anticipation reads as one beat.
 */
function drawWeaponWindup(ctx: Ctx, cx: number, cls: string, ramp: HeroRamp): void {
  const steel = '#cfd6e8';
  // hand end (low, forward) -> tip end (high, back across the body)
  const hx = cx + 10;
  const hy = 30;
  if (cls === 'vanguard') {
    stepBar(ctx, hx, hy, cx - 6, 7, 4, ramp.trim, ramp.trimHi);
    stepBar(ctx, hx + 1, hy - 1, cx - 5, 6, 2, steel, '#ffffff');
    R(ctx, hx - 1, hy + 1, 8, 2, C.coinMid); // crossguard, still by the hand
    R(ctx, hx + 1, hy + 3, 3, 4, ramp.cloth1); // grip
  } else if (cls === 'thief') {
    stepBar(ctx, hx - 1, hy - 2, cx + 3, 18, 2, steel, '#ffffff');
    R(ctx, hx - 2, hy - 1, 5, 2, ramp.trim);
    PX(ctx, cx + 3, 17, '#ffffff');
  } else if (cls === 'bard') {
    stepBar(ctx, hx - 1, hy - 1, cx + 1, 8, 2, steel, '#ffffff');
    R(ctx, hx - 3, hy, 6, 2, ramp.trim); // swept hilt
    R(ctx, hx - 1, hy + 2, 2, 4, '#3a1622');
  } else if (cls === 'warden') {
    stepBar(ctx, hx, hy, cx - 3, 12, 3, C.doorWood, C.doorWoodHi);
    R(ctx, cx - 6, 6, 8, 7, ramp.trim); // mace head, cocked high
    R(ctx, cx - 6, 6, 8, 2, ramp.trimHi);
    PX(ctx, cx - 3, 9, '#ffffff');
  } else {
    // arcanist / necromancer / druid — a staff with the orb swung up and back
    const shaft = cls === 'necromancer' ? '#2a1838' : cls === 'druid' ? '#5a4426' : C.doorWood;
    const shaftHi = cls === 'necromancer' ? '#5a3880' : cls === 'druid' ? '#7e6238' : C.doorWoodHi;
    const orb = cls === 'necromancer' ? '#40e8ff' : cls === 'druid' ? '#7fce58' : C.magicMid;
    const orbDark = cls === 'necromancer' ? '#120818' : cls === 'druid' ? '#1e3312' : C.magicEdge;
    stepBar(ctx, hx, hy + 4, cx - 6, 10, 3, shaft, shaftHi);
    R(ctx, cx - 9, 5, 8, 8, orbDark);
    R(ctx, cx - 8, 6, 6, 6, orb);
    R(ctx, cx - 7, 7, 2, 2, '#ffffff');
  }
}

export function drawWeapon(
  ctx: Ctx,
  ox: number,
  cls: string,
  ramp: HeroRamp,
  facing: Facing,
  pose: number
): void {
  // pose 3 coils the weapon back and down; pose 4 is the committed strike (the
  // pose the old single-frame attack used, pushed a little further).
  const windup = pose === 3;
  const attack = pose === 4;
  const cx = ox + HERO_FW / 2 + attackLean(pose);
  if (windup) {
    drawWeaponWindup(ctx, cx, cls, ramp);
    return;
  }
  if (cls === 'vanguard') {
    const hx = (facing === 'side' ? cx + 12 : cx + 10) + (attack ? 1 : 0);
    const len = attack ? 26 : 20;
    const top = attack ? 4 : 9;
    R(ctx, hx, top, 5, len, ramp.trim);
    R(ctx, hx, top, 2, len, ramp.trimHi);
    R(ctx, hx + 4, top, 1, len, '#4a4a5a');
    R(ctx, hx + 2, top + 1, 1, len - 2, '#c8ccd8');
    PX(ctx, hx + 2, top - 1, '#ffffff');
    R(ctx, hx - 2, top + len, 9, 2, C.coinMid);
    R(ctx, hx - 2, top + len, 9, 1, C.coinHi);
    R(ctx, hx + 1, top + len + 2, 3, 5, ramp.cloth1);
    R(ctx, hx + 1, top + len + 2, 1, 5, ramp.cloth2);
    R(ctx, hx, top + len + 7, 5, 2, C.coinMid);
    PX(ctx, hx + 2, top + len + 8, C.coinHi);
  } else if (cls === 'thief') {
    // a short dagger held forward; it thrusts (stabs) on attack
    const hx = cx + (attack ? 11 : 9);
    const top = attack ? 18 : 23;
    const len = attack ? 17 : 11;
    R(ctx, hx, top, 2, len, '#cfd6e8');
    R(ctx, hx, top, 1, len, '#ffffff');
    PX(ctx, hx, top - 1, '#ffffff');
    R(ctx, hx - 2, top + len, 6, 2, ramp.trim);
    R(ctx, hx, top + len + 2, 2, 4, '#241a10');
    if (attack) {
      R(ctx, hx - 1, top - 4, 4, 4, '#cfe0ff');
      PX(ctx, hx, top - 5, '#ffffff');
    }
  } else if (cls === 'arcanist') {
    const hx = cx + (attack ? 12 : 10);
    R(ctx, hx, 12, 3, 30, C.doorWood);
    R(ctx, hx, 12, 1, 30, C.doorWoodHi);
    const oc = attack ? C.magicCore : C.magicMid;
    ctx.fillStyle = oc;
    ctx.beginPath();
    ctx.arc(hx + 1, 9, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.magicHot;
    ctx.beginPath();
    ctx.arc(hx + 1, 9, 2.6, 0, Math.PI * 2);
    ctx.fill();
    PX(ctx, hx, 8, '#ffffff');
    if (attack) {
      PX(ctx, hx - 4, 4, C.magicHot);
      PX(ctx, hx + 6, 5, C.magicHot);
      PX(ctx, hx + 1, 2, '#ffffff');
    }
  } else if (cls === 'necromancer') {
    // gnarled deadwood staff + soul orb (druid staff layout, necromantic palette)
    const hx = cx + (attack ? 12 : 10);
    R(ctx, hx, 12, 3, 30, '#2a1838');
    R(ctx, hx, 12, 1, 30, '#5a3880');
    PX(ctx, hx - 1, 18, '#120818');
    PX(ctx, hx + 3, 26, '#120818');
    const orb = attack ? '#b0ffff' : '#40e8ff';
    ctx.fillStyle = '#120818';
    ctx.beginPath(); ctx.arc(hx + 1, 9, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = orb;
    ctx.beginPath(); ctx.arc(hx + 1, 9, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0ffe8';
    ctx.beginPath(); ctx.arc(hx, 8, 1.5, 0, Math.PI * 2); ctx.fill();
    PX(ctx, hx - 3, 6, ramp.cloth2);
    PX(ctx, hx + 5, 7, ramp.trim);
    if (attack) { PX(ctx, hx - 3, 3, orb); PX(ctx, hx + 5, 2, orb); PX(ctx, hx + 1, 1, '#ffffff'); }
  } else if (cls === 'bard') {
    // slender rapier: needle blade, swept gold guard — lunges on the attack
    const hx = cx + (attack ? 12 : 10);
    const top = attack ? 12 : 18;
    const len = attack ? 22 : 16;
    R(ctx, hx, top, 2, len, '#cfd6e8');
    R(ctx, hx, top, 1, len, '#ffffff');
    PX(ctx, hx, top - 1, '#ffffff');
    R(ctx, hx - 2, top + len, 6, 2, ramp.trim); // swept hilt
    PX(ctx, hx - 2, top + len - 1, ramp.trimHi);
    PX(ctx, hx + 3, top + len - 1, ramp.trimHi);
    R(ctx, hx, top + len + 2, 2, 4, '#3a1622');
    PX(ctx, hx + 1, top + len + 6, ramp.trim); // pommel
    if (attack) { PX(ctx, hx - 1, top - 3, '#eaf0ff'); PX(ctx, hx + 2, top - 2, '#eaf0ff'); }
  } else if (cls === 'druid') {
    // gnarled living staff crowned with a moonlit leaf-orb
    const hx = cx + (attack ? 12 : 10);
    R(ctx, hx, 12, 3, 30, '#5a4426');
    R(ctx, hx, 12, 1, 30, '#7e6238');
    PX(ctx, hx - 1, 18, '#5a4426'); // knots
    PX(ctx, hx + 3, 26, '#5a4426');
    const orb = attack ? '#b6ff8a' : '#7fce58';
    ctx.fillStyle = '#1e3312';
    ctx.beginPath(); ctx.arc(hx + 1, 9, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = orb;
    ctx.beginPath(); ctx.arc(hx + 1, 9, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#eaffd0';
    ctx.beginPath(); ctx.arc(hx, 8, 1.5, 0, Math.PI * 2); ctx.fill();
    // sprouting leaves at the crown
    PX(ctx, hx - 3, 6, '#4a8a3a'); PX(ctx, hx - 4, 5, '#7fce58');
    PX(ctx, hx + 5, 7, '#4a8a3a'); PX(ctx, hx + 6, 6, '#7fce58');
    if (attack) { PX(ctx, hx - 3, 3, orb); PX(ctx, hx + 5, 2, orb); PX(ctx, hx + 1, 1, '#ffffff'); }
  } else {
    const hx = cx + (attack ? 12 : 10);
    R(ctx, hx, 16, 3, 22, C.doorWood);
    R(ctx, hx, 16, 1, 22, C.doorWoodHi);
    R(ctx, hx - 2, 9, 7, 7, ramp.trim);
    R(ctx, hx - 2, 9, 7, 2, ramp.trimHi);
    R(ctx, hx - 3, 11, 1, 3, ramp.trim);
    R(ctx, hx + 5, 11, 1, 3, ramp.trim);
    PX(ctx, hx + 1, 12, '#ffffff');
  }
}

/** Behind-the-body layer: cloaks, capes and back-slung gear. Drawn FIRST so the
 *  torso overlaps it — this is what gives each class a big, readable D&D
 *  silhouette instead of a plain pixel doll. */
function drawHeroBack(ctx: Ctx, ox: number, cls: string, ramp: HeroRamp, facing: Facing, pose: number): void {
  // Cloth LAGS the body: when the torso snaps forward on the strike the cloak is
  // still behind it, and vice versa on the wind-up. Inverting the lean here is
  // the cheapest possible secondary motion and it does most of the work.
  const cx = ox + HERO_FW / 2 - Math.round(attackLean(pose) * 0.7);
  const bob = pose === 1 ? -2 : pose === 4 ? 1 : 0;
  const sway = pose === 1 ? -1 : pose === 3 ? -2 : pose === 4 ? 2 : 0;
  const tTop = 19 + bob;
  const deep = ramp.deep ?? ramp.cloth0;
  if (cls === 'vanguard') {
    // A full fur cloak that flares BEYOND the body. The seven heroes were all the
    // same rectangle before; each class now owns one outline-breaking mass, and
    // the Vanguard's is width — he is the widest thing in the party.
    R(ctx, cx - 15, tTop - 2, 30, 8, deep); // heavy shoulder roll
    R(ctx, cx - 15, tTop - 2, 30, 2, ramp.cloth1);
    R(ctx, cx - 13, tTop + 6, 26, 12 + sway, ramp.cloth0);
    R(ctx, cx - 13, tTop + 6, 4, 12 + sway, ramp.cloth1); // lit left face
    // ragged fur hem, swinging with the stride
    for (let i = 0; i < 13; i++) {
      const h = 2 + ((i * 7 + pose * 3) % 5);
      R(ctx, cx - 13 + i * 2, tTop + 18 + sway, 2, h, ramp.cloth0);
    }
    for (let i = 0; i < 9; i++) PX(ctx, cx - 12 + i * 3, tTop + 3 + (i % 3) * 3, 'rgba(235,225,205,0.30)');
    if (facing === 'up') {
      // round iron shield slung across the back
      R(ctx, cx - 7, tTop + 1, 14, 14, ramp.trim);
      R(ctx, cx - 7, tTop + 1, 14, 2, ramp.trimHi);
      R(ctx, cx - 5, tTop + 4, 10, 9, ramp.cloth1);
      R(ctx, cx - 1, tTop + 6, 2, 5, ramp.trimHi);
    }
  } else if (cls === 'thief') {
    // The Thief's mass is a high collar and a cape that flares at the HEM —
    // narrow at the shoulders, wide at the feet: the inverse of the Vanguard.
    R(ctx, cx - 7, tTop - 5, 14, 6, deep); // popped collar behind the head
    R(ctx, cx - 7, tTop - 5, 14, 1, ramp.cloth2);
    R(ctx, cx - 8, tTop, 16, 9, ramp.cloth0);
    R(ctx, cx - 11 + sway, tTop + 9, 22, 11, ramp.cloth0); // flare
    R(ctx, cx - 11 + sway, tTop + 9, 3, 11, ramp.cloth1);
    for (let i = 0; i < 8; i++) {
      const h = 3 + ((i * 5 + pose * 2) % 6);
      R(ctx, cx - 11 + sway + i * 3, tTop + 20, 3, h, ramp.cloth0);
    }
  } else if (cls === 'necromancer') {
    // The lich's mass is VERTICAL: bone spaulders that spike above the shoulder
    // line, and a shroud that trails into nothing rather than ending in a hem.
    R(ctx, cx - 13, tTop - 3, 26, 7, deep);
    R(ctx, cx - 13, tTop - 3, 26, 1, ramp.cloth2);
    for (const s of [-1, 1]) {
      // curved rib-spikes rising off each shoulder
      for (let i = 0; i < 4; i++) {
        R(ctx, cx + s * (10 + i) - (s < 0 ? 2 : 0), tTop - 5 - i * 2, 2, 3, ramp.skin);
      }
      PX(ctx, cx + s * 14 - (s < 0 ? 1 : 0), tTop - 12, ramp.trim);
    }
    R(ctx, cx - 11, tTop + 4, 22, 16, ramp.cloth0);
    for (let i = 0; i < 11; i++) {
      const h = 3 + ((i * 11 + pose * 4) % 9); // wildly uneven: it is rotting
      R(ctx, cx - 11 + i * 2, tTop + 20, 2, h, ramp.cloth0);
    }
    for (let i = 0; i < 8; i++) PX(ctx, cx - 10 + i * 3, tTop + 6 + (i % 3) * 3, 'rgba(55,236,255,0.40)');
  } else if (cls === 'warden') {
    // The Warden's mass is a HALO — a ring of light behind the head that no
    // other class has, readable even when the body is off-screen.
    // 1px only, and pushed up so it clears the hood: a thick ring reads as a
    // bonnet, a thin one floating above the head reads as sanctity.
    ctx.strokeStyle = ramp.trimHi;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, 6 + bob, 12, 5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.ellipse(cx, 6 + bob, 14, 6.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + pose * 0.4;
      PX(ctx, Math.round(cx + Math.cos(a) * 12), Math.round(6 + bob + Math.sin(a) * 5), '#ffffff');
    }
    // wide ceremonial mantle over both shoulders
    R(ctx, cx - 14, tTop - 2, 28, 7, ramp.cloth0);
    R(ctx, cx - 14, tTop - 2, 28, 1, ramp.trimHi);
    R(ctx, cx - 14, tTop + 5, 4, 10, ramp.cloth1);
    R(ctx, cx + 10, tTop + 5, 4, 10, ramp.cloth1);
    for (let i = 0; i < 9; i++) PX(ctx, cx - 13 + i * 3, tTop + 4 + (i % 2), 'rgba(240,232,210,0.34)');
  } else if (cls === 'bard') {
    // The Bard's mass is his coat TAILS — they kick out behind him as he walks,
    // and the lute neck juts past the shoulder line.
    R(ctx, cx - 12, tTop + 12, 24, 8, ramp.cloth0);
    for (const s of [-1, 1]) {
      R(ctx, cx + s * 10 - (s < 0 ? 4 : 0) + sway * s, tTop + 18, 5, 10 + (pose === 1 ? 2 : 0), ramp.cloth0);
      R(ctx, cx + s * 10 - (s < 0 ? 4 : 0) + sway * s, tTop + 18, 5, 1, ramp.trim);
    }
    R(ctx, cx + 4, tTop + 4, 8, 10, '#7e5228'); // lute body
    R(ctx, cx + 5, tTop + 5, 6, 8, '#a8763c');
    R(ctx, cx + 6, tTop + 7, 3, 3, '#3a2410'); // sound hole
    R(ctx, cx - 8 - sway, tTop - 6, 13, 2, '#5a3a1c'); // neck, angled up-left
    R(ctx, cx - 8 - sway, tTop - 6, 13, 1, '#7a5128');
    R(ctx, cx - 11 - sway, tTop - 9, 4, 5, '#5a3a1c'); // headstock
    PX(ctx, cx - 10 - sway, tTop - 10, ramp.trim); // tuning pegs
    PX(ctx, cx - 8 - sway, tTop - 10, ramp.trim);
    for (let i = 0; i < 4; i++) PX(ctx, cx - 2 + i * 2, tTop - 3 + Math.floor(i / 2) + 2, 'rgba(255,233,168,0.6)');
    for (let i = 0; i < 6; i++) PX(ctx, cx - 4 + i, tTop + 1 + i, ramp.trim); // strap
  } else if (cls === 'druid') {
    // The Druid's mass is ORGANIC: a hide cloak whose hem is a fringe of leaves,
    // plus a living branch curving off the shoulder.
    R(ctx, cx - 13, tTop - 2, 26, 7, ramp.cloth0);
    R(ctx, cx - 13, tTop - 2, 26, 1, ramp.cloth2);
    R(ctx, cx - 12, tTop + 5, 24, 14, ramp.cloth0);
    R(ctx, cx - 12, tTop + 5, 4, 14, ramp.cloth1);
    for (let i = 0; i < 12; i++) {
      const h = 2 + ((i * 9 + pose * 3) % 7);
      R(ctx, cx - 12 + i * 2, tTop + 19, 2, h, i % 3 === 0 ? '#4a8a3a' : ramp.cloth0);
    }
    // branch arcing over the left shoulder with a few leaves
    for (let i = 0; i < 5; i++) {
      R(ctx, cx - 12 - i, tTop - 4 - i * 2, 2, 2, ramp.trim);
      if (i % 2 === 0) PX(ctx, cx - 14 - i, tTop - 5 - i * 2, '#84dc58');
    }
    for (let i = 0; i < 8; i++) PX(ctx, cx - 11 + i * 3, tTop + 6 + (i % 3) * 3, 'rgba(132,220,88,0.45)');
  }
}

/** Front detail layer: crowns, masks, emblems, glows — drawn after the body so
 *  every class reads as a proper D&D archetype at a glance. */
function drawHeroFlair(ctx: Ctx, ox: number, cls: string, ramp: HeroRamp, facing: Facing, pose: number): void {
  const cx = ox + HERO_FW / 2 + attackLean(pose);
  const bob = pose === 1 ? -2 : pose === 4 ? 1 : 0;
  const sway = pose === 1 ? -1 : pose === 3 ? -2 : pose === 4 ? 2 : 0;
  const hTop = 8 + bob;
  const tTop = 19 + bob;
  const hx0 = cx - 6;
  const hw = 12;
  if (cls === 'vanguard') {
    // Spiked pauldrons — the front half of the "widest hero" read. They sit
    // proud of the arms so the outline stays broad from every facing.
    for (const s of [-1, 1]) {
      R(ctx, cx + s * 12 - 4, tTop - 1, 8, 7, ramp.trim);
      R(ctx, cx + s * 12 - 4, tTop - 1, 8, 2, ramp.trimHi);
      R(ctx, cx + s * 12 - 4, tTop + 5, 8, 1, ramp.cloth0);
      R(ctx, cx + s * 13 - 2, tTop - 4, 2, 4, ramp.trimHi); // spike
    }
    // iron browband + war-braids
    R(ctx, hx0 - 1, hTop + 1, hw + 2, 1, ramp.trim);
    PX(ctx, hx0 - 1, hTop + 1, ramp.trimHi);
    R(ctx, hx0 - 2, hTop + 4, 1, 6, ramp.hair);
    R(ctx, hx0 + hw + 1, hTop + 4, 1, 6, ramp.hair);
    PX(ctx, hx0 - 2, hTop + 10, C.coinMid);
    PX(ctx, hx0 + hw + 1, hTop + 10, C.coinMid);
    if (facing !== 'up') {
      for (let i = 0; i < 7; i++) PX(ctx, cx - 6 + i * 2, tTop + 2 + i, ramp.trim); // baldric strap
      PX(ctx, cx - 6, tTop + 2, ramp.trimHi);
    }
  } else if (cls === 'thief') {
    if (facing !== 'up') {
      // half-mask over the mouth only — the drow face stays readable
      R(ctx, hx0 + 1, hTop + 7, hw - 2, 2, ramp.cloth0);
      R(ctx, hx0 + 1, hTop + 7, hw - 2, 1, 'rgba(255,255,255,0.08)');
    }
    // thigh sheath with dagger glint
    R(ctx, cx - 7, 35 + bob, 2, 6, ramp.cloth0);
    PX(ctx, cx - 6, 36 + bob, '#cfd6e8');
  } else if (cls === 'arcanist') {
    // taller crooked hat tip + starpin, glowing hem runes that shift as he moves
    R(ctx, hx0 + 3, hTop - 8, 3, 3, ramp.cloth2);
    PX(ctx, hx0 + 4 + sway, hTop - 9, ramp.cloth2);
    PX(ctx, hx0 + 6, hTop - 4, C.coinHi); // star pin
    const runeY = tTop + 22;
    for (let i = 0; i < 3; i++) PX(ctx, cx - 6 + i * 5 + sway, runeY, i === pose % 3 ? C.magicHot : C.magicMid);
    // spellbook at the belt
    R(ctx, cx - 8, tTop + 12, 4, 5, '#5a3a1e');
    R(ctx, cx - 7, tTop + 13, 2, 3, '#e8e2cc');
  } else if (cls === 'warden') {
    // antler tips over the circlet + radiant sun-disc on the chest
    PX(ctx, hx0 - 2, hTop - 4, '#d8cfb4');
    PX(ctx, hx0 - 3, hTop - 5, '#d8cfb4');
    PX(ctx, hx0 + hw + 1, hTop - 4, '#d8cfb4');
    PX(ctx, hx0 + hw + 2, hTop - 5, '#d8cfb4');
    if (facing !== 'up') {
      PX(ctx, cx - 1, tTop + 5, '#fff4c0');
      PX(ctx, cx + 1, tTop + 5, '#fff4c0');
      PX(ctx, cx, tTop + 4, '#fffbe2');
      PX(ctx, cx, tTop + 6, '#fffbe2');
    }
  } else if (cls === 'necromancer') {
    // bone-strap belt + drifting soul motes (mirrors druid vine clasp)
    if (facing !== 'up') {
      for (let i = 0; i < 7; i++) PX(ctx, cx - 6 + i * 2, tTop + 11 + (i % 2), ramp.cloth0);
      PX(ctx, cx, tTop + 11, ramp.trim);
      PX(ctx, cx + 1, tTop + 12, ramp.trimHi);
      R(ctx, cx - 2, tTop + 5, 4, 4, ramp.cloth2);
      PX(ctx, cx - 1, tTop + 6, ramp.trimHi);
    }
    const wx = cx + (facing === 'side' ? -10 : 10) - sway;
    PX(ctx, wx, hTop + 3 + sway, ramp.trim);
    PX(ctx, wx + 2, hTop + 6 - sway, 'rgba(64,232,255,0.55)');
  } else if (cls === 'bard') {
    // gold doublet buttons + a sash that catches the light as he moves
    if (facing !== 'up') {
      for (let i = 0; i < 3; i++) PX(ctx, cx, tTop + 3 + i * 3, ramp.trimHi);
      for (let i = 0; i < 7; i++) PX(ctx, cx - 6 + i * 2, tTop + 9 + Math.floor(i / 2) - (i % 2), ramp.trim); // sash
    }
    // drifting music notes beside the skald (shift with the walk sway)
    const nx = cx + (facing === 'side' ? -10 : 11) + sway;
    PX(ctx, nx, hTop + 1 - sway, '#ffe9a8');
    PX(ctx, nx + 1, hTop - sway, 'rgba(255,233,168,0.6)');
    PX(ctx, nx - 1, hTop + 4 + sway, 'rgba(255,233,168,0.4)');
  } else if (cls === 'druid') {
    // living vine belt with a leaf clasp + fireflies drifting at the shoulder
    if (facing !== 'up') {
      for (let i = 0; i < 7; i++) PX(ctx, cx - 6 + i * 2, tTop + 11 + (i % 2), '#4a8a3a');
      PX(ctx, cx, tTop + 11, '#7fce58'); // leaf clasp
      PX(ctx, cx + 1, tTop + 12, '#b6ff8a');
    }
    const fx = cx + (facing === 'side' ? -10 : 10) - sway;
    PX(ctx, fx, hTop + 3 + sway, 'rgba(182,255,138,0.8)');
    PX(ctx, fx + 2, hTop + 6 - sway, 'rgba(182,255,138,0.45)');
  }
  // shared top rim-light so every hero pops off the dungeon floor
  R(ctx, hx0 - 1, hTop - (cls === 'arcanist' ? 6 : cls === 'necromancer' ? 3 : 2), hw + 2, 1, 'rgba(255,255,255,0.22)');
}

export function drawHumanoid(
  ctx: Ctx,
  ox: number,
  cls: string,
  ramp: HeroRamp,
  facing: Facing,
  pose: number
): void {
  const cx = ox + HERO_FW / 2 + attackLean(pose);
  // The strike drops the body a pixel — weight landing behind the blow.
  const bob = pose === 1 ? -2 : pose === 4 ? 1 : 0;
  const [ll, rl] = legShift(pose);
  const robe = cls === 'arcanist' || cls === 'warden' || cls === 'necromancer' || cls === 'druid';
  const sway = pose === 1 ? -1 : pose === 3 ? -2 : pose === 4 ? 2 : 0;
  const SH = 'rgba(0,0,0,0.18)';
  const SHd = 'rgba(0,0,0,0.32)';

  const hTop = 8 + bob;
  const tTop = 19 + bob;
  const legTop = 33 + bob;

  if (facing === 'up') drawWeapon(ctx, ox, cls, ramp, facing, pose);
  drawHeroBack(ctx, ox, cls, ramp, facing, pose);

  const side = facing === 'side';
  // Side profiles are genuinely narrower than front/back views — this is what
  // makes the three facings read as a real turn-around instead of a flat doll.
  const tw = side ? 12 : 14; // class chest-panel width
  const tx = cx - tw / 2;
  const bw = tw + 2; // outer coat / rim width
  const bx = cx - bw / 2;
  // Walk cycle: front/back strides lift alternate feet; arms swing opposite
  // the stride, and the weapon arm punches up on the attack pose.
  const liftL = pose === 1 ? 2 : 0;
  const liftR = pose === 2 ? 2 : 0;
  const armSwingL = pose === 1 ? 1 : pose === 2 ? -1 : 0;
  // Weapon arm: cocked UP and back on the wind-up, driven down/through on the
  // strike. The off-arm counter-rotates so the torso reads as twisting.
  const armSwingR = pose === 3 ? 3 : pose === 4 ? -3 : -armSwingL;

  if (robe) {
    const rw = side ? 16 : 18;
    const rx = cx - rw / 2;
    R(ctx, rx + 1, tTop, rw - 2, 2, ramp.cloth0); // sloped shoulders
    R(ctx, rx, tTop + 2, rw, 15, ramp.cloth0);
    R(ctx, rx - 1, tTop + 17, rw + 2, 6, ramp.cloth0); // flared skirt
    R(ctx, rx, tTop + 23, rw, 2, ramp.cloth0); // chamfered hem
    R(ctx, rx, tTop + 2, 3, 20, ramp.cloth1);
    R(ctx, rx + rw - 2, tTop + 2, 2, 20, SHd);
    R(ctx, rx - 1, tTop + 21, rw + 2, 2, ramp.trim); // hem trim band
    PX(ctx, rx - 1, tTop + 21, ramp.trimHi);
    R(ctx, cx - 3, tTop + 4, 1, 16, SH);
    R(ctx, cx + 2, tTop + 4, 1, 16, SH);
  } else {
    R(ctx, bx + 1, tTop, bw - 2, 1, ramp.cloth0); // rounded shoulder line
    R(ctx, bx, tTop + 1, bw, 13, ramp.cloth0);
    R(ctx, bx + 1, tTop + 14, bw - 2, 8, ramp.cloth0); // tapered hips
    R(ctx, bx, tTop + 1, 3, 13, ramp.cloth1);
    R(ctx, bx + bw - 2, tTop + 1, 2, 13, SHd);
    PX(ctx, cx - 6 + sway, tTop + 22, ramp.cloth0);
    PX(ctx, cx - 2 + sway, tTop + 23, ramp.cloth1);
    PX(ctx, cx + 2 + sway, tTop + 22, ramp.cloth0);
  }

  if (robe) {
    // boots peeking out from under the hem
    const lx = cx - 5 + (side ? ll : 0);
    const rx = cx + 1 + (side ? rl : 0);
    R(ctx, lx, legTop + 6 - liftL, 4, 4, ramp.cloth0);
    R(ctx, rx, legTop + 6 - liftR, 4, 4, ramp.cloth0);
    R(ctx, lx, legTop + 8 - liftL, side ? 5 : 4, 2, '#0a0a12');
    R(ctx, rx, legTop + 8 - liftR, side ? 5 : 4, 2, '#0a0a12');
  } else {
    // real stride: side view scissors the legs, front/back lifts alternate feet
    const legC = cls === 'vanguard' ? ramp.skin : ramp.cloth1;
    const legHi = cls === 'vanguard' ? ramp.skinHi : ramp.cloth2;
    const lx = cx - 6 + (side ? ll : 0);
    const rx = cx + 2 + (side ? rl : 0);
    R(ctx, rx, legTop - liftR, 4, 8, legC);
    R(ctx, rx, legTop - liftR, 1, 8, legHi);
    R(ctx, rx + 3, legTop - liftR, 1, 8, SH);
    if (side) R(ctx, rx, legTop - liftR, 4, 8, 'rgba(0,0,0,0.16)'); // back leg
    R(ctx, lx, legTop - liftL, 4, 8, legC);
    R(ctx, lx, legTop - liftL, 1, 8, legHi);
    R(ctx, lx + 3, legTop - liftL, 1, 8, SH);
    // boots with directional toes (splayed out front-on, forward in profile)
    const bootC = cls === 'vanguard' ? ramp.cloth1 : ramp.trim;
    const bootHi = cls === 'vanguard' ? ramp.cloth2 : ramp.trimHi;
    R(ctx, rx, legTop + 7 - liftR, 5, 3, bootC);
    R(ctx, rx, legTop + 7 - liftR, 5, 1, bootHi);
    R(ctx, lx - (side ? 0 : 1), legTop + 7 - liftL, 5, 3, bootC);
    R(ctx, lx - (side ? 0 : 1), legTop + 7 - liftL, 5, 1, bootHi);
  }
  if (cls === 'vanguard') {
    R(ctx, tx, tTop, tw, 14, ramp.skin);
    R(ctx, tx, tTop, tw, 2, ramp.skinHi);
    R(ctx, tx, tTop, 3, 14, ramp.skinHi);
    R(ctx, tx + tw - 3, tTop, 3, 14, SHd);
    R(ctx, cx - 1, tTop + 2, 1, 8, SHd);
    R(ctx, tx + 2, tTop + 4, 4, 1, SHd);
    R(ctx, cx + 1, tTop + 4, 4, 1, SHd);
    R(ctx, tx + 3, tTop + 8, 8, 1, 'rgba(0,0,0,0.2)');
    R(ctx, tx + 3, tTop + 10, 8, 1, 'rgba(0,0,0,0.2)');
    for (let i = 0; i < tw; i++) R(ctx, tx + i, tTop + 1 + Math.floor(i / 2), 1, 2, ramp.trim);
    R(ctx, tx, tTop + 11, tw, 3, ramp.cloth1);
    R(ctx, tx, tTop + 11, tw, 1, ramp.cloth2);
    R(ctx, cx - 2, tTop + 11, 4, 3, C.coinMid);
    PX(ctx, cx, tTop + 12, C.coinHi);
  } else if (cls === 'thief') {
    R(ctx, tx, tTop, tw, 14, ramp.cloth1);
    R(ctx, tx, tTop, tw, 2, ramp.cloth2);
    R(ctx, tx, tTop, 3, 14, ramp.cloth2);
    R(ctx, tx + tw - 3, tTop, 3, 14, ramp.cloth0);
    R(ctx, tx + 2, tTop + 2, tw - 4, 1, ramp.trim);
    for (let i = 0; i < tw; i++) R(ctx, tx + i, tTop + 3 + Math.floor(i / 2), 1, 2, ramp.cloth0);
    R(ctx, tx, tTop + 10, tw, 2, ramp.trim);
    R(ctx, cx - 1, tTop + 10, 2, 2, C.coinMid);
  } else {
    R(ctx, tx, tTop, tw, 14, ramp.cloth1);
    R(ctx, tx, tTop, tw, 2, ramp.cloth2);
    R(ctx, tx, tTop, 3, 14, ramp.cloth2);
    R(ctx, tx + tw - 3, tTop, 3, 14, ramp.cloth0);
    if (cls === 'warden') {
      R(ctx, tx + 2, tTop + 2, tw - 4, 11, ramp.cloth2);
      R(ctx, cx - 1, tTop + 3, 2, 7, ramp.trim);
      R(ctx, cx - 3, tTop + 5, 6, 2, ramp.trim);
      PX(ctx, cx, tTop + 5, ramp.trimHi);
    } else {
      R(ctx, tx, tTop + 10, tw, 2, ramp.trim);
      PX(ctx, cx, tTop + 6, C.magicCore);
      PX(ctx, cx - 3, tTop + 7, ramp.trim);
      PX(ctx, cx + 3, tTop + 7, ramp.trim);
    }
  }

  // soften the chest panel's corners into the coat behind it
  PX(ctx, tx, tTop, ramp.cloth0);
  PX(ctx, tx + 1, tTop, ramp.cloth0);
  PX(ctx, tx + tw - 2, tTop, ramp.cloth0);
  PX(ctx, tx + tw - 1, tTop, ramp.cloth0);
  PX(ctx, tx, tTop + 1, ramp.cloth0);
  PX(ctx, tx + tw - 1, tTop + 1, ramp.cloth0);
  PX(ctx, tx, tTop + 13, ramp.cloth0);
  PX(ctx, tx + tw - 1, tTop + 13, ramp.cloth0);

  if (cls === 'vanguard') {
    R(ctx, bx - 3, tTop - 1, 4, 5, ramp.cloth1);
    R(ctx, bx - 3, tTop - 1, 4, 1, ramp.cloth2);
    R(ctx, bx + bw - 1, tTop - 1, 4, 5, ramp.cloth1);
    R(ctx, bx + bw - 1, tTop - 1, 4, 1, ramp.cloth2);
  }

  if (robe) {
    const rw = side ? 16 : 18;
    const rx = cx - rw / 2;
    const sL = tTop + 1 + armSwingL;
    const sR = tTop + 1 + armSwingR;
    if (!side) {
      // far (left) sleeve is hidden in profile — only the weapon arm shows
      R(ctx, rx - 2, sL, 4, 11, ramp.cloth1);
      R(ctx, rx - 2, sL, 1, 11, ramp.cloth2);
      R(ctx, rx - 2, sL, 4, 1, ramp.cloth2);
      R(ctx, rx - 1, sL + 10, 3, 2, ramp.skin);
    }
    R(ctx, rx + rw - 2, sR, 4, 11, ramp.cloth1);
    R(ctx, rx + rw + 1, sR, 1, 11, ramp.cloth0);
    R(ctx, rx + rw - 2, sR, 4, 1, ramp.cloth2);
    R(ctx, rx + rw - 2, sR + 10, 3, 2, ramp.skin);
  } else {
    const armC = cls === 'vanguard' ? ramp.skin : ramp.cloth1;
    const armHi = cls === 'vanguard' ? ramp.skinHi : ramp.cloth2;
    const sL = tTop + 1 + armSwingL;
    const sR = tTop + 1 + armSwingR;
    if (!side) {
      R(ctx, bx - 2, sL + 1, 3, 9, armC);
      R(ctx, bx - 2, sL, 2, 1, armC); // rounded shoulder cap
      R(ctx, bx - 2, sL + 1, 1, 9, armHi);
      R(ctx, bx - 2, sL + 9, 3, 2, ramp.skin);
      if (cls === 'vanguard') R(ctx, bx - 2, sL + 7, 3, 1, ramp.trim);
      else R(ctx, bx - 2, sL + 8, 3, 1, ramp.cloth0);
    }
    R(ctx, bx + bw - 1, sR + 1, 3, 9, armC);
    R(ctx, bx + bw - 1, sR, 2, 1, armC);
    R(ctx, bx + bw + 1, sR + 1, 1, 9, SH);
    R(ctx, bx + bw - 1, sR + 9, 3, 2, ramp.skin);
    if (cls === 'vanguard') R(ctx, bx + bw - 1, sR + 7, 3, 1, ramp.trim);
    else R(ctx, bx + bw - 1, sR + 8, 3, 1, ramp.cloth0);
  }

  const hw = 12; // big friendly skull — matches the bestiary's chunky proportions
  const hx0 = cx - 6;
  // neck, then a rounded skull with a soft jawline (no more square head)
  R(ctx, cx - 2, hTop + 8, 4, 4, ramp.skin);
  R(ctx, cx - 2, hTop + 11, 4, 1, SHd); // collar shadow
  R(ctx, hx0 + 1, hTop, hw - 2, 10, ramp.skin);
  R(ctx, hx0, hTop + 1, hw, 8, ramp.skin);
  R(ctx, hx0 + 1, hTop, hw - 2, 1, ramp.skinHi);
  R(ctx, hx0, hTop + 1, 2, 7, ramp.skinHi);
  R(ctx, hx0 + hw - 2, hTop + 2, 2, 7, SH);
  R(ctx, hx0 + 2, hTop + 9, hw - 4, 1, SH); // chin shade
  if (side) {
    R(ctx, hx0 + hw, hTop + 5, 1, 2, ramp.skin); // nose in profile
    PX(ctx, hx0 + hw, hTop + 6, SH);
  }

  if (cls === 'vanguard') {
    R(ctx, hx0 - 1, hTop - 2, hw + 2, 4, ramp.hair);
    R(ctx, hx0 - 1, hTop, 2, 9, ramp.hair);
    R(ctx, hx0 + hw - 1, hTop, 2, 9, ramp.hair);
    R(ctx, hx0, hTop + 2, hw, 2, C.hpLow);
    R(ctx, hx0, hTop + 2, hw, 1, '#ff8a7a');
  } else if (cls === 'thief') {
    // swept-back silver hair — thinner than before so the drow face shows
    R(ctx, hx0 - 1, hTop - 3, hw + 2, 3, ramp.hair);
    R(ctx, hx0 - 2, hTop - 1, 2, 7, ramp.hair);
    R(ctx, hx0 + hw, hTop - 1, 2, 7, ramp.hair);
    R(ctx, hx0 - 2, hTop + 6, 1, 3, ramp.hair);
    R(ctx, hx0 + hw + 1, hTop + 6, 1, 3, ramp.hair);
    R(ctx, hx0 - 1, hTop - 3, hw + 2, 1, ramp.trimHi);
    R(ctx, hx0 + 1, hTop + 1, hw - 2, 1, ramp.hair); // hairline
    R(ctx, hx0 + 1, hTop + 2, hw - 2, 2, ramp.skinHi);
  } else if (cls === 'arcanist') {
    R(ctx, hx0 - 1, hTop - 1, hw + 2, 3, ramp.cloth2);
    R(ctx, hx0 - 1, hTop - 1, hw + 2, 1, ramp.trimHi);
    R(ctx, hx0 + 1, hTop - 5, hw - 2, 5, ramp.cloth2);
    R(ctx, hx0 + 2, hTop - 6, hw - 5, 2, ramp.cloth2);
    R(ctx, hx0 + 1, hTop - 5, 2, 5, ramp.cloth1);
    PX(ctx, hx0 + 3, hTop - 5, C.magicCore);
    R(ctx, hx0, hTop + 2, hw, 1, ramp.trim);
    R(ctx, hx0, hTop + 7, hw, 5, ramp.hair);
    R(ctx, hx0 + 2, hTop + 11, hw - 4, 3, ramp.hair);
    R(ctx, hx0, hTop + 7, hw, 1, '#ffffff');
  } else if (cls === 'warden') {
    R(ctx, hx0 - 1, hTop - 2, hw + 2, 5, ramp.cloth2);
    R(ctx, hx0 - 1, hTop - 2, hw + 2, 1, ramp.trimHi);
    R(ctx, hx0 - 2, hTop, 2, 9, ramp.cloth1);
    R(ctx, hx0 + hw, hTop, 2, 9, ramp.cloth1);
    R(ctx, hx0, hTop - 4, hw, 1, '#fff4c0');
    PX(ctx, hx0 - 1, hTop - 3, '#fff4c0');
    PX(ctx, hx0 + hw, hTop - 3, '#fff4c0');
  } else if (cls === 'bard') {
    // rakish tilted cap with a long sweeping feather + chestnut hair beneath
    R(ctx, hx0 - 1, hTop - 1, hw + 2, 3, ramp.hair); // hair under the brim
    R(ctx, hx0 - 2, hTop + 1, 2, 6, ramp.hair);
    R(ctx, hx0 + hw, hTop + 1, 2, 6, ramp.hair);
    R(ctx, hx0 - 1, hTop - 3, hw + 2, 3, ramp.cloth1); // cap
    R(ctx, hx0, hTop - 4, hw - 2, 2, ramp.cloth2); // tilted crown
    R(ctx, hx0 - 1, hTop - 1, hw + 2, 1, ramp.trim); // gold band
    PX(ctx, hx0 + hw - 2, hTop - 2, ramp.trimHi); // band pin
    // the feather sweeps up and back to the left
    PX(ctx, hx0 - 1, hTop - 5, '#efe6c8');
    PX(ctx, hx0 - 2, hTop - 6, '#efe6c8');
    PX(ctx, hx0 - 3, hTop - 7, '#ffffff');
    PX(ctx, hx0 - 4, hTop - 7, 'rgba(239,230,200,0.7)');
  } else if (cls === 'druid') {
    // antlered leather hood with a sprig of green at the brow
    R(ctx, hx0 - 1, hTop - 2, hw + 2, 5, ramp.cloth1);
    R(ctx, hx0 - 1, hTop - 2, hw + 2, 1, ramp.trimHi);
    R(ctx, hx0 - 2, hTop, 2, 9, ramp.cloth1);
    R(ctx, hx0 + hw, hTop, 2, 9, ramp.cloth1);
    // antler tines rise from the hood's crown
    PX(ctx, hx0 - 1, hTop - 4, '#d8cfb4'); PX(ctx, hx0 - 2, hTop - 5, '#d8cfb4');
    PX(ctx, hx0 - 1, hTop - 6, '#efe9d2'); PX(ctx, hx0 - 3, hTop - 6, '#d8cfb4');
    PX(ctx, hx0 + hw, hTop - 4, '#d8cfb4'); PX(ctx, hx0 + hw + 1, hTop - 5, '#d8cfb4');
    PX(ctx, hx0 + hw, hTop - 6, '#efe9d2'); PX(ctx, hx0 + hw + 2, hTop - 6, '#d8cfb4');
    PX(ctx, cx, hTop - 3, '#7fce58'); // sprig
    PX(ctx, cx + 1, hTop - 4, '#b6ff8a');
  } else if (cls === 'necromancer') {
    // druid hood silhouette — bone horns, pale skull, green soul eyes
    R(ctx, hx0 - 1, hTop - 2, hw + 2, 5, ramp.cloth1);
    R(ctx, hx0 - 1, hTop - 2, hw + 2, 1, ramp.cloth2);
    R(ctx, hx0 - 2, hTop, 2, 9, ramp.cloth0);
    R(ctx, hx0 + hw, hTop, 2, 9, ramp.cloth0);
    PX(ctx, hx0 - 1, hTop - 4, ramp.skin);
    PX(ctx, hx0 - 2, hTop - 5, ramp.skinHi);
    PX(ctx, hx0 + hw, hTop - 4, ramp.skin);
    PX(ctx, hx0 + hw + 1, hTop - 5, ramp.skinHi);
    PX(ctx, cx, hTop - 3, ramp.trim);
    PX(ctx, cx + 1, hTop - 4, ramp.trimHi);
    R(ctx, hx0, hTop + 1, hw, 9, ramp.skin);
    R(ctx, hx0, hTop + 1, hw, 2, ramp.skinHi);
    R(ctx, hx0 + hw - 1, hTop + 2, 1, 8, SHd);
    if (facing === 'side') {
      R(ctx, hx0 + hw - 5, hTop + 3, 3, 3, '#120818');
      PX(ctx, hx0 + hw - 4, hTop + 4, ramp.trim);
      PX(ctx, hx0 + hw - 3, hTop + 5, '#e0ffe8');
      R(ctx, hx0 + hw - 3, hTop + 8, 4, 2, ramp.skin);
      for (let i = 0; i < 2; i++) PX(ctx, hx0 + hw - 2 + i, hTop + 9, '#120818');
    } else if (facing !== 'up') {
      R(ctx, hx0 + 2, hTop + 3, 3, 3, '#120818');
      R(ctx, hx0 + hw - 5, hTop + 3, 3, 3, '#120818');
      PX(ctx, hx0 + 3, hTop + 4, ramp.trim);
      PX(ctx, hx0 + hw - 4, hTop + 4, ramp.trim);
      PX(ctx, hx0 + 4, hTop + 5, '#e0ffe8');
      PX(ctx, hx0 + hw - 3, hTop + 5, '#e0ffe8');
      R(ctx, hx0 + 3, hTop + 8, 6, 1, '#120818');
      for (let i = 0; i < 3; i++) PX(ctx, hx0 + 4 + i, hTop + 9, ramp.skinHi);
    } else {
      R(ctx, hx0 + 1, hTop + 2, hw - 2, 7, ramp.cloth1);
      PX(ctx, cx, hTop + 4, ramp.trim);
    }
  }

  if (cls !== 'arcanist' && cls !== 'necromancer') {
    const eye = cls === 'thief' ? '#c08aff' : cls === 'druid' ? '#7a5a22' : cls === 'bard' ? '#2a6b46' : '#2a3b6a';
    if (facing === 'down') {
      R(ctx, hx0 + 2, hTop + 5, 2, 2, '#ffffff');
      R(ctx, hx0 + hw - 4, hTop + 5, 2, 2, '#ffffff');
      PX(ctx, hx0 + 3, hTop + 6, eye);
      PX(ctx, hx0 + hw - 3, hTop + 6, eye);
      R(ctx, hx0 + 2, hTop + 4, 2, 1, ramp.hair);
      R(ctx, hx0 + hw - 4, hTop + 4, 2, 1, ramp.hair);
      PX(ctx, cx, hTop + 7, SHd);
      R(ctx, hx0 + 4, hTop + 8, 2, 1, SHd); // mouth
    } else if (facing === 'side') {
      R(ctx, hx0 + hw - 4, hTop + 5, 2, 2, '#ffffff');
      PX(ctx, hx0 + hw - 3, hTop + 6, eye);
      R(ctx, hx0 + hw - 4, hTop + 4, 2, 1, ramp.hair);
      R(ctx, hx0 + hw - 1, hTop + 6, 2, 2, ramp.skinHi);
      R(ctx, hx0 + hw - 3, hTop + 9, 3, 1, SH);
    } else {
      // up: the back of the head is mane (or hood cloth), not a blank skin slab
      R(ctx, hx0 + 1, hTop + 4, hw - 2, 6, cls === 'warden' || cls === 'druid' ? ramp.cloth1 : ramp.hair);
    }
  } else if (cls === 'arcanist' && facing !== 'up') {
    PX(ctx, hx0 + 3, hTop + 5, '#cfe0ff');
    PX(ctx, hx0 + hw - 4, hTop + 5, '#cfe0ff');
    R(ctx, hx0 + 2, hTop + 4, 2, 1, '#e8e8ee');
    R(ctx, hx0 + hw - 4, hTop + 4, 2, 1, '#e8e8ee');
  }

  drawHeroFlair(ctx, ox, cls, ramp, facing, pose);
  if (facing !== 'up') drawWeapon(ctx, ox, cls, ramp, facing, pose);
}

// ============================================================================
// NECROMANCER DEATHLORD FORM — compact arcade Grave Warden (side profile,
// mirrored by flipX). Frames: 0-2 walk bob, 3 scythe sweep + soul burst.
// ============================================================================
export function drawNecroWardenForm(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = [0, -2, -1, 0][frame % 4];
  const cast = frame === 3;
  const D = 'rgba(0,0,0,0.34)';
  // tattered robe mass — bold arcade wedge
  R(ctx, cx - 14, 14 + bob, 28, 28, r.body0);
  R(ctx, cx - 14, 14 + bob, 28, 3, r.body2);
  R(ctx, cx - 12, 18 + bob, 24, 20, r.body1);
  R(ctx, cx - 12, 18 + bob, 4, 20, r.body2);
  R(ctx, cx + 8, 18 + bob, 4, 20, D);
  for (let i = 0; i < 5; i++) {
    const tx = cx - 12 + i * 5;
    R(ctx, tx, 36 + bob + (i % 2), 3, 5 + (i % 2), r.body0);
    PX(ctx, tx + 1, 35 + bob + (i % 2), r.accent);
  }
  // rib cage emblem
  R(ctx, cx - 5, 24 + bob, 10, 10, r.accent);
  R(ctx, cx - 3, 26 + bob, 6, 6, C.portalCore);
  PX(ctx, cx - 1, 28 + bob, '#ffffff');
  // skull head + golden crown spikes
  R(ctx, cx - 8, 4 + bob, 16, 14, '#d8dce8');
  R(ctx, cx - 8, 4 + bob, 16, 2, '#ffffff');
  R(ctx, cx + 6, 5 + bob, 2, 12, D);
  R(ctx, cx - 6, 12 + bob, 12, 3, '#9aa0b4');
  for (let i = 0; i < 5; i++) PX(ctx, cx - 5 + i * 3, 13 + bob, r.detail);
  R(ctx, cx - 5, 8 + bob, 4, 4, '#120818');
  R(ctx, cx + 1, 8 + bob, 4, 4, '#120818');
  R(ctx, cx - 4, 9 + bob, 3, 2, r.eye);
  R(ctx, cx + 1, 9 + bob, 3, 2, r.eye);
  PX(ctx, cx - 3, 9 + bob, '#ffffff');
  PX(ctx, cx + 2, 9 + bob, '#ffffff');
  R(ctx, cx - 8, 1 + bob, 16, 3, C.coinMid);
  PX(ctx, cx - 6, 0 + bob, C.coinHi);
  PX(ctx, cx - 1, -1 + bob, C.gem);
  PX(ctx, cx + 4, 0 + bob, C.coinHi);
  // scythe arm
  const ay = cast ? 8 : 16;
  R(ctx, cx + 12, ay + bob, 4, 24, r.body1);
  R(ctx, cx + 10, ay - 6 + bob, 10, 3, '#aeb6cc');
  R(ctx, cx + 18, ay - 10 + bob, 4, 8, '#dfe6ff');
  if (cast) {
    R(ctx, cx - 16, 20 + bob, 10, 10, r.accent);
    R(ctx, cx - 14, 22 + bob, 6, 6, C.portalCore);
    for (let i = 0; i < 4; i++) PX(ctx, cx - 12 + i * 2, 18 + bob, '#ffffff');
  }
  // boots
  R(ctx, cx - 8, 38 + bob, 6, 4, r.body0);
  R(ctx, cx + 2, 38 + bob, 6, 4, r.body0);
}

// ============================================================================
// DRUID BEAR FORM — a proper quadruped bear (side profile, mirrored by flipX),
// with mossy druid-green markings so it still reads as a shapeshifted hero.
// Frames: 0-2 walk (legs scissor), 3 attack (rearing swipe).
// ============================================================================
export function drawDruidBear(ctx: Ctx, ox: number, frame: number): void {
  const furDk = '#33220f';
  const fur = '#57391c';
  const furHi = '#7c5830';
  const muzzle = '#a8845a';
  const claw = '#e8e2cc';
  const moss = '#6ab04a';
  const mossDk = '#3f7a34';
  const eye = '#8aff6a';
  const bob = [0, -1, 0, -1][frame % 4];
  const rear = frame === 3; // attack: rear up on the hind legs and swipe
  // rounded mass: a rect with its corner pixels knocked off
  const blob = (x: number, y: number, w: number, h: number, c: string): void => {
    R(ctx, ox + x + 1, y, w - 2, h, c);
    R(ctx, ox + x, y + 1, w, h - 2, c);
  };

  if (!rear) {
    // ---- ambling quadruped: arched back, shoulder hump, low-slung head ----
    const by = 18 + bob; // top of the back at the rump
    // short thick legs first (the body overlaps their tops); walking scissors them
    const step = frame === 1 ? 2 : frame === 2 ? -2 : 0;
    const legs: [number, number][] = [
      [8 + step, 30], // hind pair
      [15 - step, 31],
      [26 + step, 31], // fore pair
      [33 - step, 30],
    ];
    for (const [lx, ly] of legs) {
      blob(lx, ly, 6, 11, fur);
      R(ctx, ox + lx, ly + 1, 1, 9, furHi);
      R(ctx, ox + lx + 5, ly + 1, 1, 9, furDk);
      R(ctx, ox + lx, ly + 9, 6, 2, furDk); // paw
      PX(ctx, ox + lx + 5, ly + 10, claw);
      PX(ctx, ox + lx + 6, ly + 10, claw);
    }
    // body built back-to-front so the silhouette arcs: round rump, rising
    // spine, and a big hump over the forelegs
    blob(5, by + 2, 14, 14, fur); // rump (round)
    blob(8, by, 20, 15, fur); // mid-back
    blob(18, by - 4, 15, 18, fur); // shoulder mass + hump
    R(ctx, ox + 20, by - 5, 10, 3, fur); // hump crest
    // shading: sunlit spine, deep belly
    R(ctx, ox + 8, by + 1, 12, 2, furHi);
    R(ctx, ox + 19, by - 3, 10, 2, furHi);
    R(ctx, ox + 21, by - 5, 7, 1, furHi);
    R(ctx, ox + 7, by + 13, 26, 3, furDk); // belly shadow
    R(ctx, ox + 6, by + 4, 2, 8, furHi); // rump rim light
    PX(ctx, ox + 4, by + 6, fur); // stub tail
    PX(ctx, ox + 4, by + 7, furHi);
    // head hangs forward and LOW off the hump — the classic bear amble
    blob(31, by + 1, 10, 9, fur); // skull
    R(ctx, ox + 32, by + 1, 8, 1, furHi); // brow light
    R(ctx, ox + 33, by - 2, 4, 4, fur); // round ear atop the skull
    PX(ctx, ox + 34, by - 1, furDk); // ear pit
    // tapered two-step snout dipping toward the ground
    R(ctx, ox + 39, by + 5, 4, 4, muzzle);
    R(ctx, ox + 41, by + 7, 3, 3, muzzle);
    PX(ctx, ox + 43, by + 8, furDk); // nose at the tip
    R(ctx, ox + 39, by + 9, 3, 1, furDk); // jaw line
    R(ctx, ox + 36, by + 4, 2, 2, eye); // soul-green druid eye
    PX(ctx, ox + 36, by + 4, '#eaffd0');
    // mossy druid markings along the spine + a sprouting sprig on the hump
    PX(ctx, ox + 11, by + 2, moss);
    PX(ctx, ox + 16, by, mossDk);
    PX(ctx, ox + 23, by - 4, moss);
    PX(ctx, ox + 27, by - 3, mossDk);
    PX(ctx, ox + 24, by - 7, moss); // sprig leaf
    PX(ctx, ox + 25, by - 8, '#b6ff8a');
  } else {
    // ---- rearing swipe: upright on hind legs, forepaw raking forward ----
    const by = 5;
    // hind legs planted wide
    for (const lx of [11, 21] as number[]) {
      blob(lx, 32, 7, 10, fur);
      R(ctx, ox + lx, 33, 1, 8, furHi);
      R(ctx, ox + lx, 41, 7, 2, furDk);
      PX(ctx, ox + lx + 6, 42, claw);
      PX(ctx, ox + lx + 7, 42, claw);
    }
    // upright torso: broad round shoulders narrowing to the hips
    blob(9, by + 8, 20, 26, fur);
    blob(12, by + 5, 17, 8, fur); // shoulder mass
    R(ctx, ox + 9, by + 10, 3, 22, furHi); // back light
    R(ctx, ox + 25, by + 12, 4, 20, furDk); // chest shade
    blob(21, by + 14, 6, 12, muzzle); // pale chest blaze
    // head thrown back, jaws open mid-roar
    blob(19, by, 11, 10, fur);
    R(ctx, ox + 21, by, 8, 1, furHi);
    R(ctx, ox + 18, by - 3, 4, 4, fur); // round ear
    PX(ctx, ox + 19, by - 2, furDk);
    R(ctx, ox + 28, by + 3, 6, 3, muzzle); // upper jaw
    R(ctx, ox + 30, by + 7, 5, 2, muzzle); // lower jaw (open)
    R(ctx, ox + 29, by + 6, 5, 1, '#5a1208'); // maw
    PX(ctx, ox + 33, by + 3, furDk); // nose
    PX(ctx, ox + 29, by + 6, claw); // fangs
    PX(ctx, ox + 32, by + 6, claw);
    R(ctx, ox + 25, by + 2, 2, 2, eye);
    PX(ctx, ox + 25, by + 2, '#eaffd0');
    // raking forepaw swung high, claws splayed
    blob(27, by + 10, 11, 6, fur);
    R(ctx, ox + 28, by + 10, 9, 1, furHi);
    blob(36, by + 9, 5, 8, fur); // paw
    for (let i = 0; i < 3; i++) {
      R(ctx, ox + 40, by + 10 + i * 2, 3, 1, claw); // splayed claws
    }
    // the other forepaw tucked low across the belly
    blob(23, by + 24, 9, 5, fur);
    R(ctx, ox + 30, by + 26, 3, 3, furDk);
    // moss + sprig
    PX(ctx, ox + 12, by + 12, moss);
    PX(ctx, ox + 11, by + 18, mossDk);
    PX(ctx, ox + 13, by + 24, moss);
    PX(ctx, ox + 15, by - 2, moss);
    PX(ctx, ox + 16, by - 3, '#b6ff8a');
  }
}

// ============================================================================
// MONSTERS
// ============================================================================
export function drawGrunt(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = frame === 1 ? -2 : frame === 3 ? 2 : 0;
  const lunge = frame === 3 ? 4 : 0;
  const D = 'rgba(0,0,0,0.24)';
  R(ctx, cx - 10, 16 + bob, 20, 18, r.body1);
  R(ctx, cx - 10, 16 + bob, 20, 2, r.body2);
  R(ctx, cx - 10, 16 + bob, 4, 18, r.body2);
  R(ctx, cx + 6, 16 + bob, 4, 18, D);
  R(ctx, cx - 4, 22 + bob, 8, 8, r.accent);
  R(ctx, cx - 4, 22 + bob, 8, 1, r.detail);
  R(ctx, cx - 10, 10 + bob, 5, 6, r.detail);
  R(ctx, cx + 6, 10 + bob, 5, 6, r.detail);
  PX(ctx, cx - 10, 8 + bob, r.body0);
  PX(ctx, cx + 9, 8 + bob, r.body0);
  R(ctx, cx - 6, 12 + bob, 12, 8, r.body1);
  R(ctx, cx - 6, 12 + bob, 12, 1, r.body2);
  R(ctx, cx - 4, 14 + bob, 4, 4, r.eye);
  R(ctx, cx + 1, 14 + bob, 4, 4, r.eye);
  PX(ctx, cx - 3, 15 + bob, '#ffffff');
  PX(ctx, cx + 2, 15 + bob, '#ffffff');
  if (frame === 3) {
    R(ctx, cx - 4, 19 + bob, 8, 2, '#1a0a0a');
    for (let i = 0; i < 4; i++) PX(ctx, cx - 3 + i * 2, 20 + bob, '#ffffff');
  }
  R(ctx, cx - 8, 34 + bob, 6, 6, r.body0);
  R(ctx, cx + 2, 34 + bob, 6, 6, r.body0);
  R(ctx, cx - 12 - lunge, 20 + bob, 4, 9, r.body1);
  R(ctx, cx + 8 + lunge, 20 + bob, 4, 9, r.body1);
  R(ctx, cx - 12 - lunge, 28 + bob, 4, 2, r.accent);
  R(ctx, cx + 8 + lunge, 28 + bob, 4, 2, r.accent);
}

export function drawGhost(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = [0, -2, -4, -2][frame % 4];
  ctx.globalAlpha = 0.92;
  R(ctx, cx - 10, 12 + bob, 20, 18, r.body1);
  R(ctx, cx - 8, 8 + bob, 16, 6, r.body1);
  R(ctx, cx - 6, 6 + bob, 12, 4, r.body2);
  R(ctx, cx - 10, 12 + bob, 4, 18, r.body2);
  R(ctx, cx + 6, 12 + bob, 4, 18, 'rgba(0,0,0,0.2)');
  R(ctx, cx - 5, 12 + bob, 10, 8, 'rgba(0,0,0,0.45)');
  R(ctx, cx - 5, 14 + bob, 4, 3, r.detail);
  R(ctx, cx + 1, 14 + bob, 4, 3, r.detail);
  R(ctx, cx - 4, 14 + bob, 2, 2, r.eye);
  R(ctx, cx + 2, 14 + bob, 2, 2, r.eye);
  PX(ctx, cx - 5, 9 + bob, r.accent);
  const phase = frame % 4;
  for (let i = 0; i < 6; i++) {
    const wob = ((i + phase) % 2) * 4;
    R(ctx, cx - 10 + i * 4, 30 + bob - wob, 4, 6 + wob, r.body1);
  }
  ctx.globalAlpha = 1;
}

export function drawDemon(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + MON_FW / 2;
  const bob = frame === 1 || frame === 2 ? -2 : 0;
  const wing = frame === 3 ? 4 : frame === 1 ? 2 : 0;
  const D = 'rgba(0,0,0,0.24)';
  for (const s of [-1, 1]) {
    const wx = cx + s * (10 + wing);
    R(ctx, wx - (s < 0 ? 6 : 0), 12 + bob, 6, 12, r.body0);
    R(ctx, wx - (s < 0 ? 6 : -4), 11 + bob, 2, 14, r.detail);
  }
  R(ctx, cx - 10, 16 + bob, 20, 18, r.body1);
  R(ctx, cx - 10, 16 + bob, 4, 18, r.body2);
  R(ctx, cx + 6, 16 + bob, 4, 18, D);
  R(ctx, cx - 4, 22 + bob, 8, 8, r.accent);
  R(ctx, cx - 1, 25 + bob, 3, 3, C.fireCore);
  R(ctx, cx - 10, 8 + bob, 4, 7, r.detail);
  R(ctx, cx + 6, 8 + bob, 4, 7, r.detail);
  PX(ctx, cx - 11, 6 + bob, r.detail);
  PX(ctx, cx + 10, 6 + bob, r.detail);
  R(ctx, cx - 6, 11 + bob, 12, 8, r.body2);
  R(ctx, cx - 6, 11 + bob, 12, 1, r.body1);
  R(ctx, cx - 4, 14 + bob, 4, 3, r.eye);
  R(ctx, cx + 1, 14 + bob, 4, 3, r.eye);
  PX(ctx, cx - 3, 15 + bob, '#fff');
  PX(ctx, cx + 2, 15 + bob, '#fff');
  R(ctx, cx - 8, 34 + bob, 6, 6, r.body0);
  R(ctx, cx + 2, 34 + bob, 6, 6, r.body0);
  R(ctx, cx + 8, 30 + bob, 6, 2, r.body0);
  R(ctx, cx + 13, 28 + bob, 2, 3, r.accent);
  if (frame === 3) { R(ctx, cx - 4, 19 + bob, 8, 2, '#1a0000'); for (let i = 0; i < 4; i++) PX(ctx, cx - 3 + i * 2, 20 + bob, '#fff'); }
}

export function drawBoss(ctx: Ctx, ox: number, frame: number, r: MonsterRamp): void {
  const cx = ox + BOSS_FW / 2;
  const bob = [0, -2, -4, 0][frame % 4];
  const cast = frame === 3;
  const D = 'rgba(0,0,0,0.3)';
  R(ctx, cx - 24, 24 + bob, 48, 44, r.body0);
  R(ctx, cx - 24, 24 + bob, 4, 44, r.body1);
  R(ctx, cx + 20, 24 + bob, 4, 44, D);
  for (let i = 0; i < 7; i++) { const h = (i % 2) * 6; R(ctx, cx - 24 + i * 7, 64 + bob - h, 6, 8 + h, r.body0); }
  R(ctx, cx - 14, 28 + bob, 28, 28, r.body1);
  R(ctx, cx - 14, 28 + bob, 28, 2, r.body2);
  for (let i = 0; i < 4; i++) R(ctx, cx - 12, 34 + bob + i * 4, 24, 2, r.detail);
  R(ctx, cx - 6, 36 + bob, 12, 12, r.accent);
  R(ctx, cx - 3, 40 + bob, 6, 4, C.portalCore);
  R(ctx, cx - 22, 26 + bob, 10, 8, r.body0);
  R(ctx, cx + 12, 26 + bob, 10, 8, r.body0);
  R(ctx, cx - 22, 22 + bob, 4, 6, r.detail);
  R(ctx, cx + 18, 22 + bob, 4, 6, r.detail);
  R(ctx, cx - 10, 8 + bob, 20, 18, '#d8dce8');
  R(ctx, cx - 10, 8 + bob, 20, 2, '#ffffff');
  R(ctx, cx - 8, 14 + bob, 6, 6, r.detail);
  R(ctx, cx + 2, 14 + bob, 6, 6, r.detail);
  R(ctx, cx - 8, 14 + bob, 6, 4, r.eye);
  R(ctx, cx + 2, 14 + bob, 6, 4, r.eye);
  R(ctx, cx - 6, 22 + bob, 12, 3, '#9aa0b4');
  for (let i = 0; i < 6; i++) PX(ctx, cx - 5 + i * 2, 23 + bob, r.detail);
  R(ctx, cx - 10, 4 + bob, 20, 4, C.coinMid);
  R(ctx, cx - 10, 2 + bob, 2, 4, C.coinHi);
  R(ctx, cx - 2, 0 + bob, 4, 4, C.coinHi);
  R(ctx, cx + 8, 2 + bob, 2, 4, C.coinHi);
  PX(ctx, cx, 2 + bob, C.gem);
  const ay = cast ? 10 : 18;
  R(ctx, cx + 18, ay + bob, 4, 28, r.body1);
  R(ctx, cx + 14, ay - 4 + bob, 12, 4, '#aeb6cc');
  R(ctx, cx + 24, ay - 8 + bob, 4, 8, '#dfe6ff');
  if (cast) { R(ctx, cx - 28, 32 + bob, 8, 8, r.accent); R(ctx, cx - 26, 34 + bob, 4, 4, C.portalCore); }
}
