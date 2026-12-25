(function (TV) {
  'use strict';
  const stick = () => ({ id: null, dx: 0, dy: 0 });
  const left = stick(), right = stick();
  let settings = TV.DEFAULTS, editing = null, onLayout = null;

  const center = side => ({
    x: settings[side + 'X'] * window.innerWidth,
    y: settings[side + 'Y'] * window.innerHeight,
    r: side === 'left' ? settings.leftRadius : settings.rightRadius
  });

  function offset(s, side, e) {
    const c = center(side);
    s.dx = e.clientX - c.x;
    s.dy = e.clientY - c.y;
  }

  function near(side, e, scale) {
    const c = center(side);
    return Math.hypot(e.clientX - c.x, e.clientY - c.y) <= c.r * scale;
  }

  function drag(e) {
    const s = editing.side;
    const lim = k => TV.LIMITS[s + k];
    const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
    settings[s + 'X'] = clamp(e.clientX / window.innerWidth, lim('X'));
    settings[s + 'Y'] = clamp(e.clientY / window.innerHeight, lim('Y'));
  }

  function down(e) {
    e.preventDefault();
    TV.audio.unlock();
    if (onLayout) {
      for (const side of ['left', 'right']) if (near(side, e, 1.2)) editing = { side, id: e.pointerId };
      return;
    }
    // 手指可以落在圆环稍外侧，右摇杆这样能直接开火
    let best = null, bd = 2.2;
    for (const [s, side] of [[left, 'left'], [right, 'right']]) {
      const c = center(side);
      const d = Math.hypot(e.clientX - c.x, e.clientY - c.y) / c.r;
      if (s.id === null && d <= bd) { bd = d; best = [s, side]; }
    }
    if (!best) return;
    best[0].id = e.pointerId;
    offset(best[0], best[1], e);
  }

  function move(e) {
    if (editing && editing.id === e.pointerId) return drag(e);
    if (left.id === e.pointerId) offset(left, 'left', e);
    if (right.id === e.pointerId) offset(right, 'right', e);
  }

  function up(e) {
    if (editing && editing.id === e.pointerId) { editing = null; onLayout(); }
    for (const s of [left, right]) if (s.id === e.pointerId) { s.id = null; s.dx = s.dy = 0; }
  }

  function circle(g, x, y, r, fill, stroke) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
  }

  TV.input = {
    attach(el) {
      el.addEventListener('pointerdown', down);
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    },
    configure(s) { settings = s; },
    layout(cb) { onLayout = cb; editing = null; },
    reset() { for (const s of [left, right]) { s.id = null; s.dx = s.dy = 0; } },

    apply(cmd) {
      const d = Math.hypot(left.dx, left.dy), r = settings.leftRadius;
      cmd.level = d < r * settings.deadRatio ? 0 : d < r * settings.midRatio ? 1 : 2;
      if (cmd.level) { cmd.dx = left.dx / d; cmd.dy = left.dy / d; }
      const a = Math.hypot(right.dx, right.dy);
      if (right.id !== null && a > 6) cmd.aim = Math.atan2(right.dy, right.dx);
      cmd.fire = right.id !== null && a > settings.rightRadius;
    },

    draw(g) {
      const knob = (s, c) => {
        const d = Math.hypot(s.dx, s.dy), k = d > c.r ? c.r / d : 1;
        circle(g, c.x + s.dx * k, c.y + s.dy * k, c.r * 0.22, 'rgba(70,82,100,.75)', '#fff');
      };
      const l = center('left'), r = center('right');
      circle(g, l.x, l.y, l.r, 'rgba(90,105,125,.14)', 'rgba(90,105,125,.6)');
      circle(g, l.x, l.y, l.r * settings.midRatio, 'rgba(90,105,125,.14)', 'rgba(90,105,125,.5)');
      circle(g, l.x, l.y, l.r * settings.deadRatio, 'rgba(90,105,125,.2)', 'rgba(90,105,125,.5)');
      knob(left, l);
      const firing = right.id !== null && Math.hypot(right.dx, right.dy) > r.r;
      circle(g, r.x, r.y, r.r, firing ? 'rgba(214,60,60,.22)' : 'rgba(90,105,125,.18)', firing ? 'rgba(214,60,60,.85)' : 'rgba(90,105,125,.6)');
      knob(right, r);
    }
  };
})(window.TV);
