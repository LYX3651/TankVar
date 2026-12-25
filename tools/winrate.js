// 用“模拟玩家”机器人测各难度胜率: node tools/winrate.js [局数] [难度] [人数,...]
const TV = require('./load');

const games = Number(process.argv[2] || 100);
const levels = process.argv[3] ? [process.argv[3]] : ['easy', 'medium', 'hard'];
const counts = (process.argv[4] || '2,4,8').split(',').map(Number);

for (const level of levels) for (const players of counts) {
  let wins = 0, draws = 0, timeouts = 0, total = 0;
  const started = Date.now();
  for (let g = 0; g < games; g++) {
    const w = new TV.World(TV.sanitize(Object.assign({}, TV.DEFAULTS, { players, difficulty: level })), 1000 + g);
    const bots = w.tanks.map(t => new TV.Bot(w, t, t.id === 0 ? 'proxy' : level));
    while (w.tanks[0].alive && w.aliveCount() > 1 && !w.timeUp) {
      for (const b of bots) b.update(TV.STEP);
      w.step(TV.STEP);
      w.events.length = 0;
    }
    total += w.time;
    if (w.tanks[0].alive && w.aliveCount() === 1) wins++;
    else if (w.aliveCount() === 0) draws++;
    else if (w.timeUp) timeouts++;
  }
  console.log(`${level.padEnd(6)} ${players}人  模拟玩家胜率 ${(wins / games * 100).toFixed(1)}%  超时 ${timeouts}  同归于尽 ${draws}  平均 ${(total / games).toFixed(1)}s  耗时 ${((Date.now() - started) / 1000).toFixed(0)}s`);
}
