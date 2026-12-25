(function (TV) {
  'use strict';
  let ctx = null, sfxVol = 0.7, noiseBuf = null;
  const bgm = new Audio();
  bgm.loop = true;
  let bgmUrl = null;
  const last = {};

  function context() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }

  function tone(freq, to, dur, type, gain, delay) {
    const c = context();
    if (!c || !sfxVol) return;
    const at = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(gain * sfxVol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g).connect(c.destination);
    o.start(at);
    o.stop(at + dur);
  }

  function noise(gain) {
    const c = context();
    if (!c || !sfxVol) return;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = noiseBuf;
    g.gain.value = gain * sfxVol;
    s.connect(g).connect(c.destination);
    s.start();
  }

  const SOUNDS = {
    fire: () => tone(420, 120, 0.09, 'square', 0.09),
    bounce: () => tone(900, 600, 0.04, 'triangle', 0.05),
    boom: () => { noise(0.5); tone(160, 40, 0.35, 'sawtooth', 0.25); },
    // 击杀播报提示音
    kill: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.3, i * 0.08)),
    multi: () => [659, 784, 988, 1319].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.32, i * 0.07)),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.3, i * 0.14)),
    lose: () => [392, 330, 262].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.3, i * 0.18))
  };

  function store(mode, run) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('tankvar', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('files');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction('files', mode);
        const req = run(tx.objectStore('files'));
        tx.oncomplete = () => { db.close(); resolve(req.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }

  function use(record) {
    bgm.pause();
    if (bgmUrl) URL.revokeObjectURL(bgmUrl);
    bgmUrl = record ? URL.createObjectURL(record.blob) : null;
    if (bgmUrl) bgm.src = bgmUrl; else bgm.removeAttribute('src');
    TV.audio.bgmName = record ? record.name : '';
  }

  TV.audio = {
    bgmName: '',
    unlock: context,
    play(name) {
      // 限制同类音效的密度
      const now = performance.now();
      if (now - (last[name] || 0) < 60) return;
      last[name] = now;
      SOUNDS[name]();
    },
    setVolumes(sfx, music) { sfxVol = sfx; bgm.volume = music; },
    music(on) {
      if (on && bgmUrl) bgm.play().catch(() => {});
      else bgm.pause();
    },
    async load() {
      try { use(await store('readonly', s => s.get('bgm'))); } catch (e) { console.warn('读取背景音乐失败', e); }
    },
    async save(blob, name) {
      const record = { blob, name };
      use(record);
      await store('readwrite', s => s.put(record, 'bgm'));
    },
    async clear() {
      use(null);
      await store('readwrite', s => s.delete('bgm'));
    },
    canPlay(blob) {
      return new Promise(resolve => {
        const a = new Audio(), url = URL.createObjectURL(blob);
        const done = ok => { URL.revokeObjectURL(url); resolve(ok); };
        a.onloadedmetadata = () => done(true);
        a.onerror = () => done(false);
        a.src = url;
      });
    }
  };
})(window.TV);
