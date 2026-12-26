import Phaser from 'phaser';
import { CLASS_HUD_COLORS } from '../core/constants';
import { HEROES, ALL_CLASSES } from '../data/heroes';
import { audio } from '../systems/AudioSystem';
import { DioramaEngine } from '../rendering3d/DioramaEngine';
import { MenuPad } from '../ui/MenuPad';
import type { HeroClassId } from '../core/types';
import '../ui/heroSelect.css';

interface HeroCardVisual {
  accentHex: string;
  bgGrad: string;
  weaponLabel: string;
  weaponEmoji: string;
  emblemSvg: string;
}

const HERO_VISUALS: Record<HeroClassId, HeroCardVisual> = {
  vanguard: {
    accentHex: '#2563eb',
    bgGrad: 'radial-gradient(circle at 50% 30%, #93c5fd 0%, #3b82f6 55%, #1d4ed8 100%)',
    weaponLabel: 'Broadsword & Shield',
    weaponEmoji: '⚔️',
    emblemSvg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M32 7L51 15V31C51 44.5 42.5 53.5 32 58C21.5 53.5 13 44.5 13 31V15L32 7Z" fill="#eff6ff" stroke="#1e3a8a" stroke-width="3.5"/>
      <path d="M32 12L46 18V31C46 41.2 39.8 48.2 32 52C24.2 48.2 18 41.2 18 31V18L32 12Z" fill="#3b82f6"/>
      <path d="M32 17V47M21 30H43" stroke="#fde047" stroke-width="5" stroke-linecap="round"/>
    </svg>`,
  },
  thief: {
    accentHex: '#059669',
    bgGrad: 'radial-gradient(circle at 50% 30%, #6ee7b7 0%, #10b981 55%, #047857 100%)',
    weaponLabel: 'Twin Daggers',
    weaponEmoji: '🗡️',
    emblemSvg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M49 11L25 35L29 39L53 15L49 11Z" fill="#f8fafc" stroke="#064e3b" stroke-width="3" stroke-linejoin="round"/>
      <path d="M15 11L39 35L35 39L11 15L15 11Z" fill="#e2e8f0" stroke="#064e3b" stroke-width="3" stroke-linejoin="round"/>
      <path d="M21 35L29 43M17 47L25 39" stroke="#f59e0b" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M43 35L35 43M47 47L39 39" stroke="#f59e0b" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="32" cy="18" r="4" fill="#fde047"/>
    </svg>`,
  },
  arcanist: {
    accentHex: '#7c3aed',
    bgGrad: 'radial-gradient(circle at 50% 30%, #d8b4fe 0%, #8b5cf6 55%, #5b21b6 100%)',
    weaponLabel: 'Arcane Staff',
    weaponEmoji: '🔮',
    emblemSvg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M18 53L39 27" stroke="#92400e" stroke-width="5.5" stroke-linecap="round"/>
      <polygon points="43,10 52,22 43,34 34,22" fill="#38bdf8" stroke="#fef08a" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="43" cy="22" r="4" fill="#ffffff"/>
      <path d="M24 16L26 21L31 23L26 25L24 30L22 25L17 23L22 21L24 16Z" fill="#fde047"/>
    </svg>`,
  },
  warden: {
    accentHex: '#16a34a',
    bgGrad: 'radial-gradient(circle at 50% 30%, #bef264 0%, #22c55e 55%, #15803d 100%)',
    weaponLabel: 'StrongBow',
    weaponEmoji: '🏹',
    emblemSvg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M22 12C40 16 46 28 46 32C46 36 40 48 22 52" stroke="#92400e" stroke-width="5.5" stroke-linecap="round"/>
      <line x1="22" y1="13" x2="22" y2="51" stroke="#fef3c7" stroke-width="2.5"/>
      <line x1="14" y1="32" x2="52" y2="32" stroke="#fde047" stroke-width="4" stroke-linecap="round"/>
      <polygon points="55,32 45,26 45,38" fill="#fef08a"/>
    </svg>`,
  },
  necromancer: {
    accentHex: '#0284c7',
    bgGrad: 'radial-gradient(circle at 50% 30%, #67e8f9 0%, #6366f1 55%, #312e81 100%)',
    weaponLabel: 'Soul Grimoire',
    weaponEmoji: '💀',
    emblemSvg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="28" r="16" fill="#f1f5f9" stroke="#1e1b4b" stroke-width="3.5"/>
      <rect x="24" y="40" width="16" height="10" rx="3" fill="#f1f5f9" stroke="#1e1b4b" stroke-width="3"/>
      <circle cx="26" cy="27" r="4" fill="#06b6d4"/>
      <circle cx="38" cy="27" r="4" fill="#06b6d4"/>
      <path d="M29 45V50M35 45V50" stroke="#1e1b4b" stroke-width="2.5"/>
      <circle cx="48" cy="15" r="4" fill="#67e8f9"/>
    </svg>`,
  },
  bard: {
    accentHex: '#e11d48',
    bgGrad: 'radial-gradient(circle at 50% 30%, #fda4af 0%, #f43f5e 55%, #be123c 100%)',
    weaponLabel: 'Battle Lute',
    weaponEmoji: '🎵',
    emblemSvg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M26 46V18L48 13V41" stroke="#fde047" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <ellipse cx="21" cy="46" rx="8" ry="6" fill="#fffbeb" stroke="#881337" stroke-width="3"/>
      <ellipse cx="43" cy="41" rx="8" ry="6" fill="#fffbeb" stroke="#881337" stroke-width="3"/>
      <path d="M26 26L48 21" stroke="#fde047" stroke-width="4"/>
    </svg>`,
  },
  druid: {
    accentHex: '#65a30d',
    bgGrad: 'radial-gradient(circle at 50% 30%, #d9f99d 0%, #65a30d 55%, #3f6212 100%)',
    weaponLabel: 'Wild Staff',
    weaponEmoji: '🌿',
    emblemSvg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M16 48C16 26 30 14 50 14C50 34 38 48 16 48Z" fill="#bef264" stroke="#365314" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M16 48L44 20" stroke="#365314" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M28 36H38M24 40V30" stroke="#365314" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="20" cy="20" r="4" fill="#fde047"/>
    </svg>`,
  },
};

export class CharacterSelectScene extends Phaser.Scene {
  private twoPlayer = false;
  private picking = 1;
  private cursor = 0;
  private pad?: MenuPad;
  private rootEl: HTMLElement | null = null;
  private cardEls: HTMLButtonElement[] = [];
  private titleEl: HTMLElement | null = null;
  private p2PillEl: HTMLElement | null = null;
  private heroNameEl: HTMLElement | null = null;
  private roleBadgeEl: HTMLElement | null = null;
  private weaponBadgeEl: HTMLElement | null = null;
  private blurbEl: HTMLElement | null = null;
  private sigEl: HTMLElement | null = null;
  private playBtns: HTMLButtonElement[] = [];
  private statFills: Record<'hp' | 'atk' | 'mag' | 'spd', { fill: HTMLElement; val: HTMLElement }> | null = null;
  private launching = false;

  constructor() {
    super('CharacterSelectScene');
  }

  create(): void {
    this.twoPlayer = this.registry.get('twoPlayer') ?? false;
    this.picking = 1;
    this.cursor = 0;
    this.launching = false;
    this.pad = new MenuPad(this);

    audio.unlock();
    audio.playMusic('menu');

    // Fully transparent Phaser camera so the full-bleed 3D Hearthwatch toy-diorama shines through
    this.cameras.main.transparent = true;
    this.cameras.main.fadeIn(180, 255, 248, 230);

    const engine = DioramaEngine.get();
    engine.setMode('hero-select');
    engine.setHeroSelectClass(ALL_CLASSES[this.cursor]);

    this.mountOverlay();
    this.syncSelectionUI();

    const kb = this.input.keyboard!;
    kb.on('keydown-LEFT', () => this.move(-1));
    kb.on('keydown-A', () => this.move(-1));
    kb.on('keydown-RIGHT', () => this.move(1));
    kb.on('keydown-D', () => this.move(1));
    kb.on('keydown-ENTER', () => this.confirmCurrent());
    kb.on('keydown-SPACE', () => this.confirmCurrent());
    const numKeys = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN'];
    for (let n = 1; n <= Math.min(ALL_CLASSES.length, numKeys.length); n++) {
      kb.on(`keydown-${numKeys[n - 1]}`, () => this.selectIndex(n - 1));
    }

    this.events.once('shutdown', () => this.unmountOverlay());
    this.events.once('destroy', () => this.unmountOverlay());
  }

  update(): void {
    if (!this.pad || this.launching) return;
    this.pad.poll();
    if (this.pad.left() || this.pad.up()) this.move(-1);
    if (this.pad.right() || this.pad.down()) this.move(1);
    if (this.pad.confirm()) this.confirmCurrent();
  }

  private mountOverlay(): void {
    this.unmountOverlay();

    const root = document.createElement('div');
    root.id = 'sb-hero-select';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Choose Your Hero');

    const cardsHtml = ALL_CLASSES.map((cls, idx) => {
      const def = HEROES[cls];
      const vis = HERO_VISUALS[cls];
      return `
        <button type="button" class="sb-hs-card" data-hero-idx="${idx}" data-hero-id="${cls}" aria-pressed="false">
          <span class="sb-hs-star" aria-hidden="true">★</span>
          <span class="sb-hs-card-key" aria-hidden="true">${idx + 1}</span>
          <div class="sb-hs-card-art" style="background: ${vis.bgGrad}">
            ${vis.emblemSvg}
          </div>
          <span class="sb-hs-card-name">${def.name}</span>
          <span class="sb-hs-card-role" style="background: ${vis.accentHex}">${def.role}</span>
        </button>
      `;
    }).join('');

    root.innerHTML = `
      <header class="sb-hs-header">
        <div class="sb-hs-banner">
          <span class="sb-hs-banner-icon" aria-hidden="true">🛡️</span>
          <h1 class="sb-hs-title" id="sb-hs-title">CHOOSE YOUR HERO</h1>
          <span class="sb-hs-p2-pill" id="sb-hs-p2-pill">P2 PICK</span>
        </div>
      </header>

      <div class="sb-hs-main">
        <div class="sb-hs-stage" id="sb-hs-stage" aria-label="3D Hero Preview — drag to spin">
          <div class="sb-hs-drag-hint">↻ Drag to spin hero</div>
        </div>

        <section class="sb-hs-detail" aria-live="polite">
          <div class="sb-hs-detail-top">
            <div class="sb-hs-name-wrap">
              <h2 class="sb-hs-hero-name" id="sb-hs-hero-name">Vanguard</h2>
              <div class="sb-hs-badges">
                <span class="sb-hs-role-badge" id="sb-hs-role-badge">TANK</span>
                <span class="sb-hs-weapon-badge" id="sb-hs-weapon-badge">⚔️ Broadsword &amp; Shield</span>
              </div>
            </div>
          </div>

          <p class="sb-hs-blurb" id="sb-hs-blurb"></p>

          <div class="sb-hs-stats">
            <div class="sb-hs-stat">
              <div class="sb-hs-stat-head"><span>❤️ HP</span><span class="sb-hs-stat-val" id="sb-stat-hp-val">120</span></div>
              <div class="sb-hs-stat-track"><div class="sb-hs-stat-fill hp" id="sb-stat-hp-fill"></div></div>
            </div>
            <div class="sb-hs-stat">
              <div class="sb-hs-stat-head"><span>⚔️ ATK</span><span class="sb-hs-stat-val" id="sb-stat-atk-val">14</span></div>
              <div class="sb-hs-stat-track"><div class="sb-hs-stat-fill atk" id="sb-stat-atk-fill"></div></div>
            </div>
            <div class="sb-hs-stat">
              <div class="sb-hs-stat-head"><span>✨ MAG</span><span class="sb-hs-stat-val" id="sb-stat-mag-val">40</span></div>
              <div class="sb-hs-stat-track"><div class="sb-hs-stat-fill mag" id="sb-stat-mag-fill"></div></div>
            </div>
            <div class="sb-hs-stat">
              <div class="sb-hs-stat-head"><span>⚡ SPD</span><span class="sb-hs-stat-val" id="sb-stat-spd-val">130</span></div>
              <div class="sb-hs-stat-track"><div class="sb-hs-stat-fill spd" id="sb-stat-spd-fill"></div></div>
            </div>
          </div>

          <div class="sb-hs-sig">
            <span class="sb-hs-sig-star" aria-hidden="true">★</span>
            <span id="sb-hs-sig-text"></span>
          </div>

          <button type="button" class="sb-hs-play-btn" data-action="play">PLAY!</button>
        </section>
      </div>

      <div class="sb-hs-roster-wrap">
        <div class="sb-hs-roster" role="listbox" aria-label="Hero classes">
          ${cardsHtml}
        </div>
      </div>

      <div class="sb-hs-mobile-play">
        <button type="button" class="sb-hs-play-btn" data-action="play">PLAY!</button>
      </div>
    `;

    document.body.appendChild(root);
    this.rootEl = root;

    this.titleEl = root.querySelector('#sb-hs-title');
    this.p2PillEl = root.querySelector('#sb-hs-p2-pill');
    this.heroNameEl = root.querySelector('#sb-hs-hero-name');
    this.roleBadgeEl = root.querySelector('#sb-hs-role-badge');
    this.weaponBadgeEl = root.querySelector('#sb-hs-weapon-badge');
    this.blurbEl = root.querySelector('#sb-hs-blurb');
    this.sigEl = root.querySelector('#sb-hs-sig-text');
    this.cardEls = Array.from(root.querySelectorAll<HTMLButtonElement>('.sb-hs-card'));
    this.playBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-action="play"]'));
    this.statFills = {
      hp:  { fill: root.querySelector('#sb-stat-hp-fill')!,  val: root.querySelector('#sb-stat-hp-val')! },
      atk: { fill: root.querySelector('#sb-stat-atk-fill')!, val: root.querySelector('#sb-stat-atk-val')! },
      mag: { fill: root.querySelector('#sb-stat-mag-fill')!, val: root.querySelector('#sb-stat-mag-val')! },
      spd: { fill: root.querySelector('#sb-stat-spd-fill')!, val: root.querySelector('#sb-stat-spd-val')! },
    };

    // Card clicks: select hero immediately; double-click launches
    this.cardEls.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        this.selectIndex(idx);
      });
      btn.addEventListener('dblclick', () => {
        this.selectIndex(idx);
        this.confirmCurrent();
      });
    });

    // Big bright green PLAY! buttons
    this.playBtns.forEach((btn) => {
      btn.addEventListener('click', () => this.confirmCurrent());
    });

    // Interactive drag-to-spin on the open 3D hero turntable stage
    const stage = root.querySelector<HTMLElement>('#sb-hs-stage')!;
    let dragging = false;
    let lastX = 0;
    stage.addEventListener('pointerdown', (ev) => {
      dragging = true;
      lastX = ev.clientX;
      try { stage.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    });
    stage.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - lastX;
      lastX = ev.clientX;
      DioramaEngine.get().nudgeHeroSelectRotation(dx * 0.012);
    });
    const endDrag = (ev: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try { stage.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
  }

  private unmountOverlay(): void {
    if (this.rootEl) {
      this.rootEl.remove();
      this.rootEl = null;
    }
    this.cardEls = [];
    this.playBtns = [];
    this.statFills = null;
  }

  private move(delta: number): void {
    if (this.launching) return;
    const next = Phaser.Math.Wrap(this.cursor + delta, 0, ALL_CLASSES.length);
    this.selectIndex(next);
  }

  private selectIndex(idx: number): void {
    if (this.launching || idx < 0 || idx >= ALL_CLASSES.length) return;
    if (this.cursor !== idx) {
      this.cursor = idx;
      audio.sfx('ui_move');
      DioramaEngine.get().setHeroSelectClass(ALL_CLASSES[this.cursor]);
    }
    this.syncSelectionUI();
  }

  private syncSelectionUI(): void {
    const cls = ALL_CLASSES[this.cursor];
    const def = HEROES[cls];
    const vis = HERO_VISUALS[cls];
    const accentHex = '#' + (CLASS_HUD_COLORS[cls] ?? 0x3b82f6).toString(16).padStart(6, '0');

    if (this.titleEl) {
      if (this.twoPlayer) {
        this.titleEl.textContent = this.picking === 1 ? 'PLAYER 1 — CHOOSE YOUR HERO' : 'PLAYER 2 — CHOOSE YOUR HERO';
      } else {
        this.titleEl.textContent = 'CHOOSE YOUR HERO';
      }
    }
    if (this.p2PillEl) {
      this.p2PillEl.classList.toggle('visible', this.twoPlayer && this.picking === 2);
    }

    if (this.heroNameEl) this.heroNameEl.textContent = def.name;
    if (this.roleBadgeEl) {
      this.roleBadgeEl.textContent = def.role.toUpperCase();
      this.roleBadgeEl.style.background = vis.accentHex || accentHex;
    }
    if (this.weaponBadgeEl) {
      this.weaponBadgeEl.textContent = `${vis.weaponEmoji} ${vis.weaponLabel}`;
    }
    if (this.blurbEl) this.blurbEl.textContent = def.blurb;
    if (this.sigEl) this.sigEl.textContent = def.signature;

    if (this.statFills) {
      const pct = (v: number, max: number) => `${Math.max(12, Math.min(100, Math.round((v / max) * 100)))}%`;
      this.statFills.hp.val.textContent = String(def.base.maxHealth);
      this.statFills.hp.fill.style.width = pct(def.base.maxHealth, 125);

      this.statFills.atk.val.textContent = String(def.base.damage);
      this.statFills.atk.fill.style.width = pct(def.base.damage, 16);

      this.statFills.mag.val.textContent = String(def.base.maxMana);
      this.statFills.mag.fill.style.width = pct(def.base.maxMana, 115);

      this.statFills.spd.val.textContent = String(def.base.speed);
      this.statFills.spd.fill.style.width = pct(def.base.speed, 160);
    }

    const playLabel = this.twoPlayer && this.picking === 1 ? 'NEXT: PLAYER 2 →' : 'PLAY!';
    this.playBtns.forEach((b) => {
      b.textContent = playLabel;
    });

    this.cardEls.forEach((btn, idx) => {
      const isSelected = idx === this.cursor;
      btn.classList.toggle('selected', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      if (isSelected) {
        btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    });
  }

  private confirmCurrent(): void {
    if (this.launching) return;
    const cls = ALL_CLASSES[this.cursor];
    audio.sfx('ui_select');

    if (this.picking === 1) {
      this.registry.set('p1Class', cls);
      if (this.twoPlayer) {
        this.picking = 2;
        this.syncSelectionUI();
        return;
      }
    } else {
      this.registry.set('p2Class', cls);
    }

    this.launching = true;
    this.unmountOverlay();
    this.scene.start('DungeonScene');
  }
}
