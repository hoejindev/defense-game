import Phaser from 'phaser';
import mapImage from './assets/map';
import warriorSheet from './assets/warrior-sheet';
import archerSheet from './assets/archer-idle';
import mageSheet from './assets/mage-idle';
import warriorAttackSheet from './assets/warrior-attack';
import archerAttackSheet from './assets/archer-attack';
import mageAttackSheet from './assets/mage-attack';
import slimeSheet from './assets/slime';
import wolfSheet from './assets/wolf';
import golemSheet from './assets/golem';

import warriorLv2Idle from './assets/warrior-lv2-idle';
import warriorLv2Attack from './assets/warrior-lv2-attack';
import warriorLv3Idle from './assets/warrior-lv3-idle';
import warriorLv3Attack from './assets/warrior-lv3-attack';
import archerLv2Idle from './assets/archer-lv2-idle';
import archerLv2Attack from './assets/archer-lv2-attack';
import archerLv3Idle from './assets/archer-lv3-idle';
import archerLv3Attack from './assets/archer-lv3-attack';
import mageLv2Idle from './assets/mage-lv2-idle';
import mageLv2Attack from './assets/mage-lv2-attack';
import mageLv3Idle from './assets/mage-lv3-idle';
import mageLv3Attack from './assets/mage-lv3-attack';
import bossSlimeKing from './assets/boss-slime-king';
import bossWolfChief from './assets/boss-wolf-chief';
import bossGolemGiant from './assets/boss-golem-giant';
import slimeDefeat from './assets/slime-defeat';
import wolfDefeat from './assets/wolf-defeat';
import golemDefeat from './assets/golem-defeat';
import cardWarriorOn from './assets/card-warrior-on';
import cardWarriorOff from './assets/card-warrior-off';
import cardArcherOn from './assets/card-archer-on';
import cardArcherOff from './assets/card-archer-off';
import cardMageOn from './assets/card-mage-on';
import cardMageOff from './assets/card-mage-off';
import iconGold from './assets/icon-gold';
import iconLife from './assets/icon-life';
import iconUpgrade from './assets/icon-upgrade';
import bgStart from './assets/bg-start';
import bgVictory from './assets/bg-victory';
import bgDefeat from './assets/bg-defeat';
import sfxSword from './assets/sfx-sword';
import sfxArrow from './assets/sfx-arrow';
import sfxMagic from './assets/sfx-magic';
import sfxMonsterDefeat from './assets/sfx-monster-defeat';
import sfxBossSpawn from './assets/sfx-boss-spawn';
import sfxVictory from './assets/sfx-victory';
import sfxDefeat from './assets/sfx-defeat';
import bgmBattle from './assets/bgm-battle';

function idleKey(kind: CardKind, level: number): string {
  return `${kind}-lv${level}-idle`;
}
function attackKey(kind: CardKind, level: number): string {
  return `${kind}-lv${level}-attack`;
}
const MONSTER_KEY = ['slime', 'wolf', 'golem'];
const BOSS_KEY = ['boss-slime-king', 'boss-wolf-chief', 'boss-golem-giant'];
const DEFEAT_KEY = ['slime-defeat', 'wolf-defeat', 'golem-defeat'];
const SHOOT_SFX: Record<CardKind, string> = {
  warrior: 'sfx-sword',
  archer: 'sfx-arrow',
  mage: 'sfx-magic',
};

// 디펜스 게임 프로토타입
// - 피클 쿼터뷰 맵 + 전사 8방향 그림, 궁수·마법사·몬스터는 임시 도형
// - 10웨이브 + 웨이브마다 보스, 캐릭터 업그레이드 3단계, 승리/패배 화면
// 기획: 노션 "디펜스 게임 기획서"

const W = 960;
const H = 640;
const FIELD_H = 520;
const TOTAL_WAVES = 10;

const PATH_POINTS: Array<[number, number]> = [
  [-40, 433], [96, 406], [230, 373], [365, 368], [480, 390], [557, 427],
  [614, 368], [605, 292], [528, 244], [413, 211], [326, 168], [346, 114],
  [461, 87], [614, 93], [749, 130], [864, 125], [900, 125],
];
const PATH_CURVE_POINTS = new Phaser.Curves.Spline(
  PATH_POINTS.map(([x, y]) => new Phaser.Math.Vector2(x, y)),
).getPoints(220);

type CardKind = 'warrior' | 'archer' | 'mage';

interface CardDef {
  kind: CardKind;
  name: string;
  cost: number;
  color: number;
  range: number;
  damage: number;
  fireRateMs: number;
  projectileSpeed: number;
  splash: number;
}

const CARDS: CardDef[] = [
  { kind: 'warrior', name: '전사', cost: 100, color: 0xe05252, range: 115, damage: 30, fireRateMs: 800, projectileSpeed: 520, splash: 0 },
  { kind: 'archer', name: '궁수', cost: 200, color: 0x4caf7d, range: 195, damage: 15, fireRateMs: 350, projectileSpeed: 640, splash: 0 },
  { kind: 'mage', name: '마법사', cost: 300, color: 0x7a5fd0, range: 155, damage: 56, fireRateMs: 1600, projectileSpeed: 420, splash: 62 },
];

