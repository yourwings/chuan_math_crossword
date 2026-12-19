import test from 'node:test'
import assert from 'node:assert/strict'
import {ingredients,recipes,english,wild} from '../dessert_master/recipes.mjs'
import {icon,pastry} from '../dessert_master/art.mjs'
import {deal,make,missing,canMake,draw,choose,standings,valid,score,canDraw,plan} from '../dessert_master/engine.mjs'

const cost=id=>Object.entries(recipes[id].cost).flatMap(([name,n])=>Array(n).fill(name))

test('甜点大师 · 八种原料各七张加四张万能牌，按座次发牌，公共五张和六份，各配方材料与图标可用',()=>{
 assert.equal(new Set(ingredients).size,8)
 assert.equal(recipes.length,25)
 assert.equal(recipes.reduce((n,r)=>n+r.score,0),243)
 for(const name of [...ingredients,wild]){
  assert.match(english[name],/[A-Za-z]/)
  assert.doesNotMatch(icon(name),/undefined/)
 }
 for(const r of recipes){
  assert.ok(Number.isInteger(r.score)&&r.score>0&&r.name&&cost(r.id).length)
  assert.match(r.en,/[A-Za-z]/)
  assert.doesNotMatch(pastry(r.art),/undefined/)
  for(const [name,n] of Object.entries(r.cost))assert.ok(ingredients.includes(name)&&Number.isInteger(n)&&n>=1&&n<=7)
 }
 for(const n of [2,3,4]){
  const g=deal('local',n)
  assert.ok(valid(g))
  assert.equal(g.deck.length,60-(5*n-1)-5)
  assert.equal(g.market.length,5)
  assert.equal(g.menu.length,6)
  assert.equal(g.desserts.length,19)
  g.players.forEach((p,i)=>{
   assert.equal(p.hand.length,i===0?4:5)
   assert.equal(p.hand.filter(name=>name===wild).length,i<2?0:1)
   assert.equal(p.won.length,0)
  })
 }
 assert.throws(()=>deal('local',5))
})

test('甜点大师 · 两次任选明暗，原位补牌，第一次摸牌后不能改为制作',()=>{
 for(const first of [2,'blind'])for(const second of [2,'blind']){
  const g=deal(),id=g.menu[0]
  g.players[0].hand=cost(id)
  assert.ok(canMake(g,id))
  g.deck.push('米','鸡蛋')
  g.market[2]='牛奶'
  const [next,top]=g.deck.slice(-2),face=g.market[2]
  assert.equal(draw(g,first),first===2?face:top)
  assert.equal(g.market[2],first===2?top:face)
  assert.equal(g.turn,0)
  const copy=structuredClone(g)
  assert.equal(make(g,id),false)
  assert.equal(draw(g,5),null)
  assert.deepEqual(g,copy)
  assert.equal(draw(g,second),second===2?(first===2?top:face):next)
  assert.equal(g.market[2],second===2?next:first===2?top:face)
  assert.equal(g.turn,1)
  assert.equal(g.drawn,0)
 }
})

test('甜点大师 · 缺料或非公共牌无损拒绝，按数量一次扣完，原位补甜点',()=>{
 for(const {id,score:points} of recipes){
  const g=deal(),p=g.players[0]
  g.menu=[id]
  p.hand=cost(id).slice(1)
  assert.equal(missing(p.hand,id),1)
  const before=structuredClone(g)
  assert.equal(make(g,id),false)
  assert.deepEqual(g,before)
  p.hand=[...cost(id),ingredients[0]]
  g.desserts=[(id+1)%recipes.length]
  assert.equal(make(g,g.desserts[0]),false)
  assert.ok(make(g,id))
  assert.deepEqual(g.discard,cost(id))
  assert.deepEqual(p.hand,[ingredients[0]])
  assert.deepEqual(g.menu,[(id+1)%recipes.length])
  assert.equal(score(p),points)
  assert.equal(g.turn,1)
 }
})

test('甜点大师 · 首位做满六份，后手仍可反超，末位行动后锁定结算',()=>{
 const g=deal('local',3)
 const ids=recipes.slice().sort((a,b)=>a.score-b.score).map(r=>r.id)
 const first=ids[5],last=ids.at(-1)
 g.menu=[first,last];g.desserts=[]
 g.players[0]={won:ids.slice(0,5),hand:cost(first)}
 g.players[2]={won:ids.slice(-6,-1),hand:cost(last)}
 assert.ok(make(g,first)&&g.final&&!g.ended)
 draw(g,'blind');draw(g,'blind')
 assert.equal(g.turn,2)
 assert.ok(make(g,last)&&g.ended)
 assert.equal(g.round,1)
 assert.equal(standings(g)[0].id,2)
 assert.equal(draw(g,0),null)
 assert.equal(make(g,first),false)
 assert.equal(choose(g),null)
})

test('甜点大师 · 末位首次触发即结束，平分时剩余原料少者胜，完全相同并列',()=>{
 const g=deal()
 g.turn=1;g.menu=[5]
 g.players[1]={won:[0,1,2,3,4],hand:cost(5)}
 assert.ok(make(g,5)&&g.ended)
 const a={won:[],hand:[]},b={won:[],hand:ingredients.slice(0,1)}
 assert.deepEqual(standings({players:[a,b]}).map(r=>r.winner),[true,false])
 assert.equal(standings({players:[a,b]})[0].id,0)
 assert.ok(standings({players:[a,a]}).every(r=>r.winner))
})

