import test from 'node:test';
import assert from 'node:assert/strict';
import { LanMatch } from '../lan_match.mjs';
import { readSignal } from '../lan_peer.mjs';
import { metroData } from '../metro_data.js';
let sequence=0;
const cmd=(match,kind,extra={})=>({id:String(++sequence),revision:match.revision,kind,...extra});
function start() {
  const m=new LanMatch(metroData.stations,'小川');
  m.apply('player',cmd(m,'ready',{name:'小川'}));
  m.apply('ai',cmd(m,'ready',{name:'爸爸'}));
  return m;
}
test('两端准备后开局，每人8张，真人加入者不自动行动',()=>{
  const m=new LanMatch(metroData.stations);
  assert.equal(m.apply('ai',cmd(m,'draw')),false);
  assert.equal(m.apply('player',cmd(m,'ready')),true);assert.equal(m.game,null);
  assert.equal(m.apply('ai',cmd(m,'ready')),true);
  assert.equal(m.game.hands.player.length,8);assert.equal(m.game.hands.ai.length,8);
  m.apply('player',cmd(m,'draw'));
  assert.equal(m.game.turn,'ai');assert.equal(m.game.hands.ai.length,8);
});
test('每端快照只有自己手牌，无对手牌和牌堆，快照无法反向修改裁判',()=>{
  const m=start();
  for(const who of ['player','ai']) {
    const snap=m.snapshot(who);
    assert.deepEqual(snap.game.hand,m.game.hands[who]);
    assert.equal(snap.game.opponentCount,8);
    assert.equal('hands' in snap.game,false);assert.equal('deck' in snap.game,false);
    snap.game.hand.length=0;assert.equal(m.game.hands[who].length,8);
  }
  m.apply('player',cmd(m,'draw'));
  assert.equal(m.snapshot('ai').event.card,null);
});
test('重复、过期、错误身份、越权牌和非回合操作均不改变牌局',()=>{
  const m=start(); const before=JSON.stringify(m.game);
  assert.equal(m.apply('intruder',cmd(m,'draw')),false);
  assert.equal(m.apply('ai',cmd(m,'draw')),false);
  assert.equal(m.apply('player',cmd(m,'play',{cardId:m.game.hands.ai[0].id})),false);
  assert.equal(m.apply('player',cmd(m,'draw',{revision:0})),false);
  assert.equal(m.apply('player',cmd(m,'other')),false);
  assert.equal(JSON.stringify(m.game),before);
  const action=cmd(m,'draw');assert.equal(m.apply('player',action),true);
  const after=JSON.stringify(m.game);assert.equal(m.apply('player',action),false);
  assert.equal(JSON.stringify(m.game),after);
});
test('同时准备的旧版本请求可重试，进行中的对局不能重置',()=>{
  const m=new LanMatch(metroData.stations);
  const a=cmd(m,'ready'),b=cmd(m,'ready');
  assert.equal(m.apply('player',a),true);assert.equal(m.apply('ai',b),false);
  assert.equal(m.apply('ai',cmd(m,'ready')),true);
  const before=JSON.stringify(m.game);
  assert.equal(m.apply('player',cmd(m,'ready')),false);assert.equal(JSON.stringify(m.game),before);
});
test('出租车强制摸牌不泄露，任意接站和公交追加仍由统一引擎校验',()=>{
  const m=start(),g=m.game;
  g.table=[{id:100,name:'宣武门',type:'station',lines:[2,4]},{id:101,name:'建国门',type:'station',lines:[1,2]}];
  g.hands.ai=[{id:200,type:'taxi',name:'出租车'},{id:201,type:'station',name:'西苑',lines:[4,16]},{id:202,type:'bus',name:'公交车'}];
  g.turn='ai';
  assert.equal(m.apply('ai',cmd(m,'play',{cardId:200})),true);
  assert.equal(g.phase,'taxi-station');assert.equal(g.hands.ai.length,3);
  assert.equal(m.snapshot('player').event.card.type,'taxi');
  assert.equal('drawn' in m.snapshot('player').event,false);
  assert.equal(m.apply('ai',cmd(m,'play',{cardId:201})),true);
  assert.equal(m.event.movement.mode,'taxi');assert.equal(g.turn,'player');
  m.apply('player',cmd(m,'draw'));
  assert.equal(m.apply('ai',cmd(m,'play',{cardId:202})),true);
  assert.equal(g.current.name,'建国门');assert.equal(m.event.movement.mode,'bus');
});
test('结束后需要双方再次准备，新局轮换先手且拒绝旧局操作',()=>{
  const m=start();m.game.hands.player=[{id:999,type:'station',name:'终点',lines:m.game.current.lines}];
  const old=cmd(m,'draw');m.apply('player',cmd(m,'play',{cardId:999}));
  assert.equal(m.game.winner,'player');
  m.apply('player',cmd(m,'ready'));assert.equal(m.round,1);
  m.apply('ai',cmd(m,'ready'));assert.equal(m.round,2);assert.equal(m.game.turn,'ai');
  assert.equal(m.apply('player',old),false);
});
test('完整真人对局模拟：分视角操作保持牌数守恒，双方得到一致终局',()=>{
  for(let i=0;i<20;i++) {
    const m=start();const count=m.game.deck.length+m.game.table.length+16;
    for(let step=0;step<3000&&!m.game.winner;step++) {
      const actor=m.game.turn,s=m.snapshot(actor),card=s.game.legal[0];
      const action=card!==undefined?cmd(m,'play',{cardId:card}):cmd(m,s.game.phase==='start'?'draw':'end');
      assert.equal(m.apply(actor,action),true);
      assert.equal(m.game.deck.length+m.game.table.length+m.game.hands.player.length+m.game.hands.ai.length,count);
    }
    assert.ok(m.game.winner);
    assert.equal(m.snapshot('player').game.winner,m.snapshot('ai').game.winner);
  }
});
test('连接包校验类型、版本、完整格式和长度',()=>{
  const valid={app:'metro-lan',version:1,type:'offer',room:'a'.repeat(32),sdp:'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'};
  assert.deepEqual(readSignal(JSON.stringify(valid),'offer'),valid);
  assert.throws(()=>readSignal(JSON.stringify(valid),'answer'));
  assert.throws(()=>readSignal('not-json','offer'));
  assert.throws(()=>readSignal(JSON.stringify({...valid,version:2}),'offer'));
  assert.throws(()=>readSignal(JSON.stringify({...valid,sdp:'broken'}),'offer'));
  assert.throws(()=>readSignal('x'.repeat(100001),'offer'));
});