// 업그레이드: 비용은 카드값의 2배씩 (2단계 2배, 3단계 4배)
// 효과는 기획서대로 누적
interface TowerStats { damage: number; range: number; fireRateMs: number; slowMs: number }
function towerStats(def: CardDef, level: number): TowerStats {
  let damage = def.damage;
  let range = def.range;
  let fireRateMs = def.fireRateMs;
  let slowMs = 0;
  if (level >= 2) {
    if (def.kind === 'warrior') damage *= 2;
    if (def.kind === 'archer') { damage *= 1.5; fireRateMs /= 1.5; }
    if (def.kind === 'mage') { damage *= 1.5; slowMs = 1200; }
  }
  if (level >= 3) {
    if (def.kind === 'warrior') { damage *= 1.5; range *= 1.5; }
    if (def.kind === 'archer') damage *= 2;
    if (def.kind === 'mage') { damage *= 1.5; fireRateMs /= 1.5; }
  }
  return { damage, range, fireRateMs, slowMs };
}
function upgradeCost(def: CardDef, currentLevel: number): number {
  return def.cost * (currentLevel === 1 ? 2 : 4);
}

interface Monster {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  hpBar: Phaser.GameObjects.Graphics;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  reward: number;
  livesDamage: number;
  isBoss: boolean;
  defeatKey: string;
  segment: number;
  slowUntil: number;
  alive: boolean;
}

interface Tower {
  def: CardDef;
  level: number;
  x: number;
  y: number;
  nextShotAt: number;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite | null;
  levelText: Phaser.GameObjects.Text;
}

interface Projectile {
  circle: Phaser.GameObjects.Arc;
  target: Monster;
  damage: number;
  splash: number;
  slowMs: number;
  speed: number;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Phaser.Math.Clamp(t, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distToPath(x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < PATH_CURVE_POINTS.length - 1; i++) {
    const a = PATH_CURVE_POINTS[i];
    const b = PATH_CURVE_POINTS[i + 1];
    best = Math.min(best, distToSegment(x, y, a.x, a.y, b.x, b.y));
  }
  return best;
}

function warriorFrameForAngle(angleRad: number): number {
  const deg = Phaser.Math.RadToDeg(angleRad);
  const order = [6, 7, 0, 1, 2, 3, 4, 5]; // E, SE, S, SW, W, NW, N, NE
  const sector = Math.round(deg / 45);
  return order[((sector % 8) + 8) % 8];
}

// 웨이브 구성: 몬스터 수와 레벨 비율
function waveComposition(wave: number): number[] {
  const count = 6 + wave * 2;
  const levels: number[] = [];
  for (let i = 0; i < count; i++) {
    let level = 1;
    if (wave >= 4 && i % 5 === 4) level = 3;
    else if (wave >= 2 && i % 3 === 2) level = 2;
    levels.push(level);
  }
  return levels;
}

const MONSTER_STATS = [
  { hp: 90, speed: 62, radius: 20, color: 0x9be15d, reward: 25 }, // 1레벨 보통
  { hp: 70, speed: 108, radius: 18, color: 0x8d9db6, reward: 50 }, // 2레벨 빠름
  { hp: 300, speed: 42, radius: 27, color: 0x9a8f85, reward: 75 }, // 3레벨 단단함
];
const BOSS_TYPES = [
  { name: '슬라임 킹', color: 0x5da83e },
  { name: '늑대 대장', color: 0x5a6b8a },
  { name: '골렘 거인', color: 0x6e6259 },
];

class DefenseScene extends Phaser.Scene {
  private gold = 500;
  private lives = 10;
  private kills = 0;
  private wave = 0;
  private waveActive = false;
  private spawnQueue: Array<{ level: number; boss: boolean }> = [];
  private spawnTimer = 0;
  private monsters: Monster[] = [];
  private towers: Tower[] = [];
  private projectiles: Projectile[] = [];
  private hudText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private waveButton!: Phaser.GameObjects.Container;
  private waveButtonText!: Phaser.GameObjects.Text;
  private cardContainers: Phaser.GameObjects.Container[] = [];
  private selectedTower: Tower | null = null;
  private upgradePanel: Phaser.GameObjects.Container | null = null;
  private gameOver = false;
  private speedMul = 1;
  private speedText!: Phaser.GameObjects.Text;

  constructor() {
    super('defense');
  }

