import { HERO_LORE } from './heroLore';
import { HEROES, ALL_CLASSES } from './heroes';
import { ENEMIES, ENEMY_IDS } from './enemies';
import { ALL_ITEMS } from './items';
import { ALL_THEME_BASES } from './themedItems';
import { describeItemStats } from './pickupInfo';
import type { EnemyId } from '../core/types';

export interface ManualEntry {
  icon: string; // texture key
  frame?: number; // frame index for sheet textures
  scale?: number;
  title: string;
  tag?: string; // small coloured stat line
  lines: string[];
}

export interface ManualPortrait {
  sheet: string; // texture key
  frame?: number;
  scale?: number;
  caption?: string;
}

export interface ManualPage {
  title: string;
  kind?: 'text' | 'gallery';
  body?: string[];
  entries?: ManualEntry[];
  /** Large framed illustration shown beside the body text (e.g. hero pages). */
  portrait?: ManualPortrait;
}

function heroPage(classId: (typeof ALL_CLASSES)[number]): ManualPage {
  const d = HERO_LORE[classId];
  const h = HEROES[classId];
  return {
    title: d.title,
    kind: 'text',
    portrait: { sheet: `hero-${classId}-sheet`, frame: 0, scale: 2.5, caption: `${h.name} · ${h.role}` },
    body: [
      `HP ${h.base.maxHealth}   MP ${h.base.maxMana}   DMG ${h.base.damage}   SPD ${h.base.speed}`,
      d.origin,
      `TACTICS - ${d.tactics}`,
      `Signature: ${h.signature}`,
      `"${d.quote.replace(/"/g, '')}"`,
    ],
  };
}

const ENEMY_DESC: Record<EnemyId, string> = {
  grunt: 'Shambling crypt dead that swarm in numbers. Weak alone, lethal in a mob.',
  ghost: 'A wailing shade that drifts from the walls. Fast, fragile, and chilling.',
  demon: 'A winged pit-fiend wreathed in embers. Hits hard - beware its claws.',
  grave_warden: 'The crowned lord of the crypt. Felling it unseals the exit portal.',
  bone_archer: 'A skeletal marksman that looses arrows from afar. Close the gap fast.',
  brute: 'A hulking armoured horror. It winds up, then charges - sidestep the rush.',
  imp: 'A darting cinder-imp. Tiny and frail, but they swarm in deadly numbers.',
  molten_colossus: 'The molten heart of the deep. Survive its volleys and flame novas.',
  // themed regulars
  frost_shade: 'A spirit of the frozen choir. Quick and brittle - shatter it fast.',
  rime_archer: 'A skeleton iced to its bow. Looses freezing shafts from cover.',
  plague_ooze: 'A creeping mass of corruption. Slow, tough, and foul to touch.',
  spore_imp: 'A toxic sprite that bursts in clouds. They come in choking swarms.',
  gear_knight: 'A wound-up automaton that charges in straight, brutal lines.',
  brass_sentinel: 'A turret-construct that rains brass bolts. Flank it from cover.',
  gladiator: 'A damned arena-fighter, still hungry for the roar of the crowd.',
  mire_lurker: 'A bog-fiend that erupts from the sludge. Watch the still water.',
  storm_wisp: 'A mote of living lightning. Fast, far-striking, and hard to pin.',
  sky_lancer: 'A wind-borne archer of the spire. Picks you off from on high.',
  shadow_stalker: 'A prowler of smoke and claw. It closes the gap before you see it.',
  void_imp: 'A shard of the hungry dark. Tiny, vicious, and endless.',
  hollow_knight: 'An empty suit driven by the Undermaw. Heavily armoured, relentless.',
  // themed bosses
  rime_cantor: 'Conductor of the frozen choir. Its hymns summon shades and shards.',
  rot_sovereign: 'The crowned plague-lord, weeping corruption and birthing ooze.',
  brass_magnus: 'A colossal automaton, the vault’s final lock made flesh of brass.',
  arena_champion: 'The undying victor of the pit. It has never lost. Not yet.',
  mire_leviathan: 'A drowned titan risen from the bog to swallow trespassers whole.',
  tempest_herald: 'The voice of the storm. It calls down lightning and living gales.',
  umbral_devourer: 'A maw of pure shadow that eats light, warmth, and the unwary.',
  hollow_king: 'The Undermaw’s chosen vessel. Slay it to seal the hunger forever.',
};

