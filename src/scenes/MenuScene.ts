import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../core/constants';
import { C } from '../rendering/Palette';
import { makeButton } from '../ui/uiHelpers';
import { MenuPad, FocusList } from '../ui/MenuPad';
import { getServerUrl, setServerUrl, shouldReachGameServer } from '../net/serverConfig';
import { audio } from '../systems/AudioSystem';
import { aiService } from '../ai/AIService';
import { GameManualUI } from '../ui/GameManualUI';
import { hasSave, hiredAlliesFromSave, type SaveData } from '../systems/SaveSystem';
import { SaveLoadUI } from '../ui/SaveLoadUI';
import { ArcadeStatusPanel, AI_STATUS_THEME, SERVER_STATUS_THEME } from '../ui/ArcadeStatusPanel';
import { DioramaEngine } from '../rendering3d/DioramaEngine';

export class MenuScene extends Phaser.Scene {
  private pad?: MenuPad;
  private focus?: FocusList;

  constructor() {
    super('MenuScene');
  }

  create(): void {
    const cx = GAME_WIDTH / 2;
    this.pad = new MenuPad(this);
    this.focus = new FocusList(this, 11.4);

    // ---- Live Three.js Echoes of Wisdom toy-diorama backdrop ----
    DioramaEngine.get().setMode('menu');
    this.cameras.main.transparent = true;

    // Soft translucent top/bottom scrim so the 3D sunlit glade shines through while text stays razor-sharp
    const g = this.add.graphics().setDepth(0);
    g.fillGradientStyle(0x0b172a, 0x0b172a, 0x0b172a, 0x0b172a, 0.55, 0.55, 0.0, 0.0);
    g.fillRect(0, 0, GAME_WIDTH, 165);
    g.fillGradientStyle(0x0b172a, 0x0b172a, 0x0b172a, 0x0b172a, 0.0, 0.0, 0.65, 0.65);
    g.fillRect(0, GAME_HEIGHT - 120, GAME_WIDTH, 120);
    // Subtle bright framing glow so the live 3D Echoes of Wisdom diorama takes center stage
    this.add.image(cx, GAME_HEIGHT / 2, 'fx-vignette').setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setDepth(9).setAlpha(0.24);

    // darkened plate behind the menu buttons for readability
    this.add.rectangle(cx, 294, 244, 178, 0x211913, 0.78).setStrokeStyle(2.5, 0xe8bd55, 0.95).setDepth(9.2);

    const frame = this.add.graphics().setDepth(9.3);
    frame.lineStyle(4, 0x2a1c0a, 1); frame.strokeRect(10, 10, GAME_WIDTH - 20, GAME_HEIGHT - 20);
    frame.lineStyle(2, 0xd8b25c, 0.95); frame.strokeRect(15, 15, GAME_WIDTH - 30, GAME_HEIGHT - 30);
    frame.lineStyle(1, 0x8a6418, 0.9); frame.strokeRect(19, 19, GAME_WIDTH - 38, GAME_HEIGHT - 38);
    frame.lineStyle(1, 0xffe9a0, 0.4); frame.strokeRect(17, 17, GAME_WIDTH - 34, GAME_HEIGHT - 34);
    const bracket = (px: number, py: number, dx: number, dy: number): void => {
      frame.fillStyle(0xcfa64e, 1);
      frame.fillRect(dx > 0 ? px : px - 30, py - 2, 30, 4);
      frame.fillRect(px - 2, dy > 0 ? py : py - 30, 4, 30);
      frame.fillStyle(0xffe27a, 1); frame.fillRect(px - 3, py - 3, 6, 6);
      frame.fillStyle(0x2e6b34, 1); frame.fillRect(dx > 0 ? px + 9 : px - 13, dy > 0 ? py + 9 : py - 13, 4, 4);
    };
    bracket(19, 19, 1, 1); bracket(GAME_WIDTH - 19, 19, -1, 1);
    bracket(19, GAME_HEIGHT - 19, 1, -1); bracket(GAME_WIDTH - 19, GAME_HEIGHT - 19, -1, -1);
    const crest = this.add.graphics().setDepth(9.55);
    crest.fillStyle(0x140e06, 1); crest.fillCircle(cx, 54, 27);
    crest.lineStyle(3, 0xcfa64e, 1); crest.strokeCircle(cx, 54, 27);
    crest.lineStyle(1, 0x6e521f, 1); crest.strokeCircle(cx, 54, 22);
    crest.lineStyle(3, 0xf0d27a, 1);
    crest.beginPath(); crest.arc(cx - 3, 54, 15, -1.05, 1.05); crest.strokePath();
    crest.lineStyle(1, 0xe8e8f4, 1);
    crest.beginPath(); crest.moveTo(cx + 5, 41); crest.lineTo(cx + 5, 67); crest.strokePath();
    crest.fillStyle(0xffe27a, 1); crest.fillRect(cx - 15, 53, 26, 2);
    crest.fillTriangle(cx + 11, 50, cx + 11, 58, cx + 18, 54);
    crest.fillRect(cx - 16, 51, 2, 6);
    this.tweens.add({ targets: crest, alpha: { from: 0.85, to: 1 }, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const ribbon = this.add.graphics().setDepth(9.7);
    ribbon.fillStyle(0x140e06, 0.9); ribbon.fillRect(cx - 184, 162, 368, 18);
    ribbon.fillStyle(0x2a1c0a, 1);
    ribbon.fillTriangle(cx - 184, 162, cx - 184, 180, cx - 196, 171);
    ribbon.fillTriangle(cx + 184, 162, cx + 184, 180, cx + 196, 171);
    ribbon.lineStyle(1, 0xcfa64e, 0.85); ribbon.strokeRect(cx - 184, 162, 368, 18);
    // ---- epic layered title ----
    const titleBack = this.add.text(cx + 3, 121, 'STRONGBOW', { fontFamily: 'Cinzel, Cinzel, Georgia, serif', fontSize: '82px', color: '#000000', fontStyle: 'bold' }).setOrigin(0.5).setAlpha(0.55).setDepth(9.6);
    const title = this.add.text(cx, 118, 'STRONGBOW', { fontFamily: 'Cinzel, Cinzel, Georgia, serif', fontSize: '82px', color: '#f0d27a', fontStyle: 'bold' }).setOrigin(0.5).setDepth(10);
    title.setStroke('#3a2a0c', 7);
    title.setShadow(0, 4, '#1a1206', 10, true, true);
    const titleHi = this.add.text(cx, 116, 'STRONGBOW', { fontFamily: 'Cinzel, Cinzel, Georgia, serif', fontSize: '82px', color: '#fff4cf', fontStyle: 'bold' }).setOrigin(0.5).setDepth(10.1).setAlpha(0.4);
    this.tweens.add({ targets: [title, titleBack, titleHi], scale: { from: 1, to: 1.03 }, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.add.text(cx, 170, 'DESCENT INTO THE UNDERMAW', { fontFamily: 'Cinzel, Georgia, serif', fontSize: '16px', color: '#cfa64e', fontStyle: 'italic' }).setOrigin(0.5).setDepth(10);
    const rg = this.add.graphics().setDepth(10);
    rg.lineStyle(1, 0x6e521f, 0.9);
    rg.lineBetween(cx - 180, 186, cx - 24, 186);
    rg.lineBetween(cx + 24, 186, cx + 180, 186);
    this.add.text(cx, 192, 'ten realms · one hunger · slay it ere it wakes', { fontFamily: 'Cinzel, Georgia, serif', fontSize: '11px', color: '#8a93bd' }).setOrigin(0.5).setDepth(10);

    const manual = new GameManualUI(this);
    const saveUI = new SaveLoadUI(this);
    // Register each button with the focus list so a controller (or arrow keys)
    // can move a highlight between them and confirm with A / Enter.
    const reg = (x: number, y: number, w: number, h: number, label: string, fn: () => void, opts?: { fill?: string; size?: number }): void => {
      makeButton(this, x, y, w, h, label, fn, opts).setDepth(11);
      this.focus!.add({ x, y, w, h, activate: fn });
    };
    // Standardized Sinkhole-style big bright kid-friendly green PLAY! button (#4ade80 -> #16a34a, chunky 3D shadow)
    const playW = 200;
    const playH = 44;
    const playY = 232;
    const playBtn = this.add.container(cx, playY).setDepth(12);
    const playShadow = this.add.graphics();
    playShadow.fillStyle(0x14532d, 1);
    playShadow.fillRoundedRect(-playW / 2, -playH / 2 + 5, playW, playH, 14);
    const playFace = this.add.graphics();
    playFace.fillGradientStyle(0x4ade80, 0x4ade80, 0x16a34a, 0x16a34a, 1);
    playFace.fillRoundedRect(-playW / 2, -playH / 2, playW, playH, 14);
    playFace.lineStyle(2.5, 0xbbf7d0, 0.95);
    playFace.strokeRoundedRect(-playW / 2, -playH / 2, playW, playH, 14);
    const playTxt = this.add.text(0, -1, 'PLAY!', {
      fontFamily: 'Cinzel, "Trebuchet MS", sans-serif',
      fontSize: '24px',
      fontStyle: 'bold',
      color: '#ffffff',
    }).setOrigin(0.5);
    playTxt.setStroke('#14532d', 4);
    const playHit = this.add.rectangle(0, 0, playW, playH, 0x000000, 0).setInteractive({ useHandCursor: true });
    playHit.on('pointerover', () => playBtn.setScale(1.04));
    playHit.on('pointerout', () => { playBtn.setScale(1); playBtn.y = playY; });
    playHit.on('pointerdown', () => { playBtn.y = playY + 3; this.startGame(false); });
    playBtn.add([playShadow, playFace, playTxt, playHit]);
    this.focus!.add({ x: cx, y: playY, w: playW, h: playH, activate: () => this.startGame(false) });
    // Level Select and Forge a Level are disabled for now — kept on-screen but greyed out.
    makeButton(this, cx - 58, 274, 112, 22, 'LEVEL SELECT', () => this.showDisabled('Level Select is disabled for now.'), { fill: C.hudBg, text: C.inkDim, size: 10 }).setDepth(11).setAlpha(0.5);
    makeButton(this, cx + 58, 274, 112, 22, 'FORGE A LEVEL', () => this.showDisabled('Forge a Level is disabled for now.'), { fill: C.hudBg, text: C.inkDim, size: 10 }).setDepth(11).setAlpha(0.5);
    let by = 304;
    if (hasSave()) {
      reg(cx, by, 170, 22, 'LOAD GAME', () => {
        this.enableAudio();
        audio.sfx('ui_select');
        saveUI.open({ mode: 'load', onLoad: (s) => this.startFromSave(s) });
      }, { fill: C.hudBorderDk, size: 11 });
      by += 26;
    }
    reg(cx, by, 140, 22, 'MANUAL  (H)', () => manual.toggle(), { size: 11 });

    // Phaser 4 alien arcade flank panels — bloom, glow, displacement, shine sweep
    const menuBox = { cx, cy: 280, w: 230, h: 150 };
    const panelGap = 16;
    const panelHalf = 68;
    const aiStatus = new ArcadeStatusPanel(this, cx - menuBox.w / 2 - panelGap - panelHalf, menuBox.cy, 'left', AI_STATUS_THEME);
    const serverStatus = new ArcadeStatusPanel(this, cx + menuBox.w / 2 + panelGap + panelHalf, menuBox.cy, 'right', SERVER_STATUS_THEME);

    void aiService.checkConnection().then(({ connected, provider }) => {
      if (connected) aiStatus.setLive(provider.toUpperCase(), 'CONNECTED');
      else aiStatus.setIdle('BUILT-IN', 'NARRATION');
    });

    const httpFromWs = (u: string) => u.replace(/^ws:\/\//, 'http://').replace(/^wss:\/\//, 'https://').replace(/\/+$/, '');
    let serverState: 'checking' | 'up' | 'down' = 'checking';
    const checkServer = async (): Promise<void> => {
      // Static / kiosk hosts have no game server. Skip the probe so the
      // browser never logs a failed fetch or WebSocket on the title screen.
      if (!shouldReachGameServer()) {
        if (serverState !== 'down') {
          serverState = 'down';
          serverStatus.setIdle('SOLO', 'OFFLINE');
        }
        return;
      }
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 2500);
      try {
        const res = await fetch(httpFromWs(getServerUrl()) + '/api/health', { signal: ctl.signal });
        clearTimeout(to);
        if (res.ok) {
          if (serverState !== 'up') {
            serverState = 'up';
            serverStatus.setLive('SERVER', 'CONNECTED');
          }
          return;
        }
      } catch { clearTimeout(to); }
      if (serverState !== 'down') {
        serverState = 'down';
        serverStatus.setDown('SERVER', 'OFFLINE');
      }
    };
    void checkServer();
    const serverPoll = this.time.addEvent({ delay: 3000, loop: true, callback: () => void checkServer() });
    this.events.once('shutdown', () => serverPoll.remove());

    // "Server" button — click to type the host's address (saved on this machine),
    // so friends just enter your ws://ip:port and press PLAY to join from home.
    const shortUrl = (u: string) => u.replace(/^wss?:\/\//, '');
    let serverBtn: Phaser.GameObjects.Container | undefined;
    const buildServerBtn = (): void => {
      serverBtn?.destroy();
      serverBtn = makeButton(this, cx, 362, 200, 22, `SERVER:  ${shortUrl(getServerUrl())}`, () => {
        const v = window.prompt('Game server address (ws://ip:port) — ask your host for it:', getServerUrl());
        if (v !== null && v.trim()) {
          setServerUrl(v.trim());
          buildServerBtn();
          this.showDisabled('Server set — press PLAY to connect.');
        }
      }, { size: 12, fill: C.hudBorderDk }).setDepth(12);
    };
    buildServerBtn();

    this.add
      .text(cx, GAME_HEIGHT - 22, 'Click PLAY or press 1 to begin   ·   H manual   ·   connects to your game server   ·   sound enables on first click', {
        fontFamily: 'MedievalSharp, "Trebuchet MS", cursive',
        fontSize: '10px',
        color: C.inkDim,
      })
      .setOrigin(0.5, 1)
      .setDepth(10);

    this.input.keyboard?.on('keydown-ONE', () => this.startGame(false));
    this.input.keyboard?.on('keydown-H', () => manual.toggle());
    this.input.keyboard?.on('keydown-L', () => this.showDisabled('Level Select is disabled for now.'));
    this.input.keyboard?.on('keydown-F', () => this.showDisabled('Forge a Level is disabled for now.'));
    // arrow keys + Enter drive the same focus highlight as the controller
    this.input.keyboard?.on('keydown-UP', () => this.focus?.move(0, -1));
    this.input.keyboard?.on('keydown-DOWN', () => this.focus?.move(0, 1));
    this.input.keyboard?.on('keydown-LEFT', () => this.focus?.move(-1, 0));
    this.input.keyboard?.on('keydown-RIGHT', () => this.focus?.move(1, 0));
    this.input.keyboard?.on('keydown-ENTER', () => this.focus?.activate());
    this.input.once('pointerdown', () => this.enableAudio());
    this.input.keyboard?.once('keydown', () => this.enableAudio());
  }

  update(): void {
    if (!this.pad || !this.focus) return;
    this.pad.poll();
    if (this.pad.up()) this.focus.move(0, -1);
    if (this.pad.down()) this.focus.move(0, 1);
    if (this.pad.left()) this.focus.move(-1, 0);
    if (this.pad.right()) this.focus.move(1, 0);
    if (this.pad.confirm()) this.focus.activate();
  }

  private showDisabled(msg: string): void {
    audio.sfx('ui_move');
    const t = this.add
      .text(GAME_WIDTH / 2, 360, msg, { fontFamily: 'MedievalSharp, "Trebuchet MS", cursive', fontSize: '13px', color: '#e0b96a', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(20);
    this.tweens.add({ targets: t, alpha: 0, y: 348, duration: 1700, ease: 'Sine.easeIn', onComplete: () => t.destroy() });
  }

  private goScene(key: string): void {
    this.enableAudio();
    audio.sfx('ui_select');
    this.cameras.main.fadeOut(200, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(key));
  }

  private startFromSave(save: SaveData): void {
    this.enableAudio();
    audio.sfx('ui_select');
    this.registry.set('twoPlayer', save.twoPlayer);
    const ps = save.allies.filter((a) => a.isPlayer).sort((a, b) => a.playerNum - b.playerNum);
    this.registry.set('p1Class', ps[0]?.classId ?? 'vanguard');
    if (ps[1]) this.registry.set('p2Class', ps[1].classId);
    this.registry.set('levelId', save.levelId ?? 'sunken_crypt');
    this.registry.set('unlockedRealms', save.unlockedRealms ?? 1);
    this.registry.set('fromTown', save.levelId !== 'town');
    this.registry.remove('carryParty');
    this.registry.set('hiredAllies', hiredAlliesFromSave(save));
    this.registry.set('loadSave', save);
    this.cameras.main.fadeOut(220, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('DungeonScene'));
  }

  private enableAudio(): void {
    audio.unlock();
    audio.playMusic('menu');
  }

  private startGame(twoPlayer: boolean): void {
    this.enableAudio();
    audio.sfx('ui_select');
    this.registry.set('twoPlayer', twoPlayer);
    // New game begins in the town hub; the campaign starts locked to realm I.
    this.registry.set('levelId', 'town');
    this.registry.set('unlockedRealms', 1);
    this.registry.remove('carryParty');
    this.registry.remove('fromTown');
    this.registry.remove('loadSave');
    this.cameras.main.fadeOut(220, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('CharacterSelectScene'));
  }
}
