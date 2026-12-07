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
test('五人依次出完后排名，跳过已完成玩家，最后一人自动末位',()=>{
  const g=new BattleGame(createDeck(metroData.stations),{players});g.table=[station(100)];
  for(const [i,actor] of players.entries())g.hands[actor]=[station(101+i)];
  for(const actor of players.slice(0,-1)) {
    assert.equal(g.turn,actor);assert.ok(g.play(actor,g.hands[actor][0]));
    if(actor==='host'){assert.equal(g.winner,'host');assert.equal(g.finished,false);}
  }
  assert.deepEqual(g.rankings,players);assert.equal(g.finished,true);
  assert.equal(g.draw('guest4'),false);assert.equal(g.play('guest4',g.hands.guest4[0]),false);
});
test('已出完玩家等待排名，不能再摸牌；后续回合跳过该座位',()=>{
  const g=new BattleGame(createDeck(metroData.stations),{players:players.slice(0,4)});
  g.table=[station(100)];g.hands.host=[station(101)];g.play('host',g.hands.host[0]);
  assert.equal(g.draw('host'),false);
  for(const actor of players.slice(1,4))assert.ok(g.draw(actor));
  assert.equal(g.turn,'guest1');assert.deepEqual(g.rankings,['host']);
});
test('多人最后一张出租车先摸牌，不能提前取得名次',()=>{
  const g=new BattleGame(createDeck(metroData.stations),{players});
  g.hands.host=[{id:999,type:'taxi'}];g.deck=[station(1000)];
  g.play('host',g.hands.host[0]);assert.deepEqual(g.rankings,[]);assert.equal(g.turn,'host');
  g.play('host',g.hands.host[0]);assert.deepEqual(g.rankings,['host']);assert.equal(g.turn,'guest1');
});
test('三至五人完整模拟，实体牌守恒，全部名次唯一',()=>{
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
