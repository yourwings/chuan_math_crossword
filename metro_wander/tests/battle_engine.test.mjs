import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleGame, createDeck } from '../battle_engine.mjs';
import { metroData, getMetroData } from '../metro_data.js';
let id = 0;
const station = (...lines) => ({ id: id++, type: 'station', name: `站${id}`, lines });
const special = type => ({ id: id++, type, name: type });
function fixture({ hand, ai = [station(9)], table = [station(1)], deck = [station(8)], turn = 'player' }) {
  const g = new BattleGame(Array.from({length: 20}, () => station(1)), { shuffled: true });
  Object.assign(g, { hands: {player: hand, ai}, table, deck, turn });
  return g;
}
function inventory(g) { return [...g.deck, ...g.table, ...g.hands.player, ...g.hands.ai]; }

test('先发两组8张；起点功能牌按翻出顺序放入牌底', () => {
  const hands = Array.from({length: 16}, () => station(1));
  const taxi = special('taxi'), bus = special('bus'), start = station(2), next = station(3);
  const g = new BattleGame([...hands, taxi, bus, start, next], { shuffled: true });
  assert.deepEqual(g.hands.player, hands.slice(0, 8));
  assert.deepEqual(g.hands.ai, hands.slice(8));
  assert.equal(g.current, start);
  assert.deepEqual(g.deck, [next, taxi, bus]);
});
for (const city of ['beijing', 'chengdu']) test(city + '：站牌不重复，9 张出租车和 5 张公交，实体 ID 唯一', () => {
  const deck = createDeck(getMetroData(city).stations);
  const names = deck.filter(c => c.type === 'station').map(c => c.name);
  assert.equal(new Set(names).size, names.length);
  assert.equal(deck.filter(c => c.type === 'taxi').length, 9);
  assert.equal(deck.filter(c => c.type === 'bus').length, 5);
  assert.equal(new Set(deck.map(c => c.id)).size, deck.length);
});
test('地铁逐张连接新位置，第二张后结束，不能混用功能牌或摸牌', () => {
  const a = station(1, 2), b = station(2), c = station(2), taxi = special('taxi');
  const g = fixture({hand: [a, b, c, taxi]});
  assert.ok(g.play('player', a));
  assert.equal(g.phase, 'metro-second');
  assert.equal(g.play('player', taxi), false);
  assert.equal(g.draw('player'), false);
  assert.ok(g.play('player', b));
  assert.equal(g.current, b);
  assert.equal(g.turn, 'ai');
  assert.equal(g.play('player', c), false);
});
test('不能按起点线路出第二张；可以只出一张后结束', () => {
  const g = fixture({hand: [station(1, 2), station(3)]});
  g.play('player', g.hands.player[0]);
  assert.equal(g.turn, 'ai'); // 无可追加牌，自动结束
  const h = fixture({hand: [station(1), station(1)]});
  assert.equal(h.end('player'), false);
  h.play('player', h.hands.player[0]);
  assert.equal(h.end('player'), true);
  assert.equal(h.turn, 'ai');
});
test('出租车是最后一张时先摸牌，不提前胜利；新摸地铁可以立即出', () => {
  const taxi = special('taxi'), next = station(99);
  const g = fixture({hand: [taxi], deck: [next]});
  g.play('player', taxi);
  assert.equal(g.winner, null);
  assert.deepEqual(g.hands.player, [next]);
  assert.equal(g.phase, 'taxi-station');
  g.play('player', next);
  assert.equal(g.winner, 'player');
});
test('出租车允许任意站，但最多追加一张，下一回合不残留豁免', () => {
  const g = fixture({hand: [special('taxi'), station(99), station(99)], ai: [station(2)]});
  g.play('player', g.hands.player[0]);
  g.play('player', g.hands.player[0]);
  assert.equal(g.turn, 'ai');
  assert.equal(g.phase, 'start');
  assert.equal(g.canPlay('ai', g.hands.ai[0]), false);
});
test('出租车摸到功能牌且无站牌，自动结束并保留原位置', () => {
  const g = fixture({hand: [special('taxi')], deck: [special('bus')]});
  const current = g.current;
  g.play('player', g.hands.player[0]);
  assert.equal(g.turn, 'ai');
  assert.equal(g.winner, null);
  assert.equal(g.current, current);
});
test('公交回到上一站，追加地铁必须与回退后的站同线；连续公交往返', () => {
  const a = station(1), b = station(2), bus = special('bus');
  const g = fixture({hand: [bus, station(2), station(1)], ai: [special('bus'), station(7)], table: [a, b]});
  g.play('player', bus);
  assert.equal(g.current, a);
  assert.equal(g.previous, b);
  assert.equal(g.canPlay('player', g.hands.player[0]), false);
  assert.equal(g.canPlay('player', g.hands.player[1]), true);
  g.end('player');
  g.play('ai', g.hands.ai[0]);
  assert.equal(g.current, b);
  assert.equal(g.previous, a);
});
test('起点无上一站不可坐公交；最后一张合法公交可获胜', () => {
  const bus = special('bus');
  const g = fixture({hand: [bus]});
  assert.equal(g.play('player', bus), false);
  g.table.unshift(station(2));
  assert.ok(g.play('player', bus));
  assert.equal(g.winner, 'player');
});
test('牌堆耗尽后回收弃牌，仅保护最近两个位置，牌数守恒', () => {
  const old = station(3), prev = station(1), current = station(2), bus = special('bus');
  const g = fixture({hand: [station(5)], deck: [], table: [old, prev, current, bus]});
  const ids = inventory(g).map(c => c.id).sort();
  const result = g.draw('player');
  assert.ok(result.card === old || result.card === bus);
  assert.equal(g.current, current);
  assert.equal(g.previous, prev);
  assert.deepEqual(g.table, [prev, current]);
  assert.deepEqual(inventory(g).map(c => c.id).sort(), ids);
});
test('所有牌在手中且没有可回收弃牌时不造牌、不崩溃', () => {
  const g = fixture({hand: [station(4)], deck: []});
  const before = inventory(g);
  assert.equal(g.draw('player').card, undefined);
  assert.deepEqual(inventory(g), before);
  assert.equal(g.turn, 'ai');
});
test('AI会使用出租车并任意接站、公交回退和两张地铁', () => {
  for (const type of ['taxi', 'bus', 'station']) {
    const first = type === 'station' ? station(2, 9) : special(type);
    const next = station(type === 'bus' ? 1 : 9);
    const g = fixture({hand: [station(8)], ai: [first, next, station(7)], table: [station(1), station(2)], turn: 'ai'});
    const result = g.aiStep();
    assert.equal(result.card, first);
    assert.equal(g.turn, 'ai');
    assert.equal(g.aiStep().card, next);
    assert.equal(g.turn, 'player');
    assert.equal(g.phase, 'start');
  }
});
test('非当前玩家及已结束游戏不可执行行动；胜利后不可继续出牌', () => {
  const g = fixture({hand: [station(1)]});
  assert.equal(g.draw('ai'), false);
  assert.equal(g.play('ai', g.hands.ai[0]), false);
  g.play('player', g.hands.player[0]);
  assert.equal(g.draw('player'), false);
  assert.equal(g.end('player'), false);
  assert.equal(g.aiStep(), false);
});
test('100局完整模拟：每步实体守恒、位置连续、结算正确', () => {
  for (let seed = 1; seed <= 100; seed++) {
    let state = seed;
    const random = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const deck = createDeck(metroData.stations);
    const g = new BattleGame(deck, { random });
    let steps = 0;
    while (!g.winner && steps++ < 5000) {
      if (g.turn === 'ai') g.aiStep();
      else {
        const legal = g.legalCards('player');
        if (legal.length) g.play('player', legal[Math.floor(random() * legal.length)]);
        else if (g.phase === 'start') g.draw('player');
        else g.end('player');
      }
      const all = inventory(g);
      assert.equal(all.length, deck.length);
      assert.equal(new Set(all.map(c => c.id)).size, deck.length);
      assert.equal(g.current.type, 'station');
    }
    assert.ok(g.winner, `seed ${seed} 未结束`);
    assert.equal(g.hands[g.winner].length, 0);
    assert.equal(g.stats.totalCards, g.stats.metroStations + g.stats.taxiRides + g.stats.busRides);
  }
});

