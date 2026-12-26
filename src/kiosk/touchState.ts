/** Shared tablet / kiosk touch-control state. HTML overlay writes; DungeonScene reads. */

export type TouchPref = 'auto' | 'on' | 'off';

export interface TouchAxes {
  x: number;
  y: number;
}

/** Every on-screen button. `ability` is hold-aware (Necromancer / Bard / Arcanist radials). */
export type TouchButton =
  | 'attack'
  | 'magic'
  | 'use'
  | 'dash'
  | 'potion'
  | 'ability'
  | 'secondary'
  | 'tertiary'
  | 'ultimate'
  | 'steal'
  | 'inventory';

export const TOUCH_BUTTONS: TouchButton[] = [
  'attack',
  'magic',
  'use',
  'dash',
  'potion',
  'ability',
  'secondary',
  'tertiary',
  'ultimate',
  'steal',
  'inventory',
];

export type TouchFrame = {
  move: TouchAxes;
  aim: TouchAxes;
} & Record<TouchButton, boolean>;

/** What the touch overlay needs to know about the current P1 hero (published by DungeonScene). */
export interface TouchHeroInfo {
  classId: string;
  secondary: boolean;
  tertiary: boolean;
  ultimate: boolean;
}

const PREF_KEY = 'sb_touch_controls';

const emptyButtons = (): Record<TouchButton, boolean> => ({
  attack: false,
  magic: false,
  use: false,
  dash: false,
  potion: false,
  ability: false,
  secondary: false,
  tertiary: false,
  ultimate: false,
  steal: false,
  inventory: false,
});

const emptyFrame = (): TouchFrame => ({
  move: { x: 0, y: 0 },
  aim: { x: 0, y: 0 },
  ...emptyButtons(),
});

class TouchState {
  private frame = emptyFrame();
  private prev = emptyFrame();
  /** Latched edges so a tap that starts and ends between two game frames is never lost. */
  private pressLatch = emptyButtons();
  private releaseLatch = emptyButtons();
  /** Presses that began on the touch overlay (vs. keyboard), for tap-vs-hold menus. */
  private touchOrigin = emptyButtons();
  private visible = false;
  private hero: TouchHeroInfo | null = null;
  private modalOpen = false;
  /** Monotonic counter bumped whenever a radial option is tapped on the canvas. */
  radialTapSeq = 0;
  radialTapId: string | null = null;

  isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      navigator.maxTouchPoints > 0 ||
      window.matchMedia('(pointer: coarse)').matches ||
      'ontouchstart' in window
    );
  }

  pref(): TouchPref {
    try {
      const v = localStorage.getItem(PREF_KEY);
      if (v === 'on' || v === 'off' || v === 'auto') return v;
    } catch {
      /* storage unavailable */
    }
    return 'auto';
  }

  setPref(pref: TouchPref): void {
    try {
      localStorage.setItem(PREF_KEY, pref);
    } catch {
      /* storage unavailable */
    }
  }

  /** Whether on-screen sticks should appear during gameplay. */
  shouldShow(): boolean {
    const pref = this.pref();
    if (pref === 'on') return true;
    if (pref === 'off') return false;
    return this.isTouchDevice();
  }

  setVisible(v: boolean): void {
    this.visible = v;
    if (!v) this.reset();
  }

  isVisible(): boolean {
    return this.visible;
  }

  setMove(x: number, y: number): void {
    this.frame.move.x = x;
    this.frame.move.y = y;
  }

  setAim(x: number, y: number): void {
    this.frame.aim.x = x;
    this.frame.aim.y = y;
  }

  setButton(name: TouchButton, down: boolean): void {
    if (down && !this.frame[name]) {
      this.pressLatch[name] = true;
      this.touchOrigin[name] = true;
    }
    if (!down && this.frame[name]) this.releaseLatch[name] = true;
    this.frame[name] = down;
  }

  /** Current held state for this game frame. */
  consume(): TouchFrame {
    return this.frame;
  }

  isDown(name: TouchButton): boolean {
    return this.visible && this.frame[name];
  }

  justPressed(name: TouchButton): boolean {
    if (!this.visible) return false;
    return this.pressLatch[name] || (this.frame[name] && !this.prev[name]);
  }

  justReleased(name: TouchButton): boolean {
    if (!this.visible) return false;
    return this.releaseLatch[name] || (!this.frame[name] && this.prev[name]);
  }

  /** Call once at the end of the scene update so edges are seen by menus and gameplay alike. */
  endFrame(): void {
    this.prev = {
      ...this.frame,
      move: { ...this.frame.move },
      aim: { ...this.frame.aim },
    };
    this.pressLatch = emptyButtons();
    this.releaseLatch = emptyButtons();
  }

  reset(): void {
    this.frame = emptyFrame();
    this.prev = emptyFrame();
    this.pressLatch = emptyButtons();
    this.releaseLatch = emptyButtons();
  }

  setHeroInfo(info: TouchHeroInfo | null): void {
    this.hero = info;
  }

  heroInfo(): TouchHeroInfo | null {
    return this.hero;
  }

  /** True while an in-game window (inventory, shop, dialogue...) is open. */
  setModalOpen(v: boolean): void {
    this.modalOpen = v;
  }

  isModalOpen(): boolean {
    return this.modalOpen;
  }
}

export const touchState = new TouchState();