function bestiaryPages(): ManualPage[] {
  const entries: ManualEntry[] = ENEMY_IDS.map((id) => {
    const e = ENEMIES[id];
    return {
      icon: e.sheet,
      frame: 0,
      scale: e.isBoss ? 0.55 : 1.0,
      title: e.name,
      tag: `HP ${e.health}    DMG ${e.damage}    XP ${e.xp}`,
      lines: [ENEMY_DESC[id]],
    };
  });
  const pages: ManualPage[] = [];
  for (let i = 0; i < entries.length; i += 6) {
    pages.push({
      title: i === 0 ? 'Bestiary' : 'Bestiary (cont.)',
      kind: 'gallery',
      entries: entries.slice(i, i + 6),
    });
  }
  return pages;
}

function armoryPages(): ManualPage[] {
  const entries: ManualEntry[] = [...ALL_ITEMS, ...ALL_THEME_BASES].map((it) => ({
    icon: it.icon,
    scale: 2.2,
    title: it.name,
    tag: describeItemStats(it) || 'no bonuses',
    lines: [it.flavor ?? ''],
  }));
  const pages: ManualPage[] = [];
  for (let i = 0; i < entries.length; i += 6) {
    pages.push({
      title: i === 0 ? 'Armory' : 'Armory (cont.)',
      kind: 'gallery',
      entries: entries.slice(i, i + 6),
    });
  }
  return pages;
}

