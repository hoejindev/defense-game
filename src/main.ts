import Phaser from 'phaser';
import mapImage from './assets/map';
import warriorSheet from './assets/warrior-sheet';

// 디펜스 게임 프로토타입 (임시 도형 버전)
// - 몬스터가 구불구불한 길을 따라 이동
// - 화면 아래 카드 3장을 끌어다 길 바로 옆에 놓으면 캐릭터 배치
// 기획: 노션 "디펜스 게임 기획서" (시작 골드 500, 전사 100 / 궁수 200 / 마법사 300)

const W = 960;
const H = 640;
const FIELD_H = 520; // 카드 영역 위쪽

// 길 중심선 좌표 (피클 쿼터뷰 맵 그림에 맞춤, 왼쪽 아래에서 성문까지)
const PATH_POINTS: Array<[number, number]> = [
  [-40, 433],
  [96, 406],
  [230, 373],
  [365, 368],
  [480, 390],
  [557, 427],
  [614, 368],
  [605, 292],
  [528, 244],
  [413, 211],
  [326, 168],
  [346, 114],
  [461, 87],
  [614, 93],
  [749, 130],
  [864, 125],
  [900, 125],
];

// 곡선으로 부드럽게 이은 길 (몬스터 이동과 배치 거리 계산에 사용)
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
  slowMs: number;
}

const CARDS: CardDef[] = [
  { kind: 'warrior', name: '전사', cost: 100, color: 0xe05252, range: 115, damage: 34, fireRateMs: 800, projectileSpeed: 520, splash: 0, slowMs: 0 },
  { kind: 'archer', name: '궁수', cost: 200, color: 0x4caf7d, range: 195, damage: 13, fireRateMs: 350, projectileSpeed: 640, splash: 0, slowMs: 0 },
  { kind: 'mage', name: '마법사', cost: 300, color: 0x7a5fd0, range: 155, damage: 48, fireRateMs: 1600, projectileSpeed: 420, splash: 62, slowMs: 1200 },
];

interface Monster {
  container: Phaser.GameObjects.Container;
  hpBar: Phaser.GameObjects.Graphics;
  hp: number;
  maxHp: number;
  speed: number;
  segment: number;
  slowUntil: number;
  alive: boolean;
}

interface Tower {
  def: CardDef;
  x: number;
  y: number;
  nextShotAt: number;
  sprite: Phaser.GameObjects.Sprite | null;
}

interface Projectile {
  circle: Phaser.GameObjects.Arc;
  target: Monster;
  def: CardDef;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Phaser.Math.Clamp(t, 0, 1);
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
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

// 전사 8방향 프레임: 시트 순서 S, SW, W, NW, N, NE, E, SE
function warriorFrameForAngle(angleRad: number): number {
  const deg = Phaser.Math.RadToDeg(angleRad); // E=0, S=90, W=180, N=-90
  const order = [6, 7, 0, 1, 2, 3, 4, 5]; // E, SE, S, SW, W, NW, N, NE
  const sector = Math.round(deg / 45);
  return order[((sector % 8) + 8) % 8];
}

class DefenseScene extends Phaser.Scene {
  private gold = 500;
  private lives = 10;
  private kills = 0;
  private monsters: Monster[] = [];
  private towers: Tower[] = [];
  private projectiles: Projectile[] = [];
  private hudText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private cardContainers: Phaser.GameObjects.Container[] = [];
  private spawnTimer = 0;
  private spawned = 0;
  private gameOver = false;

  constructor() {
    super('defense');
  }

  preload(): void {
    this.load.image('map', mapImage);
    this.load.spritesheet('warrior', warriorSheet, { frameWidth: 128, frameHeight: 128 });
  }

