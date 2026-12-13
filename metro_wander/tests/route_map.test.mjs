import test from 'node:test';
import assert from 'node:assert/strict';
import { network } from '../data/beijing-network.mjs';
import { metroData, getMetroData } from '../metro_data.js';
import { network as chengdu } from '../data/chengdu-network.mjs';
import { findRoute, routeOnLine, pointAlong } from '../route_geometry.mjs';
import { BattleGame, createDeck } from '../battle_engine.mjs';

for (const [city, map] of [['beijing', network], ['chengdu', chengdu]]) {
  test(city + '：所有游戏站牌均有地图位置，同线牌之间均能构建线路路径', () => {
    const cards=getMetroData(city).stations.filter(s=>s.cardmode===1);
    const memberships = new Map();
    for (const line of map.lines) for (const {name} of line.stations) {
      if (!memberships.has(name)) memberships.set(name, new Set());
      memberships.get(name).add(line.id);
    }
    assert.equal(cards.length, city === 'beijing' ? 117 : 105);
    const inDeck = new Set(cards.map(s => s.name));
    for (const [name, ids] of memberships) {
      if (ids.size > 1) assert.ok(inDeck.has(name), name + ' 换乘站没有入牌');
    }
    for(const a of cards) {
      assert.deepEqual(new Set(a.lines), memberships.get(a.name), a.name);
      for(const b of cards) {
        if(a===b)continue;
        const lines=a.lines.filter(l=>b.lines.includes(l));
        if(!lines.length)continue;
        const route=findRoute(map,{from:a.name,to:b.name,mode:'metro',lines});
        assert.ok(route,`${a.name} → ${b.name}`);
        assert.ok(route.points.length>=2);
        assert.ok(route.points.flat().every(Number.isFinite));
      }
    }
  });
}
test('成都线网合并重复站点，保留换乘、支线和资阳线，牌库不混入北京站', () => {
  const data = getMetroData('chengdu');
  const stations = new Map(data.stations.map(s => [s.name, s]));
  assert.equal(stations.size, data.stations.length);
  assert.equal(new Set(data.lines.map(l => l.id)).size, 17);
  assert.deepEqual(stations.get('天府广场').lines, [1, 2]);
  assert.deepEqual(stations.get('春熙路').lines, [2, 3]);
  assert.deepEqual(stations.get('火车南站').lines, [1, 7, 18]);
  assert.deepEqual(stations.get('资阳北站').lines, ['S3']);
  assert.equal(stations.get('熊猫大道').cardmode, 1);
  assert.equal(stations.has('天安门东'), false);
  assert.equal(metroData.stations.some(s => s.name === '天府广场'), false);
  for (const end of ['五根松', '科学城']) {
    const route = findRoute(chengdu, { mode: 'metro', from: '天府广场', to: end, lines: [1] });
    assert.ok(route?.length > 0);
  }
  assert.ok(chengdu.lines.find(l => l.id === 7).loop);
});
test('环线选择跨越首尾的短弧，反向路径保持同样长度', () => {
  const line={loop:true,points:[[0,0],[10,0],[10,10],[0,10],[0,0]],stations:[{name:'A',point:[1,0]},{name:'B',point:[0,1]}]};
  const forward=routeOnLine(line,'A','B'),back=routeOnLine(line,'B','A');
  assert.equal(forward.length,2);assert.equal(back.length,2);
  assert.deepEqual(forward.points,back.points.toReversed());
  assert.deepEqual(pointAlong(forward.points,0),[1,0]);assert.deepEqual(pointAlong(forward.points,1),[0,1]);
});
test('出租车和公交仅画跨站示意，不冒充地铁路径', () => {
  for(const mode of ['taxi','bus']) {
    const route=findRoute(network,{from:'宣武门',to:'建国门',mode,lines:[2]});
    assert.equal(route.line,null);assert.equal(route.points.length,2);
  }
  assert.equal(findRoute(network,{from:'不存在',to:'建国门',mode:'metro',lines:[2]}),null);
});
test('动作事件区分出租车任意站、公交回退与后续地铁', () => {
  const station=(name,lines)=>({type:'station',name,lines});
  const g=new BattleGame(Array.from({length:20},(_,i)=>station(String(i),[1])),{shuffled:true});
  const a=station('宣武门',[2,4]),b=station('建国门',[1,2]),c=station('国贸',[1,10]);
  g.table=[a,b];g.hands.player=[{type:'taxi'},c,{type:'bus'}];
  assert.equal(g.play('player',g.hands.player[0]).movement,null);
  assert.equal(g.play('player',c).movement.mode,'taxi');
  g.turn='player';g.phase='start';
  const bus=g.play('player',g.hands.player.find(c=>c.type==='bus'));
  assert.deepEqual(bus.movement,{from:'国贸',to:'建国门',mode:'bus',lines:[1]});
});

test('苹果园可从 6 号线接龙后转 1 号线，并保留 S1；其余漏线站可正常换乘', () => {
  const deck = createDeck(metroData.stations);
  const card = name => deck.find(c => c.name === name);
  assert.deepEqual(card('苹果园').lines, [1, 6, 'S1']);
  assert.deepEqual(card('新宫').lines, [4, 19]);
  assert.deepEqual(card('东大桥').lines, [6, 17]);
  assert.deepEqual(card('望京西').lines, [13, 15, 17]);
  const g = new BattleGame(deck);
  g.table = [card('北海北')];
  g.hands.player = [card('苹果园'), card('西单')];
  assert.deepEqual(g.play('player', card('苹果园')).movement.lines, [6]);
  assert.deepEqual(g.play('player', card('西单')).movement.lines, [1]);
  assert.equal(g.finished, true);
});

test('北京 18 号线的四个换乘站全部入牌，可从 5 号线经 18 号线再转 17 号线', () => {
  const deck = createDeck(metroData.stations);
  const line18 = deck.filter(c => c.lines?.includes(18));
  assert.deepEqual(Object.fromEntries(line18.map(c => [c.name, c.lines])), {
    马连洼: [16, 18], 回龙观东大街: [8, 18], 天通苑: [5, 18], 天通苑东: [17, 18]
  });
  const card = name => deck.find(c => c.name === name);
  const g = new BattleGame(deck);
  g.table = [card('立水桥')];
  g.hands.player = [card('天通苑'), card('天通苑东'), card('西单')];
  g.hands.ai = [card('望京西')];
  assert.deepEqual(g.play('player', card('天通苑')).movement.lines, [5]);
  assert.deepEqual(g.play('player', card('天通苑东')).movement.lines, [18]);
  assert.deepEqual(g.play('ai', card('望京西')).movement.lines, [17]);
});
