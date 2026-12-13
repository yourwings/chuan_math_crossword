import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomMatch } from '../room_match.mjs';
import { metroData } from '../metro_data.js';
import { serviceURL } from '../room_link.mjs';
function setup(n=5) {
  const match = new RoomMatch(metroData.stations, 'host');
  match.roster(Array.from({length:n},(_,i)=>({id:i?`p${i}`:'host',name:`朋友${i}`,online:true})));
  let seq=0; const action=(actor,kind,cardId)=>match.apply(actor,{id:String(++seq),revision:match.revision,kind,cardId});
  for(const p of match.members) assert.ok(action(p.id,'ready'));
  assert.ok(action('host','start')); return {match,action};
}
test('全员准备后仅房主可开局，每位玩家只收到自己的 8 张牌',()=>{
  const match=new RoomMatch(metroData.stations,'host');
  match.roster([{id:'host',name:'房主',online:true},{id:'p',name:'朋友',online:true}]);
  const cmd=kind=>({kind,id:Math.random().toString(),revision:match.revision});
  assert.equal(match.apply('host',cmd('start')),false);
  assert.ok(match.apply('host',cmd('ready')));assert.ok(match.apply('p',cmd('ready')));
  assert.equal(match.apply('p',cmd('start')),false);assert.ok(match.apply('host',cmd('start')));
  const {match:m}=setup(); const snapshots=m.members.map(p=>m.snapshot(p.id));
  for (const s of snapshots) {
    assert.equal(s.game.hand.length,8); assert.equal(Object.keys(s.game.counts).length,5);
    assert.equal('hands' in s.game,false); assert.equal('deck' in s.game,false);
    assert.equal('token' in s.members[0],false);
  }
  assert.equal(new Set(snapshots.flatMap(s=>s.game.hand.map(c=>c.id))).size,40);
});
test('身份、过期版本、重复命令被拒绝；断线暂停，重连保持所有手牌',()=>{
  const {match:m,action}=setup();const actor=m.game.turn;
  const cmd={id:'once',revision:m.revision,kind:'draw',actor:'p4'};
  assert.equal(m.apply('p4',cmd),false);assert.equal(m.apply('stranger',cmd),false);
  assert.ok(m.apply(actor,cmd));assert.equal(m.apply(actor,cmd),false);assert.equal(m.game.hands[actor].length,9);
  const saved=JSON.stringify(m.game);
  m.roster(m.members.map(p=>({...p,online:p.id!=='p2'})));
  assert.equal(m.paused,false);assert.equal(action('p2','draw'),false);
  m.roster(m.members.map(p=>({...p,online:true})));
  assert.equal(m.paused,false);assert.equal(JSON.stringify(m.game),saved);
});
for(const n of [2,3,4,5])test(`${n}人首位出完产生全员排名，可再开一局`,()=>{
  const {match:m,action}=setup(n);let turns=0;
  while(!m.game.finished && turns++<5000) {
    const g=m.game,actor=g.turn,card=g.legalCards(actor)[0];
    assert.ok(action(actor,card?'play':g.phase==='start'?'draw':'end',card?.id));
  }
  assert.ok(m.game.finished);assert.equal(new Set(m.game.rankings).size,n);
  for(const p of m.members)assert.ok(action(p.id,'ready'));
  assert.ok(action('host','start'));assert.equal(m.round,2);assert.equal(m.game.turn,'p1');
});
test('三人局首位出完后拒绝后续动作，断线不暂停，旧版部分排名可恢复',()=>{
  const {match:m,action}=setup(3);m.game.hands.host=[{id:999,name:'终点',type:'station',lines:m.game.current.lines}];
  assert.ok(action('host','play',999));assert.deepEqual(m.game.rankings,['host','p1','p2']);
  assert.equal(action('p1','draw'),false);
  const saved=structuredClone(m.save());
  saved.game.rankings=['host'];
  const restored=RoomMatch.restore(m.stations,m.host,saved);
  for (const id of m.game.players) {
    const {game}=restored.snapshot(id);
    assert.equal(game.finished,true);
    assert.equal(game.currentBy,'host');
    assert.equal(game.turn,null);
    assert.deepEqual(game.legal,[]);
    assert.deepEqual(game.rankings,['host','p1','p2']);
  }
  m.roster(m.members.map(p=>({...p,online:p.id!=='host'})));assert.equal(m.paused,false);
  m.roster(m.members.map(p=>({...p,online:false})));assert.equal(m.paused,false);
});
test('服务地址只接受 HTTPS 根地址或本机 HTTP，无凭据和参数',()=>{
  assert.equal(serviceURL('https://example.workers.dev/'),'https://example.workers.dev');
  assert.equal(serviceURL('http://127.0.0.1:8787'),'http://127.0.0.1:8787');
  for(const url of ['http://example.com','https://u:p@example.com','https://example.com/a','https://example.com?key=x','javascript:alert(1)'])assert.throws(()=>serviceURL(url));
});
test('重复同步同一成员名单不改变版本，不让已经选好的合法操作失效',()=>{
  const {match:m}=setup(3);
  const revision=m.revision,cmd={id:'in-flight',revision,kind:'draw'};
  assert.equal(m.roster(structuredClone(m.members)),false);
  assert.equal(m.revision,revision);
  assert.ok(m.apply(m.game.turn,cmd));
});

