/** Shared tablet / kiosk touch-control state. HTML overlay writes; DungeonScene reads. */

export type TouchPref = 'auto' | 'on' | 'off';

export interface TouchAxes {
  x: number;
  y: number;
}

export interface TouchFrame {
  move: TouchAxes;
  aim: TouchAxes;
  attack: boolean;
  magic: boolean;
  use: boolean;
  dash: boolean;
  potion: boolean;
}

const PREF_KEY = 'sb_touch_controls';

const emptyFrame = (): TouchFrame => ({
  move: { x: 0, y: 0 },
  aim: { x: 0, y: 0 },
  attack: false,
  magic: false,
  use: false,
  dash: false,
  potion: false,
});

class TouchState {
  private frame = emptyFrame();
  private prev = emptyFrame();
  private visible = false;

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

  setButton(name: 'attack' | 'magic' | 'use' | 'dash' | 'potion', down: boolean): void {
    this.frame[name] = down;
  }

  /** Current held state for this game frame. */
  consume(): TouchFrame {
    return this.frame;
  }

  justPressed(name: 'magic' | 'use' | 'dash' | 'potion'): boolean {
    return this.frame[name] && !this.prev[name];
  }

  /** Call at the end of the gameplay input tick so justPressed is edge-triggered. */
  endFrame(): void {
    this.prev = {
      move: { ...this.frame.move },
      aim: { ...this.frame.aim },
      attack: this.frame.attack,
      magic: this.frame.magic,
      use: this.frame.use,
      dash: this.frame.dash,
      potion: this.frame.potion,
    };
  }

  reset(): void {
    this.frame = emptyFrame();
    this.prev = emptyFrame();
  }
}

export const touchState = new TouchState();
