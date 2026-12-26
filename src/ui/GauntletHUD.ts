import Phaser from 'phaser';
import { CLASS_HUD_COLORS, GAME_WIDTH, GAME_HEIGHT } from '../core/constants';
import type { HudRegistryData, HudHeroSlot, HudPartyGroup } from '../core/types';

const FONT_TITLE = 'Cinzel, MedievalSharp, Georgia, serif';
const FONT_BODY = '"Trebuchet MS", Georgia, system-ui, sans-serif';
const DPI = typeof window !== 'undefined' ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 2;

const CLASS_ICONS: Record<string, string> = {
  vanguard: 'icon-sword',
  thief: 'icon-bow',
  arcanist: 'icon-staff',
  warden: 'icon-bow',
  necromancer: 'icon-staff',
  bard: 'icon-sword',
  druid: 'icon-staff',
};

interface MainRow {
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  stat: Phaser.GameObjects.Text;
}

interface PetRow {
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
}

interface HotbarSlot {
  keyTxt: Phaser.GameObjects.Text;
  lblTxt: Phaser.GameObjects.Text;
}

const HOTBAR_DEFS: { key: string; label: string; accent: number }[] = [
  { key: 'Z', label: 'ATK', accent: 0x4ade80 },
  { key: 'Q', label: 'SPELL', accent: 0x38bdf8 },
  { key: 'SPC', label: 'DASH', accent: 0xfbbf24 },
  { key: 'F', label: 'ABIL', accent: 0xc084fc },
  { key: 'R', label: 'SK1', accent: 0x60a5fa },
  { key: 'C', label: 'SK2', accent: 0x818cf8 },
  { key: 'V', label: 'ULT', accent: 0xf59e0b },
  { key: 'I', label: 'BAG', accent: 0xd9a441 },
];