  preload(): void {
    this.load.image('map', mapImage);
    const frame = { frameWidth: 96, frameHeight: 96 };
    this.load.spritesheet('warrior-lv1-idle', warriorSheet, frame);
    this.load.spritesheet('archer-lv1-idle', archerSheet, frame);
    this.load.spritesheet('mage-lv1-idle', mageSheet, frame);
    this.load.spritesheet('warrior-lv1-attack', warriorAttackSheet, frame);
    this.load.spritesheet('archer-lv1-attack', archerAttackSheet, frame);
    this.load.spritesheet('mage-lv1-attack', mageAttackSheet, frame);
    this.load.spritesheet('warrior-lv2-idle', warriorLv2Idle, frame);
    this.load.spritesheet('warrior-lv2-attack', warriorLv2Attack, frame);
    this.load.spritesheet('warrior-lv3-idle', warriorLv3Idle, frame);
    this.load.spritesheet('warrior-lv3-attack', warriorLv3Attack, frame);
    this.load.spritesheet('archer-lv2-idle', archerLv2Idle, frame);
    this.load.spritesheet('archer-lv2-attack', archerLv2Attack, frame);
    this.load.spritesheet('archer-lv3-idle', archerLv3Idle, frame);
    this.load.spritesheet('archer-lv3-attack', archerLv3Attack, frame);
    this.load.spritesheet('mage-lv2-idle', mageLv2Idle, frame);
    this.load.spritesheet('mage-lv2-attack', mageLv2Attack, frame);
    this.load.spritesheet('mage-lv3-idle', mageLv3Idle, frame);
    this.load.spritesheet('mage-lv3-attack', mageLv3Attack, frame);
    this.load.spritesheet('slime', slimeSheet, frame);
    this.load.spritesheet('wolf', wolfSheet, frame);
    this.load.spritesheet('golem', golemSheet, frame);
    const bossFrame = { frameWidth: 192, frameHeight: 192 };
    this.load.spritesheet('boss-slime-king', bossSlimeKing, bossFrame);
    this.load.spritesheet('boss-wolf-chief', bossWolfChief, bossFrame);
    this.load.spritesheet('boss-golem-giant', bossGolemGiant, bossFrame);
    this.load.image('slime-defeat', slimeDefeat);
    this.load.image('wolf-defeat', wolfDefeat);
    this.load.image('golem-defeat', golemDefeat);
    this.load.image('card-warrior-on', cardWarriorOn);
    this.load.image('card-warrior-off', cardWarriorOff);
    this.load.image('card-archer-on', cardArcherOn);
    this.load.image('card-archer-off', cardArcherOff);
    this.load.image('card-mage-on', cardMageOn);
    this.load.image('card-mage-off', cardMageOff);
    this.load.image('icon-gold', iconGold);
    this.load.image('icon-life', iconLife);
    this.load.image('icon-upgrade', iconUpgrade);
    this.load.image('bg-start', bgStart);
    this.load.image('bg-victory', bgVictory);
    this.load.image('bg-defeat', bgDefeat);
    this.load.audio('sfx-sword', sfxSword);
    this.load.audio('sfx-arrow', sfxArrow);
    this.load.audio('sfx-magic', sfxMagic);
    this.load.audio('sfx-monster-defeat', sfxMonsterDefeat);
    this.load.audio('sfx-boss-spawn', sfxBossSpawn);
    this.load.audio('sfx-victory', sfxVictory);
    this.load.audio('sfx-defeat', sfxDefeat);
    this.load.audio('bgm', bgmBattle);
  }

  private createAttackAnims(): void {
    const durations: Record<CardKind, number> = { warrior: 95, archer: 60, mage: 115 };
    (['warrior', 'archer', 'mage'] as CardKind[]).forEach((kind) => {
      for (let level = 1; level <= 3; level++) {
        for (let dir = 0; dir < 8; dir++) {
          const key = `${kind}-lv${level}-attack-${dir}`;
          if (this.anims.exists(key)) continue;
          this.anims.create({
            key,
            frames: this.anims.generateFrameNumbers(attackKey(kind, level), {
              start: dir * 4,
              end: dir * 4 + 3,
            }),
            frameRate: 1000 / durations[kind],
            repeat: 0,
          });
        }
      }
    });
  }