test('甜点大师 · 用完暗牌回收弃牌，最后一张后跳过无法行动者，全员卡住才终止',()=>{
 const g=deal('local',3)
 g.deck=[ingredients[0]]
 g.discard=ingredients.slice(1)
 draw(g,'blind')
 assert.deepEqual(g.deck.slice().sort(),ingredients.slice(1).sort())
 assert.deepEqual(g.discard,[])
 g.deck=[];g.market=[ingredients[0]];g.menu=[0]
 g.players[0].hand=[];g.players[1].hand=[];g.players[2].hand=cost(0)
 const stalled=structuredClone(g)
 stalled.players[2].hand=[]
 draw(stalled,0)
 assert.ok(stalled.ended)
 draw(g,0)
 assert.equal(g.turn,2)
 assert.ok(make(g,0))
 assert.ok(g.market.length)
})

test('甜点大师 · 半回合可恢复，拒绝坏档，模拟各人数对局逐步校验牌数守恒',()=>{
 const sample=deal()
 draw(sample,'blind')
 assert.ok(valid(JSON.parse(JSON.stringify(sample))))
 assert.ok(!valid({...sample,edition:-1}))
 assert.ok(!valid({...sample,drawn:2}))
 assert.ok(!valid({...sample,deck:[]}))
 assert.ok(!valid({...sample,menu:Array(6).fill(0)}))
 for(const n of [2,3,4])for(let i=0;i<20;i++){
  const g=deal('ai',n)
  while(!g.ended){
   assert.ok(valid(g)&&g.round<100)
   const a=choose(g)
   assert.ok(a.make!==undefined?make(g,a.make):draw(g,a.draw))
  }
  assert.ok(valid(g))
  assert.ok(standings(g)[0].winner)
 }
})

test('甜点大师 · 明摸万能占两次，暗摸只占一次，第二摸不允许拿明牌万能',()=>{
 const g=deal()
 g.market[0]=wild
 g.deck.push('米',wild)
 assert.equal(draw(g,0),wild)
 assert.equal(g.turn,1)
 assert.equal(g.drawn,0)
 assert.equal(g.market[0],wild)
 g.deck.push(wild)
 assert.equal(draw(g,'blind'),wild)
 assert.equal(g.drawn,1)
 assert.equal(g.turn,1)
 assert.ok(!canDraw(g,0))
 const copy=structuredClone(g)
 assert.equal(draw(g,0),null)
 assert.deepEqual(g,copy)
 assert.equal(draw(g,'blind'),'米')
 assert.equal(g.turn,0)
 assert.equal(g.round,2)
})

test('甜点大师 · 只有万能明牌时不可多拿或卡住，电脑也遵守限制',()=>{
 const g=deal()
 g.deck=[];g.market=['奶油',wild,wild];g.players[1].hand=[]
 draw(g,0)
 assert.equal(g.turn,1)
 const a=choose(g)
 assert.equal(draw(g,a.draw),wild)
 assert.equal(g.turn,0)
 g.deck=['米','牛奶']
 g.market=[wild,wild,wild,wild,'米']
 draw(g,'blind')
 assert.ok([4,'blind'].includes(choose(g).draw))
})

test('甜点大师 · 万能逐张补缺，可替代重复原料，保留原料时不超扣或重复抵用',()=>{
 const g=deal(),p=g.players[0]
 g.menu=[4]
 p.hand=['面粉','黄油','鸡蛋',wild]
 assert.equal(missing(p.hand,4),1)
 assert.equal(make(g,4),false)
 p.hand.push(wild)
 assert.equal(plan(p.hand,4).rows.find(r=>r.name==='巧克力').stars,2)
 assert.ok(make(g,4))
 assert.deepEqual(p.hand,[])
 assert.deepEqual(g.discard,['面粉','黄油','鸡蛋',wild,wild])
 const q=g.players[1]
 g.menu=[14];q.hand=['牛奶','水果','水果','奶油',wild,wild]
 assert.equal(plan(q.hand,14).left,1)
 const before=structuredClone(g)
 assert.equal(make(g,14,{水果:2}),false)
 assert.equal(make(g,14,{牛奶:0}),false)
 assert.deepEqual(g,before)
 assert.ok(make(g,14,{水果:1}))
 assert.deepEqual(q.hand,['水果'])
 assert.equal(score(q),14)
})

test('甜点大师 · 25 张配方的每种原料均能替换，够用时默认保留万能牌',()=>{
 for(const {id} of recipes){
  const cards=cost(id)
  for(let i=0;i<cards.length;i++){
   const g=deal()
   g.menu=[id]
   g.players[0].hand=cards.with(i,wild)
   assert.ok(make(g,id))
   assert.equal(g.players[0].hand.length,0)
   assert.ok(g.discard.includes(wild))
  }
  const g=deal()
  g.menu=[id];g.players[0].hand=[...cards,wild]
  assert.ok(make(g,id))
  assert.deepEqual(g.players[0].hand,[wild])
 }
})

test('甜点大师 · 遍历每份配方的两处缺料，一张万能只能补一个，缺料不得扣牌',()=>{
 for(const {id} of recipes){
  const cards=cost(id)
  for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++){
   const g=deal()
   g.menu=[id]
   const hand=g.players[0].hand=cards.filter((_,k)=>k!==i&&k!==j).concat(wild)
   const before=structuredClone(g)
   const {rows,need}=plan(hand,id)
   assert.equal(need,1)
   assert.equal(rows.reduce((sum,row)=>sum+row.stars,0),1)
   assert.equal(canMake(g,id),false)
   assert.equal(make(g,id),false)
   assert.deepEqual(g,before)
   hand.push(wild)
   assert.ok(make(g,id))
   assert.equal(g.discard.filter(c=>c===wild).length,2)
   assert.equal(hand.length,0)
  }
 }
})