// Floating Toy-Diorama Storybook HUD:
//   - Top-Left: Warm walnut-and-gold Hero & Party Status Card (+ Pet/Summon chips)
//   - Top-Right (below minimap): Compact Zone / Altars / Objective Pill
//   - Bottom-Center (desktop/tablet): Compact Storybook Action/Spell Hotbar
export class GauntletHUD {
  private scene: Phaser.Scene;
  private dyn!: Phaser.GameObjects.Graphics;
  private zoneText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private genText!: Phaser.GameObjects.Text;
  private bossText!: Phaser.GameObjects.Text;
  private questText!: Phaser.GameObjects.Text;
  private mainRows: MainRow[] = [];
  private petRows: PetRow[] = [];
  private hotbarSlots: HotbarSlot[] = [];
  private lag = new Map<string, { shown: number; at: number }>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.dyn = scene.add.graphics().setDepth(4);
    this.buildText();
    this.buildHotbar();
  }

  public relayout(): void {
    // Dynamic positions recompute cleanly inside update() against current GAME_WIDTH.
  }

  private mkText(
    x: number,
    y: number,
    size: number,
    color: string,
    opts: Partial<Phaser.Types.GameObjects.Text.TextStyle> & { title?: boolean } = {},
  ): Phaser.GameObjects.Text {
    const { title, ...style } = opts;
    const px = Math.max(9, Math.round(size));
    const t = this.scene.add
      .text(x, y, '', {
        fontFamily: title ? FONT_TITLE : FONT_BODY,
        fontSize: `${px}px`,
        color,
        ...style,
      })
      .setDepth(8)
      .setResolution(DPI);
    t.setShadow(0, 1, '#120b05', 2, false, true);
    return t;
  }

  private buildText(): void {
    this.zoneText = this.mkText(GAME_WIDTH - 96, 170, 11, '#fde68a', { fontStyle: 'bold', title: true }).setOrigin(0.5, 0);
    this.timerText = this.mkText(GAME_WIDTH - 18, 170, 9, '#d6cbb8').setOrigin(1, 0);
    this.genText = this.mkText(GAME_WIDTH - 168, 186, 10, '#fef3c7', { fontStyle: 'bold' });
    this.bossText = this.mkText(GAME_WIDTH - 168, 206, 9, '#fca5a5', { fontStyle: 'bold' });
    this.questText = this.mkText(GAME_WIDTH - 168, 222, 9.5, '#f5ebd6', {
      wordWrap: { width: 152 },
      lineSpacing: 1,
    });
  }

  private buildHotbar(): void {
    for (const def of HOTBAR_DEFS) {
      const keyTxt = this.mkText(0, 0, 9, '#fef08a', { fontStyle: 'bold' }).setOrigin(0.5, 0);
      keyTxt.setText(def.key);
      const lblTxt = this.mkText(0, 0, 8.5, '#f5ebd6', { fontStyle: 'bold' }).setOrigin(0.5, 0);
      lblTxt.setText(def.label);
      this.hotbarSlots.push({ keyTxt, lblTxt });
    }
  }

  private ensureMainRows(n: number): void {
    while (this.mainRows.length < n) {
      const icon = this.scene.add.image(0, 0, 'icon-bow').setOrigin(0, 0.5).setDisplaySize(16, 16).setDepth(8);
      const name = this.mkText(0, 0, 11, '#fff8e7', { fontStyle: 'bold' });
      const stat = this.mkText(0, 0, 9.5, '#f5e6c8');
      this.mainRows.push({ icon, name, stat });
    }
  }

  private ensurePetRows(n: number): void {
    while (this.petRows.length < n) {
      const icon = this.scene.add.image(0, 0, 'icon-staff').setOrigin(0, 0.5).setDisplaySize(12, 12).setDepth(8);
      const name = this.mkText(0, 0, 9, '#e0f2fe', { fontStyle: 'bold' });
      this.petRows.push({ icon, name });
    }
  }

  private drawCard(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, r = 10): void {
    // Soft warm drop shadow
    g.fillStyle(0x0b0805, 0.42);
    g.fillRoundedRect(x + 2, y + 3, w, h, r);
    // Warm storybook walnut-glass body
    g.fillStyle(0x211913, 0.86);
    g.fillRoundedRect(x, y, w, h, r);
    // Subtle warm top parchment highlight
    g.fillStyle(0xfff4d6, 0.08);
    g.fillRoundedRect(x + 2, y + 2, w - 4, Math.min(18, h * 0.35), Math.max(4, r - 2));
    // Rich chestnut outer + burnished gold inner trim
    g.lineStyle(2.5, 0x4a2f18, 0.98);
    g.strokeRoundedRect(x, y, w, h, r);
    g.lineStyle(1.3, 0xe8bd55, 0.95);
    g.strokeRoundedRect(x + 1.5, y + 1.5, w - 3, h - 3, Math.max(4, r - 1.5));
  }

  private drawBar(
    g: Phaser.GameObjects.Graphics,
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    frac: number,
    color: number,
    highlight: number,
  ): void {
    const f = Math.max(0, Math.min(1, frac));
    const now = this.scene.time.now;
    let entry = this.lag.get(id);
    if (!entry) {
      entry = { shown: f, at: now };
      this.lag.set(id, entry);
    } else if (f < entry.shown) {
      entry.shown = Math.max(f, entry.shown - ((now - entry.at) / 1000) * 0.65);
      entry.at = now;
    } else {
      entry.shown = f;
      entry.at = now;
    }

    g.fillStyle(0x110c08, 0.92);
    g.fillRoundedRect(x, y, w, h, h * 0.5);
    if (entry.shown > f + 0.005) {
      g.fillStyle(0xfef08a, 0.72);
      g.fillRoundedRect(x + 1, y + 1, Math.max(2, (w - 2) * entry.shown), h - 2, (h - 2) * 0.5);
    }
    if (f > 0.005) {
      const fw = Math.max(4, (w - 2) * f);
      g.fillStyle(color, 1);
      g.fillRoundedRect(x + 1, y + 1, fw, h - 2, (h - 2) * 0.5);
      g.fillStyle(highlight, 0.45);
      g.fillRoundedRect(x + 2, y + 1.5, Math.max(2, fw - 2), Math.max(1.5, (h - 3) * 0.4), 2);
    }
    g.lineStyle(1, 0x7a5628, 0.85);
    g.strokeRoundedRect(x, y, w, h, h * 0.5);
  }

  public update(data: HudRegistryData): void {
    const g = this.dyn;
    g.clear();

    const compact = GAME_WIDTH < 680;
    const cardX = 10;
    const cardY = 10;
    const cardW = compact ? 186 : 226;

    const groups: HudPartyGroup[] = data.groups ?? [];

    this.ensureMainRows(groups.length);
    const totalPets = groups.reduce((s, gr) => s + gr.pets.length, 0);
    this.ensurePetRows(totalPets);

    // Compute total top-left card height
    const mainH = compact ? 48 : 54;
    const petH = 18;
    const totalH =
      8 +
      groups.reduce((acc, gr) => acc + mainH + gr.pets.length * petH + 4, 0) +
      4;

    this.drawCard(g, cardX, cardY, cardW, Math.min(totalH, 230), 11);

    let y = cardY + 8;
    let petIdx = 0;

    for (let i = 0; i < groups.length; i++) {
      const gr = groups[i];
      const h: HudHeroSlot = gr.member;
      const row = this.mainRows[i];
      const classColor = CLASS_HUD_COLORS[h.classId] ?? 0x4ade80;
      const hpFrac = h.maxHealth > 0 ? h.health / h.maxHealth : 0;
      const mpFrac = h.maxMana > 0 ? h.mana / h.maxMana : 0;

      // Subtle class color accent tab
      g.fillStyle(classColor, 0.9);
      g.fillRoundedRect(cardX + 6, y + 2, 4, mainH - 8, 2);

      row.icon
        .setTexture(CLASS_ICONS[h.classId] ?? 'icon-bow')
        .setPosition(cardX + 15, y + 11)
        .setVisible(true);

      row.name
        .setPosition(cardX + 36, y + 3)
        .setText(`${h.isPlayer ? 'P' + h.playerNum + ' · ' : ''}${h.name}  Lv.${h.level}`)
        .setColor(h.alive ? '#fff8e7' : '#f87171')
        .setVisible(true);

      const barX = cardX + 15;
      const barW = cardW - 24;
      this.drawBar(
        g,
        `hp-${i}`,
        barX,
        y + 21,
        barW,
        9,
        hpFrac,
        hpFrac > 0.35 ? 0x22c55e : 0xef4444,
        hpFrac > 0.35 ? 0x86efac : 0xfca5a5,
      );
      this.drawBar(g, `mp-${i}`, barX, y + 32, barW, 5, mpFrac, 0x3b82f6, 0x93c5fd);

      row.stat
        .setPosition(barX, y + 39)
        .setText(`♥ ${Math.ceil(h.health)}/${h.maxHealth}   ${h.gold}g   Keys:${h.keys}`)
        .setVisible(true);

      y += mainH;

      // Render nested pets / summons / companions right below their owner!
      for (const p of gr.pets) {
        const pr = this.petRows[petIdx++];
        const pFrac = p.maxHealth > 0 ? p.health / p.maxHealth : 0;
        pr.icon
          .setTexture(CLASS_ICONS[p.classId] ?? 'icon-staff')
          .setPosition(cardX + 18, y + 8)
          .setVisible(true);
        pr.name
          .setPosition(cardX + 33, y + 2)
          .setText(p.name)
          .setColor(p.alive ? '#bae6fd' : '#fca5a5')
          .setVisible(true);
        this.drawBar(g, `pet-${petIdx}`, cardX + cardW - 66, y + 5, 56, 6, pFrac, 0x38bdf8, 0xbae6fd);
        y += petH;
      }
      y += 4;
    }

    for (let i = groups.length; i < this.mainRows.length; i++) {
      this.mainRows[i].icon.setVisible(false);
      this.mainRows[i].name.setVisible(false);
      this.mainRows[i].stat.setVisible(false);
    }
    for (let i = petIdx; i < this.petRows.length; i++) {
      this.petRows[i].icon.setVisible(false);
      this.petRows[i].name.setVisible(false);
    }

    // ---- Top-Right Compact Zone / Altars / Objective Pill (tucked neatly below Minimap) ----
    const pillW = compact ? 156 : 172;
    const pillX = GAME_WIDTH - pillW - 10;
    const pillY = compact ? 148 : 164;
    const inDungeon = data.generatorsTotal > 0;
    const qPreview = data.quest || 'Explore Hearthwatch or test skills on the Guild dummies!';
    this.questText.setWordWrapWidth(pillW - 20).setText(qPreview);
    const pillH = inDungeon ? Math.max(96, 66 + this.questText.height + 8) : Math.max(76, 30 + this.questText.height + 10);
    this.drawCard(g, pillX, pillY, pillW, pillH, 10);

    const totalSec = Math.floor((data.elapsedMs ?? 0) / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    const timeStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;

    this.zoneText
      .setPosition(pillX + 10, pillY + 7)
      .setOrigin(0, 0)
      .setText((data.levelName || 'HEARTHWATCH').toUpperCase().slice(0, 18));
    this.timerText.setPosition(pillX + pillW - 9, pillY + 8).setText(timeStr);

    if (inDungeon) {
      this.genText
        .setPosition(pillX + 10, pillY + 23)
        .setText(`ALTARS  ${Math.max(0, data.generatorsTotal - data.generatorsLeft)}/${data.generatorsTotal}`)
        .setVisible(true);
      const pipCount = Math.min(12, data.generatorsTotal);
      for (let k = 0; k < pipCount; k++) {
        const lit = k < Math.max(0, data.generatorsTotal - data.generatorsLeft);
        g.fillStyle(lit ? 0x4ade80 : 0x3b2a1c, 1);
        g.fillRoundedRect(pillX + 10 + k * 11, pillY + 37, 8, 6, 2);
        g.lineStyle(1, lit ? 0xbbf7d0 : 0x8a6418, 0.9);
        g.strokeRoundedRect(pillX + 10 + k * 11, pillY + 37, 8, 6, 2);
      }
      const bossPct = Math.round((data.bossCharge ?? 0) * 100);
      this.bossText
        .setPosition(pillX + 10, pillY + 47)
        .setText(data.bossAlive ? `WARDEN +${bossPct}%` : 'EXIT PORTAL OPEN!')
        .setColor(data.bossAlive ? '#fca5a5' : '#86efac')
        .setVisible(true);
      this.questText
        .setPosition(pillX + 10, pillY + 61)
        .setWordWrapWidth(pillW - 20)
        .setText(data.quest || 'Shatter the altars & defeat the Warden.');
    } else {
      this.genText.setVisible(false);
      this.bossText.setVisible(false);
      this.questText
        .setPosition(pillX + 10, pillY + 25)
        .setWordWrapWidth(pillW - 20)
        .setText(data.quest || 'Explore Hearthwatch or test skills on the Guild dummies!');
    }

    // ---- Bottom-Center Storybook Action / Spell Hotbar (Desktop & Tablet) ----
    const showHotbar = !compact;
    const slotW = 46;
    const slotH = 38;
    const gap = 5;
    const totalBarW = HOTBAR_DEFS.length * slotW + (HOTBAR_DEFS.length - 1) * gap + 14;
    const barX = Math.round((GAME_WIDTH - totalBarW) / 2);
    const barY = GAME_HEIGHT - slotH - 12;

    if (showHotbar) {
      this.drawCard(g, barX, barY - 4, totalBarW, slotH + 8, 12);
    }

    for (let i = 0; i < HOTBAR_DEFS.length; i++) {
      const s = this.hotbarSlots[i];
      const def = HOTBAR_DEFS[i];
      if (!showHotbar) {
        s.keyTxt.setVisible(false);
        s.lblTxt.setVisible(false);
        continue;
      }
      const sx = barX + 7 + i * (slotW + gap);
      const sy = barY;
      g.fillStyle(0x2f2319, 0.96);
      g.fillRoundedRect(sx, sy, slotW, slotH, 8);
      g.lineStyle(1.5, def.accent, 0.85);
      g.strokeRoundedRect(sx, sy, slotW, slotH, 8);
      // Top keycap pill
      g.fillStyle(0x16100b, 0.9);
      g.fillRoundedRect(sx + 8, sy + 3, slotW - 16, 13, 4);

      s.keyTxt.setPosition(sx + slotW / 2, sy + 4).setVisible(true);
      s.lblTxt.setPosition(sx + slotW / 2, sy + 20).setVisible(true);
    }
  }
}
