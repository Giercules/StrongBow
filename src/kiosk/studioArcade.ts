import './studioArcade.css';
import { touchState, type TouchPref } from './touchState';

type GameLike = {
  scene: { isActive: (key: string) => boolean };
};

const ARCADE_HREF = '../index.html';

function game(): GameLike | undefined {
  return (window as unknown as { game?: GameLike }).game;
}

function inGameplay(): boolean {
  return !!game()?.scene.isActive('DungeonScene');
}

function bindStick(
  el: HTMLElement,
  knob: HTMLElement,
  onAxes: (x: number, y: number) => void
): void {
  let pid: number | null = null;

  const setKnob = (dx: number, dy: number): void => {
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  };

  const read = (ev: PointerEvent): void => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const max = r.width * 0.38;
    let dx = ev.clientX - cx;
    let dy = ev.clientY - cy;
    const mag = Math.hypot(dx, dy);
    if (mag > max && mag > 0) {
      dx = (dx / mag) * max;
      dy = (dy / mag) * max;
    }
    setKnob(dx, dy);
    const nx = mag < 8 ? 0 : dx / max;
    const ny = mag < 8 ? 0 : dy / max;
    onAxes(nx, ny);
  };

  const end = (ev: PointerEvent): void => {
    if (pid !== ev.pointerId) return;
    pid = null;
    try {
      el.releasePointerCapture(ev.pointerId);
    } catch {
      /* already released */
    }
    setKnob(0, 0);
    onAxes(0, 0);
  };

  el.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    pid = ev.pointerId;
    el.setPointerCapture(ev.pointerId);
    read(ev);
  });
  el.addEventListener('pointermove', (ev) => {
    if (pid !== ev.pointerId) return;
    ev.preventDefault();
    read(ev);
  });
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

function bindHold(btn: HTMLButtonElement, name: 'attack' | 'magic' | 'use' | 'dash' | 'potion'): void {
  const down = (ev: Event): void => {
    ev.preventDefault();
    btn.classList.add('held');
    touchState.setButton(name, true);
  };
  const up = (ev: Event): void => {
    ev.preventDefault();
    btn.classList.remove('held');
    touchState.setButton(name, false);
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('pointerleave', up);
}

function refreshTouchPrefButtons(root: HTMLElement): void {
  const pref = touchState.pref();
  root.querySelectorAll<HTMLButtonElement>('[data-touch-pref]').forEach((b) => {
    b.classList.toggle('active', b.dataset.touchPref === pref);
  });
}

/** Mount the StudioArcade HUD, Controls overlay, and tablet touch pad. */
export function mountStudioArcade(): void {
  if (document.getElementById('sa-kiosk')) return;

  const root = document.createElement('div');
  root.id = 'sa-kiosk';
  root.innerHTML = `
    <button type="button" class="sa-btn" id="sa-arcade-btn" aria-label="Back to arcade">← ARCADE</button>
    <button type="button" class="sa-btn" id="sa-controls-btn" aria-label="Controls and how to play">CONTROLS</button>
    <div id="sa-controls-overlay" role="dialog" aria-modal="true" aria-labelledby="sa-controls-title">
      <div class="sa-panel">
        <h2 id="sa-controls-title">How to Play</h2>
        <h3>KEYBOARD &amp; MOUSE</h3>
        <ul>
          <li>Move with <b>WASD</b> (P1) or the <b>Arrow keys</b> (P2).</li>
          <li>Hold <b>Left mouse</b> to walk toward the cursor. <b>Right mouse</b> attacks; double right-click casts magic.</li>
          <li><b>Z</b> attack · <b>Q</b> magic · <b>E</b> use / interact · <b>Space</b> dodge · <b>F</b> class ability.</li>
          <li><b>I</b> inventory (drink potions from the bag) · <b>O</b> settings · <b>H</b> manual · <b>Esc</b> close / quit.</li>
        </ul>
        <h3>TABLET TOUCH</h3>
        <ul>
          <li>Left stick moves. Right stick aims and looses the bow / swings toward that direction.</li>
          <li><b>ATK</b> attack · <b>MAG</b> magic · <b>USE</b> interact · <b>DASH</b> dodge · <b>POT</b> drink a health potion.</li>
          <li>Touch controls appear automatically on tablets and can be forced on or off below.</li>
        </ul>
        <h3>GAMEPAD</h3>
        <ul>
          <li>Left stick / D-Pad moves · <b>A</b> attack · <b>X</b> magic · <b>B</b> use · <b>Y</b> dodge · <b>RB</b> ability.</li>
        </ul>
        <h3>ON-SCREEN TOUCH CONTROLS</h3>
        <div class="sa-touch-row" id="sa-touch-pref">
          <button type="button" data-touch-pref="auto">AUTO</button>
          <button type="button" data-touch-pref="on">ON</button>
          <button type="button" data-touch-pref="off">OFF</button>
        </div>
        <button type="button" id="sa-controls-close">CLOSE</button>
      </div>
    </div>
    <div id="sa-touch" aria-hidden="true">
      <div class="sa-stick" id="sa-stick-move"><div class="knob"></div></div>
      <div class="sa-stick" id="sa-stick-aim"><div class="knob"></div></div>
      <div class="sa-actions">
        <button type="button" data-act="potion">POT</button>
        <button type="button" data-act="dash">DASH</button>
        <button type="button" data-act="use">USE</button>
        <button type="button" data-act="magic">MAG</button>
        <button type="button" data-act="attack">ATK</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  const arcadeBtn = root.querySelector<HTMLButtonElement>('#sa-arcade-btn')!;
  const controlsBtn = root.querySelector<HTMLButtonElement>('#sa-controls-btn')!;
  const overlay = root.querySelector<HTMLElement>('#sa-controls-overlay')!;
  const closeBtn = root.querySelector<HTMLButtonElement>('#sa-controls-close')!;
  const touchPad = root.querySelector<HTMLElement>('#sa-touch')!;
  const prefRow = root.querySelector<HTMLElement>('#sa-touch-pref')!;

  arcadeBtn.addEventListener('click', () => {
    window.location.href = ARCADE_HREF;
  });

  const setOverlay = (open: boolean): void => {
    overlay.classList.toggle('open', open);
  };
  controlsBtn.addEventListener('click', () => setOverlay(!overlay.classList.contains('open')));
  closeBtn.addEventListener('click', () => setOverlay(false));
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) setOverlay(false);
  });

  prefRow.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest('button[data-touch-pref]') as HTMLButtonElement | null;
    if (!btn) return;
    touchState.setPref(btn.dataset.touchPref as TouchPref);
    refreshTouchPrefButtons(prefRow);
  });
  refreshTouchPrefButtons(prefRow);

  const moveStick = root.querySelector<HTMLElement>('#sa-stick-move')!;
  const aimStick = root.querySelector<HTMLElement>('#sa-stick-aim')!;
  bindStick(moveStick, moveStick.querySelector('.knob')!, (x, y) => touchState.setMove(x, y));
  bindStick(aimStick, aimStick.querySelector('.knob')!, (x, y) => touchState.setAim(x, y));
  root.querySelectorAll<HTMLButtonElement>('.sa-actions button').forEach((btn) => {
    bindHold(btn, btn.dataset.act as 'attack' | 'magic' | 'use' | 'dash' | 'potion');
  });

  const tick = (): void => {
    const overlayOpen = overlay.classList.contains('open');
    const show = inGameplay() && touchState.shouldShow() && !overlayOpen;
    touchPad.classList.toggle('visible', show);
    touchState.setVisible(show);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
