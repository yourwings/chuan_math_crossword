import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleGame, createDeck } from '../battle_engine.mjs';
import { metroData } from '../metro_data.js';
const players=['host','guest1','guest2','guest3','guest4'];
const station=(id)=>({id,type:'station',name:`站${id}`,lines:[1]});

test('五人各发八张，轮流摸牌并回到房主；不会调用AI',()=>{
  const g=new BattleGame(createDeck(metroData.stations),{players});
  for(const actor of players) {
    assert.equal(g.hands[actor].length,8);assert.equal(g.turn,actor);
    assert.ok(g.draw(actor));
  }
  assert.equal(g.turn,'host');assert.equal(g.finished,false);
});
test('五人首位出完立即按剩余张数排名，同张数保留座位顺序，所有人停止行动',()=>{
  const g=new BattleGame(createDeck(metroData.stations),{players});
  g.table=[station(100)];
  g.hands.host=[station(101)];
  g.hands.guest2.length=2;
  g.hands.guest3.length=4;
  g.hands.guest4.length=2;
  assert.ok(g.play('host',g.hands.host[0]));
  assert.equal(g.winner,'host');
  assert.equal(g.finished,true);
  assert.deepEqual(g.rankings,['host','guest2','guest4','guest3','guest1']);
  for(const actor of players) {
    assert.equal(g.draw(actor),false);
    assert.equal(g.end(actor),false);
    assert.deepEqual(g.legalCards(actor),[]);
    assert.equal(g.play(actor,g.hands[actor][0]),false);
  }
});
test('多人最后一张出租车先摸牌，不能提前取得名次',()=>{
  const g=new BattleGame(createDeck(metroData.stations),{players});
  g.hands.host=[{id:999,type:'taxi'}];g.deck=[station(1000)];
  g.play('host',g.hands.host[0]);assert.deepEqual(g.rankings,[]);assert.equal(g.turn,'host');
  g.play('host',g.hands.host[0]);assert.deepEqual(g.rankings,players);assert.equal(g.finished,true);
});
test('三至五人完整模拟，实体牌守恒，排名覆盖每个座位且不重复',()=>{
  for(const count of [3,4,5]) {
    const g=new BattleGame(createDeck(metroData.stations),{players:players.slice(0,count)});
    const total=g.deck.length+g.table.length+count*8;
    for(let step=0;step<8000&&!g.finished;step++) {
      const actor=g.turn,card=g.legalCards(actor)[0];
      if(card)g.play(actor,card);else if(g.phase==='start')g.draw(actor);else g.end(actor);
      const all=[...g.deck,...g.table,...Object.values(g.hands).flat()];
      assert.equal(all.length,total);assert.equal(new Set(all.map(c=>c.id)).size,total);
    }
    assert.equal(g.finished,true);assert.equal(new Set(g.rankings).size,count);
  }
});
