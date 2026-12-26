import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, LOG_REGISTRY_KEY } from '../core/constants';
import type { LogRegistryData, LogEntry } from '../core/types';

const FONT_BODY = '"Trebuchet MS", Georgia, system-ui, sans-serif';
const DPI = typeof window !== 'undefined' ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 2;

const KIND_COLOR: Record<LogEntry['kind'], string> = {
  grok: '#d8b4fe',
  event: '#fde68a',
  combat: '#fdba74',
  loot: '#86efac',
  system: '#cbd5e1',
};

// Compact, non-intrusive bottom-left floating Storybook Adventure Log pill (desktop/tablet only).
export class LeftPanelScene extends Phaser.Scene {
  private bg!: Phaser.GameObjects.Graphics;
  private headerTxt!: Phaser.GameObjects.Text;
  private logTxt!: Phaser.GameObjects.Text;
  private lastSig = '';

  constructor() {
    super('LeftPanelScene');
  }

  create(): void {
    this.layoutViewport();
    this.bg = this.add.graphics().setDepth(2);
    this.headerTxt = this.add
      .text(20, GAME_HEIGHT - 84, 'ADVENTURE LOG', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#fde68a',
      })
      .setDepth(4)
      .setResolution(DPI);
    this.logTxt = this.add
      .text(20, GAME_HEIGHT - 70, '', {
        fontFamily: FONT_BODY,
        fontSize: '9.5px',
        color: '#f5ebd6',
        wordWrap: { width: 214 },
        lineSpacing: 2,
      })
      .setDepth(4)
      .setResolution(DPI);
    this.game.events.on('viewportresize', this.layoutViewport, this);
    this.events.once('shutdown', () => {
      this.game.events.off('viewportresize', this.layoutViewport, this);
    });
  }

  private layoutViewport(): void {
    this.cameras.main.setViewport(0, 0, GAME_WIDTH, GAME_HEIGHT);
    this.cameras.main.setScroll(0, 0);
  }

  update(): void {
    const show = GAME_WIDTH >= 860;
    this.bg.setVisible(show);
    this.headerTxt.setVisible(show);
    this.logTxt.setVisible(show);
    if (!show) return;

    const data = this.registry.get(LOG_REGISTRY_KEY) as LogRegistryData | undefined;
    const entries = data?.entries ?? [];
    const recent = entries.slice(-2);
    const sig = recent.map((e) => e.text).join('|') + ':' + GAME_WIDTH;
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    const x = 10;
    const w = 232;
    const h = 76;
    const y = GAME_HEIGHT - h - 10;

    this.bg.clear();
    this.bg.fillStyle(0x0b0805, 0.38);
    this.bg.fillRoundedRect(x + 2, y + 3, w, h, 10);
    this.bg.fillStyle(0x211913, 0.8);
    this.bg.fillRoundedRect(x, y, w, h, 10);
    this.bg.lineStyle(2, 0x4a2f18, 0.95);
    this.bg.strokeRoundedRect(x, y, w, h, 10);
    this.bg.lineStyle(1.2, 0xe8bd55, 0.88);
    this.bg.strokeRoundedRect(x + 1.5, y + 1.5, w - 3, h - 3, 8.5);

    this.headerTxt.setPosition(x + 10, y + 7);
    const latest = recent[recent.length - 1];
    const body = recent
      .map((e) => `• ${e.text.length > 68 ? e.text.slice(0, 65) + '…' : e.text}`)
      .join('\n');
    this.logTxt
      .setPosition(x + 10, y + 21)
      .setColor(latest ? (KIND_COLOR[latest.kind] ?? '#f5ebd6') : '#f5ebd6')
      .setText(body || '• Welcome to Hearthwatch!');
  }
}
