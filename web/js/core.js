(function (TV) {
  'use strict';
  TV.VERSION = '0.1.0';
  TV.TANK = { length: 38, width: 30, radius: 16 };
  TV.BULLET_R = 5;
  TV.WALL_T = 8;
  TV.CELL = TV.TANK.length * 3; // 墙间距 = 3 个车长
  TV.STEP = 1 / 120;
  TV.MATCH_TIME = 180; // 超时判平局

  TV.DEFAULTS = {
    players: 4, difficulty: 'medium',
    speed1: 90, speed2: 150,
    bulletAuto: true, bulletSpeed: 300, bulletLife: 10, maxBullets: 30, fireInterval: 0.3,
    screenMode: 'letterbox',
    leftRadius: 80, deadRatio: 0.28, midRatio: 0.7, rightRadius: 60,
    leftX: 0.12, leftY: 0.72, rightX: 0.88, rightY: 0.72,
    sfxVol: 0.7, bgmVol: 0.5
  };

  TV.LIMITS = {
    players: [2, 8], speed1: [30, 250], speed2: [60, 400], bulletSpeed: [100, 900],
    bulletLife: [2, 30], maxBullets: [1, 60], fireInterval: [0.1, 2],
    leftRadius: [45, 160], deadRatio: [0.1, 0.5], midRatio: [0.55, 0.9], rightRadius: [30, 130],
    leftX: [0.04, 0.96], leftY: [0.1, 0.94], rightX: [0.04, 0.96], rightY: [0.1, 0.94],
    sfxVol: [0, 1], bgmVol: [0, 1]
  };

  TV.sanitize = function (raw) {
    const s = Object.assign({}, TV.DEFAULTS);
    if (!raw || typeof raw !== 'object') return s;
    for (const k in TV.DEFAULTS) {
      const v = raw[k];
      if (typeof v !== typeof TV.DEFAULTS[k]) continue;
      if (TV.LIMITS[k]) {
        if (Number.isFinite(v)) s[k] = Math.min(TV.LIMITS[k][1], Math.max(TV.LIMITS[k][0], v));
      } else s[k] = v;
    }
    s.players = Math.round(s.players);
    s.maxBullets = Math.round(s.maxBullets);
    if (!['easy', 'medium', 'hard'].includes(s.difficulty)) s.difficulty = 'medium';
    if (!['letterbox', 'stretch'].includes(s.screenMode)) s.screenMode = 'letterbox';
    return s;
  };

  TV.bulletSpeedOf = s => (s.bulletAuto ? s.speed2 * 2 : s.bulletSpeed);

  TV.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  TV.ROSTER = [
    { name: '你', color: '#1565d8' },
    { name: 'GPT 6.3 Astra', color: '#23272e' },
    { name: '豆包 2.2 Turbo', color: '#c62f45' },
    { name: 'Fable 5.2', color: '#3b7d16' },
    { name: 'Gemini Neon', color: '#6b3fb5' },
    { name: 'Claude Opus 5.5', color: '#c96a0c' },
    { name: 'DeepSeek', color: '#0f8f94' },
    { name: 'Grok 5', color: '#b0368f' }
  ];
})(typeof window !== 'undefined' ? (window.TV = window.TV || {}) : (global.TV = global.TV || {}));
