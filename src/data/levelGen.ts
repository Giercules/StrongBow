import { Tile } from '../core/constants';
import { decorBlocks } from '../core/decorCollision';
import type { LevelData, SpawnDef, PickupDef, DecorDef, EnemyId, ThemeId } from '../core/types';
import { getTheme } from './gen/themes';
import type { RoomShape, HazardKind, SetPieceId } from './gen/themes';
import { PREFABS } from './gen/prefabs';
import type { Room, PrefabCtx } from './gen/prefabs';
import { placeLayout } from './gen/layouts';
import type { LayoutId } from './gen/layouts';

// Generic room+corridor dungeon generator shared by every level. Deterministic
// for a given seed so layouts are stable across reloads and saves. A `theme`
// supplies defaults (hazard, enemies, boss, room shapes, decor, set-pieces);
// any explicit option overrides the theme.
//
// Corridors are 3 tiles wide so the party + companions never bottleneck.

export interface DungeonOptions {
  id: string;
  name: string;
  seed: number;
  width: number;
  height: number;
  cols: number;
  rows: number;
  maxGenerators: number;
  ambientColor?: number;
  generatorEnemies?: EnemyId[];
  bossId?: EnemyId;
  hazard?: HazardKind;
  chestItems?: string[];
  /** A guaranteed story item planted in a chest somewhere in the middle of the
   *  dungeon (seed-stable, so it lands in the same room each run). */
  heirloom?: string;
  startWeapon?: string;
  // ---- theme-driven extras (all optional) ----
  theme?: ThemeId;
  layout?: LayoutId;
  roomShapes?: RoomShape[];
  setPieces?: SetPieceId[];
  traps?: boolean;
  subtitle?: string;
  themeTint?: number;
  chapter?: string;
  story?: string;
}

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildDungeon(opts: DungeonOptions): LevelData {
  const theme = getTheme(opts.theme);
  const W = opts.width;
  const H = opts.height;
  const cols = opts.cols;
  const rows = opts.rows;
  const rng = lcg(opts.seed);

  const ambientColor = opts.ambientColor ?? theme.ambientColor;
  const themeTint = opts.themeTint ?? theme.themeTint;
  const enemies = opts.generatorEnemies ?? theme.enemies;
  const boss = opts.bossId ?? theme.boss;
  const chestItems = opts.chestItems ?? [];
  const hazard: HazardKind = opts.hazard ?? theme.primaryHazard;
  const shapes = opts.roomShapes ?? theme.roomShapes;
  const setPieces = opts.setPieces ?? theme.setPieces;
  const traps = opts.traps ?? theme.traps;
  const subtitle = opts.subtitle ?? theme.subtitle;
  const layout = opts.layout ?? theme.layout ?? 'grid';

  const tiles: number[][] = [];
  for (let y = 0; y < H; y++) tiles.push(new Array(W).fill(Tile.WALL));
  const decor: DecorDef[] = [];
  const spawns: SpawnDef[] = [];
  const pickups: PickupDef[] = [];

  const inB = (x: number, y: number) => x > 0 && y > 0 && x < W - 1 && y < H - 1;
  const setFloor = (x: number, y: number) => {
    if (inB(x, y)) tiles[y][x] = Tile.FLOOR;
  };

  // ---- 3-wide corridors (centred) so groups flow through cleanly ----
  const corridorH = (x0: number, x1: number, y: number) => {
    const [a, b] = x0 < x1 ? [x0, x1] : [x1, x0];
    for (let i = a; i <= b; i++) for (let dy = -1; dy <= 1; dy++) setFloor(i, y + dy);
  };
  const corridorV = (y0: number, y1: number, x: number) => {
    const [a, b] = y0 < y1 ? [y0, y1] : [y1, y0];
    for (let j = a; j <= b; j++) for (let dx = -1; dx <= 1; dx++) setFloor(x + dx, j);
  };

  // ---- room-shape carving ----
  const carveShape = (room: Room, shape: RoomShape) => {
    const { x, y, w, h, cx, cy } = room;
    if (shape === 'rect' || shape === 'hall') {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) setFloor(i, j);
    } else if (shape === 'circle') {
      const rx = w / 2;
      const ry = h / 2;
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) {
          const nx = (i + 0.5 - (x + rx)) / rx;
          const ny = (j + 0.5 - (y + ry)) / ry;
          if (nx * nx + ny * ny <= 1) setFloor(i, j);
        }
    } else if (shape === 'cross') {
      for (let j = cy - 2; j <= cy + 2; j++) for (let i = x; i < x + w; i++) setFloor(i, j);
      for (let i = cx - 2; i <= cx + 2; i++) for (let j = y; j < y + h; j++) setFloor(i, j);
    } else if (shape === 'cavern') {
      // union of a few overlapping blobs centred on the room -> organic but connected
      const blobs: [number, number, number][] = [[cx, cy, Math.max(3, Math.min(w, h) / 2.2)]];
      const n = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) {
        const bx = x + 2 + Math.floor(rng() * Math.max(1, w - 4));
        const by = y + 2 + Math.floor(rng() * Math.max(1, h - 4));
        blobs.push([bx, by, 2 + rng() * 2.5]);
      }
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++)
          for (const [bx, by, br] of blobs) {
            const dx = i + 0.5 - bx;
            const dy = j + 0.5 - by;
            if (dx * dx + dy * dy <= br * br) {
              setFloor(i, j);
              break;
            }
          }
    }
    // guarantee a connected centre so corridors always attach
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) setFloor(cx + dx, cy + dy);
  };

  // ---- macro-layout: place + carve the rooms in a theme-specific topology ----
  // (grid catacomb, cavern blobs, cathedral nave, gear-rings, spire, hub, ...).
  const { path, pillars } = placeLayout(layout, {
    W,
    H,
    cols,
    rows,
    rng,
    tiles,
    themeShapes: shapes,
    inB,
    setFloor,
    corridorH,
    corridorV,
    carveShape,
  });

  // GUARANTEED connectivity: thread corridors through the path in order, so the
  // boss room is always reachable whatever silhouette the layout drew. Bespoke
  // layout corridors only ever add extra (prettier) links on top of this spine.
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    if (rng() < 0.5) {
      corridorH(a.cx, b.cx, a.cy);
      corridorV(a.cy, b.cy, b.cx);
    } else {
      corridorV(a.cy, b.cy, a.cx);
      corridorH(a.cx, b.cx, b.cy);
    }
  }

  // ---- branch rooms: side chambers off the main path (exploration + loot) ----
  // Parents exclude the penultimate room so a branch can never tunnel around the
  // locked gate that guards the boss. Connectivity stays guaranteed: each branch
  // is wired straight back to its (already-connected) parent with an L corridor.
  const mkBranch = (x: number, y: number, w: number, h: number): Room => ({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
  const branchRooms: { room: Room; parent: Room }[] = [];
  const branchTarget = Math.min(7, Math.max(3, Math.round(path.length * 0.4)));
  const bdirs: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (let b = 0; b < branchTarget; b++) {
    const parent = path[1 + Math.floor(rng() * Math.max(1, path.length - 3))];
    const bw = 8 + Math.floor(rng() * 6);
    const bh = 6 + Math.floor(rng() * 4);
    const [dx, dy] = bdirs[Math.floor(rng() * bdirs.length)];
    const off = 9 + Math.floor(rng() * 8);
    const bcx = Math.max(4 + (bw >> 1), Math.min(W - 5 - (bw >> 1), parent.cx + dx * off));
    const bcy = Math.max(4 + (bh >> 1), Math.min(H - 5 - (bh >> 1), parent.cy + dy * off));
    const room = mkBranch(bcx - (bw >> 1), bcy - (bh >> 1), bw, bh);
    const bshape = shapes[Math.floor(rng() * shapes.length)] ?? 'rect';
    carveShape(room, bshape === 'hall' ? 'rect' : bshape);
    corridorH(parent.cx, room.cx, parent.cy);
    corridorV(parent.cy, room.cy, room.cx);
    branchRooms.push({ room, parent });
  }

  const at = (frac: number) => path[Math.max(1, Math.min(path.length - 2, Math.floor(path.length * frac)))];

  // ---- Widen combat rooms for generous archery kite pads (keep buffer from bossRoom) ----
  const rawBoss = path[path.length - 1];
  for (let i = 1; i < path.length - 1; i++) {
    const r = path[i];
    const targetW = Math.max(r.w, 11);
    const targetH = Math.max(r.h, 9);
    const nx = Math.max(2, Math.min(W - targetW - 2, r.cx - (targetW >> 1)));
    const ny = Math.max(2, Math.min(H - targetH - 2, r.cy - (targetH >> 1)));
    for (let y = ny; y < ny + targetH; y++) {
      for (let x = nx; x < nx + targetW; x++) {
        // Never merge a combat room directly into the boss chamber perimeter
        const nearBoss =
          x >= rawBoss.x - 2 && x <= rawBoss.x + rawBoss.w + 1 &&
          y >= rawBoss.y - 2 && y <= rawBoss.y + rawBoss.h + 1;
        if (!nearBoss) setFloor(x, y);
      }
    }
    r.x = nx;
    r.y = ny;
    r.w = targetW;
    r.h = targetH;
    r.cx = nx + (targetW >> 1);
    r.cy = ny + (targetH >> 1);
  }

  // decorative pillar rows the layout asked for (nave colonnades, spire shaft)
  for (const p of pillars) decor.push({ x: p.x, y: p.y, key: 'pillar' });

  // ---- hazards (theme-driven) ----
  const carvePool = (room: Room, tile: number) => {
    const rx = Math.max(2, (room.w >> 1) - 2);
    const ry = Math.max(1, (room.h >> 1) - 2);
    for (let j = -ry; j <= ry; j++)
      for (let i = -rx; i <= rx; i++) {
        if ((i * i) / (rx * rx) + (j * j) / (ry * ry) <= 1) {
          const x = room.cx + i;
          const y = room.cy + j;
          if (inB(x, y) && tiles[y][x] === Tile.FLOOR) tiles[y][x] = tile;
        }
      }
  };
  const freezeRoom = (room: Room) => {
    for (let j = room.y + 1; j < room.y + room.h - 1; j++)
      for (let i = room.x + 1; i < room.x + room.w - 1; i++)
        if (inB(i, j) && tiles[j][i] === Tile.FLOOR) tiles[j][i] = Tile.ICE;
  };
  const scatterSpikes = () => {
    const fracs = [0.3, 0.45, 0.6, 0.75];
    for (const fr of fracs) {
      const room = at(fr);
      const n = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) {
        const x = room.x + 2 + Math.floor(rng() * Math.max(1, room.w - 4));
        const y = room.y + 2 + Math.floor(rng() * Math.max(1, room.h - 4));
        if (inB(x, y) && tiles[y][x] === Tile.FLOOR) tiles[y][x] = Tile.SPIKES;
      }
    }
  };

  if (hazard === 'water' || hazard === 'both') carvePool(at(0.35), Tile.WATER);
  if (hazard === 'lava' || hazard === 'both') {
    carvePool(at(0.7), Tile.LAVA);
    carvePool(at(0.55), Tile.LAVA);
  }
  if (hazard === 'poison') {
    carvePool(at(0.4), Tile.POISON);
    carvePool(at(0.68), Tile.POISON);
  }
  if (hazard === 'ice') {
    freezeRoom(at(0.3));
    freezeRoom(at(0.6));
    freezeRoom(at(0.8));
  }
  if (hazard === 'spikes' || traps) scatterSpikes();

  // ---- set-pieces stamped into feature rooms ----
  const featureRooms = new Set<number>();
  const ctx: PrefabCtx = { tiles, W, H, rng, spawns, pickups, decor, enemies, chestItems };
  const candidates: number[] = [];
  for (let i = 1; i < path.length - 1; i++) candidates.push(i);
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  if (setPieces.length) {
    const extraFeatures = Math.min(3, Math.floor(path.length / 12));
    const featureCount = Math.min(candidates.length, setPieces.length + extraFeatures);
    for (let k = 0; k < featureCount; k++) {
      const idx = candidates[k];
      PREFABS[setPieces[k % setPieces.length]](path[idx], ctx);
      featureRooms.add(idx);
    }
  }

  // ---- boss room, exit portal, BFS-verified locked gate ----
  const bossRoom = path[path.length - 1];
  // Ensure a grand, widened archery-friendly boss arena (at least 14x12)
  const bW = Math.max(bossRoom.w, 14);
  const bH = Math.max(bossRoom.h, 12);
  bossRoom.x = Math.max(2, Math.min(W - bW - 2, bossRoom.cx - (bW >> 1)));
  bossRoom.y = Math.max(2, Math.min(H - bH - 2, bossRoom.cy - (bH >> 1)));
  bossRoom.w = bW;
  bossRoom.h = bH;
  bossRoom.cx = bossRoom.x + (bW >> 1);
  bossRoom.cy = bossRoom.y + (bH >> 1);

  for (let j = bossRoom.y; j < bossRoom.y + bossRoom.h; j++)
    for (let i = bossRoom.x; i < bossRoom.x + bossRoom.w; i++) setFloor(i, j);

  // Ceremonial boss chamber framing: perimeter pillars, flickering braziers, banners & biome crystals
  const bossBannerKey =
    opts.theme === 'frost' ? 'frost-banner' : opts.theme === 'molten' || opts.theme === 'arena' ? 'sun-banner' : 'banner';
  const bossAccentKey =
    opts.theme === 'frost' ? 'icicle' : opts.theme === 'toxic' ? 'toxic-mushroom' : opts.theme === 'clockwork' ? 'cog' : 'crystal';
  for (let x = bossRoom.x + 2; x < bossRoom.x + bossRoom.w - 2; x += 3) {
    decor.push({ x, y: bossRoom.y + 1, key: 'pillar' });
    decor.push({ x, y: bossRoom.y + bossRoom.h - 2, key: 'brazier' });
  }
  decor.push(
    { x: bossRoom.x + 1, y: bossRoom.y + 1, key: 'brazier' },
    { x: bossRoom.x + bossRoom.w - 2, y: bossRoom.y + 1, key: bossAccentKey },
    { x: bossRoom.x + 1, y: bossRoom.y + bossRoom.h - 2, key: bossAccentKey },
    { x: bossRoom.x + bossRoom.w - 2, y: bossRoom.y + bossRoom.h - 2, key: 'brazier' },
    { x: bossRoom.cx - 2, y: bossRoom.y + 1, key: bossBannerKey },
    { x: bossRoom.cx + 2, y: bossRoom.y + 1, key: bossBannerKey },
  );
  const exitX = bossRoom.x + bossRoom.w - 3;
  const exitY = bossRoom.y + 1;
  if (inB(exitX, exitY)) tiles[exitY][exitX] = Tile.EXIT;
  if (inB(exitX - 1, exitY)) tiles[exitY][exitX - 1] = Tile.EXIT;

  // ---- BFS-verified Boss Gate Isolation (guarantees solid lock tiles & 0 bypasses) ----
  const pen = path[path.length - 2];
  const isPassableTile = (tx: number, ty: number, allowLock: boolean): boolean => {
    if (!inB(tx, ty)) return false;
    const t = tiles[ty][tx];
    if (t === Tile.WALL || t === Tile.VOID) return false;
    if (!allowLock && t === Tile.LOCKED_DOOR) return false;
    return true;
  };
  const inBossBox = (tx: number, ty: number): boolean =>
    tx >= bossRoom.x && tx < bossRoom.x + bossRoom.w && ty >= bossRoom.y && ty < bossRoom.y + bossRoom.h;

  // 1. Flood from startRoom while treating the boss chamber box as a wall,
  //    collecting every reachable exterior tile that touches the boss chamber.
  const outsideVisited = new Set<number>();
  const q: number[] = [];
  const encode = (tx: number, ty: number) => ty * W + tx;
  const sx0 = path[0].cx;
  const sy0 = path[0].cy;
  if (!inBossBox(sx0, sy0)) {
    outsideVisited.add(encode(sx0, sy0));
    q.push(encode(sx0, sy0));
  }
  const boundaryTiles: { x: number; y: number }[] = [];
  const boundarySet = new Set<number>();
  let qi = 0;
  while (qi < q.length) {
    const cur = q[qi++];
    const cx0 = cur % W;
    const cy0 = (cur - cx0) / W;
    let touchesBoss = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
      const nx = cx0 + dx;
      const ny = cy0 + dy;
      if (!inB(nx, ny)) continue;
      if (inBossBox(nx, ny)) {
        if (isPassableTile(nx, ny, true)) touchesBoss = true;
        continue;
      }
      const nk = encode(nx, ny);
      if (!outsideVisited.has(nk) && isPassableTile(nx, ny, true)) {
        outsideVisited.add(nk);
        q.push(nk);
      }
    }
    if (touchesBoss && !boundarySet.has(cur)) {
      boundarySet.add(cur);
      boundaryTiles.push({ x: cx0, y: cy0 });
    }
  }

  // 2. Group boundary entrance tiles into connected doorway components
  const compVisited = new Set<number>();
  const doorways: { x: number; y: number }[][] = [];
  for (const bt of boundaryTiles) {
    const bk = encode(bt.x, bt.y);
    if (compVisited.has(bk)) continue;
    const comp: { x: number; y: number }[] = [];
    const cq = [bt];
    compVisited.add(bk);
    while (cq.length) {
      const p = cq.pop()!;
      comp.push(p);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
        const nk = encode(p.x + dx, p.y + dy);
        if (boundarySet.has(nk) && !compVisited.has(nk)) {
          compVisited.add(nk);
          cq.push({ x: p.x + dx, y: p.y + dy });
        }
      }
    }
    doorways.push(comp);
  }

  // 3. Sort doorways by closeness to penultimate room; lock primary, wall off all bypasses!
  doorways.sort((a, b) => {
    const da = Math.hypot(a[0].x - pen.cx, a[0].y - pen.cy);
    const db = Math.hypot(b[0].x - pen.cx, b[0].y - pen.cy);
    return da - db;
  });

  if (doorways.length > 0) {
    const primary = doorways[0];
    // Sort primary doorway tiles by distance to its centroid so we keep a crisp 2-4 tile gate
    const mx = primary.reduce((s, p) => s + p.x, 0) / primary.length;
    const my = primary.reduce((s, p) => s + p.y, 0) / primary.length;
    primary.sort((a, b) => Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my));
    primary.forEach((p, idx) => {
      tiles[p.y][p.x] = idx < 4 ? Tile.LOCKED_DOOR : Tile.WALL;
    });
    // Seal every secondary bypass doorway!
    for (let di = 1; di < doorways.length; di++) {
      for (const p of doorways[di]) {
        tiles[p.y][p.x] = Tile.WALL;
      }
    }
  } else {
    // Fallback: carve a guaranteed 3-wide link from pen to bossRoom and place LOCKED_DOOR across it
    corridorH(pen.cx, bossRoom.cx, pen.cy);
    corridorV(pen.cy, bossRoom.cy, bossRoom.cx);
    const gy = bossRoom.y > pen.cy ? bossRoom.y - 1 : bossRoom.y + bossRoom.h;
    for (let dx = -1; dx <= 1; dx++) {
      if (inB(bossRoom.cx + dx, gy)) tiles[gy][bossRoom.cx + dx] = Tile.LOCKED_DOOR;
    }
  }

  // entry door (2-wide) at the start room
  const door0Y = path[0].cy;
  const door0X = path[0].x + path[0].w - 1;
  if (inB(door0X, door0Y) && tiles[door0Y][door0X] === Tile.FLOOR) tiles[door0Y][door0X] = Tile.DOOR;
  if (inB(door0X, door0Y + 1) && tiles[door0Y + 1][door0X] === Tile.FLOOR) tiles[door0Y + 1][door0X] = Tile.DOOR;

  // ---- core spawns ----
  const startRoom = path[0];
  // dress the entry hall: clear pad, welcoming light, a key-side shrine
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) setFloor(startRoom.cx + dx, startRoom.cy + dy);
  decor.push(
    { x: startRoom.cx - 3, y: startRoom.cy, key: 'brazier' },
    { x: startRoom.cx + 3, y: startRoom.cy, key: 'brazier' },
    { x: startRoom.cx, y: startRoom.y + 1, key: 'banner' },
  );
  spawns.push({ kind: 'playerStart', x: startRoom.cx, y: startRoom.cy });
  spawns.push({ kind: 'npc', x: startRoom.cx - 2, y: startRoom.cy - 1 });

  // ---- spawning altars ------------------------------------------------------
  // Placement is deliberate, not incidental. The old pass walked the first N
  // chambers in order and offset each altar by `placed % room.w`, which stacked
  // every altar in the opening third of the dungeon and dropped them on whatever
  // tile the arithmetic happened to land on — doorways, hazard pools, corners
  // clipped out of a circular room. The rules now are:
  //   * never the entry hall or the boss chamber (nothing to guard there);
  //   * spread evenly along the whole route, so the back half isn't empty;
  //   * anchored on the FAR side of each chamber from the corridor the party
  //     walks in through, so an altar reads as guarding the room rather than
  //     ambushing the doorway;
  //   * always on plain floor — never in lava, poison, ice or a corridor;
  //   * clear of the room centre, which shrines/chests/keys own;
  //   * paired only in chambers big enough to fight across, flanking the approach.
  const ALTAR_CENTRE_KEEP_OUT = 2;
  const isPlainFloor = (x: number, y: number) => tiles[y]?.[x] === Tile.FLOOR;

  /** Nearest plain-floor tile to (x,y) inside `room`, keeping off the centre pad.
   *  Falls back to allowing the centre pad rather than dropping the altar. */
  const altarSpot = (room: Room, x: number, y: number): { x: number; y: number } | null => {
    for (const respectCentre of [true, false]) {
      for (let r = 0; r <= 6; r++) {
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            if (r > 0 && Math.abs(dx) !== r && Math.abs(dy) !== r) continue; // ring perimeter only
            const nx = x + dx;
            const ny = y + dy;
            if (nx <= room.x || ny <= room.y || nx >= room.x + room.w - 1 || ny >= room.y + room.h - 1) continue;
            if (
              respectCentre &&
              Math.abs(nx - room.cx) <= ALTAR_CENTRE_KEEP_OUT &&
              Math.abs(ny - room.cy) <= ALTAR_CENTRE_KEEP_OUT
            ) continue;
            if (isPlainFloor(nx, ny)) return { x: nx, y: ny };
          }
      }
    }
    return null;
  };

  // Eligible chambers: the whole route minus the entry hall, the boss chamber,
  // and any room a set-piece already dressed (those bring their own guardian).
  const altarRooms: number[] = [];
  for (let i = 1; i < path.length - 1; i++) if (!featureRooms.has(i)) altarRooms.push(i);

  let placed = 0;
  if (altarRooms.length > 0 && opts.maxGenerators > 0) {
    const want = Math.min(opts.maxGenerators, altarRooms.length * 2);
    // Even stride over the eligible list: an altar in the first chamber, one in
    // the last, and the rest spaced between. Duplicated indices are where a
    // chamber earns a second altar.
    const perRoom = new Map<number, number>();
    for (let k = 0; k < want; k++) {
      const idx = altarRooms[Math.min(altarRooms.length - 1, Math.floor((k * altarRooms.length) / want))];
      perRoom.set(idx, (perRoom.get(idx) ?? 0) + 1);
    }
    for (const idx of [...perRoom.keys()].sort((a, b) => a - b)) {
      if (placed >= opts.maxGenerators) break;
      const room = path[idx];
      const prev = path[idx - 1];
      // The party arrives from `prev`, so pushing along that heading puts the
      // altar deep in the chamber, past whatever it is spawning.
      let ax = room.cx - prev.cx;
      let ay = room.cy - prev.cy;
      const len = Math.hypot(ax, ay) || 1;
      ax /= len;
      ay /= len;
      const depthX = Math.max(1, (room.w >> 1) - 2);
      const depthY = Math.max(1, (room.h >> 1) - 2);
      const anchorX = room.cx + Math.round(ax * depthX);
      const anchorY = room.cy + Math.round(ay * depthY);
      // flank perpendicular to the approach when a chamber earns two altars
      const flankX = -ay;
      const flankY = ax;
      const roomy = room.w >= 11 && room.h >= 8;
      const count = Math.min(perRoom.get(idx) ?? 1, roomy ? 2 : 1);
      const spread = count > 1 ? Math.max(2, Math.floor(Math.min(room.w, room.h) / 3)) : 0;
      for (let k = 0; k < count && placed < opts.maxGenerators; k++) {
        const off = count > 1 ? (k === 0 ? -spread : spread) : 0;
        const spot = altarSpot(room, Math.round(anchorX + flankX * off), Math.round(anchorY + flankY * off));
        if (!spot) continue;
        spawns.push({
          kind: 'generator',
          x: spot.x,
          y: spot.y,
          enemyId: enemies[placed % enemies.length],
          // Deeper altars pump harder and take more to break — and because the
          // altars now march down the route in order, `placed` tracks depth.
          interval: Math.max(2600, 4200 - placed * 120),
          maxAlive: 4,
          hp: 28 + placed * 5,
        });
        placed++;
      }
    }
  }

  chestItems.forEach((itemId, i) => {
    const room = at(0.15 + (i / Math.max(1, chestItems.length)) * 0.7);
    spawns.push({ kind: 'chest', x: room.cx, y: room.cy, itemId });
  });

  // A guaranteed quest chest holding a story item, dropped in a pseudo-random
  // room in the dungeon's middle third (seed-stable, and never the start/boss).
  if (opts.heirloom) {
    const hRoom = at(0.3 + rng() * 0.4);
    spawns.push({ kind: 'chest', x: hRoom.cx, y: hRoom.cy, questItemId: opts.heirloom });
  }

  spawns.push({ kind: 'shrine', x: at(0.22).cx, y: at(0.22).cy });
  spawns.push({ kind: 'shrine', x: at(0.5).cx, y: at(0.5).cy });
  spawns.push({ kind: 'shrine', x: at(0.78).cx, y: at(0.78).cy });
  spawns.push({ kind: 'key', x: path[Math.max(1, path.length - 3)].cx, y: path[Math.max(1, path.length - 3)].cy });
  spawns.push({ kind: 'boss', x: bossRoom.cx, y: bossRoom.cy, enemyId: boss });

  // keep the player's start tile and boss centre clear of hazards
  setFloor(path[0].cx, path[0].cy);
  setFloor(bossRoom.cx, bossRoom.cy);

  // ---- pickups scattered through every room ----
  for (let i = 0; i < path.length; i++) {
    if (i > 0 && i < path.length - 1 && rng() > 0.72) continue;
    const room = path[i];
    const n = 1 + Math.floor(rng() * 3);
    for (let k = 0; k < n; k++) {
      const px = room.x + 1 + Math.floor(rng() * Math.max(1, room.w - 2));
      const py = room.y + 1 + Math.floor(rng() * Math.max(1, room.h - 2));
      if (!inB(px, py) || tiles[py][px] !== Tile.FLOOR) continue;
      const roll = rng();
      if (roll < 0.6) pickups.push({ kind: 'coin', x: px, y: py, coin: 5 + Math.floor(rng() * 10) });
      else if (roll < 0.8) pickups.push({ kind: 'food', x: px, y: py });
      else if (roll < 0.92) pickups.push({ kind: 'potion', x: px, y: py, itemId: 'health_potion' });
      else pickups.push({ kind: 'potion', x: px, y: py, itemId: 'mana_potion' });
    }
  }
  if (opts.startWeapon) pickups.push({ kind: 'item', itemId: opts.startWeapon, x: path[0].cx + 1, y: path[0].cy });

  // ---- Rich in-room dungeon atmosphere (braziers, pillars, banners, crystals, alcoves) ----
  const roomBannerKey =
    opts.theme === 'frost' ? 'frost-banner' : opts.theme === 'molten' || opts.theme === 'arena' ? 'sun-banner' : 'banner';
  const roomAccentKey =
    opts.theme === 'frost'
      ? 'icicle'
      : opts.theme === 'toxic'
        ? 'toxic-mushroom'
        : opts.theme === 'clockwork'
          ? 'cog'
          : opts.theme === 'crypt' || opts.theme === 'shadow'
            ? 'crystal'
            : 'pottery';
  const decorOccupied = new Set<string>(decor.map((d) => `${d.x},${d.y}`));
  const tryDecor = (x: number, y: number, key: string) => {
    if (!inB(x, y) || tiles[y][x] !== Tile.FLOOR) return;
    const dk = `${x},${y}`;
    if (decorOccupied.has(dk)) return;
    // Never block a doorway or corridor mouth: require at least 2 adjacent floor tiles
    let adjFloor = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
      if (inB(x + dx, y + dy) && tiles[y + dy][x + dx] === Tile.FLOOR) adjFloor++;
    }
    if (adjFloor < 2) return;
    decorOccupied.add(dk);
    decor.push({ x, y, key });
  };

  for (let i = 1; i < path.length - 1; i++) {
    const room = path[i];
    // Glowing corner braziers so every chamber is warmly lit in 3D
    tryDecor(room.x + 1, room.y + 1, 'brazier');
    tryDecor(room.x + room.w - 2, room.y + 1, 'brazier');
    if (room.w >= 11 && room.h >= 9) {
      // North-wall banner & side accent crystal/pottery (never encroaching on center kite pad!)
      tryDecor(room.cx, room.y + 1, roomBannerKey);
      tryDecor(room.x + 1, room.y + room.h - 2, roomAccentKey);
      tryDecor(room.x + room.w - 2, room.y + room.h - 2, rng() < 0.5 ? 'barrel' : 'rubble');
      if (i % 2 === 0) {
        tryDecor(room.x + 3, room.y + 1, 'pillar');
        tryDecor(room.x + room.w - 4, room.y + 1, 'pillar');
      }
    }
    if (theme.decorKeys.length) {
      const k = theme.decorKeys[Math.floor(rng() * theme.decorKeys.length)];
      tryDecor(room.x + 2, room.y + room.h - 2, k);
    }
  }

  // ---- populate branch rooms: loot, the odd guardian, a little decor ----
  branchRooms.forEach(({ room, parent }, bi) => {
    if (rng() < 0.45) {
      // Same rule as the main route: the altar sits at the back of the side
      // chamber, away from the corridor in — and off the centre tile, which the
      // branch chest below claims.
      let bx = room.cx - parent.cx;
      let by = room.cy - parent.cy;
      const blen = Math.hypot(bx, by) || 1;
      bx /= blen;
      by /= blen;
      const spot = altarSpot(
        room,
        room.cx + Math.round(bx * Math.max(1, (room.w >> 1) - 2)),
        room.cy + Math.round(by * Math.max(1, (room.h >> 1) - 2))
      );
      if (spot)
        spawns.push({ kind: 'generator', x: spot.x, y: spot.y, enemyId: enemies[(placed + bi) % enemies.length], interval: 4400, maxAlive: 3, hp: 26 });
    }
    if (chestItems.length && rng() < 0.5)
      spawns.push({ kind: 'chest', x: room.cx, y: room.cy, itemId: chestItems[bi % chestItems.length] });
    const bn = 2 + Math.floor(rng() * 3);
    for (let k = 0; k < bn; k++) {
      const px = room.x + 1 + Math.floor(rng() * Math.max(1, room.w - 2));
      const py = room.y + 1 + Math.floor(rng() * Math.max(1, room.h - 2));
      if (!inB(px, py) || tiles[py][px] !== Tile.FLOOR) continue;
      const roll = rng();
      if (roll < 0.6) pickups.push({ kind: 'coin', x: px, y: py, coin: 6 + Math.floor(rng() * 12) });
      else if (roll < 0.82) pickups.push({ kind: 'food', x: px, y: py });
      else pickups.push({ kind: 'potion', x: px, y: py, itemId: roll < 0.91 ? 'health_potion' : 'mana_potion' });
    }
    if (theme.decorKeys.length && rng() < 0.12)
      decor.push({ x: room.cx, y: Math.min(room.y + room.h - 2, room.cy + 1), key: theme.decorKeys[Math.floor(rng() * theme.decorKeys.length)] });
  });

  // ---- cap total generators so dense layouts stay fun and performant ----
  const GEN_CAP = Math.min(15, opts.maxGenerators + 4);
  let genCount = 0;
  for (let i = 0; i < spawns.length; i++) {
    if (spawns[i].kind === 'generator' && ++genCount > GEN_CAP) {
      pickups.push({ kind: 'coin', x: spawns[i].x, y: spawns[i].y, coin: 14 + Math.floor(rng() * 16) });
      spawns.splice(i, 1);
      i--;
    }
  }

  // ---- snap every spawn / pickup onto reachable floor ----
  // (circle / cross / cavern rooms can leave their bounding-box corners as wall,
  //  so a raw room-relative offset may land inside solid rock.)
  const walkable = (x: number, y: number) => {
    const t = tiles[y]?.[x];
    return t !== undefined && t !== Tile.WALL && t !== Tile.VOID && t !== Tile.LOCKED_DOOR;
  };
  const snap = (x: number, y: number): { x: number; y: number } => {
    if (walkable(x, y)) return { x, y };
    for (let r = 1; r <= 8; r++) {
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          if (walkable(x + dx, y + dy)) return { x: x + dx, y: y + dy };
        }
    }
    return { x, y };
  };
  for (const s of spawns) {
    const p = snap(s.x, s.y);
    s.x = p.x;
    s.y = p.y;
  }
  for (const p of pickups) {
    const q = snap(p.x, p.y);
    p.x = q.x;
    p.y = q.y;
  }

  // ---- de-overlap placed spawns: never let two share a tile ----
  // Room centres get reused by unrelated placement passes (a branch room can
  // overlap a path room, shrines/keys land on centres too), so spawns could
  // stack. A generator dropped onto a chest is the worst case: it's a SOLID
  // physics blocker that renders over the chest and spews enemies onto the tile,
  // hiding the loot completely — which is exactly what was sinking the guaranteed
  // quest chest (and could bury the boss-door key under a shrine). Reserve tiles
  // in priority order and shove any lower-priority collider to the nearest free
  // floor tile. No rng is consumed and only actual collisions move, so every
  // existing seed's layout is otherwise untouched.
  const spawnRank = (s: SpawnDef): number => {
    if (s.kind === 'chest' && s.questItemId) return 0; // guaranteed quest chest wins outright
    switch (s.kind) {
      case 'playerStart': return 1;
      case 'boss': return 2;
      case 'key': return 3; // needed to reach the boss — must stay findable
      case 'chest': return 4;
      case 'npc': return 5;
      case 'shrine': return 6;
      default: return 7; // generators (and anything else) always yield
    }
  };
  const isFloor = (x: number, y: number) => tiles[y]?.[x] === Tile.FLOOR;
  const taken = new Set<string>();
  const ordered = [...spawns].sort((a, b) => spawnRank(a) - spawnRank(b));
  for (const s of ordered) {
    // The quest chest also insists on a clean FLOOR tile (never lava/spikes) so
    // the story item is always plainly visible and safe to walk up to.
    const needsFloor = s.kind === 'chest' && !!s.questItemId;
    let ok = !taken.has(`${s.x},${s.y}`) && (!needsFloor || isFloor(s.x, s.y));
    if (!ok) {
      search: for (let r = 1; r <= 12; r++) {
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue; // ring perimeter only
            const nx = s.x + dx;
            const ny = s.y + dy;
            if (!taken.has(`${nx},${ny}`) && isFloor(nx, ny)) {
              s.x = nx;
              s.y = ny;
              ok = true;
              break search;
            }
          }
      }
    }
    taken.add(`${s.x},${s.y}`);
  }

  // ---- keep solid props out of the party's way ------------------------------
  // Decor is stamped by five independent passes — layout colonnades, the boss
  // chamber's pillar row, the entry-hall dressing, set-piece prefabs and the
  // ambient scatter — and not one of them can see where the routes run. Every
  // free-standing prop gets a physics body in the scene (see decorCollision), so
  // that blindness put pillars on the exit portal itself, and stamped a decor
  // row straight across a corridor mouth: a 3-wide passage pinched down to a
  // single tile, which is a ~17.6px slot for a ~14.3px hero body. It reads as a
  // wall of columns, and in the Molten Deep it had a quarter of the map behind
  // it. Two rules, applied once every other pass has had its say.
  const decorSolid = (d: DecorDef) => decorBlocks(d.key);

  // Rule 1: never on a tile the party has to stand on or walk through.
  const reserved = new Set<string>();
  for (const s of spawns) reserved.add(`${s.x},${s.y}`);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const tt = tiles[y][x];
      if (tt === Tile.EXIT || tt === Tile.DOOR || tt === Tile.LOCKED_DOOR) reserved.add(`${x},${y}`);
    }
  const propTiles = new Set<string>();
  const keptDecor = decor.filter((d) => {
    if (!decorSolid(d)) return true;
    if (reserved.has(`${d.x},${d.y}`)) return false;
    propTiles.add(`${d.x},${d.y}`);
    return true;
  });

  // Rule 2: a prop may never be the thing that GATES a route.
  //
  // A one-tile slot is only a problem when it is the sole way through. A pillar
  // standing a tile off a wall also leaves a one-tile lane beside it, but you
  // simply walk around it through the open room — deleting those would strip the
  // colonnades that give the crypt and the cathedral their character (an earlier
  // width-only rule cost the Sunken Crypt 143 of its 164 pillars). So each
  // candidate slot is tested for what it actually is: block it off, and ask
  // whether the two sides are still connected by any other path. If they are,
  // the prop is decoration and stays. If they aren't, it is a gate and goes.
  const isRock = (x: number, y: number): boolean => {
    const tt = tiles[y]?.[x];
    return tt === undefined || tt === Tile.WALL || tt === Tile.VOID;
  };
  const stops = (x: number, y: number) => isRock(x, y) || propTiles.has(`${x},${y}`);
  /** Can `from` still reach `to` without stepping on `closed`? */
  const connectedWithout = (from: [number, number], to: [number, number], closed: string) => {
    if (stops(from[0], from[1]) || stops(to[0], to[1])) return true; // not a passage anyway
    const goal = `${to[0]},${to[1]}`;
    const seen = new Set<string>([`${from[0]},${from[1]}`]);
    const queue: [number, number][] = [from];
    while (queue.length) {
      const [cx2, cy2] = queue.pop()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
        const nx = cx2 + dx;
        const ny = cy2 + dy;
        const k = `${nx},${ny}`;
        if (k === closed || seen.has(k) || stops(nx, ny)) continue;
        if (k === goal) return true;
        seen.add(k);
        queue.push([nx, ny]);
      }
    }
    return false;
  };
  const AXES: [number, number][] = [[1, 0], [0, 1]];
  // Opening one gate can expose the next prop along a stamped row, so iterate to
  // a fixed point (bounded — every pass only deletes, so it converges fast).
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        if (stops(x, y)) continue;
        for (const [ax, ay] of AXES) {
          // Blockers sit on this axis, so the passage runs across the other one.
          if (!stops(x - ax, y - ay) || !stops(x + ax, y + ay)) continue;
          if (!propTiles.has(`${x - ax},${y - ay}`) && !propTiles.has(`${x + ax},${y + ay}`)) continue;
          const a: [number, number] = [x - ay, y - ax];
          const b: [number, number] = [x + ay, y + ax];
          if (connectedWithout(a, b, `${x},${y}`)) continue; // a detour exists — decoration
          for (const [nx, ny] of [[x - ax, y - ay], [x + ax, y + ay]] as [number, number][]) {
            if (propTiles.delete(`${nx},${ny}`)) changed = true;
          }
        }
      }
    if (!changed) break;
  }
  const finalDecor = keptDecor.filter((d) => !decorSolid(d) || propTiles.has(`${d.x},${d.y}`));

  return {
    id: opts.id,
    name: opts.name,
    width: W,
    height: H,
    tiles,
    spawns,
    pickups,
    ambientColor,
    theme: theme.id,
    themeTint,
    decor: finalDecor,
    subtitle,
    chapter: opts.chapter,
    story: opts.story,
  };
}