test('离线玩家宽限不重置，轮到本人立即暂停，其他人最长继续 30 秒',()=>{
  const {match:m,action}=setup(4);
  const offline=m.members.map(p=>({...p,online:p.id!=='p2'}));
  m.roster(offline,1000);
  assert.equal(m.nextDeadline,31000);assert.equal(m.paused,false);
  assert.ok(action('host','draw'));assert.equal(m.paused,false);
  const saved=structuredClone(m.save());
  m.roster(offline,30999);assert.equal(m.nextDeadline,31000);
  assert.ok(action('p1','draw'));assert.equal(m.paused,true);
  assert.equal(m.game.turn,'p2');assert.equal(action('p2','draw'),false);
  const restored=RoomMatch.restore(m.stations,m.host,saved);
  restored.roster(offline,31000);assert.equal(restored.paused,true);
  assert.equal(restored.nextDeadline,Infinity);
  assert.equal(restored.apply('p1',{kind:'draw',id:'late',revision:restored.revision}),false);
  restored.roster(offline.map(p=>({...p,online:true})),32000);
  assert.equal(restored.paused,false);assert.equal(restored.game.turn,'p1');
});
test('裁判从持久化数据恢复追加阶段、牌堆和去重记录，继续第二张牌',()=>{
  const {match:m}=setup(2);
  m.game.hands.host=[1,2,3].map(i=>({type:'station',name:'测试'+i,lines:m.game.current.lines,id:1000+i}));
  const cmd={kind:'play',id:'first',revision:m.revision,cardId:1001};
  assert.ok(m.apply('host',cmd));assert.equal(m.game.phase,'metro-second');
  const restored=RoomMatch.restore(m.stations,m.host,structuredClone(m.save()));
  for(const id of m.game.players)assert.deepEqual(restored.snapshot(id),m.snapshot(id));
  assert.deepEqual(restored.game.deck,m.game.deck);
  assert.equal(restored.apply('host',{...cmd,revision:restored.revision,cardId:1002}),false);
  assert.ok(restored.apply('host',{...cmd,id:'second',revision:restored.revision,cardId:1002}));
  assert.equal(restored.game.turn,'p1');assert.equal(restored.game.previous.name,'测试1');
});

test('其他玩家临时断线不影响在途指令，旧行动在再次轮到同一人时失效', () => {
  const {match:m, action} = setup(3);
  const cmd = {id:'in-flight',kind:'draw',revision:m.revision};
  m.roster(m.members.map(p => ({...p, online:p.id !== 'p2'})));
  assert.ok(m.apply('host',cmd));
  m.roster(m.members.map(p => ({...p, online:true})));
  assert.ok(action('p1','draw'));
  assert.ok(action('p2','draw'));
  assert.equal(m.game.turn, 'host');
  assert.equal(m.apply('host',{...cmd, id:'stale'}),false);
  assert.equal(m.game.hands.host.length,9);
});
