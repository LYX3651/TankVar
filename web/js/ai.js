(function (TV) {
  'use strict';
  const R = TV.TANK.radius, BR = TV.BULLET_R;
  const PDT = 1 / 30;
  const dtLimit = 1 / 60;

  // interval: 决策间隔; horizon: 预判躲弹时长; dirs: 可选移动方向数
  // sweep: 每次决策尝试的反弹射击角度数; noise: 瞄准误差(弧度)
  const PROFILES = {
    easy:   { interval: 0.5,   horizon: 0,   dirs: 8,  sweep: 0,  noise: 0.35, fireGap: 1.1, focus: false },
    medium: { interval: 0.2,   horizon: 0.45, dirs: 8, sweep: 4,  noise: 0.14, fireGap: 0.6, focus: false },
    hard:   { interval: 1 / 60, horizon: 1.2, dirs: 24, sweep: 36, noise: 0,    fireGap: 0,   focus: true },
    // 仅用于测试脚本，模拟一个熟练度中上的真人
    proxy:  { interval: 0.22,  horizon: 0.7, dirs: 8,  sweep: 6,  noise: 0.08, fireGap: 0.35, focus: false }
  };

  // 同一帧内所有 AI 共用一份弹道预测
  function predict(world, steps) {
    const c = world.prediction;
    if (c && c.tick === world.tick && c.steps >= steps) return c.paths;
    const paths = world.bullets.map(b => {
      const p = Object.assign({}, b);
      const xy = new Float32Array(steps * 2);
      let armedAt = p.armed ? 0 : steps, alive = 0;
      for (let k = 0; k < steps; k++) {
        TV.advanceBullet(world.map, p, PDT);
        if (p.age >= world.s.bulletLife) break;
        xy[k * 2] = p.x;
        xy[k * 2 + 1] = p.y;
        if (p.armed && armedAt === steps) armedAt = k;
        alive++;
      }
      return { x: b.x, y: b.y, owner: b.owner, xy, armedAt, alive };
    });
    world.prediction = { tick: world.tick, steps, paths };
    return paths;
  }

  class Bot {
    constructor(world, tank, level) {
      this.w = world;
      this.t = tank;
      this.p = PROFILES[level];
      this.level = level;
      this.wait = world.rand() * this.p.interval;
      this.fireWait = 0.8;
      this.phase = world.rand() * Math.PI * 2;
      this.strafe = world.rand() < 0.5 ? 1 : -1;
      this.goal = null;
      // 出膛瞬间按坦克当前位置复核，避免把自己打死
      if (level === 'hard') tank.cmd.check = () => this.selfSafe(tank.turret);
    }

    selfSafe(angle) {
      const w = this.w, t = this.t, m = w.muzzle(t, angle), v = w.bulletSpeed;
      const b = { x: m.x, y: m.y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, age: 0, armed: false, bounced: false };
      const me = { x: t.x, y: t.y }, c = t.cmd, step = 1 / 60;
      const speed = c.level === 2 ? w.s.speed2 : c.level === 1 ? w.s.speed1 : 0;
      for (let time = 0; time < 1.6; time += step) {
        TV.advanceBullet(w.map, b, step);
        if (speed) {
          me.x += c.dx * speed * step;
          me.y += c.dy * speed * step;
          w.map.pushOut(me, R);
        }
        if (b.armed && (b.x - me.x) ** 2 + (b.y - me.y) ** 2 < (R + BR + 2) ** 2) return false;
      }
      return true;
    }

    target() {
      const w = this.w, t = this.t;
      if (this.p.focus && t.id !== 0 && w.tanks[0].alive) return w.tanks[0];
      let best = null, bd = Infinity;
      for (const o of w.tanks) {
        if (o === t || !o.alive) continue;
        const d = Math.hypot(o.x - t.x, o.y - t.y);
        if (d < bd) { bd = d; best = o; }
      }
      return best;
    }

    update(dt) {
      const t = this.t;
      if (!t.alive) return;
      this.fireWait -= dt;
      this.wait -= dt;
      if (this.wait > 0) return;
      this.wait += this.p.interval;
      const target = this.target();
      if (!target) { t.cmd.fire = false; this.move(null, null); return; }
      if (this.level === 'hard') {
        this.move(target, this.shot);
        this.shot = this.aim(target);
      } else {
        const shot = this.aim(target);
        this.move(target, shot);
      }
    }

    // 沿一条弹道模拟，返回命中目标所需时间；会误伤自己或队友时返回 Infinity
    trace(angle, target, horizon) {
      const w = this.w, t = this.t, m = w.muzzle(t, angle), v = w.bulletSpeed;
      // 炮口顶墙时炮弹从车身中心出膛并立即弹回
      const jammed = m.x === t.x && m.y === t.y;
      if (jammed && !w.map.lineClear(t.x, t.y, t.x + Math.cos(angle) * (R + BR + 3), t.y + Math.sin(angle) * (R + BR + 3), BR)) return Infinity;
      const b = { x: m.x, y: m.y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, age: 0, armed: false, bounced: false };
      const step = 1 / 40, hit2 = (R + BR - 2) ** 2;
      const lead = this.level === 'hard';
      const me = { x: t.x, y: t.y };
      const c = t.cmd, speed = c.level === 2 ? w.s.speed2 : c.level === 1 ? w.s.speed1 : 0;
      const allies = this.p.focus && target.id === 0;
      for (let time = step; time <= horizon; time += step) {
        TV.advanceBullet(w.map, b, step);
        const lt = lead ? Math.min(time, 0.45) : 0;
        const tx = target.x + target.vx * lt, ty = target.y + target.vy * lt;
        if ((b.x - tx) ** 2 + (b.y - ty) ** 2 < hit2) return time;
        if (lead && speed && time < 0.5) {
          me.x += c.dx * speed * step;
          me.y += c.dy * speed * step;
          w.map.pushOut(me, R);
        }
        if (b.armed && (b.x - me.x) ** 2 + (b.y - me.y) ** 2 < (R + BR + 3) ** 2) return Infinity;
        if (allies) for (const o of w.tanks)
          if (o.alive && o !== t && o !== target && (b.x - o.x) ** 2 + (b.y - o.y) ** 2 < hit2) return Infinity;
      }
      return Infinity;
    }

    aim(target) {
      const w = this.w, t = this.t, p = this.p, c = t.cmd;
      const dist = Math.hypot(target.x - t.x, target.y - t.y);
      const leadTime = this.level === 'hard' || this.level === 'proxy' ? dist / w.bulletSpeed : 0;
      const direct = Math.atan2(target.y + target.vy * leadTime - t.y, target.x + target.vx * leadTime - t.x);
      const clear = w.map.lineClear(t.x, t.y, target.x, target.y, BR);
      let angle = null;
      if (this.level === 'easy') {
        if (clear) angle = direct;
      } else {
        const horizon = this.level === 'hard' ? 2 : 1.2;
        const tries = [direct];
        if (this.lastShot !== undefined) tries.push(this.lastShot);
        for (let k = 0; k < p.sweep; k++) tries.push(this.phase + k * Math.PI * 2 / p.sweep);
        this.phase += 0.137;
        let best = Infinity;
        for (const a of tries) {
          const time = this.trace(a, target, horizon);
          if (time < best) { best = time; angle = a; }
          if (a === direct && time < 0.6) break;
        }
        this.lastShot = angle === null ? undefined : angle;
      }
      let fire = angle !== null && this.fireWait <= 0 && (this.level !== 'hard' || t.cooldown <= dtLimit);
      // 困难 AI 在没有必中角度时也会做压制射击
      if (angle === null && this.level === 'hard' && clear && dist < w.map.cw * 6 && this.selfSafe(direct)) {
        angle = direct;
        fire = true;
      }
      if (angle !== null && p.noise === 0 && this.trace(angle, target, 0.4) === Infinity && this.trace(angle, target, 2) === Infinity) fire = false;
      if (angle === null) {
        c.aim = direct;
        c.fire = false;
        return false;
      }
      c.aim = angle + (w.rand() - 0.5) * 2 * p.noise;
      if (this.level === 'easy' && !w.map.lineClear(t.x, t.y, t.x + Math.cos(c.aim) * 70, t.y + Math.sin(c.aim) * 70, BR)) fire = false;
      c.fire = fire;
      if (fire && p.fireGap) {
        if (t.cooldown <= 0) this.fireWait = p.fireGap * (0.7 + w.rand() * 0.6);
      }
      return true;
    }

    desired(target, shot) {
      const w = this.w, t = this.t, cw = w.map.cw;
      if (!target) return null;
      if (this.level === 'easy' && (this.goal === null || Math.hypot(this.goal.x - t.x, this.goal.y - t.y) < 30 || w.rand() < 0.08)) {
        this.goal = w.rand() < 0.45 ? { x: target.x, y: target.y }
          : { x: (Math.floor(w.rand() * w.map.cols) + 0.5) * cw, y: (Math.floor(w.rand() * w.map.rows) + 0.5) * w.map.ch };
      }
      const g = this.level === 'easy' ? this.goal : target;
      const dx = target.x - t.x, dy = target.y - t.y, d = Math.hypot(dx, dy) || 1;
      const hard = this.level === 'hard';
      if (shot && this.level !== 'easy') {
        if (w.rand() < 0.02) this.strafe = -this.strafe;
        // 困难 AI 持续压近，只在贴脸时后撤
        const near = d < cw * (hard ? 0.9 : 1.6) ? -1 : d > cw * (hard ? 1.3 : 3) ? 1.3 : 0;
        return { x: dx / d * near - dy / d * this.strafe * 0.7, y: dy / d * near + dx / d * this.strafe * 0.7 };
      }
      // 多个困难 AI 从不同方向包抄
      let gx = g.x, gy = g.y;
      if (hard && d > cw * 2) {
        const side = t.id * 2.4;
        gx = Math.max(1, Math.min(w.map.W - 1, gx + Math.cos(side) * cw));
        gy = Math.max(1, Math.min(w.map.H - 1, gy + Math.sin(side) * cw));
      }
      const wp = w.map.waypoint(t.x, t.y, gx, gy);
      const vx = wp.x - t.x, vy = wp.y - t.y, len = Math.hypot(vx, vy) || 1;
      return { x: vx / len, y: vy / len };
    }

    move(target, shot) {
      const w = this.w, t = this.t, p = this.p, c = t.cmd;
      const want = this.desired(target, shot);
      if (!p.horizon) {
        c.level = want ? 1 : 0;
        if (want) { c.dx = want.x; c.dy = want.y; }
        return;
      }
      const steps = Math.ceil(p.horizon / PDT);
      const reach = (w.bulletSpeed + w.s.speed2) * p.horizon + 60;
      const threats = predict(w, steps).filter(b => (b.x - t.x) ** 2 + (b.y - t.y) ** 2 < reach * reach);
      const hard = this.level === 'hard';
      const margin = hard ? 3.5 : 1;
      const hit2 = (R + BR + margin) ** 2;
      const foes = hard ? w.tanks.filter(o => o.alive && o !== t && (t.id === 0 || o.id === 0 || !w.tanks[0].alive)) : [];

      const score = (dx, dy, level) => {
        const v = level === 2 ? w.s.speed2 : level === 1 ? w.s.speed1 : 0;
        const o = { x: t.x, y: t.y };
        let safe = steps + 1, closest = 1e9, mid = null;
        for (let k = 0; k < steps; k++) {
          if (v) {
            o.x += dx * v * PDT;
            o.y += dy * v * PDT;
            w.map.pushOut(o, R);
          }
          if (k === 8) mid = { x: o.x, y: o.y };
          let hit = false;
          for (const b of threats) {
            if (k >= b.alive || (b.owner === t.id && k < b.armedAt)) continue;
            const ex = b.xy[k * 2] - o.x, ey = b.xy[k * 2 + 1] - o.y, d2 = ex * ex + ey * ey;
            if (d2 < closest) closest = d2;
            if (d2 < hit2) { hit = true; break; }
          }
          if (hit) { safe = k; break; }
        }
        let s = safe * 1000 + Math.min(Math.sqrt(closest), 60) * (hard ? 1 : 0.2);
        if (want) s += (dx * want.x + dy * want.y) * level * (hard ? 45 : 18);
        if (!level && !want) s += 5;
        const q = mid || o;
        for (const f of foes) {
          const ex = q.x - f.x, ey = q.y - f.y, d = Math.hypot(ex, ey) || 1;
          if (d < 80) s -= (80 - d) * 1.5;
          // 避免停在对手炮口正前方
          const along = (ex * Math.cos(f.turret) + ey * Math.sin(f.turret)) / d;
          if (d < 220 && along > 0.97 && w.map.lineClear(f.x, f.y, q.x, q.y, BR)) s -= (220 - d) * 0.3;
        }
        return s;
      };

      let best = { dx: 0, dy: 0, level: 0 }, bs = score(0, 0, 0);
      for (let k = 0; k < p.dirs; k++) {
        const a = k * Math.PI * 2 / p.dirs, dx = Math.cos(a), dy = Math.sin(a);
        for (const level of hard ? [1, 2] : [2]) {
          const s = score(dx, dy, level);
          if (s > bs) { bs = s; best = { dx, dy, level }; }
        }
      }
      c.dx = best.dx;
      c.dy = best.dy;
      c.level = best.level;
    }
  }

  Object.assign(TV, { Bot, PROFILES });
})(typeof window !== 'undefined' ? window.TV : global.TV);