  create(): void {
    // 재시작 시 상태 초기화
    this.gold = 500;
    this.lives = 10;
    this.kills = 0;
    this.wave = 0;
    this.waveActive = false;
    this.spawnQueue = [];
    this.monsters = [];
    this.towers = [];
    this.projectiles = [];
    this.cardContainers = [];
    this.selectedTower = null;
    this.upgradePanel = null;
    this.gameOver = false;
    this.speedMul = 1;
    this.clock = 0;

    this.add.image(W / 2, FIELD_H / 2, 'map').setDisplaySize(W, 540).setDepth(0);
    this.add
      .text(10, FIELD_H - 34, '몬스터 출발 →', { fontSize: '15px', color: '#5a3a1a', fontStyle: 'bold' })
      .setShadow(1, 1, '#ffffff', 2)
      .setDepth(5);
    const g = this.add.graphics().setDepth(4);
    g.fillStyle(0x2e4028, 1);
    g.fillRect(0, FIELD_H, W, H - FIELD_H);
    g.lineStyle(3, 0x1d2b1f, 1);
    g.lineBetween(0, FIELD_H, W, FIELD_H);

    this.add.image(28, 26, 'icon-gold').setDisplaySize(34, 34).setDepth(100);
    this.add.image(196, 26, 'icon-life').setDisplaySize(34, 34).setDepth(100);
    this.hudText = this.add
      .text(50, 12, '', { fontSize: '22px', color: '#ffffff', fontStyle: 'bold' })
      .setShadow(1, 1, '#000000', 2)
      .setDepth(100);
    this.messageText = this.add
      .text(W / 2, 44, '카드를 끌어 배치하고 웨이브를 시작하세요', {
        fontSize: '19px',
        color: '#fff8d6',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setShadow(1, 1, '#000000', 2)
      .setDepth(100);

    this.createAttackAnims();
    this.createCards();
    this.createWaveButton();
    this.createBgmToggle();
    this.showStartScreen();
    this.updateHud();
    (window as unknown as { __defense: DefenseScene }).__defense = this;
  }

  private createWaveButton(): void {
    const bg = this.add.rectangle(0, 0, 190, 52, 0xe07b39).setStrokeStyle(3, 0xffffff);
    this.waveButtonText = this.add
      .text(0, 0, '웨이브 1 시작', { fontSize: '21px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5);
    this.waveButton = this.add
      .container(W - 112, 44, [bg, this.waveButtonText])
      .setDepth(110)
      .setSize(190, 52)
      .setInteractive({ useHandCursor: true });
    this.waveButton.on('pointerdown', () => this.startWave());
    const speedBg = this.add.rectangle(0, 0, 76, 52, 0x4a6b8a).setStrokeStyle(3, 0xffffff);
    this.speedText = this.add
      .text(0, 0, '1배속', { fontSize: '19px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5);
    const speedButton = this.add
      .container(W - 250, 44, [speedBg, this.speedText])
      .setDepth(110)
      .setSize(76, 52)
      .setInteractive({ useHandCursor: true });
    speedButton.on('pointerdown', () => {
      this.speedMul = this.speedMul >= 3 ? 1 : this.speedMul + 1;
      this.speedText.setText(`${this.speedMul}배속`);
    });
  }

  private startWave(): void {
    if (this.gameOver || this.waveActive || this.wave >= TOTAL_WAVES) return;
    this.wave += 1;
    this.waveActive = true;
    this.spawnQueue = waveComposition(this.wave).map((level) => ({ level, boss: false }));
    this.spawnQueue.push({ level: 0, boss: true });
    this.spawnTimer = 0;
    this.waveButton.setAlpha(0.45);
    this.waveButtonText.setText(`웨이브 ${this.wave} 진행 중`);
    const boss = BOSS_TYPES[(this.wave - 1) % 3];
    this.flashMessage(`웨이브 ${this.wave} 시작! 마지막에 보스 ${boss.name} 등장`);
    this.updateHud();
  }

  private createCards(): void {
    CARDS.forEach((def, i) => {
      const x = 210 + i * 270;
      const y = FIELD_H + 60;
      const container = this.add.container(x, y, this.makeCardVisual(def)).setDepth(50);
      container.setSize(170, 100);
      container.setInteractive({ draggable: true, useHandCursor: true });
      container.setData('def', def);
      container.setData('homeX', x);
      container.setData('homeY', y);
      this.input.setDraggable(container);
      this.cardContainers.push(container);
    });

    let ghost: Phaser.GameObjects.Container | null = null;
    let ring: Phaser.GameObjects.Arc | null = null;

    this.input.on('dragstart', (_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container) => {
      const def = obj.getData('def') as CardDef;
      if (this.gameOver || this.gold < def.cost) {
        this.flashMessage(this.gameOver ? '게임이 끝났어요' : '골드가 부족해 카드가 꺼져 있어요');
        return;
      }
      this.closeUpgradePanel();
      ghost = this.add.container(obj.x, obj.y, this.makeUnitVisual(def)).setDepth(60);
      ring = this.add.circle(obj.x, obj.y, def.range).setStrokeStyle(2, 0xffffff, 0.7).setDepth(55);
    });
    this.input.on('drag', (_p: Phaser.Input.Pointer, _o: Phaser.GameObjects.Container, dragX: number, dragY: number) => {
      if (!ghost || !ring) return;
      ghost.setPosition(dragX, dragY);
      ring.setPosition(dragX, dragY);
      const ok = this.canPlace(dragX, dragY);
      ring.setStrokeStyle(3, ok ? 0x7dff7a : 0xff5a5a, 0.95);
      ghost.setAlpha(ok ? 1 : 0.55);
    });
    this.input.on('dragend', (_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container) => {
      const def = obj.getData('def') as CardDef;
      if (ghost && ring) {
        const { x, y } = ghost;
        if (this.canPlace(x, y) && this.gold >= def.cost) this.placeTower(def, x, y);
        else if (y < FIELD_H) this.flashMessage('길 바로 옆 빈 자리에 놓아 주세요');
        ghost.destroy();
        ring.destroy();
        ghost = null;
        ring = null;
      }
      obj.setPosition(obj.getData('homeX'), obj.getData('homeY'));
    });
  }

  private makeCardVisual(def: CardDef): Phaser.GameObjects.GameObject[] {
    const bg = this.add.rectangle(0, 0, 170, 100, 0xf7ecd2).setStrokeStyle(3, def.color).setName('bg');
    const art = this.add
      .image(-42, 0, `card-${def.kind}-on`)
      .setDisplaySize(80, 100)
      .setName('art');
    const name = this.add.text(6, -34, def.name, { fontSize: '24px', color: '#333333', fontStyle: 'bold' });
    const cost = this.add.text(6, 2, `${def.cost} 골드`, { fontSize: '19px', color: '#8a6d1f', fontStyle: 'bold' });
    const hint = this.add.text(0, 38, '끌어서 배치', { fontSize: '14px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setShadow(1, 1, '#000000', 2);
    return [bg, art, name, cost, hint];
  }

  private makeUnitVisual(def: CardDef): Phaser.GameObjects.GameObject[] {
    const shadow = this.add.ellipse(0, 20, 52, 16, 0x000000, 0.25);
    const sprite = this.add
      .sprite(0, -18, idleKey(def.kind, 1), 0)
      .setDisplaySize(84, 84)
      .setName('unitSprite');
    return [shadow, sprite];
  }

  private canPlace(x: number, y: number): boolean {
    if (x < 34 || x > W - 34 || y < 34 || y > FIELD_H - 30) return false;
    const d = distToPath(x, y);
    if (d < 44 || d > 125) return false;
    return this.towers.every((t) => Math.hypot(t.x - x, t.y - y) > 58);
  }

  private placeTower(def: CardDef, x: number, y: number): void {
    this.gold -= def.cost;
    const levelText = this.add
      .text(0, 26, '★1', { fontSize: '15px', color: '#ffe066', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setShadow(1, 1, '#000000', 2);
    const unit = this.add
      .container(x, y, [...this.makeUnitVisual(def), levelText])
      .setDepth(20 + y / 10)
      .setSize(64, 84)
      .setInteractive({ useHandCursor: true });
    unit.setScale(0.6);
    this.tweens.add({ targets: unit, scale: 1, duration: 160, ease: 'Back.easeOut' });
    const sprite = unit.getByName('unitSprite') as Phaser.GameObjects.Sprite | null;
    const tower: Tower = { def, level: 1, x, y, nextShotAt: 0, container: unit, sprite, levelText };
    unit.on('pointerdown', () => this.openUpgradePanel(tower));
    this.towers.push(tower);
    this.flashMessage(`${def.name} 배치 완료! 눌러서 업그레이드할 수 있어요`);
    this.updateHud();
  }

  private openUpgradePanel(tower: Tower): void {
    this.closeUpgradePanel();
    this.selectedTower = tower;
    const stats = towerStats(tower.def, tower.level);
    const maxed = tower.level >= 3;
    const cost = maxed ? 0 : upgradeCost(tower.def, tower.level);
    const ring = this.add.circle(0, 0, stats.range).setStrokeStyle(2, 0xffffff, 0.55);
    const panelY = tower.y > 300 ? -118 : 118;
    const bg = this.add.rectangle(0, panelY, 230, 92, 0x222222, 0.92).setStrokeStyle(2, 0xffe066);
    const title = this.add
      .text(0, panelY - 30, `${tower.def.name} ${tower.level}단계`, {
        fontSize: '19px', color: '#ffffff', fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const info = this.add
      .text(0, panelY - 4, `공격력 ${Math.round(stats.damage)} · 사거리 ${Math.round(stats.range)}`, {
        fontSize: '15px', color: '#cccccc',
      })
      .setOrigin(0.5);
    const buttonBg = this.add
      .rectangle(0, panelY + 28, 190, 34, maxed ? 0x555555 : this.gold >= cost ? 0xe07b39 : 0x777777)
      .setInteractive({ useHandCursor: true });
    const upgradeIcon = this.add.image(-78, panelY + 28, 'icon-upgrade').setDisplaySize(30, 30);
    const buttonText = this.add
      .text(0, panelY + 28, maxed ? '최고 단계' : `${tower.level + 1}단계로 · ${cost} 골드`, {
        fontSize: '17px', color: '#ffffff', fontStyle: 'bold',
      })
      .setOrigin(0.5);
    buttonBg.on('pointerdown', () => {
      if (maxed) return;
      if (this.gold < cost) {
        this.flashMessage('골드가 부족해요');
        return;
      }
      this.gold -= cost;
      tower.level += 1;
      tower.levelText.setText(`★${tower.level}`);
      if (tower.sprite) tower.sprite.setTexture(idleKey(tower.def.kind, tower.level), 0);
      this.playSfx('sfx-magic', 0.5);
      if (tower.sprite) tower.sprite.setDisplaySize(76 + tower.level * 8, 76 + tower.level * 8);
      this.flashMessage(`${tower.def.name} ${tower.level}단계 업그레이드 완료!`);
      this.updateHud();
      this.openUpgradePanel(tower);
    });
    this.upgradePanel = this.add
      .container(tower.x, tower.y, [ring, bg, title, info, buttonBg, upgradeIcon, buttonText])
      .setDepth(150);
  }

  private closeUpgradePanel(): void {
    this.upgradePanel?.destroy();
    this.upgradePanel = null;
    this.selectedTower = null;
  }

  private spawnMonster(level: number, boss: boolean): void {
    const hpScale = 1 + (this.wave - 1) * 0.32;
    let hp: number, speed: number, radius: number, color: number, reward: number, livesDamage = 1;
    if (boss) {
      const type = BOSS_TYPES[(this.wave - 1) % 3];
      hp = Math.round(700 * Math.pow(1.42, this.wave - 1));
      speed = 30;
      radius = 32 + this.wave * 2;
      color = type.color;
      reward = 250;
      livesDamage = 3;
    } else {
      const s = MONSTER_STATS[level - 1];
      hp = Math.round(s.hp * hpScale);
      speed = s.speed;
      radius = s.radius;
      color = s.color;
      reward = s.reward;
    }
    const [sx, sy] = PATH_POINTS[0];
    const typeIdx = boss ? (this.wave - 1) % 3 : level - 1;
    const key = boss ? BOSS_KEY[typeIdx] : MONSTER_KEY[typeIdx];
    const displaySize = boss ? radius * 3.6 : radius * 3.6;
    const sprite = this.add.sprite(0, -radius * 0.55, key, 6).setDisplaySize(displaySize, displaySize);
    const shadow = this.add.ellipse(0, radius * 0.75, radius * 1.7, radius * 0.5, 0x000000, 0.22);
    const parts: Phaser.GameObjects.GameObject[] = [shadow, sprite];

    const hpBar = this.add.graphics();
    parts.push(hpBar);
    const container = this.add.container(sx, sy, parts).setDepth(30);
    const monster: Monster = {
      container, sprite, hpBar, radius, hp, maxHp: hp, speed, reward, livesDamage,
      isBoss: boss, defeatKey: DEFEAT_KEY[typeIdx], segment: 0, slowUntil: 0, alive: true,
    };
    this.drawHpBar(monster);
    this.monsters.push(monster);
    if (boss) {
      this.flashMessage(`보스 ${BOSS_TYPES[(this.wave - 1) % 3].name} 등장!`);
      this.playSfx('sfx-boss-spawn', 0.7);
    }
  }

  private drawHpBar(m: Monster): void {
    const w = m.radius * 2;
    const y = -m.radius * 1.55 - (m.isBoss ? 26 : 8);
    m.hpBar.clear();
    m.hpBar.fillStyle(0x333333, 0.8);
    m.hpBar.fillRect(-w / 2, y, w, 6);
    m.hpBar.fillStyle(m.isBoss ? 0xff5a5a : 0x63d95e, 1);
    m.hpBar.fillRect(-w / 2, y, (w * Math.max(m.hp, 0)) / m.maxHp, 6);
  }

  private clock = 0;

  update(_time: number, deltaMs: number): void {
    if (this.gameOver) return;
    deltaMs = Math.min(deltaMs, 100) * this.speedMul;
    this.clock += deltaMs;
    const time = this.clock;
    const dt = deltaMs / 1000;

    if (this.waveActive && this.spawnQueue.length > 0) {
      this.spawnTimer -= deltaMs;
      if (this.spawnTimer <= 0) {
        const next = this.spawnQueue.shift()!;
        this.spawnMonster(next.level, next.boss);
        this.spawnTimer = next.boss ? 0 : Math.max(650, 1400 - this.wave * 70);
      }
    }

    for (const m of this.monsters) {
      if (!m.alive) continue;
      const speed = m.speed * (time < m.slowUntil ? 0.5 : 1);
      let move = speed * dt;
      while (move > 0 && m.segment < PATH_CURVE_POINTS.length - 1) {
        const { x: tx, y: ty } = PATH_CURVE_POINTS[m.segment + 1];
        const dx = tx - m.container.x;
        const dy = ty - m.container.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= move) {
          m.container.setPosition(tx, ty);
          m.segment += 1;
          move -= dist;
        } else {
          m.container.x += (dx / dist) * move;
          m.container.y += (dy / dist) * move;
          move = 0;
        }
      }
      m.container.setDepth(30 + m.container.y / 10);
      if (m.segment < PATH_CURVE_POINTS.length - 1) {
        const next = PATH_CURVE_POINTS[Math.min(m.segment + 6, PATH_CURVE_POINTS.length - 1)];
        const angle = Math.atan2(next.y - m.container.y, next.x - m.container.x);
        m.sprite.setFrame(warriorFrameForAngle(angle));
      }
      m.sprite.y = -m.radius * 0.55 + Math.sin(time / 130 + m.segment) * 2;
      if (m.segment >= PATH_CURVE_POINTS.length - 1) {
        m.alive = false;
        m.container.destroy();
        this.lives -= m.livesDamage;
        this.flashMessage(
          m.isBoss ? `보스가 성에 들어갔어요! 목숨 -${m.livesDamage}` : '몬스터가 도착했어요! 목숨 -1',
        );
        this.updateHud();
        if (this.lives <= 0) {
          this.endGame(false);
          return;
        }
      }
    }

    for (const tower of this.towers) {
      if (time < tower.nextShotAt) continue;
      const stats = towerStats(tower.def, tower.level);
      const target = this.monsters
        .filter((m) => m.alive && Math.hypot(m.container.x - tower.x, m.container.y - tower.y) <= stats.range)
        .sort((a, b) => b.segment - a.segment)[0];
      if (!target) continue;
      tower.nextShotAt = time + stats.fireRateMs;
      if (tower.sprite) {
        const angle = Math.atan2(target.container.y - tower.y, target.container.x - tower.x);
        const dir = warriorFrameForAngle(angle);
        const sprite = tower.sprite;
        sprite.play(`${tower.def.kind}-lv${tower.level}-attack-${dir}`, true);
        sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
          sprite.setTexture(idleKey(tower.def.kind, tower.level), dir);
        });
      }
      this.playSfx(SHOOT_SFX[tower.def.kind], 0.3);
      const circle = this.add
        .circle(tower.x, tower.y - 14, tower.def.kind === 'mage' ? 8 : 5, tower.def.color)
        .setStrokeStyle(2, 0xffffff)
        .setDepth(80);
      this.projectiles.push({
        circle, target, damage: stats.damage, splash: tower.def.splash,
        slowMs: stats.slowMs, speed: tower.def.projectileSpeed,
      });
    }

    for (const p of this.projectiles) {
      if (!p.target.alive) {
        p.circle.destroy();
        continue;
      }
      const dx = p.target.container.x - p.circle.x;
      const dy = p.target.container.y - p.circle.y;
      const dist = Math.hypot(dx, dy);
      const step = p.speed * dt;
      if (dist <= step + 6) {
        p.circle.destroy();
        this.hitMonster(p, time);
      } else {
        p.circle.x += (dx / dist) * step;
        p.circle.y += (dy / dist) * step;
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.circle.active);
    this.monsters = this.monsters.filter((m) => m.alive || m.container.active);

    // 웨이브 종료 판정
    if (
      this.waveActive &&
      this.spawnQueue.length === 0 &&
      this.monsters.every((m) => !m.alive)
    ) {
      this.waveActive = false;
      if (this.wave >= TOTAL_WAVES) {
        this.endGame(true);
      } else {
        this.waveButton.setAlpha(1);
        this.waveButtonText.setText(`웨이브 ${this.wave + 1} 시작`);
        this.flashMessage(`웨이브 ${this.wave} 클리어! 배치·업그레이드 후 다음 웨이브를 시작하세요`);
        this.updateHud();
      }
    }
  }

  private hitMonster(p: Projectile, time: number): void {
    const victims =
      p.splash > 0
        ? this.monsters.filter(
            (m) => m.alive && Math.hypot(m.container.x - p.target.container.x, m.container.y - p.target.container.y) <= p.splash,
          )
        : [p.target];
    for (const m of victims) {
      if (!m.alive) continue;
      m.hp -= p.damage;
      if (p.slowMs > 0) m.slowUntil = time + p.slowMs;
      this.drawHpBar(m);
      if (m.hp <= 0) {
        m.alive = false;
        this.kills += 1;
        this.gold += m.reward;
        const label = this.add
          .text(m.container.x, m.container.y - 34, `+${m.reward}`, {
            fontSize: m.isBoss ? '26px' : '18px', color: '#ffe066', fontStyle: 'bold',
          })
          .setOrigin(0.5)
          .setDepth(90)
          .setShadow(1, 1, '#000000', 2);
        this.tweens.add({ targets: label, y: label.y - 34, alpha: 0, duration: 800, onComplete: () => label.destroy() });
        m.sprite.setTexture(m.defeatKey);
        m.sprite.setDisplaySize(m.radius * 3.2, m.radius * 3.2);
        m.hpBar.clear();
        this.playSfx('sfx-monster-defeat', 0.35);
        this.tweens.add({
          targets: m.container, alpha: 0, duration: 650, delay: 250,
          onComplete: () => m.container.destroy(),
        });
        if (m.isBoss) this.flashMessage('보스 처치! +250 골드');
        this.updateHud();
      }
    }
  }

  private endGame(won: boolean): void {
    this.gameOver = true;
    this.closeUpgradePanel();
    this.add.image(W / 2, FIELD_H / 2, won ? 'bg-victory' : 'bg-defeat')
      .setDisplaySize(W, 540)
      .setDepth(200);
    this.add.rectangle(W / 2, FIELD_H / 2, W, FIELD_H, 0x000000, 0.3).setDepth(200);
    this.playSfx(won ? 'sfx-victory' : 'sfx-defeat', 0.8);
    this.add
      .text(W / 2, FIELD_H / 2 - 70, won ? '승리!' : '패배', {
        fontSize: '68px', color: won ? '#ffe066' : '#ff8a8a', fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(201);
    this.add
      .text(
        W / 2,
        FIELD_H / 2 + 2,
        won
          ? `10웨이브를 모두 막았어요 · 처치 ${this.kills}마리 · 남은 목숨 ${this.lives}`
          : `웨이브 ${this.wave}에서 무너졌어요 · 처치 ${this.kills}마리`,
        { fontSize: '23px', color: '#ffffff' },
      )
      .setOrigin(0.5)
      .setDepth(201);
    const bg = this.add
      .rectangle(W / 2, FIELD_H / 2 + 72, 220, 56, 0xe07b39)
      .setStrokeStyle(3, 0xffffff)
      .setDepth(201)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(W / 2, FIELD_H / 2 + 72, '다시 시작', { fontSize: '24px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(202);
    bg.on('pointerdown', () => this.scene.restart());
  }

  private bgm: Phaser.Sound.BaseSound | null = null;
  private bgmOn = true;
  private lastSfxAt: Record<string, number> = {};

  private playSfx(key: string, volume: number): void {
    const now = this.time.now;
    if (now - (this.lastSfxAt[key] ?? -999) < 90) return;
    this.lastSfxAt[key] = now;
    try {
      this.sound.play(key, { volume });
    } catch {
      // 소리 재생 실패는 무시
    }
  }

  private showStartScreen(): void {
    const parts: Phaser.GameObjects.GameObject[] = [];
    parts.push(this.add.image(W / 2, H / 2, 'bg-start').setDisplaySize(W, H));
    parts.push(
      this.add
        .text(W / 2, 120, '디펜스 게임', { fontSize: '72px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5)
        .setShadow(3, 3, '#5a3a1a', 4),
    );
    parts.push(
      this.add
        .text(W / 2, 196, '카드를 끌어 길 옆에 배치하고 10웨이브를 막아내세요!', {
          fontSize: '24px', color: '#ffffff', fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setShadow(2, 2, '#5a3a1a', 3),
    );
    const btn = this.add
      .rectangle(W / 2, 300, 260, 70, 0xe07b39)
      .setStrokeStyle(4, 0xffffff)
      .setInteractive({ useHandCursor: true });
    parts.push(btn);
    parts.push(
      this.add
        .text(W / 2, 300, '게임 시작', { fontSize: '32px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5),
    );
    const overlay = this.add.container(0, 0, parts).setDepth(300);
    btn.on('pointerdown', () => {
      overlay.destroy();
      this.startBgm();
    });
  }

  private startBgm(): void {
    if (this.bgm) return;
    try {
      this.bgm = this.sound.add('bgm', { loop: true, volume: 0.35 });
      if (this.bgmOn) this.bgm.play();
    } catch {
      this.bgm = null;
    }
  }

  private createBgmToggle(): void {
    const label = this.add
      .text(0, 0, '🔊', { fontSize: '24px' })
      .setOrigin(0.5);
    const bg = this.add.circle(0, 0, 26, 0x4a6b8a).setStrokeStyle(3, 0xffffff);
    const button = this.add
      .container(W - 320, 44, [bg, label])
      .setDepth(110)
      .setSize(52, 52)
      .setInteractive({ useHandCursor: true });
    button.on('pointerdown', () => {
      this.bgmOn = !this.bgmOn;
      label.setText(this.bgmOn ? '🔊' : '🔇');
      if (!this.bgm) this.startBgm();
      if (this.bgmOn) this.bgm?.play();
      else this.bgm?.pause();
    });
  }

  private flashMessage(text: string): void {
    this.messageText.setText(text);
  }

  private updateHud(): void {
    const remaining = this.spawnQueue.length + this.monsters.filter((m) => m.alive).length;
    this.hudText.setText(
      `${this.gold}        ${this.lives}   웨이브 ${this.wave}/${TOTAL_WAVES}` +
        (this.waveActive ? `   남은 몬스터 ${remaining}` : ''),
    );
    for (const card of this.cardContainers) {
      const def = card.getData('def') as CardDef;
      const affordable = this.gold >= def.cost;
      card.setAlpha(affordable ? 1 : 0.4);
      const bg = card.getByName('bg') as Phaser.GameObjects.Rectangle;
      bg.setFillStyle(affordable ? 0xf7ecd2 : 0x9a9a9a);
      const art = card.getByName('art') as Phaser.GameObjects.Image;
      art.setTexture(`card-${def.kind}-${affordable ? 'on' : 'off'}`);
    }
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#7fbf5a',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [DefenseScene],
});
