const assert = require('assert');
const TV = require('./load');

const R = TV.TANK.radius;
let count = 0;
const test = (name, fn) => { fn(); count++; console.log('ok', name); };
const settings = over => TV.sanitize(Object.assign({}, TV.DEFAULTS, over));

test('地图为 16:9，出生点相邻距离相等，全图连通且镜像对称', () => {
  for (let n = 2; n <= 8; n++) for (let seed = 1; seed <= 15; seed++) {
    const m = TV.generateMap(n, TV.rng(seed * 31 + n));
    assert(Math.abs(m.W / m.H - 16 / 9) < 1e-9);
    assert.strictEqual(m.spawns.length, n);
    const d = m.spawns.map((p, i) => { const q = m.spawns[(i + 1) % n]; return Math.hypot(p.x - q.x, p.y - q.y); });
    assert(Math.max(...d) - Math.min(...d) < 0.5, `n=${n} spawn gaps ${d}`);
    assert(!TV.bfs(m.grid, m, 0, 0).includes(-1), '有封闭区域');
    for (const p of m.spawns) assert(!m.hits(p.x, p.y, R), `出生点压墙 n=${n}`);
    for (let i = 1; i < m.cols; i++) for (let j = 0; j < m.rows; j++) {
      assert.strictEqual(m.grid.v[i][j], m.grid.v[m.cols - i][j]);
      assert.strictEqual(m.grid.v[i][j], m.grid.v[i][m.rows - 1 - j]);
    }
  }
});

test('地图随玩家数量变大', () => {
  for (let n = 3; n <= 8; n++) assert(TV.mapSize(n).W >= TV.mapSize(n - 1).W);
  assert(TV.mapSize(8).W > TV.mapSize(2).W);
});

test('默认炮弹速度为二段速度的两倍', () => {
  assert.strictEqual(TV.bulletSpeedOf(settings({ speed2: 170 })), 340);
});

test('射击间隔 0.3 秒，单人最多 30 发', () => {
  const w = new TV.World(settings({ players: 2 }), 5);
  w.tanks.forEach(t => { t.invuln = 1e9; });
  w.tanks[0].cmd.fire = true;
  let shots = 0, peak = 0, last = -1;
  for (let i = 0; i < 120 * 15; i++) {
    w.step(TV.STEP);
    if (w.events.some(e => e.type === 'fire')) {
      if (last >= 0) assert(w.time - last >= 0.299);
      last = w.time;
      shots++;
    }
    w.events.length = 0;
    peak = Math.max(peak, w.bullets.length);
  }
  assert(shots > 30);
  assert.strictEqual(peak, 30);
});

test('炮弹 10 秒后消失，且全程不穿墙', () => {
  const w = new TV.World(settings({ players: 4 }), 9);
  w.tanks.forEach(t => { t.invuln = 1e9; });
  w.tanks[0].cmd = { dx: 0, dy: 0, level: 0, aim: 0.7, fire: true };
  w.tanks[0].cooldown = 0;
  w.step(TV.STEP);
  w.tanks[0].cmd.fire = false;
  let expired = 0;
  while (w.time < 10.5) {
    w.step(TV.STEP);
    for (const b of w.bullets) assert(!w.map.hits(b.x, b.y, TV.BULLET_R - 0.01));
    for (const e of w.events) if (e.type === 'expire') { expired++; assert(Math.abs(w.time - 10) < 0.05); }
    w.events.length = 0;
  }
  assert.strictEqual(expired, 1);
});

test('反弹回来的炮弹会打死自己', () => {
  const w = new TV.World(settings({ players: 2 }), 3);
  const t = w.tanks[0];
  w.tanks[1].x = w.map.W - 40;
  t.x = TV.WALL_T / 2 + R;
  t.y = w.map.ch / 2;
  t.cooldown = 0;
  t.cmd = { dx: 0, dy: 0, level: 0, aim: Math.PI, fire: true };
  for (let i = 0; i < 60 && t.alive; i++) w.step(TV.STEP);
  assert(!t.alive);
  assert(w.events.some(e => e.type === 'kill' && e.killer === 0 && e.victim === 0));
});

test('原地复活与角落复活', () => {
  const w = new TV.World(settings({ players: 3 }), 11);
  const t = w.tanks[0], x = t.x, y = t.y;
  w.kill(t, 1);
  w.revive(t, 'here');
  assert(t.alive && t.invuln > 0 && t.x === x && t.y === y);
  w.kill(t, 1);
  w.revive(t, 'corner');
  assert(t.x < w.map.cw || t.x > w.map.W - w.map.cw);
  assert(t.y < w.map.ch || t.y > w.map.H - w.map.ch);
});

test('异常设置值会被收敛', () => {
  const s = TV.sanitize({ players: 99, speed1: NaN, difficulty: 'x', maxBullets: -4, screenMode: 3 });
  assert.strictEqual(s.players, 8);
  assert.strictEqual(s.speed1, TV.DEFAULTS.speed1);
  assert.strictEqual(s.difficulty, 'medium');
  assert.strictEqual(s.maxBullets, 1);
  assert.strictEqual(s.screenMode, 'letterbox');
});

test('对局满 3 分钟判超时', () => {
  const w = new TV.World(settings({ players: 2 }), 7);
  while (!w.timeUp) w.step(TV.STEP);
  assert(Math.abs(w.time - 180) < 0.02);
  assert.strictEqual(w.aliveCount(), 2);
  assert(w.events.some(e => e.type === 'timeup'));
});

console.log(`${count} tests passed`);