test('出租车追加站牌记录出牌人，公交和回收保留站牌的原出牌人', () => {
  const a = station(1), b = station(3), bus = special('bus'), taxi = special('taxi');
  const g = fixture({hand:[a, bus, station(8)], ai:[taxi, b], deck:[station(6)]});
  assert.equal(g.currentBy, null);
  g.play('player', a);
  g.play('ai', taxi);
  assert.equal(g.currentBy, 'player');
  g.play('ai', b);
  assert.deepEqual([g.currentBy, g.previousBy], ['ai','player']);
  g.play('player', bus);
  g.draw('ai');
  assert.equal(g.current, a);
  assert.equal(g.previous, b);
  assert.deepEqual([g.currentBy, g.previousBy], ['player','ai']);
});

test('开局集中线路不会固定排除冷门站，两个城市每张站牌都有机会出现在初始手牌', () => {
  for (const city of ['beijing', 'chengdu']) {
    const deck = createDeck(getMetroData(city).stations);
    const unseen = new Set(deck.filter(c => c.type === 'station').map(c => c.name));
    for (let i = 1; i <= 1000 && unseen.size; i++) {
      let seed = i * 7919;
      const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
      const g = new BattleGame(deck, {players:['a','b','c'], random});
      for (const c of Object.values(g.hands).flat()) unseen.delete(c.name);
    }
    assert.deepEqual([...unseen], [], city);
  }
});

test('2–5 人开局每人最多一张出租车、至少五张换乘站，换下的实体牌仍在牌堆', () => {
  for (const city of ['beijing', 'chengdu']) {
    const deck = createDeck(getMetroData(city).stations);
    for (let seats = 2; seats <= 5; seats++) {
      const players = Array.from({ length: seats }, (_, i) => 'p' + i);
      for (let seed = 1; seed <= 100; seed++) {
        let state = seed;
        const random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32);
        const g = new BattleGame(deck, { players, random });
        const hands = Object.values(g.hands);
        for (const hand of hands) {
          assert.equal(hand.length, 8);
          assert.ok(hand.filter(c => c.type === 'taxi').length <= 1);
          assert.ok(hand.filter(c => c.type === 'station' && c.lines.length > 1).length >= 5);
        }
        assert.equal(g.current.type, 'station');
        const all = [...hands.flat(), g.current, ...g.deck];
        assert.equal(all.length, deck.length);
        assert.equal(new Set(all).size, deck.length);
        assert.ok(all.every(c => deck[c.id] === c));
      }
    }
  }
});