  create(): void {
    this.drawField();
    this.hudText = this.add
      .text(16, 12, '', { fontSize: '22px', color: '#ffffff', fontStyle: 'bold' })
      .setShadow(1, 1, '#000000', 2)
      .setDepth(100);
    this.messageText = this.add
      .text(W / 2, 44, '카드를 끌어다 길 바로 옆에 놓으세요', {
        fontSize: '19px',
        color: '#fff8d6',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setShadow(1, 1, '#000000', 2)
      .setDepth(100);
    this.createCards();
    this.updateHud();
    // 자동 테스트용 상태 노출
    (window as unknown as { __defense: DefenseScene }).__defense = this;
  }

  private drawField(): void {
    // 피클 쿼터뷰 맵 (960x540 그림을 필드 높이에 맞춰 위아래 살짝 잘라 표시)
    this.add.image(W / 2, FIELD_H / 2, 'map').setDisplaySize(W, 540).setDepth(0);
    this.add
      .text(10, FIELD_H - 34, '몬스터 출발 →', { fontSize: '15px', color: '#5a3a1a', fontStyle: 'bold' })
      .setShadow(1, 1, '#ffffff', 2)
      .setDepth(5);
    // 카드 영역 배경
    const g = this.add.graphics().setDepth(4);
    g.fillStyle(0x2e4028, 1);
    g.fillRect(0, FIELD_H, W, H - FIELD_H);
    g.lineStyle(3, 0x1d2b1f, 1);
    g.lineBetween(0, FIELD_H, W, FIELD_H);
  }

  private createCards(): void {
    CARDS.forEach((def, i) => {
      const x = 210 + i * 270;
      const y = FIELD_H + 60;
      const card = this.makeCardVisual(def, 0, 0);
      const container = this.add.container(x, y, card).setDepth(50);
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

    this.input.on('dragstart', (_pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container) => {
      const def = obj.getData('def') as CardDef;
      if (this.gameOver || this.gold < def.cost) {
        this.flashMessage(this.gameOver ? '게임이 끝났어요. 새로고침해 주세요' : '골드가 부족해요');
        return;
      }
      ghost = this.add.container(obj.x, obj.y, this.makeUnitVisual(def)).setDepth(60);
      ring = this.add.circle(obj.x, obj.y, def.range).setStrokeStyle(2, 0xffffff, 0.7).setDepth(55);
    });

    this.input.on(
      'drag',
      (_pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container, dragX: number, dragY: number) => {
        if (!ghost || !ring) return;
        ghost.setPosition(dragX, dragY);
        ring.setPosition(dragX, dragY);
        const ok = this.canPlace(dragX, dragY);
        ring.setStrokeStyle(3, ok ? 0x7dff7a : 0xff5a5a, 0.95);
        ghost.setAlpha(ok ? 1 : 0.55);
      },
    );

    this.input.on('dragend', (_pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container) => {
      const def = obj.getData('def') as CardDef;
      if (ghost && ring) {
        const { x, y } = ghost;
        if (this.canPlace(x, y) && this.gold >= def.cost) {
          this.placeTower(def, x, y);
        } else if (y < FIELD_H) {
          this.flashMessage('길 바로 옆 빈 자리에 놓아 주세요');
        }
        ghost.destroy();
        ring.destroy();
        ghost = null;
        ring = null;
      }
      obj.setPosition(obj.getData('homeX'), obj.getData('homeY'));
    });
  }

  private makeCardVisual(def: CardDef, x: number, y: number): Phaser.GameObjects.GameObject[] {
    const bg = this.add
      .rectangle(x, y, 170, 100, 0xf7ecd2)
      .setStrokeStyle(3, def.color)
      .setName('bg');
    const body =
      def.kind === 'warrior'
        ? this.add.sprite(x - 42, y - 4, 'warrior', 0).setDisplaySize(72, 72)
        : this.add.circle(x - 42, y - 6, 24, def.color).setStrokeStyle(3, 0xffffff);
    const face =
      def.kind === 'warrior'
        ? this.add.text(x - 42, y - 6, '', { fontSize: '1px' })
        : this.add
            .text(x - 42, y - 6, def.name[0], {
              fontSize: '22px',
              color: '#ffffff',
              fontStyle: 'bold',
            })
            .setOrigin(0.5);
    const name = this.add.text(x + 2, y - 34, def.name, {
      fontSize: '24px',
      color: '#333333',
      fontStyle: 'bold',
    });
    const cost = this.add.text(x + 2, y + 2, `${def.cost} 골드`, {
      fontSize: '19px',
      color: '#8a6d1f',
      fontStyle: 'bold',
    });
    const hint = this.add.text(x, y + 36, '끌어서 배치', { fontSize: '14px', color: '#777777' }).setOrigin(0.5);
    return [bg, body, face, name, cost, hint];
  }

  private makeUnitVisual(def: CardDef): Phaser.GameObjects.GameObject[] {
    const shadow = this.add.ellipse(0, 20, 52, 16, 0x000000, 0.25);
    if (def.kind === 'warrior') {
      const sprite = this.add.sprite(0, -18, 'warrior', 0).setDisplaySize(84, 84).setName('unitSprite');
      return [shadow, sprite];
    }
    const body = this.add.circle(0, 0, 26, def.color).setStrokeStyle(3, 0xffffff);
    const face = this.add
      .text(0, 0, def.name[0], { fontSize: '24px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5);
    return [shadow, body, face];
  }

  private canPlace(x: number, y: number): boolean {
    if (x < 34 || x > W - 34 || y < 34 || y > FIELD_H - 30) return false;
    const d = distToPath(x, y);
    // 길 바로 옆: 길 가장자리(중심선에서 36) 밖, 너무 멀지 않게
    if (d < 44 || d > 125) return false;
    return this.towers.every((t) => Math.hypot(t.x - x, t.y - y) > 58);
  }

  private placeTower(def: CardDef, x: number, y: number): void {
    this.gold -= def.cost;
    const unit = this.add.container(x, y, this.makeUnitVisual(def)).setDepth(20 + y / 10);
    unit.setScale(0.6);
    this.tweens.add({ targets: unit, scale: 1, duration: 160, ease: 'Back.easeOut' });
    const sprite = unit.getByName('unitSprite') as Phaser.GameObjects.Sprite | null;
    this.towers.push({ def, x, y, nextShotAt: 0, sprite });
    this.flashMessage(`${def.name} 배치 완료!`);
    this.updateHud();
  }

  private spawnMonster(): void {
    this.spawned += 1;
    const level = this.spawned % 7 === 0 ? 3 : this.spawned % 3 === 0 ? 2 : 1;
    const stats = [
      { hp: 90, speed: 62, radius: 20, color: 0x9be15d }, // 슬라임(가정)
      { hp: 70, speed: 105, radius: 18, color: 0x8d9db6 }, // 늑대(가정)
      { hp: 260, speed: 42, radius: 27, color: 0x9a8f85 }, // 골렘(가정)
    ][level - 1];
    const [sx, sy] = PATH_POINTS[0];
    const body = this.add.circle(0, 0, stats.radius, stats.color).setStrokeStyle(3, 0x3a4a2a);
    const eyeL = this.add.circle(-7, -4, 3.5, 0x222222);
    const eyeR = this.add.circle(7, -4, 3.5, 0x222222);
    const mouth = this.add.arc(0, 5, 7, 15, 165, false).setStrokeStyle(2.5, 0x222222);
    const hpBar = this.add.graphics();
    const container = this.add
      .container(sx, sy, [body, eyeL, eyeR, mouth, hpBar])
      .setDepth(30);
    const monster: Monster = {
      container,
      hpBar,
      hp: stats.hp,
      maxHp: stats.hp,
      speed: stats.speed,
      segment: 0,
      slowUntil: 0,
      alive: true,
    };
    this.drawHpBar(monster, stats.radius);
    this.monsters.push(monster);
  }

  private drawHpBar(m: Monster, radius = 20): void {
    const w = radius * 2;
    m.hpBar.clear();
    m.hpBar.fillStyle(0x333333, 0.8);
    m.hpBar.fillRect(-w / 2, -radius - 14, w, 6);
    m.hpBar.fillStyle(0x63d95e, 1);
    m.hpBar.fillRect(-w / 2, -radius - 14, (w * Math.max(m.hp, 0)) / m.maxHp, 6);
  }

  update(time: number, deltaMs: number): void {
    if (this.gameOver) return;
    const dt = deltaMs / 1000;

    this.spawnTimer -= deltaMs;
    if (this.spawnTimer <= 0) {
      this.spawnMonster();
      this.spawnTimer = 1700;
    }

    // 몬스터 이동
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
      if (m.segment >= PATH_CURVE_POINTS.length - 1) {
        m.alive = false;
        m.container.destroy();
        this.lives -= 1;
        this.flashMessage('몬스터가 도착했어요! 목숨 -1');
        this.updateHud();
        if (this.lives <= 0) this.endGame();
      }
    }

    // 타워 공격
    for (const tower of this.towers) {
      if (time < tower.nextShotAt) continue;
      const target = this.monsters
        .filter((m) => m.alive && Math.hypot(m.container.x - tower.x, m.container.y - tower.y) <= tower.def.range)
        .sort(
          (a, b) =>
            Math.hypot(a.container.x - tower.x, a.container.y - tower.y) -
            Math.hypot(b.container.x - tower.x, b.container.y - tower.y),
        )[0];
      if (!target) continue;
      tower.nextShotAt = time + tower.def.fireRateMs;
      if (tower.sprite) {
        const angle = Math.atan2(target.container.y - tower.y, target.container.x - tower.x);
        tower.sprite.setFrame(warriorFrameForAngle(angle));
      }
      const circle = this.add
        .circle(tower.x, tower.y - 14, tower.def.kind === 'mage' ? 8 : 5, tower.def.color)
        .setStrokeStyle(2, 0xffffff)
        .setDepth(80);
      this.projectiles.push({ circle, target, def: tower.def });
    }

    // 투사체 이동
    for (const p of this.projectiles) {
      if (!p.target.alive) {
        p.circle.destroy();
        continue;
      }
      const dx = p.target.container.x - p.circle.x;
      const dy = p.target.container.y - p.circle.y;
      const dist = Math.hypot(dx, dy);
      const step = p.def.projectileSpeed * dt;
      if (dist <= step + 6) {
        p.circle.destroy();
        this.hitMonster(p.target, p.def, time);
      } else {
        p.circle.x += (dx / dist) * step;
        p.circle.y += (dy / dist) * step;
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.circle.active);
    this.monsters = this.monsters.filter((m) => m.alive || m.container.active);
  }

  private hitMonster(target: Monster, def: CardDef, time: number): void {
    const victims =
      def.splash > 0
        ? this.monsters.filter(
            (m) =>
              m.alive &&
              Math.hypot(m.container.x - target.container.x, m.container.y - target.container.y) <= def.splash,
          )
        : [target];
    for (const m of victims) {
      if (!m.alive) continue;
      m.hp -= def.damage;
      if (def.slowMs > 0) m.slowUntil = time + def.slowMs;
      this.drawHpBar(m);
      if (m.hp <= 0) {
        m.alive = false;
        this.kills += 1;
        this.gold += 50;
        const label = this.add
          .text(m.container.x, m.container.y - 30, '+50', {
            fontSize: '18px',
            color: '#ffe066',
            fontStyle: 'bold',
          })
          .setOrigin(0.5)
          .setDepth(90);
        this.tweens.add({ targets: label, y: label.y - 34, alpha: 0, duration: 700, onComplete: () => label.destroy() });
        this.tweens.add({
          targets: m.container,
          scale: 0.2,
          alpha: 0,
          duration: 220,
          onComplete: () => m.container.destroy(),
        });
        this.updateHud();
      }
    }
  }

  private endGame(): void {
    this.gameOver = true;
    this.add.rectangle(W / 2, FIELD_H / 2, W, FIELD_H, 0x000000, 0.55).setDepth(200);
    this.add
      .text(W / 2, FIELD_H / 2 - 30, '패배', { fontSize: '64px', color: '#ff8a8a', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(201);
    this.add
      .text(W / 2, FIELD_H / 2 + 40, `처치 ${this.kills}마리 · 새로고침하면 다시 시작해요`, {
        fontSize: '22px',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(201);
  }

  private flashMessage(text: string): void {
    this.messageText.setText(text);
  }

  private updateHud(): void {
    this.hudText.setText(`골드 ${this.gold}   목숨 ${this.lives}   처치 ${this.kills}`);
    for (const card of this.cardContainers) {
      const def = card.getData('def') as CardDef;
      card.setAlpha(this.gold >= def.cost ? 1 : 0.45);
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
