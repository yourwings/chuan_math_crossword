// node scripts/simulate-metro.mjs [每组局数]。所有座位均采用游戏内 AI 策略。
import { BattleGame, createDeck, shuffle } from '../metro_wander/battle_engine.mjs';
import { getMetroData } from '../metro_wander/metro_data.js';

const runs = Number(process.argv[2] || 1000);
if (!Number.isSafeInteger(runs) || runs < 1) throw new Error('局数必须是正整数');
function simulate(deck, players, uniform) {
  const turns = [];
  let draws = 0, total = 0, early = 0, doubles = 0, transfers = 0, maxTaxi = 0;
  for (let i = 0; i < runs; i++) {
    let seed = (i + 1) * 7919;
    const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
    const g = new BattleGame(uniform ? shuffle(deck, random) : deck, { players, random, shuffled: uniform });
    for (const hand of Object.values(g.hands)) {
      transfers += hand.filter(c => c.type === 'station' && c.lines.length > 1).length;
      maxTaxi = Math.max(maxTaxi, hand.filter(c => c.type === 'taxi').length);
    }
    let n = 0;
    while (!g.finished && n < 500) {
      n++;
      if (g.autoStep().action === 'draw') draws++;
      if (!g.finished && g.phase !== 'start') {
        const second = g.phase === 'metro-second';
        const extra = g.autoStep();
        if (second && extra.card?.type === 'station') doubles++;
      }
    }
    total += n;
    if (g.finished && n <= 12 * players.length) early++;
    turns.push(g.finished ? n : Infinity);
  }
  turns.sort((a, b) => a - b);
  const percentile = p => turns[Math.ceil(p * runs) - 1];
  return [percentile(.5), percentile(.9), (100 * early / runs).toFixed(1), (100 * draws / total).toFixed(1),
    (100 * doubles / total).toFixed(1), (transfers / runs / players.length).toFixed(2), maxTaxi];
}
console.log('城市 人数 洗牌 出租车 回合中位数 P90 12轮内结束% 摸牌回合% 地铁双连% 起手平均换乘站 起手最多出租车');
for (const city of ['beijing', 'chengdu']) {
  for (const n of [2, 3, 4, 5]) {
    const players = Array.from({ length: n }, (_, i) => 'p' + i);
    for (const count of [5, 8, undefined]) {
      const deck = createDeck(getMetroData(city).stations, count);
      const taxis = deck.filter(c => c.type === 'taxi').length;
      if (count === undefined) console.log(city, n, '普通', taxis, ...simulate(deck, players, true));
      console.log(city, n, '换乘', taxis, ...simulate(deck, players, false));
    }
  }
}
