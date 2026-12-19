import test from 'node:test'
import assert from 'node:assert/strict'
import {DessertMatch} from '../dessert_master/room_match.mjs'
import {choose,standings,valid} from '../dessert_master/engine.mjs'

function lobby(n){
 const match=new DessertMatch('p0')
 match.roster(Array.from({length:n},(_,i)=>({id:'p'+i,name:'玩家'+i,online:true})))
 return match
}
let seq=0
function cmd(m,kind,extra={}){
 return {kind,revision:m.revision,id:String(++seq),...extra}
}
function begin(m){
 const ready=cmd(m,'ready')
 assert.equal(m.canStart,false)
 for(const member of m.members)assert.ok(m.apply(member.id,ready))
 assert.ok(m.canStart)
 assert.equal(m.apply('p1',cmd(m,'start')),false)
 assert.ok(m.apply('p0',cmd(m,'start')))
}

test('甜点朋友对战 · 房主开局、座位限制、只返回本人手牌、断线暂停、去重和版本验证',()=>{
 assert.equal(lobby(1).apply('p0',{kind:'start',id:'x',revision:1}),false)
 const m=lobby(3)
 begin(m)
 assert.equal(m.snapshot('陌生人'),null)
 const first=cmd(m,'draw',{slot:'blind'})
 assert.ok(!m.apply('p1',first))
 assert.ok(m.apply('p0',first))
 const own=m.snapshot('p0'),other=m.snapshot('p1')
 assert.equal(own.lastDraw,own.game.players[0].hand.at(-1))
 assert.equal(other.lastDraw,'')
 assert.deepEqual(other.game.players[0].hand,{length:5})
 assert.deepEqual(other.game.deck,{length:40})
 assert.deepEqual(other.game.desserts,{length:19})
 assert.equal(other.log.at(-1),'第 1 轮 · 玩家0摸了一张暗牌')
 assert.ok(!m.apply('p0',{...first,id:'stale'}))
 assert.ok(!m.apply('p0',{...first,revision:m.revision}))
 assert.ok(!m.apply('p0',cmd(m,'play',{cardId:m.game.menu[0]})))
 assert.ok(!m.apply('p0',cmd(m,'draw',{slot:999})))
 const offline=m.members.map((p,i)=>({...p,online:i!==1}))
 m.roster(offline)
 assert.ok(m.paused)
 assert.ok(!m.apply('p0',cmd(m,'draw',{slot:'blind'})))
 m.roster(offline.map(p=>({...p,online:true})))
 assert.ok(m.apply('p0',cmd(m,'draw',{slot:'blind'})))
 assert.equal(m.game.turn,1)
})

test('甜点朋友对战 · 2 至 4 人仅凭座位快照对战，每步恢复存档，完成算分与再开一局',()=>{
 for(const n of [2,3,4]){
  let m=lobby(n)
  begin(m)
  while(!m.game.ended){
   const actor=m.members[m.game.turn].id
   const view=m.snapshot(actor)
   assert.equal(view.game.players.filter(p=>Array.isArray(p.hand)).length,1)
   const a=choose(view.game)
   assert.ok(m.apply(actor,a.make===undefined?cmd(m,'draw',{slot:a.draw}):cmd(m,'play',{cardId:a.make})))
   m=DessertMatch.restore(m.host,JSON.parse(JSON.stringify(m.save())))
   assert.ok(valid(m.game)&&m.game.round<100)
  }
  assert.ok(m.game.final)
  for(const p of m.members){
   const g=m.snapshot(p.id).game
   assert.deepEqual(standings(g),standings(m.game))
   assert.ok(!('rankings' in g))
  }
  begin(m)
  assert.equal(m.round,2)
  assert.equal(m.game.ended,false)
  assert.equal(m.log.length,0)
  assert.ok(valid(m.game))
 }
})

test('甜点朋友对战 · 一张万能不能同时替代两种原料，也不能在两份甜点之间重复使用',()=>{
 const m=lobby(2)
 begin(m)
 const g=m.game
 g.menu=[0,3]
 g.players[0].hand=['面粉','鸡蛋','黄油','万能牌','面粉']
 const before=structuredClone(g)
 assert.ok(!m.apply('p0',cmd(m,'play',{cardId:0,subs:{牛奶:1,鸡蛋:1}})))
 assert.deepEqual(g,before)
 assert.ok(m.apply('p0',cmd(m,'play',{cardId:0,subs:{牛奶:1}})))
 assert.deepEqual(g.players[0].hand,['面粉'])
 assert.deepEqual(g.discard,['面粉','万能牌','黄油','鸡蛋'])
 for(let i=0;i<2;i++)assert.ok(m.apply('p1',cmd(m,'draw',{slot:'blind'})))
 assert.ok(!m.apply('p0',cmd(m,'play',{cardId:3,subs:{水果:1}})))
})
