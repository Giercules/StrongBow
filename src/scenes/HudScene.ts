import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, HUD_REGISTRY_KEY } from '../core/constants';
import { GauntletHUD } from '../ui/GauntletHUD';
import type { HudRegistryData } from '../core/types';

// Parallel full-viewport transparent overlay rendering the floating Storybook Toy-Diorama HUD.
export class HudScene extends Phaser.Scene {
  private hud!: GauntletHUD;

  constructor() {
    super('HudScene');
  }

  create(): void {
    this.layoutViewport();
    this.hud = new GauntletHUD(this);
    this.game.events.on('viewportresize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.game.events.off('viewportresize', this.onResize, this);
    });
  }

  private onResize(): void {
    this.layoutViewport();
    this.hud?.relayout();
  }

  private layoutViewport(): void {
    this.cameras.main.setViewport(0, 0, GAME_WIDTH, GAME_HEIGHT);
    this.cameras.main.setScroll(0, 0);
  }

  update(): void {
    const data = this.registry.get(HUD_REGISTRY_KEY) as HudRegistryData | undefined;
    if (data) this.hud.update(data);
  }
}