export const MANUAL_PAGES: ManualPage[] = [
  {
    title: 'The Legend',
    kind: 'text',
    body: [
      'Far beneath the world sleeps an ancient hunger — the UNDERMAW. For an age its seals held. Now they are breaking, and the dead pour up through foul spawning altars across ten descending realms.',
      'You are among the few who answered the call. Descend realm by realm: shatter the altars, slay the warden that rules each one, and seal the Undermaw at the very bottom before its hunger wakes the world entire.',
      'Each realm is its own world — crypt, fire, ice, rot, brass, blood, bog, storm, shadow, and the final sanctum — with its own foes, its own master, and its own treasures to be claimed.',
    ],
  },
  {
    title: 'The Descent',
    kind: 'text',
    body: [
      'I  ·  The Sunken Crypt — the Grave Warden',
      'II  ·  The Molten Deep — the Molten Colossus',
      'III  ·  The Frozen Cathedral — the Rime Cantor',
      'IV  ·  The Toxic Undercroft — the Rot Sovereign',
      'V  ·  The Clockwork Vault — Brass Magnus',
    ],
  },
  {
    title: 'The Descent (cont.)',
    kind: 'text',
    body: [
      'VI  ·  The Blood Arena — the Undying Champion',
      'VII  ·  The Drowned Bog — the Mire Leviathan',
      'VIII  ·  The Storm Spire — the Tempest Herald',
      'IX  ·  The Shadow Warren — the Umbral Devourer',
      'X  ·  Sanctum of the Undermaw — the Hollow King',
    ],
  },
  {
    title: 'Hearthwatch — the Town',
    kind: 'text',
    body: [
      'Every run begins — and every cleared realm returns you to — HEARTHWATCH, the last free town above the Undermaw. The river HEARTHRUN splits it in two: UPPER HEARTHWATCH, the civic quarter of shops, hero statues and the fountain plaza, and LOWER HEARTHWATCH, the commons of market stalls, cottages, farmstead and wayside shrine. Three timber bridges cross the river, and butterflies, birds and townsfolk fill both districts, ready to be hailed for a tale.',
      'Its timber-framed buildings have proper pitched roofs, glazed windows and doors — and you can step INSIDE. Walk to a building door and press Use to enter; use the inner door to step back out to the square.',
      'BRUNDA\'S FORGE (weapons & armor), THE GREEN VIAL (apothecary), THE GILDED TANKARD (tavern), and YOUR LODGE (rest to fully restore the party, free) keep their keepers within. The FIGHTERS GUILD is where you hire allies for your descent.',
    ],
  },
  {
    title: 'Hearthwatch (cont.)',
    kind: 'text',
    body: [
      'Each keeper has a BUY / SELL toggle: sell bag loot for coin, or buy gear, potions, SCROLLS (incl. a Town Portal home and back) and IRON KEYS. CHARISMA rises as you trade — it lowers buy prices, raises sell payouts, and unlocks a once-per-visit HAGGLE for an extra discount.',
      'Ten descent gates stand in two paved courts, one per realm: the HIGH COURT in Upper Hearthwatch holds realms I–V, and the DEEP COURT in Lower Hearthwatch holds realms VI–X. A gate glows when unlocked and stays sealed until you clear the realm before it; step on a gate and press Use to descend. Gold, gear, levels and unlocked gates persist across every town and realm.',
      'Beyond the square, the four outer GATEHOUSES open onto THE WILDS OF HEARTHWATCH — a broad overworld of forest, foothill, desert and bog, threaded with roads, ruins and wandering critters. Out in the Wilds you will find CAVE MOUTHS: stand at one and press Use to delve a self-contained mini-dungeon with its own foes, scattered IRON KEYS and locked hoards of themed, graded gear. Caves never force a descent — clear them at your leisure and step back out the cavern mouth to the very spot you entered.',
    ],
  },
  {
    title: 'Contracts & Standing',
    kind: 'text',
    body: [
      'NOTICE BOARDS stand in both districts (by the market stalls and on the plaza). They post three CONTRACTS at a time: BOUNTIES (slay a named foe), RELIC hunts (kills in a realm uncover Undermaw relics), and RESCUES (a caged villager waits somewhere in a realm — find them and break the lock).',
      'Contracts pay gold, XP and REPUTATION. Reputation is Hearthwatch\'s opinion of the party: it climbs from Stranger through Friend of Hearthwatch to Legend of the Undermaw, sweetens every shop\'s buy AND sell prices, and warms the townsfolk\'s greetings.',
      'HAIL a townsperson (Use) to talk: chat for local color, or ASK FOR RUMORS — genuinely useful tips, unlocked by Charisma 3 or Reputation 10. Turn finished contracts in at any board for the payout.',
    ],
  },
  {
    title: 'Forge, Stash & River',
    kind: 'text',
    body: [
      'BRUNDA\'S CRAFT: the forge\'s CRAFT tab works any gear you carry. SALVAGE melts items into scrap iron, arcane essence and godshards (better gear yields better materials). REFORGE rerolls a graded item\'s affixes. ASCEND raises an item one whole grade — all the way to Godforged, for the right price.',
      'THE LODGE STASH: the chest beside your Lodge holds 24 treasures OUTSIDE your save — everything stored there is shared by every hero on every save. The lawn beside it mounts a stone trophy for each realm warden you have felled.',
      'FISHING: stand at the Hearthrun (or any calm water in town and the Wilds) and press Use to cast. Strike when the bobber rides the green — dead centre on the gold lands the finest catch, from River Perch up to the legendary STORMSCALE. Fish restore health and mana, or sell for coin.',
      'TRADING: on a shared server, walk up to another player and press Use to open a TRADE window — offer items and gold, and when both sides mark READY the swap is struck.',
      'LOOT ROLLS: in a party, drops of ASCENDANT quality or better (and every set piece and unique) go up for a party ROLL — press L when the banner appears, throw your d20 or pass, and the highest die takes the prize. If everyone passes, the item simply falls to the floor.',
    ],
  },
  {
    title: 'How to Play',
    kind: 'text',
    body: [
      'Move with WASD (P1) or the Arrow keys (P2), or hold the left mouse button to walk toward the cursor. On a tablet, the left on-screen stick moves and the right stick aims and fires; ATK, MAG, USE, DASH and POT sit above the aim stick. Or plug in a GAMEPAD: left stick / D-Pad moves, A attacks, X magic, B use, Y dodge, RB ability, RT steal (Thief pickpocket).',
      'Hold attack to strike — each hero differs: Vanguard cleaves, Warden bludgeons, Thief looses arrows, Arcanist and Necromancer hurl bolts.',
      'Tap magic for an attack (costs mana). Use / interact opens chests (all LOCKED now — spend an Iron Key, or have a THIEF handy to pick them free; a Thief HIRED at the Fighters Guild works the lock just as well as playing one, so long as they are close by) and lights shrines.',
      'Every action is REBINDABLE in Settings -> Keys (both players): move, attack, magic, use, DODGE, class ABILITY, and STEAL. Default dodge is Space and ability is F.',
      'Dodge-roll for brief invulnerability. Your class ABILITY: Vanguard Seismic Slam; Warden SANCTUARY — a burst heal that also RESURRECTS a fallen ally nearby, atop a passive REGEN aura that mends nearby allies and pets (both grow with Warden level).',
    ],
  },
  {
    title: 'How to Play (cont.)',
    kind: 'text',
    body: [
      'The Thief toggles SNEAK (melt into shadow — every foe rolls on its own to notice you; a strike from stealth or at a turned-away foe is a BACKSTAB for 2.4x, on a short cooldown that shrinks as Sneak grows). From stealth, press Steal to PICKPOCKET the nearest foe or townsfolk — Sneak and Pickpocket set both your odds and the haul (up to a Godforged item at mastery).',
      'The Necromancer and the Arcanist HOLD the ability for a summon RADIAL — aim with mouse or stick to choose, release to conjure. The Necromancer raises Tank / Archer / Mage / Thief skeletons (a quick tap re-raises the last pick; high levels can bind a BEAST from the wheel\'s centre). The Arcanist conjures arcane familiars — EMBER SPRITE (burning bolts), VOID IMP (fast, shocking), ARCANE HOMUNCULUS (durable caster) and STARVED ROOTLING (melee vines that chill) — while a quick tap still casts METEOR. Summoning costs MANA, not a cooldown, so with enough mana you can raise several at once; servants now fight on PERMANENTLY until slain or until you leave the level. The Arcanist also keeps an always-on LANTERN WISP familiar that lights the dark and scouts ahead to reveal altars.',
    ],
  },
  {
    title: 'How to Play (cont.)',
    kind: 'text',
    body: [
      'Hit foes with elements: fire weapons BURN, magic CHILLS (slows), and critical hits SHOCK (extra damage). Big hits knock enemies back.',
      'Beware gold-glowing CHAMPIONS — tougher and harder-hitting, but they always drop strong gear. Every enemy shows a small HP bar above its head, and dropped loot beams in its rarity colour.',
      'A minimap (top-right) shows the party and boss, but spawning altars stay hidden until a hero explores near them — each level is a hunt. The left-hand ADVENTURE LOG narrates your run (scroll it with the mouse wheel), with live Grok "Dungeon Master" commentary when AI is connected.',
      'Press O for Options — every tab is fully navigable by gamepad too: VIEW (sprite size, map), AUDIO (music track), ALLIES (companions), KEYS (rebind — shows both keyboard and gamepad mappings), CHEATS (incl. DIFFICULTY: easy/moderate/hard, and WILD MONSTERS density — roaming foes that wander each realm apart from the altars), HELP. Press F2 for save/load.',
      'WIN: slay the realm’s warden, then stand on the exit portal to descend. Cleared gates show a green check back in town.',
      'THE ALTAR BARGAIN: no spawning altar is required. Every one left standing FEEDS the warden — with all of them intact he hits roughly twice as hard and carries nearly three times the health, a fight that will test a full party running pets. Each altar you shatter takes a slice of that back, and the HUD shows exactly how charged he still is (WARDEN EMPOWERED %). Rush him for glory, or dismantle his supply first. DIFFICULTY sets how hard the altars drive him: easy 0.6x, moderate 1x, hard 1.3x.',
      'BEWARE: every realm warden turns the fight at HALF HEALTH — a second fury of faster volleys, summoned broods, second winds, or vanishing strikes. Save your burst for the turn.',
    ],
  },
  {
    title: 'The Party',
    kind: 'text',
    body: [
      'Allies no longer follow for free. In Hearthwatch, step into the FIGHTERS GUILD and hire sellswords for your next descent — pay gold per ally (the price rises as you level) and hire as many as you can afford.',
      'The contract lasts a single run: once you return to town it lapses, so re-hire before you descend again.',
      'Hired allies follow whoever moved last, path around corners, spread out instead of stacking, and use their own class abilities when it helps — the Warden heals the hurt, the Vanguard slams clusters, the Arcanist drops meteors, the Thief looses volleys, and a hired Necromancer keeps raising the dead.',
      'They also grow into their FULL KIT. As an ally levels it unlocks the same secondary (8), tertiary (13) and ultimate (16) actives you do, and it spends them on the party\'s terms: the Vanguard charges gaps and roars to pull a pack off your casters, the Warden lays Consecration and saves Judgment for a wipe, the Arcanist novas what gets inside her guard and blinks out when it hurts, the Thief screens you with Smoke and saves Phantom Assassination for the warden, the Bard rallies as a real fight opens, the Necromancer detonates corpses under a crowd, and the Druid mauls in bear or roots at range. Ultimates are hoarded for boss fights and genuine emergencies rather than spent on the first two grunts.',
      'A sellsword turns up SUPPLIED: each carries a couple of healing draughts (casters bring mana too) and will drink when badly hurt or run dry — though they hold off if your Warden is about to mend them anyway.',
      'A hired THIEF earns their fee outside combat too: with one in the party and standing near you, every locked chest is picked free — no Iron Key needed.',
      'FELLOWSHIP: a kill is banked by your whole living company at once — it does not matter who landed the blow — and the share GROWS with the company. Alone you bank 82% of a kill; with two hires 100%; with a full roster 125%. Bigger parties also face tougher monsters, so the extra is earned. Walking in alone is the slow, deliberate road; hiring is how you pick up the pace. (Fallen allies stop counting, so raise them.) Tune companion behaviour in Settings -> Allies.',
    ],
  },
  {
    title: 'Growth & Gear',
    kind: 'text',
    body: [
      'Each level grants a skill point and an attribute point. Open Growth (K) to raise class skills and the attributes Might, Vitality, Focus, and Fortune. Some skills boost abilities directly — the Necromancer Horde (+1 servant) and the Arcanist Chain Magic (spells arc to more foes).',
      'THE CLIMB IS LONG. Level 20 is not something one pass through the world hands you: a thorough sweep of all ten realms leaves a lone hero around 13, a full company around 16. The rest is earned by going back down — the altars never stop pumping, and a realm you have already cleared is still worth farming.',
      'FORTUNE raises your luck: more loot drops, and far better odds of the higher equipment grades.',
      'Foes, altars and chests drop gear themed to the realm, in five grades: Cracked, Honed, Runed, Ascendant, and Godforged — each with more affixes, including class-ability affixes: of the Legion (+1 summon), of Alacrity (-cooldown), of Arcing (spells chain). Hover any item for its full stats.',
      'UNIQUE LEGENDARIES: twelve NAMED items, rarer than set pieces, shown in BURNT ORANGE — each warps a build: the Sunfall Edge sets every strike ablaze, the Whisperwind Bow\'s arrows pierce, the Crown of the Hollow King commands two more servants, Midas Grips spill extra gold...',
      'CLASS ARMOR SETS: five Godforged pieces per class (helm, chest, legs, gloves, boots), each a rare drop shown in BRIGHT GREEN. Wearing more of your class\'s set unlocks tiered bonuses at 2 and 4 pieces, and a class-defining power at the full 5 — the Vanguard\'s Undying Bulwark, the Thief\'s Shadowmaster, the Arcanist\'s Archmage, the Warden\'s Lifewarden, and the Necromancer\'s Deathlord. Every realm WARDEN drops a class piece, and the deeper the realm the better the odds of a bonus one.',
      'Open Inventory (I) to equip backpack gear (1-9), unequip (U), or drink a potion (C) — potions and scrolls STACK. The backpack pages with Left/Right (9 per page) and tidies with S (sort). Open the Character Sheet (P) for full stats — hover any stat for what it does.',
    ],
  },
  ...ALL_CLASSES.map(heroPage),
  ...bestiaryPages(),
  ...armoryPages(),
  {
    title: 'Servers & Multiplayer',
    kind: 'text',
    body: [
      'StrongBow now runs against a STANDALONE GAME SERVER. Every client — solo or grouped — connects to it on entering the world, so single-player and multiplayer share one path. Play alone and you simply have the world to yourself; others who join appear beside you on the same map.',
      'Host the server with "npm run server" (or double-click server/start-server.bat). It runs independently and opens a control DASHBOARD at http://localhost:8080 — watch connected players, broadcast messages, kick, and toggle AI-NPC injection: enable it and the server fills the world with wandering NPCs (green figures) that roam near the action. Stop it from the dashboard\'s Stop button or server/stop-server.bat. For browser control, run server/start-launcher.bat once: a LAUNCHER at http://localhost:8090 gives Start / Stop / Restart buttons and a live log.',
      'Point the game at a host with the SERVER ADDRESS box on the title screen (ws://<ip>:<port>, saved on your machine) — or VITE_GAME_SERVER_URL in .env. Share that address so friends join the same world. In a party you fight the SAME enemies (one player hosts them) and kills grant SHARED XP and gold on the same fellowship curve as a hired roster, so co-op out-earns solo. Set VITE_MULTIPLAYER=0 to play fully offline; the game also stays playable if the server is unreachable.',
      'Note: local same-screen 2-player has given way to server multiplayer, and Level Select is disabled for now while the new flow settles.',
    ],
  },
  {
    title: 'AI Narration',
    kind: 'text',
    body: [
      'StrongBow can use an AI to write quests and narrator lines. Without keys it uses built-in text, so it always works offline.',
      'Copy .env.example to .env, set a provider and a server-side key, then run npm run dev. The title screen glows green when the AI is connected.',
    ],
  },
];
