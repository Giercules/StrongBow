import './studioArcade.css';
import { touchState, TOUCH_BUTTONS, type TouchButton, type TouchPref } from './touchState';

type GameLike = {
  scene: {
    isActive: (key: string) => boolean;
    stop: (key: string) => void;
    start: (key: string) => void;
  };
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

function bindHold(btn: HTMLButtonElement, name: TouchButton): void {
  // Hold-aware buttons capture the pointer so a thumb that rolls slightly off the
  // button keeps holding (critical for hold-ABIL summon / song radials).
  const capture = name === 'ability';
  let pid: number | null = null;
  const down = (ev: PointerEvent): void => {
    ev.preventDefault();
    if (capture) {
      pid = ev.pointerId;
      try {
        btn.setPointerCapture(ev.pointerId);
      } catch {
        /* capture unsupported */
      }
    }
    btn.classList.add('held');
    touchState.setButton(name, true);
  };
  const up = (ev: PointerEvent): void => {
    if (capture && pid !== null && ev.pointerId !== pid) return;
    ev.preventDefault();
    pid = null;
    btn.classList.remove('held');
    touchState.setButton(name, false);
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  if (!capture) btn.addEventListener('pointerleave', up);
  btn.addEventListener('contextmenu', (ev) => ev.preventDefault());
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
    <nav class="sa-topbar" aria-label="StudioArcade navigation">
      <button type="button" class="sa-btn sa-btn-arcade" id="sa-arcade-btn" aria-label="Back to arcade">← ARCADE</button>
      <button type="button" class="sa-btn sa-btn-menu" id="sa-menu-btn" aria-label="Return to game menu">☰ MENU</button>
      <button type="button" class="sa-btn sa-btn-controls" id="sa-controls-btn" aria-label="Controls and how to play">? CONTROLS</button>
    </nav>
    <div id="sa-controls-overlay" role="dialog" aria-modal="true" aria-labelledby="sa-controls-title">
      <div class="sa-panel">
        <h2 id="sa-controls-title">How to Play</h2>
        <h3>KEYBOARD &amp; MOUSE</h3>
        <ul>
          <li>Move with <b>WASD</b> (P1) or the <b>Arrow keys</b> (P2).</li>
          <li>Hold <b>Left mouse</b> to walk toward the cursor. <b>Right mouse</b> attacks; double right-click casts magic.</li>
          <li><b>Z</b> attack · <b>Q</b> magic · <b>E</b> use / interact · <b>Space</b> dodge · <b>F</b> class ability.</li>
          <li>Necromancer, Bard &amp; Arcanist: <b>hold F</b> + WASD to pick a summon / song, release to confirm. Tap F to repeat the last pick.</li>
          <li><b>R</b> secondary skill · <b>C</b> tertiary skill · <b>V</b> ultimate · <b>T</b> steal.</li>
          <li><b>I</b> inventory (drink potions from the bag) · <b>O</b> settings · <b>H</b> manual · <b>Esc</b> close / quit.</li>
        </ul>
        <h3>TABLET TOUCH</h3>
        <ul>
          <li>Left stick moves. Right stick aims and looses the bow / swings toward that direction.</li>
          <li><b>ATK</b> attack · <b>MAG</b> magic · <b>USE</b> interact · <b>DASH</b> dodge · <b>POT</b> drink a health potion.</li>
          <li><b>ABIL</b> class ability. <b>Necromancer:</b> tap ABIL to open the summon wheel, then tap a skeleton (TANK, ARCHER, MAGE, THIEF, or BEAST at Lv 8+). Or <b>hold ABIL</b>, steer the left stick to a wedge, and release to raise it. <b>Bard</b> songs and <b>Arcanist</b> familiars work the same way.</li>
          <li>While a wheel is open, tap its center to confirm the highlighted choice (Necromancer Lv 8+: the center binds a BEAST), tap ABIL again to confirm it, or tap outside the wheel to close it.</li>
          <li><b>SKILL</b> secondary skill (Lv 8) · <b>SK2</b> tertiary skill (Lv 13) · <b>ULT</b> ultimate (Lv 16). These buttons appear once the skill unlocks.</li>
          <li><b>BAG</b> opens and closes your inventory and gear · <b>STEAL</b> (Thief) pickpockets.</li>
          <li>Touch controls appear automatically on tablets and can be forced on or off below.</li>
        </ul>
        <h3>GAMEPAD</h3>
        <ul>
          <li>Left stick / D-Pad moves · <b>A</b> attack · <b>X</b> magic · <b>B</b> use · <b>Y</b> dodge · <b>RB</b> ability.</li>
          <li><b>Hold RB</b> + left stick opens the Necromancer summon, Bard song, and Arcanist familiar wheels · <b>LB</b> bag · <b>LT</b> secondary skill · <b>RT</b> steal.</li>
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
        <div class="sa-extra">
          <button type="button" data-act="inventory" class="sa-bag" aria-label="Bag and inventory">BAG</button>
          <button type="button" data-act="steal" class="sa-steal" aria-label="Steal" hidden>STEAL</button>
          <button type="button" data-act="secondary" class="sa-skill" aria-label="Secondary skill" hidden>SKILL</button>
          <button type="button" data-act="tertiary" class="sa-skill2" aria-label="Tertiary skill" hidden>SK2</button>
          <button type="button" data-act="ultimate" class="sa-ult" aria-label="Ultimate" hidden>ULT</button>
          <button type="button" data-act="ability" class="sa-abil" aria-label="Class ability">ABIL</button>
        </div>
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
  const menuBtn = root.querySelector<HTMLButtonElement>('#sa-menu-btn')!;
  const controlsBtn = root.querySelector<HTMLButtonElement>('#sa-controls-btn')!;
  const overlay = root.querySelector<HTMLElement>('#sa-controls-overlay')!;
  const closeBtn = root.querySelector<HTMLButtonElement>('#sa-controls-close')!;
  const touchPad = root.querySelector<HTMLElement>('#sa-touch')!;
  const prefRow = root.querySelector<HTMLElement>('#sa-touch-pref')!;

  arcadeBtn.addEventListener('click', () => {
    window.location.href = ARCADE_HREF;
  });

  menuBtn.addEventListener('click', () => {
    const g = game();
    if (!g) return;
    setOverlay(false);
    for (const k of ['DungeonScene', 'HudScene', 'LeftPanelScene', 'CharacterSelectScene', 'LevelSelectScene', 'ForgeScene']) {
      if (g.scene.isActive(k)) g.scene.stop(k);
    }
    if (!g.scene.isActive('MenuScene')) g.scene.start('MenuScene');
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
    const name = btn.dataset.act as TouchButton;
    if (TOUCH_BUTTONS.includes(name)) bindHold(btn, name);
  });

  const extraBtns = {
    steal: root.querySelector<HTMLButtonElement>('.sa-steal')!,
    secondary: root.querySelector<HTMLButtonElement>('.sa-skill')!,
    tertiary: root.querySelector<HTMLButtonElement>('.sa-skill2')!,
    ultimate: root.querySelector<HTMLButtonElement>('.sa-ult')!,
  };

  const setShown = (btn: HTMLButtonElement, shown: boolean): void => {
    if (btn.hidden === !shown) return;
    btn.hidden = !shown;
    if (!shown) {
      btn.classList.remove('held');
      const name = btn.dataset.act as TouchButton;
      touchState.setButton(name, false);
    }
  };

  // While an in-game window is open the sticks fade out (they would cover e.g. the
  // inventory CLOSE button); the button cluster stays so BAG can close the bag.
  const sticks = [moveStick, aimStick];

  const tick = (): void => {
    const overlayOpen = overlay.classList.contains('open');
    const show = inGameplay() && touchState.shouldShow() && !overlayOpen;
    touchPad.classList.toggle('visible', show);
    touchState.setVisible(show);
    const modal = show && touchState.isModalOpen();
    touchPad.classList.toggle('modal-open', modal);
    sticks.forEach((st) => {
      st.style.visibility = modal ? 'hidden' : '';
      st.style.pointerEvents = modal ? 'none' : '';
    });
    if (modal) {
      touchState.setMove(0, 0);
      touchState.setAim(0, 0);
    }
    if (show) {
      const info = touchState.heroInfo();
      setShown(extraBtns.steal, info?.classId === 'thief');
      setShown(extraBtns.secondary, !!info?.secondary);
      setShown(extraBtns.tertiary, !!info?.tertiary);
      setShown(extraBtns.ultimate, !!info?.ultimate);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
