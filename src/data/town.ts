import { Tile } from '../core/constants';
import type { LevelData, SpawnDef, PickupDef, DecorDef } from '../core/types';

const REALMS: { id: string; name: string }[] = [
  { id: 'sunken_crypt', name: 'Sunken Crypt' },
  { id: 'molten_deep', name: 'Molten Deep' },
  { id: 'frozen_cathedral', name: 'Frozen Cathedral' },
  { id: 'toxic_undercroft', name: 'Toxic Undercroft' },
  { id: 'clockwork_vault', name: 'Clockwork Vault' },
  { id: 'blood_arena', name: 'Blood Arena' },
  { id: 'drowned_bog', name: 'Drowned Bog' },
  { id: 'storm_spire', name: 'Storm Spire' },
  { id: 'shadow_warren', name: 'Shadow Warren' },
  { id: 'undermaw_sanctum', name: 'Sanctum of the Undermaw' },
];

// Hearthwatch — a tight, lively Echoes-of-Wisdom style village square.
// Spawn sits directly in the bustling Central Fountain Plaza surrounded by
// market stalls, streetlamps, flowerbeds, townsfolk, and all five shops within
// an easy stroll. High Court (Realms I–V) rises just north of the Guild; the
// sparkling Hearthrun brook and cozy cottages lead south to Deep Court (VI–X).
export function buildTown(): LevelData {
  const W = 72;
  const H = 68;
  const tiles: number[][] = [];
  for (let y = 0; y < H; y++) tiles.push(new Array(W).fill(Tile.WALL));
  const decor: DecorDef[] = [];
  const spawns: SpawnDef[] = [];
  const pickups: PickupDef[] = [];

  const inB = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const setT = (x: number, y: number, t: number) => {
    if (inB(x, y)) tiles[y][x] = t;
  };
  const rect = (x0: number, y0: number, x1: number, y1: number, t: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) setT(x, y, t);
  };
  const roadSet = new Set<string>();
  const noFoliage = new Set<string>();
  const mark = (set: Set<string>, x: number, y: number) => set.add(`${x},${y}`);

  const deco = (x: number, y: number, key: string) => {
    if (!inB(x, y) || tiles[y][x] === Tile.WALL) return;
    decor.push({ x, y, key });
    mark(noFoliage, x, y);
  };

  const pave = (x: number, y: number, key: 'road' | 'market-mat' = 'road') => {
    if (!inB(x, y) || tiles[y][x] === Tile.WALL || tiles[y][x] === Tile.WATER) return;
    const k = `${x},${y}`;
    if (roadSet.has(k)) return;
    roadSet.add(k);
    mark(noFoliage, x, y);
    decor.push({ x, y, key });
  };

  const roadH = (y: number, x0: number, x1: number, width = 3) => {
    const half = Math.floor((width - 1) / 2);
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
      for (let dy = -half; dy <= half; dy++) pave(x, y + dy);
    }
  };

  const roadV = (x: number, y0: number, y1: number, width = 3) => {
    const half = Math.floor((width - 1) / 2);
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) {
      for (let dx = -half; dx <= half; dx++) pave(x + dx, y);
    }
  };

  // ---- Ground: perimeter stone wall, sparkling moat, lush green village lawns ----
  rect(2, 2, W - 3, H - 3, Tile.WATER);
  rect(4, 4, W - 5, H - 5, Tile.GRASS);

  const cx = Math.floor(W / 2); // 36
  const PLAZA_CY = 32;
  const BROOK_Y0 = 44;
  const BROOK_Y1 = 46;
  rect(4, BROOK_Y0, W - 5, BROOK_Y1, Tile.WATER);

  // ---- Four Overworld Gatehouses & Moat Bridges ----
  const plank = (x: number, y: number) => {
    decor.push({ x, y, key: 'bridge-plank' });
    mark(noFoliage, x, y);
    mark(roadSet, x, y);
  };
  for (const bx of [cx - 1, cx, cx + 1]) {
    rect(bx, 0, bx, 3, Tile.GRASS);
    rect(bx, H - 4, bx, H - 1, Tile.GRASS);
    plank(bx, 2); plank(bx, 3);
    plank(bx, H - 4); plank(bx, H - 3);
  }
  const GATE_Y = PLAZA_CY + 2; // 34
  for (const by of [GATE_Y - 1, GATE_Y, GATE_Y + 1]) {
    rect(0, by, 3, by, Tile.GRASS);
    rect(W - 4, by, W - 1, by, Tile.GRASS);
    plank(2, by); plank(3, by);
    plank(W - 4, by); plank(W - 3, by);
  }
  deco(cx, 1, 'town-gate');
  deco(cx, H - 2, 'town-gate');
  deco(1, GATE_Y, 'town-gate');
  deco(W - 2, GATE_Y, 'town-gate');
  spawns.push({ kind: 'door', x: cx, y: 1, interiorId: 'overworld', dir: 'north', label: 'North Road' });
  spawns.push({ kind: 'door', x: cx, y: H - 2, interiorId: 'overworld', dir: 'south', label: 'South Road' });
  spawns.push({ kind: 'door', x: 1, y: GATE_Y, interiorId: 'overworld', dir: 'west', label: 'West Road' });
  spawns.push({ kind: 'door', x: W - 2, y: GATE_Y, interiorId: 'overworld', dir: 'east', label: 'East Road' });

  // ---- Three Lantern-Lit Wooden Bridges over the Hearthrun Brook ----
  const brookBridge = (x0: number) => {
    for (let x = x0; x <= x0 + 2; x++) {
      for (let y = BROOK_Y0; y <= BROOK_Y1; y++) {
        setT(x, y, Tile.GRASS);
        plank(x, y);
      }
    }
    deco(x0 - 1, BROOK_Y0 - 1, 'lamp-post');
    deco(x0 + 3, BROOK_Y0 - 1, 'lamp-post');
    deco(x0 - 1, BROOK_Y1 + 1, 'lamp-post');
    deco(x0 + 3, BROOK_Y1 + 1, 'lamp-post');
  };
  brookBridge(cx - 1); // central plaza bridge
  brookBridge(18);     // west cottage bridge
  brookBridge(51);     // east cottage bridge

  // Brook details: lilypads, toy ducks, reeds
  for (const [lx, ly, k] of [
    [10, 45, 'lilypad'], [14, 44, 'reeds'], [26, 45, 'lilypad'], [29, 45, 'duck'],
    [32, 44, 'lilypad'], [42, 45, 'duck'], [45, 44, 'lilypad'], [48, 45, 'reeds'],
    [58, 45, 'lilypad'], [62, 44, 'reeds'],
  ] as [number, number, string][]) {
    decor.push({ x: lx, y: ly, key: k });
  }

  // ---- House builder: cozy pitched-roof cottages & trade halls ----
  type HouseOpts = { signGlyph?: string; chimneyAt?: 'left' | 'right' };
  const house = (x0: number, y0: number, x1: number, y1: number, roof: string, opts?: HouseOpts) => {
    const o = opts ?? {};
    rect(x0, y0, x1, y1, Tile.WALL);
    const doorX = Math.floor((x0 + x1) / 2);
    const w = x1 - x0 + 1;
    const roofRows = Math.min(3, Math.max(2, Math.floor((y1 - y0 + 1) * 0.45)));
    for (let x = x0; x <= x1; x++) {
      for (let ry = 0; ry < roofRows; ry++) {
        decor.push({ x, y: y0 + ry, key: `house-roof-${roof}` });
      }
      for (let y = y0 + roofRows; y <= y1; y++) {
        const edge = x === x0 || x === x1;
        let key = 'house-wall';
        if (y === y1) key = 'house-base';
        else if (y === y0 + roofRows) key = 'house-beam';
        else if (edge) key = 'house-post';
        else if (Math.abs(x - doorX) > 1 && (x - x0) % 2 === 1) key = 'house-window';
        decor.push({ x, y, key });
      }
    }
    decor.push({ x: doorX, y: y1, key: 'house-door' });
    const chimX = o.chimneyAt === 'right' ? x1 - (w >= 7 ? 2 : 1) : x0 + (w >= 7 ? 2 : 1);
    decor.push({ x: chimX, y: y0, key: 'chimney' });
    if (o.signGlyph) {
      decor.push({ x: Math.min(x1 - 1, doorX + 2), y: y0 + roofRows, key: `shop-sign-${o.signGlyph}` });
    }
    for (let y = y0 - 1; y <= y1 + 1; y++) {
      for (let x = x0 - 1; x <= x1 + 1; x++) mark(noFoliage, x, y);
    }
  };

  // =================== VILLAGE SQUARE & FIVE TRADE SHOPS ===================
  // All five shops frame the Central Fountain Plaza within a 10-tile stroll!

  // 1. Fighters Guild (North of plaza, crimson roof)
  house(31, 18, 41, 24, 'red', { signGlyph: 'sword', chimneyAt: 'right' });
  spawns.push({ kind: 'door', x: 36, y: 24, interiorId: 'interior_guild', label: 'Fighters Guild' });
  deco(32, 25, 'banner');
  deco(40, 25, 'banner');
  deco(30, 24, 'weapon-rack');
  deco(42, 24, 'training-dummy');

  // 2. Brunda's Forge (Northwest of plaza, slate roof)
  house(18, 19, 27, 25, 'slate', { signGlyph: 'anvil', chimneyAt: 'left' });
  spawns.push({ kind: 'door', x: 22, y: 25, interiorId: 'interior_forge', label: "Brunda's Forge" });
  deco(19, 26, 'anvil');
  deco(25, 26, 'brazier');
  deco(17, 25, 'wood-pile');
  deco(26, 27, 'barrel');

  // 3. The Green Vial Apothecary (West of plaza, emerald roof)
  house(17, 29, 25, 35, 'green', { signGlyph: 'vial', chimneyAt: 'left' });
  spawns.push({ kind: 'door', x: 21, y: 35, interiorId: 'interior_apothecary', label: 'The Green Vial' });
  deco(18, 36, 'flower-bed');
  deco(24, 36, 'flower-bed');
  deco(16, 33, 'town-bush');
  deco(26, 32, 'flower-bed');

  // 4. The Gilded Tankard Tavern (Northeast of plaza, warm teak roof)
  house(45, 19, 54, 25, 'teak', { signGlyph: 'tankard', chimneyAt: 'right' });
  spawns.push({ kind: 'door', x: 49, y: 25, interiorId: 'interior_tankard', label: 'The Gilded Tankard' });
  deco(46, 26, 'barrel');
  deco(47, 26, 'barrel');
  deco(52, 26, 'crate');
  deco(53, 26, 'brazier');
  deco(55, 24, 'hay-bale');

  // 5. Heroes' Lodge (East of plaza, royal blue roof)
  house(47, 29, 55, 35, 'blue', { signGlyph: 'coin', chimneyAt: 'right' });
  spawns.push({ kind: 'door', x: 51, y: 35, interiorId: 'interior_lodge', label: "Heroes' Lodge" });
  deco(48, 36, 'flower-bed');
  deco(54, 36, 'flower-bed');
  deco(46, 32, 'town-bush');
  deco(56, 33, 'tavern-stool');

  // =================== OUTER VILLAGE LANDMARKS (ZERO BARE CORNERS!) ===================
  // Northwest Windmill & Farmstead
  house(7, 8, 12, 13, 'teak', { signGlyph: 'windmill' });
  deco(14, 10, 'cart'); deco(14, 12, 'hay-bale'); deco(8, 15, 'crop-row'); deco(11, 15, 'crop-row');
  deco(15, 8, 'lamp-post');

  // Northeast Lumbermill & Watchtower
  house(58, 8, 64, 13, 'red', { signGlyph: 'lumbermill' });
  deco(56, 10, 'wood-pile'); deco(56, 12, 'wood-pile'); deco(60, 15, 'barrel'); deco(63, 15, 'crate');
  house(60, 15, 64, 19, 'blue', { signGlyph: 'watchtower' });

  // Southwest Hearthrun Watermill & Well Park
  house(7, 37, 13, 42, 'blue', { signGlyph: 'watermill' });
  deco(15, 39, 'well'); deco(15, 41, 'barrel'); deco(10, 43, 'boulder'); deco(12, 43, 'reeds');

  // Southeast Archery Range & Merchant Camp
  house(58, 37, 64, 42, 'red', { signGlyph: 'archery' });
  deco(56, 39, 'tent'); deco(56, 41, 'weapon-rack'); deco(60, 43, 'banner'); deco(62, 43, 'lamp-post');

  // Extra Plaza & Shopfront Landmarks (Town Well, Lanterns, Banners, Boulders)
  deco(27, 35, 'well');
  deco(45, 35, 'tent');
  deco(30, 22, 'weapon-rack');
  deco(42, 22, 'weapon-rack');
  deco(20, 43, 'boulder');
  deco(50, 43, 'boulder');
  deco(34, 43, 'reeds');
  deco(38, 43, 'reeds');

  // =================== COZY SIDE & COMMONS COTTAGES ===================
  house(7, 22, 13, 27, 'blue', { chimneyAt: 'left' });
  deco(8, 28, 'crop-row'); deco(11, 28, 'flower-bed');

  house(59, 22, 65, 27, 'green', { chimneyAt: 'right' });
  deco(60, 28, 'flower-bed'); deco(63, 28, 'crop-row');

  // South Commons cottages across the brook
  house(8, 49, 15, 54, 'thatch', { chimneyAt: 'left' });
  deco(9, 55, 'crop-row'); deco(12, 55, 'crop-row'); deco(16, 53, 'hay-bale');

  house(22, 49, 28, 54, 'red', { chimneyAt: 'right' });
  deco(23, 55, 'flower-bed'); deco(27, 55, 'barrel');

  house(44, 49, 50, 54, 'blue', { chimneyAt: 'left' });
  deco(45, 55, 'flower-bed'); deco(49, 55, 'crate');

  house(56, 49, 63, 54, 'teak', { chimneyAt: 'right' });
  deco(57, 55, 'wood-pile'); deco(61, 55, 'hay-bale');

  // =================== COBBLESTONE ROADS & CENTRAL PLAZA ===================
  // Central cobblestone square (x=28..44, y=26..39)
  for (let y = 26; y <= 39; y++) {
    for (let x = 28; x <= 44; x++) {
      pave(x, y);
    }
  }
  // Main arteries to all 4 Overworld Gates + Shop forecourts + Realm Courts
  roadV(cx, 4, H - 5, 3);               // North-South High Street
  roadH(GATE_Y, 4, W - 5, 3);           // East-West Avenue
  roadH(27, 16, 56, 2);                 // Upper Shop Promenade (Forge -> Guild -> Tankard)
  roadH(37, 18, 54, 2);                 // Lower Shop Promenade (Apothecary -> Plaza -> Lodge)
  roadV(19, 27, 56, 2);                 // West Commons Lane
  roadV(52, 27, 56, 2);                 // East Commons Lane

  // =================== CENTRAL FOUNTAIN & LIVELY MARKET SQUARE ===================
  // Sparkling central stone fountain right north of player spawn!
  deco(cx, PLAZA_CY - 1, 'fountain'); // (36, 31)
  // Decorative flowerbeds framing the fountain
  deco(cx - 2, PLAZA_CY - 1, 'flower-bed');
  deco(cx + 2, PLAZA_CY - 1, 'flower-bed');
  deco(cx - 2, PLAZA_CY - 3, 'flower-bed');
  deco(cx + 2, PLAZA_CY - 3, 'flower-bed');
  // Hero statues flanking the Guild approach
  deco(cx - 3, 27, 'statue');
  deco(cx + 3, 27, 'statue');

  // Glowing village streetlamps at the 4 corners of the plaza + avenues
  for (const [lx, ly] of [
    [30, 27], [42, 27], [30, 38], [42, 38],
    [25, 28], [47, 28], [14, 32], [58, 32],
  ] as [number, number][]) {
    deco(lx, ly, 'lamp-post');
  }

  // Striped-awning Market Stalls right around the plaza (visible on frame 1!)
  deco(32, 31, 'market-stall');
  deco(40, 31, 'market-stall');
  deco(31, 36, 'market-stall');
  deco(41, 36, 'market-stall');
  // Market props: wooden carts, barrels, crates, notice board, signpost
  deco(32, 36, 'notice-board');
  deco(40, 37, 'cart');
  deco(28, 32, 'barrel');
  deco(44, 32, 'crate');
  deco(28, 37, 'crate');
  deco(44, 37, 'barrel');
  deco(33, 28, 'tavern-stool');
  deco(39, 28, 'tavern-stool');

  // Cozy stone/wood garden fences & hedges framing the outer plaza edges
  for (let fx = 10; fx <= 15; fx++) deco(fx, 30, 'fence-h');
  for (let fx = 57; fx <= 62; fx++) deco(fx, 30, 'fence-h');
  for (const [bx, by] of [
    [27, 28], [45, 28], [27, 39], [45, 39],
    [32, 41], [40, 41], [15, 41], [57, 41],
  ] as [number, number][]) {
    deco(bx, by, 'town-bush');
  }

  // =================== HIGH COURT (REALMS I–V) & DEEP COURT (VI–X) ===================
  const court = (y: number, startIdx: number) => {
    for (let x = 22; x <= 50; x++) {
      for (let dy = -1; dy <= 1; dy++) pave(x, y + dy);
    }
    for (let i = 0; i < 5; i++) {
      const r = REALMS[startIdx + i];
      const x = 24 + i * 6;
      spawns.push({ kind: 'portal', realmId: r.id, label: r.name, x, y });
      deco(x - 2, y - 1, 'brazier');
      deco(x + 2, y - 1, 'brazier');
    }
    deco(21, y, 'pillar');
    deco(51, y, 'pillar');
    deco(cx, y - 2, 'banner');
  };
  court(11, 0); // High Court (Realms I–V) — easy stroll north past the Guild
  court(59, 5); // Deep Court (Realms VI–X) — across the lantern bridge to the south
  // High Court & Deep Court flanking watchtowers & banners
  house(16, 8, 19, 12, 'blue', { signGlyph: 'watchtower' });
  house(53, 8, 56, 12, 'blue', { signGlyph: 'watchtower' });
  house(15, 57, 19, 61, 'blue', { signGlyph: 'watchtower' });
  house(53, 57, 57, 61, 'blue', { signGlyph: 'watchtower' });
  deco(34, 15, 'lamp-post'); deco(38, 15, 'lamp-post');
  deco(34, 55, 'lamp-post'); deco(38, 55, 'lamp-post');

  // =================== PLAYER SPAWN — RIGHT IN THE VILLAGE SQUARE! ===================
  spawns.push({ kind: 'playerStart', x: cx, y: 35 });

  // =================== LUSH OUTDOOR FOLIAGE & WILDFLOWERS ===================
  const foliageOk = (x: number, y: number) => {
    if (!inB(x, y)) return false;
    if (tiles[y][x] !== Tile.GRASS) return false;
    const k = `${x},${y}`;
    if (roadSet.has(k) || noFoliage.has(k)) return false;
    return true;
  };
  for (let y = 5; y < H - 5; y++) {
    for (let x = 5; x < W - 5; x++) {
      if (!foliageOk(x, y)) continue;
      // Keep the plaza & courts neat; scatter trees on outer lawns
      const nearCenter = x >= 16 && x <= 56 && y >= 15 && y <= 42;
      const h = (x * 37 + y * 73) % 97;
      if (!nearCenter && h < 5 && (x + y) % 3 === 0) {
        deco(x, y, 'gnarled-oak');
      } else if (h % 13 === 0) {
        decor.push({ x, y, key: 'wildflowers' });
      } else if (h % 11 === 0) {
        decor.push({ x, y, key: 'grass-tuft' });
      }
    }
  }

  // =================== LIVELY TOWNSFOLK AROUND THE SQUARE ===================
  const folk: [number, number, string, string, string?][] = [
    // Right in the Central Fountain Plaza (visible on frame 1!)
    [34, 33, 'Crier Bom', 'the booming town crier'],
    [39, 32, 'Pib', 'a wandering lute-player'],
    [33, 34, 'Old Maren', 'a cheerful flower-seller'],
    [39, 34, 'Tomas', 'a fretful merchant fearing for his sister in the desert', 'tomas'],
    // Flanking the shops & guild
    [35, 26, 'Garrick', 'a vigilant city watchman'],
    [48, 27, 'Sella', 'a friendly tavern keeper from the Tankard'],
    [24, 27, 'Hesh', 'a hooded fortune-teller'],
    // South Commons & Deep Court
    [25, 48, 'Sister Vael', 'a road-worn pilgrim of the light'],
    [48, 48, 'Farmer Wen', 'a sun-leathered farmhand'],
    [40, 57, 'Warden Ost', 'the keeper of the Deep Court gates'],
  ];
  folk.forEach(([x, y, label, role, npcId]) =>
    spawns.push({ kind: 'npc', x, y, label, npcRole: role, npcId }),
  );

  // Welcome coins sparkling near the fountain
  for (const [x, y] of [
    [34, 37],
    [38, 37],
  ] as [number, number][]) {
    pickups.push({ kind: 'coin', x, y, coin: 30 });
  }

  return {
    id: 'town',
    name: 'Hearthwatch',
    width: W,
    height: H,
    tiles,
    spawns,
    pickups,
    decor,
    theme: 'town',
    ambientColor: 0x1a1610,
    town: true,
    subtitle: 'Hearthwatch — the last free town above the Undermaw.',
    chapter: 'Hearthwatch',
    story:
      'Welcome to Hearthwatch! All five trade shops, the market stalls, and the central fountain frame the village square. Head north past the Guild for the High Court (Realms I–V), or cross the Hearthrun bridges south for the Deep Court (Realms VI–X).',
  };
}

export const TOWN = buildTown();
