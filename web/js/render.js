(function (TV) {
  'use strict';
  const SW = 1600, SH = 900, BAR = 60;
  const particles = [], trails = [];

  function view(mode) {
    const w = window.innerWidth, h = window.innerHeight;
    let sx = w / SW, sy = h / SH;
    if (mode !== 'stretch') sx = sy = Math.min(sx, sy);
    return { sx, sy, x: (w - SW * sx) / 2, y: (h - SH * sy) / 2 };
  }

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.4 + Math.random() * 0.4, color, size: 2 + Math.random() * 4 });
    }
  }

  function update(world, dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.life <= 0) particles.splice(i, 1);
    }
    world.tanks.forEach((t, i) => {
      const trail = trails[i] || (trails[i] = []);
      const tail = trail[trail.length - 1];
      if (t.alive && (!tail || Math.hypot(t.x - tail.x, t.y - tail.y) > 8)) trail.push({ x: t.x, y: t.y, a: t.body, born: world.time });
      while (trail.length && world.time - trail[0].born > 0.9) trail.shift();
    });
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function drawTank(g, t) {
    const L = TV.TANK.length, W = TV.TANK.width;
    g.save();
    g.translate(t.x, t.y);
    if (t.invuln > 0) g.globalAlpha = 0.45 + 0.35 * Math.sin(t.invuln * 18);
    g.rotate(t.body);
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(0,0,0,.55)';
    for (const side of [-1, 1]) {
      g.fillStyle = t.color;
      roundRect(g, -L / 2, side * W / 2 - 4.5, L, 9, 3);
      g.fill();
      g.stroke();
      g.fillStyle = 'rgba(0,0,0,.28)';
      for (let x = -L / 2 + 4; x < L / 2 - 3; x += 7) g.fillRect(x, side * W / 2 - 3.5, 2.5, 7);
    }
    g.fillStyle = t.color;
    roundRect(g, -L / 2 + 4, -W / 2 + 3, L - 8, W - 6, 4);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.22)';
    g.fill();
    g.stroke();
    g.rotate(t.turret - t.body);
    g.fillStyle = t.color;
    g.fillRect(4, -3.5, 22, 7);
    g.strokeRect(4, -3.5, 22, 7);
    g.beginPath();
    g.arc(0, 0, 9, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 3.5, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.fill();
    g.restore();
  }

  function clock(sec) {
    const t = Math.max(0, sec), m = Math.floor(t / 60), s = t - m * 60;
    return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0');
  }

  function pill(g, x, y, w, h, fill) {
    roundRect(g, x, y, w, h, h / 2);
    g.fillStyle = fill;
    g.fill();
  }

  function drawBar(g, world) {
    g.fillStyle = '#16213a';
    g.fillRect(0, 0, SW, BAR);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.font = 'italic 900 24px sans-serif';
    g.fillStyle = '#fff';
    g.fillText('坦克大战', 20, 31);
    const slot = 1220 / world.tanks.length;
    world.tanks.forEach((t, i) => {
      const x = 170 + i * slot, w = slot - 10;
      g.globalAlpha = t.alive ? 1 : 0.35;
      pill(g, x, 10, w, 40, 'rgba(255,255,255,.1)');
      pill(g, x + 5, 15, 30, 30, t.color);
      g.strokeStyle = 'rgba(255,255,255,.75)';
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.font = '900 17px sans-serif';
      g.fillText(t.kills, x + 20, 31);
      g.textAlign = 'left';
      g.font = `700 ${world.tanks.length > 6 ? 15 : 19}px sans-serif`;
      g.fillText(t.name, x + 43, 31, w - 52);
      g.globalAlpha = 1;
    });
    const left = TV.MATCH_TIME - world.time;
    pill(g, SW - 186, 10, 172, 40, left < 30 ? '#e5484d' : 'rgba(0,0,0,.35)');
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.font = '800 26px sans-serif';
    g.fillText(clock(left), SW - 100, 31);
  }

  function drawWorld(g, world) {
    const map = world.map;
    const scale = Math.min((SW - 80) / map.W, (SH - BAR - 50) / map.H);
    g.save();
    g.translate((SW - map.W * scale) / 2, BAR + (SH - BAR - map.H * scale) / 2);
    g.scale(scale, scale);
    g.shadowColor = 'rgba(22,33,58,.25)';
    g.shadowBlur = 24;
    g.shadowOffsetY = 8;
    g.fillStyle = '#fbfcfe';
    g.fillRect(0, 0, map.W, map.H);
    g.shadowColor = 'transparent';
    // 棋盘格让距离感更清楚
    g.fillStyle = '#eef2fa';
    for (let i = 0; i < map.cols; i++) for (let j = i % 2; j < map.rows; j += 2) g.fillRect(i * map.cw, j * map.ch, map.cw, map.ch);

    g.lineCap = 'round';
    trails.forEach(trail => {
      for (let i = 1; i < trail.length; i++) {
        const p = trail[i - 1], q = trail[i];
        g.strokeStyle = `rgba(150,160,175,${Math.max(0, 0.28 * (1 - (world.time - q.born) / 0.9))})`;
        g.lineWidth = 3;
        for (const side of [-12, 12]) {
          g.beginPath();
          g.moveTo(p.x - Math.sin(p.a) * side, p.y + Math.cos(p.a) * side);
          g.lineTo(q.x - Math.sin(q.a) * side, q.y + Math.cos(q.a) * side);
          g.stroke();
        }
      }
    });

    g.beginPath();
    for (const [x0, y0, x1, y1] of map.segments) { g.moveTo(x0, y0); g.lineTo(x1, y1); }
    g.lineWidth = TV.WALL_T;
    g.strokeStyle = 'rgba(22,33,58,.18)';
    g.save();
    g.translate(0, 4);
    g.stroke();
    g.restore();
    g.strokeStyle = '#223052';
    g.stroke();

    for (const b of world.bullets) {
      const v = Math.hypot(b.vx, b.vy), tail = Math.min(22, b.age * v);
      g.strokeStyle = world.tanks[b.owner].color + '66';
      g.lineWidth = TV.BULLET_R * 1.3;
      g.beginPath();
      g.moveTo(b.x - b.vx / v * tail, b.y - b.vy / v * tail);
      g.lineTo(b.x, b.y);
      g.stroke();
      g.fillStyle = '#1b1e24';
      g.beginPath();
      g.arc(b.x, b.y, TV.BULLET_R, 0, Math.PI * 2);
      g.fill();
    }

    for (const t of world.tanks) {
      if (!t.alive) continue;
      if (t.id === 0) {
        g.strokeStyle = t.color;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(t.x, t.y, 27, 0, Math.PI * 2);
        g.stroke();
      }
      drawTank(g, t);
    }

    for (const p of particles) {
      g.globalAlpha = Math.min(1, p.life * 2.5);
      g.fillStyle = p.color;
      g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    g.globalAlpha = 1;

    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = '800 17px sans-serif';
    g.lineJoin = 'round';
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    for (const t of world.tanks) {
      if (!t.alive) continue;
      const y = t.y < 46 ? t.y + 42 : t.y - 30;
      g.strokeText(t.name, t.x, y);
      g.fillStyle = t.color;
      g.fillText(t.name, t.x, y);
    }
    g.restore();
  }

  TV.render = {
    reset() { particles.length = 0; trails.length = 0; },
    burst,
    update,
    draw(canvas, world, mode, backdrop) {
      const g = canvas.getContext('2d');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#000';
      g.fillRect(0, 0, window.innerWidth, window.innerHeight);
      const v = view(mode);
      g.save();
      g.translate(v.x, v.y);
      g.scale(v.sx, v.sy);
      g.fillStyle = '#dbe3f1';
      g.fillRect(0, 0, SW, SH);
      drawWorld(g, world);
      // 菜单背景的演示对局不显示顶部栏
      if (!backdrop) drawBar(g, world);
      g.restore();
      return g;
    }
  };
})(window.TV);
