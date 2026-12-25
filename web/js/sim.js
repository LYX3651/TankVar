(function (TV) {
  'use strict';
  const R = TV.TANK.radius, BR = TV.BULLET_R;

  // 实际飞行与 AI 预判共用同一套反弹逻辑
  function advanceBullet(map, b, dt) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.vx), Math.abs(b.vy)) * dt / BR));
    const h = dt / n;
    for (let k = 0; k < n; k++) {
      b.x += b.vx * h;
      if (map.hits(b.x, b.y, BR)) { b.x -= b.vx * h; b.vx = -b.vx; b.bounced = true; }
      b.y += b.vy * h;
      if (map.hits(b.x, b.y, BR)) { b.y -= b.vy * h; b.vy = -b.vy; b.bounced = true; }
    }
    b.age += dt;
    if (b.bounced || b.age > 0.12) b.armed = true;
  }

  class World {
    constructor(settings, seed) {
      this.s = settings;
      this.rand = TV.rng(seed);
      this.map = TV.generateMap(settings.players, this.rand);
      this.bulletSpeed = TV.bulletSpeedOf(settings);
      this.time = 0;
      this.tick = 0;
      this.bullets = [];
      this.events = [];
      this.timeUp = false;
      const order = this.map.spawns.map((_, i) => i);
      for (let k = order.length - 1; k > 0; k--) {
        const r = Math.floor(this.rand() * (k + 1));
        [order[k], order[r]] = [order[r], order[k]];
      }
      this.tanks = order.map((slot, id) => {
        const p = this.map.spawns[slot];
        const face = Math.atan2(this.map.H / 2 - p.y, this.map.W / 2 - p.x);
        return {
          id, name: TV.ROSTER[id].name, color: TV.ROSTER[id].color,
          x: p.x, y: p.y, vx: 0, vy: 0, body: face, turret: face, alive: true,
          cooldown: 0.6, invuln: 0, out: 0, kills: 0,
          cmd: { dx: 0, dy: 0, level: 0, aim: face, fire: false }
        };
      });
    }

    muzzle(t, angle) {
      const d = R + BR + 3, c = Math.cos(angle), s = Math.sin(angle);
      const x = t.x + c * d, y = t.y + s * d;
      // 炮口顶着墙时从车身中心出膛，反弹后会打到自己
      return this.map.lineClear(t.x, t.y, x, y, BR) ? { x, y } : { x: t.x, y: t.y };
    }

    fire(t) {
      const p = this.muzzle(t, t.turret), v = this.bulletSpeed;
      this.bullets.push({ x: p.x, y: p.y, vx: Math.cos(t.turret) * v, vy: Math.sin(t.turret) * v, owner: t.id, age: 0, armed: false, bounced: false });
      t.out++;
      t.cooldown = this.s.fireInterval;
      this.events.push({ type: 'fire', id: t.id, x: p.x, y: p.y });
    }

    step(dt) {
      if (this.timeUp) return;
      this.time += dt;
      this.tick++;
      const alive = this.tanks.filter(t => t.alive);
      for (const t of alive) {
        const c = t.cmd, ox = t.x, oy = t.y;
        if (c.level > 0 && (c.dx || c.dy)) {
          const len = Math.hypot(c.dx, c.dy), v = c.level === 1 ? this.s.speed1 : this.s.speed2;
          t.x += c.dx / len * v * dt;
          t.y += c.dy / len * v * dt;
          t.body = Math.atan2(c.dy, c.dx);
          this.map.pushOut(t, R);
        }
        t.vx = (t.x - ox) / dt;
        t.vy = (t.y - oy) / dt;
        t.turret = c.aim;
        t.cooldown = Math.max(0, t.cooldown - dt);
        t.invuln = Math.max(0, t.invuln - dt);
      }
      for (let a = 0; a < alive.length; a++) for (let b = a + 1; b < alive.length; b++) {
        const p = alive[a], q = alive[b];
        const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d >= R * 2 || d === 0) continue;
        const push = (R * 2 - d) / 2 / d;
        p.x -= dx * push; p.y -= dy * push;
        q.x += dx * push; q.y += dy * push;
        this.map.pushOut(p, R);
        this.map.pushOut(q, R);
      }
      for (const t of alive)
        if (t.cmd.fire && t.cooldown <= 0 && t.out < this.s.maxBullets && (!t.cmd.check || t.cmd.check(t))) this.fire(t);

      const keep = [];
      for (const b of this.bullets) {
        const wasX = b.vx, wasY = b.vy;
        advanceBullet(this.map, b, dt);
        if (b.vx !== wasX || b.vy !== wasY) this.events.push({ type: 'bounce', x: b.x, y: b.y });
        const victim = this.tanks.find(t => t.alive && t.invuln <= 0 && (b.armed || t.id !== b.owner) &&
          (t.x - b.x) ** 2 + (t.y - b.y) ** 2 < (R + BR) ** 2);
        if (victim) {
          this.kill(victim, b.owner);
          this.tanks[b.owner].out--;
        } else if (b.age >= this.s.bulletLife) {
          this.tanks[b.owner].out--;
          this.events.push({ type: 'expire', x: b.x, y: b.y });
        } else keep.push(b);
      }
      this.bullets = keep;
      if (this.time >= TV.MATCH_TIME) {
        this.timeUp = true;
        this.events.push({ type: 'timeup' });
      }
    }

    kill(victim, by) {
      victim.alive = false;
      const killer = this.tanks[by];
      if (killer !== victim) killer.kills++;
      this.events.push({ type: 'kill', killer: by, victim: victim.id, x: victim.x, y: victim.y });
    }

    aliveCount() { return this.tanks.reduce((n, t) => n + t.alive, 0); }

    revive(t, mode) {
      if (mode === 'corner') {
        const m = this.map;
        const corners = [[0.5, 0.5], [m.cols - 0.5, 0.5], [0.5, m.rows - 0.5], [m.cols - 0.5, m.rows - 0.5]]
          .map(([i, j]) => ({ x: i * m.cw, y: j * m.ch }));
        const threat = p => Math.min(1e9,
          ...this.tanks.filter(o => o.alive && o !== t).map(o => Math.hypot(o.x - p.x, o.y - p.y)),
          ...this.bullets.map(b => Math.hypot(b.x - p.x, b.y - p.y)));
        const best = corners.reduce((a, b) => (threat(b) > threat(a) ? b : a));
        t.x = best.x;
        t.y = best.y;
      }
      t.alive = true;
      t.invuln = 2;
      t.cooldown = 0.5;
      t.cmd.level = 0;
      t.cmd.fire = false;
    }
  }

  Object.assign(TV, { World, advanceBullet });
})(typeof window !== 'undefined' ? window.TV : global.TV);
