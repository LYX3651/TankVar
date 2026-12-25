(function (TV) {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('game');
  const KEY = 'tankvar.settings';

  let settings = load();
  let world = null, bots = [], state = 'menu', back = 'menu';
  let deathShown = false, resultShown = false, revived = false, streak = {}, firstBlood = false;
  let last = 0, acc = 0;

  function load() {
    try { return TV.sanitize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return TV.sanitize(null); }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(settings)); }

  function applySettings() {
    TV.input.configure(settings);
    TV.audio.setVolumes(settings.sfxVol, settings.bgmVol);
  }

  const PANELS = ['menu', 'pause', 'death', 'result', 'settings'];
  function show(name) {
    for (const id of PANELS) $(id).classList.toggle('hidden', id !== name);
    $('pauseBtn').classList.toggle('hidden', !(state === 'play' && !name));
  }

  function demo() {
    const s = Object.assign({}, settings, { players: 6 });
    world = new TV.World(s, (Math.random() * 4294967296) >>> 0);
    bots = world.tanks.map(t => new TV.Bot(world, t, 'medium'));
    world.tanks[0].name = 'DeepSeek';
    acc = 0;
    TV.render.reset();
    $('matchInfo').textContent = `${settings.players} 人混战，敌人难度${{ easy: '简单', medium: '中级', hard: '困难' }[settings.difficulty]}`;
  }

  function stepDemo(dt) {
    acc += dt;
    while (acc >= TV.STEP) {
      acc -= TV.STEP;
      for (const b of bots) b.update(TV.STEP);
      world.step(TV.STEP);
      for (const e of world.events) if (e.type === 'kill') TV.render.burst(e.x, e.y, world.tanks[e.victim].color, 40, 240);
      world.events.length = 0;
    }
    TV.render.update(world, dt);
    if (world.aliveCount() <= 1 || world.time > 40) demo();
  }

  function start() {
    world = new TV.World(Object.assign({}, settings), (Math.random() * 4294967296) >>> 0);
    bots = world.tanks.slice(1).map(t => new TV.Bot(world, t, settings.difficulty));
    deathShown = resultShown = revived = firstBlood = false;
    streak = {};
    acc = 0;
    $('feed').textContent = '';
    TV.render.reset();
    TV.input.reset();
    state = 'play';
    show(null);
    TV.audio.music(true);
  }

  function pause() {
    if (state !== 'play') return;
    state = 'pause';
    TV.input.reset();
    show('pause');
    TV.audio.music(false);
  }

  function resume() {
    state = 'play';
    show(null);
    TV.audio.music(true);
  }

  function announce(e) {
    const killer = world.tanks[e.killer], victim = world.tanks[e.victim];
    const name = t => {
      const b = document.createElement('b');
      b.style.setProperty('--c', t.color);
      b.textContent = t.name;
      return b;
    };
    let title = '';
    const self = killer === victim;
    if (!self) {
      const s = streak[killer.id] || { n: 0, at: -99 };
      s.n = world.time - s.at < 8 ? s.n + 1 : 1;
      s.at = world.time;
      streak[killer.id] = s;
      title = ['', '', '双杀', '三连决胜', '四连超凡', '五连绝世'][Math.min(s.n, 5)];
      if (!firstBlood) title = '第一滴血';
      firstBlood = true;
    }
    const div = document.createElement('div');
    div.className = 'kill';
    if (title) {
      const small = document.createElement('small');
      small.textContent = title;
      div.append(small);
    }
    const line = document.createElement('div');
    line.className = 'line';
    const verb = text => Object.assign(document.createElement('i'), { textContent: text });
    if (self) line.append(name(victim), verb('被自己的炮弹击毁'));
    else line.append(name(killer), verb('击败了'), name(victim));
    div.append(line);
    const feed = $('feed');
    feed.append(div);
    while (feed.children.length > 3) feed.firstChild.remove();
    setTimeout(() => div.remove(), 2600);
    TV.audio.play(title ? 'multi' : 'kill');
  }

  function handleEvents() {
    for (const e of world.events) {
      if (e.type === 'fire') { if (e.id === 0) TV.audio.play('fire'); }
      else if (e.type === 'bounce') TV.audio.play('bounce');
      else if (e.type === 'expire') TV.render.burst(e.x, e.y, '#777f8c', 10, 90);
      else if (e.type === 'kill') {
        TV.render.burst(e.x, e.y, world.tanks[e.victim].color, 46, 260);
        TV.render.burst(e.x, e.y, '#ffb13b', 24, 170);
        TV.audio.play('boom');
        announce(e);
      }
    }
    world.events.length = 0;
  }

  function finish(title, text, sound) {
    resultShown = true;
    $('resultTitle').textContent = title;
    $('result').classList.toggle('win', sound === 'win');
    $('resultText').textContent = text + (revived ? '（本局使用过复活）' : '');
    TV.input.reset();
    show('result');
    TV.audio.play(sound);
  }

  // 结束判定稍作延迟，让爆炸和播报先播放
  let endTimer = 0;
  function judge(dt) {
    if (resultShown) return;
    const me = world.tanks[0], alive = world.aliveCount();
    const over = world.timeUp || alive <= 1;
    const needMenu = !me.alive && !deathShown && !world.timeUp;
    if (!over && !needMenu) { endTimer = 0; return; }
    if (deathShown && !over) return;
    endTimer += dt;
    if (endTimer < 0.9) return;
    endTimer = 0;
    if (needMenu) {
      deathShown = true;
      $('spectateBtn').classList.toggle('hidden', alive <= 1);
      TV.input.reset();
      show('death');
      TV.audio.play('lose');
    } else if (world.timeUp) finish('平局', '3 分钟时间到', 'lose');
    else if (me.alive) finish('胜利', '你是最后的幸存者', 'win');
    else if (!$('death').classList.contains('hidden')) return;
    else {
      const winner = world.tanks.find(t => t.alive);
      finish('对局结束', winner ? winner.name + ' 获胜' : '全员阵亡，平局', 'lose');
    }
  }

  function revive(mode) {
    world.revive(world.tanks[0], mode);
    revived = true;
    deathShown = false;
    endTimer = 0;
    TV.input.reset();
    show(null);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    // 只剩一人且玩家在死亡菜单时冻结战场，避免复活前局面继续变化
    const frozen = state === 'play' && !$('death').classList.contains('hidden') && world.aliveCount() <= 1;
    if (state === 'menu') stepDemo(dt);
    else if (state === 'play' && !frozen) {
      acc += dt;
      while (acc >= TV.STEP) {
        acc -= TV.STEP;
        if (world.tanks[0].alive) TV.input.apply(world.tanks[0].cmd);
        for (const b of bots) b.update(TV.STEP);
        world.step(TV.STEP);
        handleEvents();
      }
      TV.render.update(world, dt);
      judge(dt);
    }
    const mode = settings.screenMode;
    const g = TV.render.draw(canvas, world, mode, state === 'menu');
    const playing = state === 'play' && world.tanks[0].alive && !resultShown;
    if (playing || state === 'layout') TV.input.draw(g);
  }

  const pct = v => Math.round(v * 100) + '%';
  const FIELDS = [
    ['对局'],
    ['players', '游玩人数', 1],
    ['difficulty', '敌人难度', [['easy', '简单'], ['medium', '中级'], ['hard', '困难']]],
    ['speed1', '一段位移速度', 5],
    ['speed2', '二段位移速度', 5],
    ['bulletAuto', '炮弹速度 = 二段速度 ×2', 'check'],
    ['bulletSpeed', '炮弹飞行速度', 10],
    ['bulletLife', '炮弹持续时间', 1, v => v + ' 秒'],
    ['maxBullets', '每人同时存在炮弹数', 1],
    ['fireInterval', '连射间隔', 0.05, v => v.toFixed(2) + ' 秒'],
    ['画面与操作'],
    ['screenMode', '屏幕适配', [['letterbox', '黑边填充'], ['stretch', '拉伸铺满']]],
    ['leftRadius', '左摇杆大小', 5],
    ['deadRatio', '左摇杆静止区', 0.02, pct],
    ['midRatio', '左摇杆一段区', 0.02, pct],
    ['rightRadius', '右摇杆大小', 5],
    ['leftX', '左摇杆水平位置', 0.01, pct],
    ['leftY', '左摇杆垂直位置', 0.01, pct],
    ['rightX', '右摇杆水平位置', 0.01, pct],
    ['rightY', '右摇杆垂直位置', 0.01, pct],
    ['声音'],
    ['sfxVol', '音效音量', 0.05, pct],
    ['bgmVol', '音乐音量', 0.05, pct]
  ];

  function buildForm() {
    const form = $('form');
    form.textContent = '';
    let group = null;
    for (const [key, label, kind, fmt] of FIELDS) {
      if (!label) {
        group = document.createElement('section');
        group.className = 'group';
        group.append(Object.assign(document.createElement('h3'), { textContent: key }));
        form.append(group);
        continue;
      }
      const choices = Array.isArray(kind);
      const row = document.createElement(choices ? 'div' : 'label');
      row.className = 'field';
      row.append(Object.assign(document.createElement('span'), { textContent: label }));
      if (choices) {
        const seg = document.createElement('div');
        seg.className = 'segment';
        seg.dataset.key = key;
        for (const [value, text] of kind) {
          const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, value });
          b.setAttribute('aria-pressed', String(settings[key] === value));
          b.onclick = () => {
            set(key, value);
            for (const other of seg.children) other.setAttribute('aria-pressed', String(other === b));
          };
          seg.append(b);
        }
        row.append(seg);
      } else if (kind === 'check') {
        const input = Object.assign(document.createElement('input'), { type: 'checkbox', checked: settings[key], name: key });
        input.onchange = () => { set(key, input.checked); buildForm(); };
        row.append(input);
      } else {
        const [min, max] = TV.LIMITS[key];
        const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step: kind, name: key });
        const locked = key === 'bulletSpeed' && settings.bulletAuto;
        input.value = locked ? TV.bulletSpeedOf(settings) : settings[key];
        input.disabled = locked;
        const out = document.createElement('output');
        const print = v => {
          out.textContent = fmt ? fmt(v) : v;
          input.style.setProperty('--p', (v - min) / (max - min) * 100 + '%');
        };
        print(Number(input.value));
        input.oninput = () => {
          set(key, Number(input.value));
          print(Number(input.value));
          // 只更新联动的滑块，重建整个表单会打断正在进行的拖动
          if (key === 'speed2' && settings.bulletAuto) {
            const linked = form.querySelector('[name=bulletSpeed]');
            linked.value = TV.bulletSpeedOf(settings);
            linked.nextElementSibling.textContent = linked.value;
            linked.style.setProperty('--p', (linked.value - linked.min) / (linked.max - linked.min) * 100 + '%');
          }
        };
        row.append(input, out);
      }
      group.append(row);
    }
  }

  function set(key, value) {
    settings = TV.sanitize(Object.assign({}, settings, { [key]: value }));
    save();
    applySettings();
  }

  function showBgm() {
    $('bgmName').textContent = TV.audio.bgmName ? '当前: ' + TV.audio.bgmName : '尚未导入背景音乐';
  }

  async function importBgm(blob, name) {
    const msg = $('biliMsg');
    if (!(await TV.audio.canPlay(blob))) { msg.textContent = '无法播放这个文件，请换一个音频。'; return; }
    try {
      await TV.audio.save(blob, name);
      msg.textContent = '已导入。';
    } catch (e) {
      msg.textContent = '已导入，但保存失败，重启后需要重新导入。';
    }
    showBgm();
  }

  // 由原生外壳下载完成后回调
  TV.onBili = async (ok, info) => {
    if (!ok) { $('biliMsg').textContent = '提取失败: ' + info; return; }
    try {
      const res = await fetch('bili.m4a?t=' + Date.now());
      if (!res.ok) throw new Error(res.status);
      await importBgm(new Blob([await res.arrayBuffer()], { type: 'audio/mp4' }), info);
    } catch (e) {
      $('biliMsg').textContent = '读取下载结果失败。';
    }
  };

  function bili() {
    const url = $('biliUrl').value.trim();
    if (!url) return;
    const ios = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bili;
    if (window.TVNative) window.TVNative.bili(url);
    else if (ios) ios.postMessage(url);
    else { $('biliMsg').textContent = '提取功能仅在手机安装版中可用。'; return; }
    $('biliMsg').textContent = '正在提取音频…';
  }

  const ACTIONS = {
    start,
    resume,
    menu() { state = 'menu'; $('feed').textContent = ''; demo(); show('menu'); TV.audio.music(false); },
    settings() { back = state === 'pause' ? 'pause' : 'menu'; buildForm(); showBgm(); $('biliMsg').textContent = ''; show('settings'); },
    closeSettings() { if (state === 'menu') demo(); show(back); },
    spectate() { show(null); },
    reviveHere() { revive('here'); },
    reviveCorner() { revive('corner'); },
    async bgmClear() { await TV.audio.clear(); showBgm(); },
    bili,
    reset() { settings = TV.sanitize(null); save(); applySettings(); buildForm(); },
    layout() {
      const prev = state;
      state = 'layout';
      show(null);
      $('layoutBar').classList.remove('hidden');
      TV.input.layout(save);
      ACTIONS.layoutDone = () => {
        state = prev;
        TV.input.layout(null);
        save();
        $('layoutBar').classList.add('hidden');
        buildForm();
        show('settings');
      };
    }
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    TV.audio.unlock();
    ACTIONS[b.dataset.act]();
  });
  $('pauseBtn').onclick = () => {
    // 观战中点暂停键，回到可以复活的菜单
    if (world.tanks[0].alive || resultShown) return pause();
    $('spectateBtn').classList.toggle('hidden', world.aliveCount() <= 1);
    show('death');
  };
  $('bgmFile').onchange = e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 60 * 1024 * 1024) { $('biliMsg').textContent = '文件超过 60MB，请换一个。'; return; }
    importBgm(f, f.name);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); TV.audio.music(false); }
    else if (state === 'play') TV.audio.music(true);
  });
  TV.pause = () => { pause(); TV.audio.music(false); };

  $('version').textContent = 'V' + TV.VERSION;
  applySettings();
  TV.input.attach(canvas);
  TV.audio.load();
  demo();
  requestAnimationFrame(frame);
})(window.TV);
