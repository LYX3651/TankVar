(function (TV) {
  'use strict';
  const ROWS = { 2: 5, 3: 5, 4: 6, 5: 6, 6: 7, 7: 7, 8: 8 };
  const BUCKET = 64, PAD = 24;

  function mapSize(n) {
    const rows = ROWS[n], ch = TV.CELL, H = rows * ch, W = H * 16 / 9;
    const cols = Math.round(W / TV.CELL);
    return { cols, rows, W, H, cw: W / cols, ch };
  }

  // 出生点落在椭圆上，相邻两点的直线距离相等
  function spawnPoints(n, size) {
    const cx = size.W / 2, cy = size.H / 2;
    const rx = size.W / 2 - size.cw * 0.6, ry = size.H / 2 - size.ch * 0.6;
    const at = a => ({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
    if (n === 2) return [at(Math.PI), at(2 * Math.PI)];
    if (n === 3) {
      // 扁椭圆上没有三点等距解，直接用正三角形
      const side = Math.min(ry * 4 / 3, rx * 2 / Math.sqrt(3));
      const h = side * Math.sqrt(3) / 2;
      return [{ x: cx, y: cy - ry }, { x: cx + side / 2, y: cy - ry + h }, { x: cx - side / 2, y: cy - ry + h }];
    }
    const walk = (a0, d) => {
      const angles = [a0];
      for (let i = 0; i < n; i++) {
        const from = angles[i], p = at(from);
        let lo = from, hi = from;
        let found = false;
        for (let k = 1; k <= 720; k++) {
          hi = from + k * Math.PI / 360;
          const q = at(hi);
          if (Math.hypot(q.x - p.x, q.y - p.y) >= d) { found = true; break; }
          lo = hi;
        }
        if (!found) return { total: 99, angles };
        for (let k = 0; k < 40; k++) {
          const mid = (lo + hi) / 2, q = at(mid);
          if (Math.hypot(q.x - p.x, q.y - p.y) >= d) hi = mid; else lo = mid;
        }
        angles.push(hi);
      }
      return { total: angles[n] - a0, angles };
    };
    // 有些起点角度上不存在闭合解，依次尝试直到找到
    for (let k = 0; k < 180; k++) {
      const a0 = Math.PI + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.PI / 90;
      let lo = 0, hi = 2 * rx;
      for (let i = 0; i < 50; i++) {
        const mid = (lo + hi) / 2;
        if (walk(a0, mid).total > 2 * Math.PI) hi = mid; else lo = mid;
      }
      const r = walk(a0, lo);
      if (Math.abs(r.total - 2 * Math.PI) < 1e-6) return r.angles.slice(0, n).map(at);
    }
    throw new Error('无法布置出生点: ' + n);
  }

  function emptyGrid(size) {
    const v = [], h = [];
    for (let i = 0; i <= size.cols; i++) v.push(new Array(size.rows).fill(false));
    for (let i = 0; i < size.cols; i++) h.push(new Array(size.rows + 1).fill(false));
    for (let j = 0; j < size.rows; j++) v[0][j] = v[size.cols][j] = true;
    for (let i = 0; i < size.cols; i++) h[i][0] = h[i][size.rows] = true;
    return { v, h };
  }

  function orbits(size) {
    const { cols, rows } = size, seen = new Set(), out = [];
    const add = list => {
      const uniq = [];
      for (const e of list) {
        const key = e.join(',');
        if (!seen.has(key)) { seen.add(key); uniq.push(e); }
      }
      if (uniq.length) out.push(uniq);
    };
    for (let i = 1; i < cols; i++) for (let j = 0; j < rows; j++)
      add([['v', i, j], ['v', cols - i, j], ['v', i, rows - 1 - j], ['v', cols - i, rows - 1 - j]]);
    for (let i = 0; i < cols; i++) for (let j = 1; j < rows; j++)
      add([['h', i, j], ['h', cols - 1 - i, j], ['h', i, rows - j], ['h', cols - 1 - i, rows - j]]);
    return out;
  }

  function neighbors(g, size, i, j) {
    const out = [];
    if (!g.v[i][j]) out.push([i - 1, j]);
    if (!g.v[i + 1][j]) out.push([i + 1, j]);
    if (!g.h[i][j]) out.push([i, j - 1]);
    if (!g.h[i][j + 1]) out.push([i, j + 1]);
    return out;
  }

  function bfs(g, size, si, sj) {
    const dist = new Int16Array(size.cols * size.rows).fill(-1);
    dist[sj * size.cols + si] = 0;
    const queue = [[si, sj]];
    for (let h = 0; h < queue.length; h++) {
      const [i, j] = queue[h];
      for (const [a, b] of neighbors(g, size, i, j)) {
        const k = b * size.cols + a;
        if (dist[k] < 0) { dist[k] = dist[j * size.cols + i] + 1; queue.push([a, b]); }
      }
    }
    return dist;
  }

  const wallCount = (g, i, j) => g.v[i][j] + g.v[i + 1][j] + g.h[i][j] + g.h[i][j + 1];

  function segDist(p, x0, y0, x1, y1) {
    return Math.hypot(p.x - Math.max(x0, Math.min(x1, p.x)), p.y - Math.max(y0, Math.min(y1, p.y)));
  }

  function segmentOf(size, [t, i, j]) {
    const { cw, ch } = size;
    return t === 'v' ? [i * cw, j * ch, i * cw, (j + 1) * ch] : [i * cw, j * ch, (i + 1) * cw, j * ch];
  }

  function candidate(size, spawns, rand) {
    const g = emptyGrid(size);
    const list = orbits(size);
    for (let k = list.length - 1; k > 0; k--) {
      const r = Math.floor(rand() * (k + 1));
      [list[k], list[r]] = [list[r], list[k]];
    }
    const internal = (size.cols - 1) * size.rows + size.cols * (size.rows - 1);
    const target = Math.round(internal * 0.24);
    let placed = 0;
    for (const orbit of list) {
      if (placed >= target) break;
      if (orbit.some(e => spawns.some(p => segDist(p, ...segmentOf(size, e)) < TV.TANK.radius * 2.2))) continue;
      for (const [t, i, j] of orbit) g[t][i][j] = true;
      const crowded = orbit.some(([t, i, j]) => {
        const cells = t === 'v' ? [[i - 1, j], [i, j]] : [[i, j - 1], [i, j]];
        return cells.some(([a, b]) => wallCount(g, a, b) > 2);
      });
      if (crowded || bfs(g, size, 0, 0).includes(-1)) {
        for (const [t, i, j] of orbit) g[t][i][j] = false;
      } else placed += orbit.length;
    }
    return g;
  }

  function fairness(g, size, spawns) {
    const cells = spawns.map(p => [Math.floor(p.x / size.cw), Math.floor(p.y / size.ch)]);
    const near = [], walls = [];
    cells.forEach(([i, j], a) => {
      const d = bfs(g, size, i, j);
      near.push(Math.min(...cells.filter((_, b) => b !== a).map(([x, y]) => d[y * size.cols + x])));
      let w = 0;
      for (let x = Math.max(0, i - 1); x <= Math.min(size.cols - 1, i + 1); x++)
        for (let y = Math.max(0, j - 1); y <= Math.min(size.rows - 1, j + 1); y++) w += wallCount(g, x, y);
      walls.push(w);
    });
    const spread = a => Math.max(...a) - Math.min(...a);
    return spread(near) * 2 + spread(walls) * 0.5;
  }

  class GameMap {
    constructor(size, grid, spawns) {
      Object.assign(this, size);
      this.grid = grid;
      this.spawns = spawns;
      this.segments = [];
      for (let i = 0; i <= size.cols; i++) for (let j = 0; j < size.rows; j++)
        if (grid.v[i][j]) this.segments.push(segmentOf(size, ['v', i, j]));
      for (let i = 0; i < size.cols; i++) for (let j = 0; j <= size.rows; j++)
        if (grid.h[i][j]) this.segments.push(segmentOf(size, ['h', i, j]));
      const t = TV.WALL_T / 2;
      this.rects = this.segments.map(([x0, y0, x1, y1]) => [x0 - t, y0 - t, x1 + t, y1 + t]);
      this.bw = Math.ceil(this.W / BUCKET) + 1;
      this.bh = Math.ceil(this.H / BUCKET) + 1;
      this.buckets = Array.from({ length: this.bw * this.bh }, () => []);
      for (const r of this.rects) {
        const i0 = Math.max(0, Math.floor((r[0] - PAD) / BUCKET)), i1 = Math.min(this.bw - 1, Math.floor((r[2] + PAD) / BUCKET));
        const j0 = Math.max(0, Math.floor((r[1] - PAD) / BUCKET)), j1 = Math.min(this.bh - 1, Math.floor((r[3] + PAD) / BUCKET));
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) this.buckets[j * this.bw + i].push(r);
      }
    }

    near(x, y) {
      const i = Math.max(0, Math.min(this.bw - 1, (x / BUCKET) | 0));
      const j = Math.max(0, Math.min(this.bh - 1, (y / BUCKET) | 0));
      return this.buckets[j * this.bw + i];
    }

    hits(x, y, r) {
      for (const w of this.near(x, y)) {
        const dx = x - (x < w[0] ? w[0] : x > w[2] ? w[2] : x);
        const dy = y - (y < w[1] ? w[1] : y > w[3] ? w[3] : y);
        if (dx * dx + dy * dy < r * r) return true;
      }
      return false;
    }

    // 把圆形物体推出墙体，并限制在场内
    pushOut(o, r) {
      for (let pass = 0; pass < 2; pass++) {
        for (const w of this.near(o.x, o.y)) {
          const px = o.x < w[0] ? w[0] : o.x > w[2] ? w[2] : o.x;
          const py = o.y < w[1] ? w[1] : o.y > w[3] ? w[3] : o.y;
          const dx = o.x - px, dy = o.y - py, d2 = dx * dx + dy * dy;
          if (d2 >= r * r || d2 === 0) continue;
          const d = Math.sqrt(d2);
          o.x = px + dx / d * r;
          o.y = py + dy / d * r;
        }
      }
      const m = TV.WALL_T / 2 + r;
      o.x = Math.max(m, Math.min(this.W - m, o.x));
      o.y = Math.max(m, Math.min(this.H - m, o.y));
    }

    lineClear(x0, y0, x1, y1, r) {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 5);
      for (let k = 1; k <= n; k++)
        if (this.hits(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, r)) return false;
      return true;
    }

    cellOf(x, y) {
      return [Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cw))),
        Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.ch)))];
    }

    // 返回从 (x,y) 走向 (tx,ty) 时下一个应该去的点
    waypoint(x, y, tx, ty) {
      const [si, sj] = this.cellOf(x, y), [ti, tj] = this.cellOf(tx, ty);
      if (si === ti && sj === tj) return { x: tx, y: ty };
      const key = tj * this.cols + ti;
      this.cache = this.cache || new Map();
      let d = this.cache.get(key);
      if (!d) { d = bfs(this.grid, this, ti, tj); this.cache.set(key, d); }
      let best = null, bd = d[sj * this.cols + si];
      for (const [a, b] of neighbors(this.grid, this, si, sj)) {
        const v = d[b * this.cols + a];
        if (v >= 0 && v < bd) { bd = v; best = [a, b]; }
      }
      if (!best) return { x: tx, y: ty };
      // 先回到本格中心附近再穿过开口，避免卡墙角
      const cx = (si + 0.5) * this.cw, cy = (sj + 0.5) * this.ch;
      const off = best[0] !== si ? Math.abs(y - cy) : Math.abs(x - cx);
      if (off > this.ch / 2 - TV.TANK.radius - TV.WALL_T) return { x: cx, y: cy };
      return { x: (best[0] + 0.5) * this.cw, y: (best[1] + 0.5) * this.ch };
    }
  }

  function generateMap(n, rand) {
    const size = mapSize(n), spawns = spawnPoints(n, size);
    let best = null, score = Infinity;
    for (let k = 0; k < 24; k++) {
      const g = candidate(size, spawns, rand);
      const s = fairness(g, size, spawns);
      if (s < score) { score = s; best = g; }
    }
    return new GameMap(size, best, spawns);
  }

  Object.assign(TV, { mapSize, spawnPoints, generateMap, bfs });
})(typeof window !== 'undefined' ? window.TV : global.TV);
