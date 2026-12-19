import test from 'node:test'
import assert from 'node:assert/strict'
import {createContext,runInContext} from 'node:vm'
import {createPuzzle} from '../sliding_puzzle/engine.mjs'
import {integer} from '../shared/util.mjs'
import {types,generate} from '../mental_arithmetic/engine.mjs'
import {idioms} from '../chengyu_chain/bank.mjs'
import {round} from '../chengyu_chain/engine.mjs'
import {words} from '../pinyin_game/bank.mjs'
import {normalize,questions} from '../pinyin_game/engine.mjs'
import {levels,create,change,pay,valid,totals} from '../chuan_grocery_store/engine.mjs'
import {generateBoardDigits} from '../find_numbers/engine.mjs'

test('练习拒绝非法题型、题量和不完整数字',()=>{
 for(const bad of ['','-1','+5','2.5','1e1','10a',' 5',null,Infinity,51]){
  assert.equal(integer(bad,0,50),null)
 }
 assert.equal(integer('0',0,50),0)
 for(const n of [4,51,-1,5.5,'10',NaN]){
  assert.deepEqual(generate('add_sub_10',n),[])
  assert.deepEqual(questions(n,'words'),[])
  assert.deepEqual(round(n),[])
 }
 assert.deepEqual(questions(10,'invalid'),[])
 assert.deepEqual(generate('unknown',10),[])
})

const context=createContext({})
for(const [type,name] of types){
 test('口算 · '+name+' · 50 题不重复，代入答案后等式成立',t=>{
  function verify(){
   const items=generate(type,50)
   assert.equal(new Set(items.map(([q])=>q)).size,50)
   const limit=Number(type.split('_').at(-1))||(['multi','advanced'].includes(type)?1000:100)
   for(const [q,value] of items){
    assert.ok(Number.isInteger(value)&&value>=0&&value<=limit,q)
    const [expr,target]=q.replace('□',String(value)).replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-').split(' = ')
    assert.match(expr,/^[0-9 +*/()-]+$/)
    assert.equal(runInContext(expr,context),target===undefined?value:Number(target),q)
    for(const n of q.match(/\d+/g))assert.ok(Number(n)<=limit,q)
   }
  }
  for(let i=0;i<6;i++)verify()
  // Exercise the duplicate fallback with each possible starting operator.
  for(const random of [0,.3,.6,.99]){
   t.mock.method(Math,'random',()=>random)
   verify()
   t.mock.restoreAll()
  }
 })
}

test('成语首尾逐步衔接，50 题不重复，每题只有一个合法选项',()=>{
 const bank=new Set(idioms)
 assert.equal(bank.size,idioms.length)
 assert.ok(bank.size>=1200)
 assert.ok(idioms.every(x=>/^[一-龥]{4}$/.test(x)))
 for(const n of [5,10,20,50,50,50,50]){
  const chain=round(n)
  assert.equal(chain.length,n)
  const used=new Set([chain[0].label])
  chain.forEach(({label,text,options},i)=>{
   assert.ok(bank.has(label)&&bank.has(text))
   if(i)assert.equal(label,chain[i-1].text)
   assert.equal(new Set(options).size,4)
   assert.deepEqual(options.filter(word=>word[0]===label[3]),[text])
   assert.ok(!used.has(text))
   used.add(text)
  })
 }
})

test('拼音按音节核对题库结构，选择题等长、无同音干扰项',()=>{
 const sounds=new Map(words.map(w=>[w.text,normalize(w.pinyin)]))
 assert.equal(sounds.size,words.length)
 assert.ok(words.length>=800)
 for(const {text,pinyin} of words){
  assert.equal(pinyin.split(' ').length,text.length,text)
  assert.match(normalize(pinyin),/^[a-z]+$/,text)
 }
 assert.equal(normalize("LǛ ' xíng"),normalize('lvxing'))
 assert.notEqual(normalize('lu'),normalize('lü'))
 for(const category of ['words','phrases','all']){
  const items=questions(50,category)
  assert.equal(new Set(items.map(i=>normalize(i.pinyin))).size,50)
  for(const {text,options} of items){
   if(category!=='all')assert.equal(text.length===4,category==='phrases')
   assert.ok(options.includes(text))
   assert.equal(new Set(options.map(v=>sounds.get(v))).size,4)
   assert.ok(options.every(o=>o.length===text.length))
  }
 }
})

for(const level of Object.keys(levels)){
 test('杂货店 · '+level+' · 同款累加、减件、移除和找零',()=>{
  const shop=create(level)
  assert.ok(valid(shop))
  assert.equal(pay(shop),null)
  const [a,b]=shop.products
  assert.ok(change(shop,0,1)&&change(shop,0,1))
  assert.deepEqual(totals(shop),{items:2,kinds:1,total:2*a.price,left:shop.budget-2*a.price})
  assert.ok(change(shop,0,-1)&&change(shop,1,1))
  assert.equal(totals(shop).kinds,2)
  assert.ok(change(shop,1,-1))
  const saved=JSON.parse(JSON.stringify(shop))
  assert.ok(valid(saved))
  for(const [i,n] of [[0,-2],[1,-1],[-1,1],[0,.5],[1,0],[0,shop.budget+1],[shop.cart.length,1]]){
   assert.equal(change(shop,i,n),false)
  }
  assert.deepEqual(shop,saved)
  const receipt=pay(shop)
  assert.equal(receipt.left,shop.budget-a.price)
  assert.equal(pay(shop),null)
  assert.equal(change(shop,0,-1),false)
  assert.equal(valid(shop),false)
 })
}
test('杂货店恰好花光预算可结算，超支、伪造商品和异常存档不能结算',()=>{
 const shop=create('easy')
 shop.products[0].price=1
 assert.ok(change(shop,0,shop.budget))
 assert.equal(change(shop,0,1),false)
 const products=shop.products.slice()
 products[0]={...products[0],name:'不存在'}
 for(const invalid of [null,{}, {...shop,products},{...shop,cart:[]},{...shop,cart:shop.cart.map(n=>n+1)},{...shop,budget:-1}]){
  assert.equal(valid(invalid),false)
  assert.equal(pay(invalid),null)
 }
 assert.equal(pay(shop).left,0)
})

test('找数字每局 1～99 都能点出，十位和个位必须上下左右相邻',()=>{
 for(let i=0;i<50;i++){
  const board=generateBoardDigits(),found=new Set(board.flat())
  board.forEach((row,r)=>row.forEach((a,c)=>{
   for(const b of [row[c+1],board[r+1]?.[c]]){
    if(b===undefined)continue
    found.add(a*10+b);found.add(b*10+a)
   }
  }))
  for(let n=1;n<=99;n++)assert.ok(found.has(n))
 }
})

test('华容道三个尺寸均可还原，任意合法移动后提示仍能引导通关',()=>{
 for(const size of [3,4,5]){
  for(let attempt=0;attempt<100;attempt++){
   const game=createPuzzle(size)
   assert.equal(game.solved(),false)
   assert.equal(game.move(-1),false)
   assert.equal(game.move(game.tiles.indexOf(0)),false)
   for(let i=0;i<20;i++)game.move(Math.floor(Math.random()*size*size))
   for(let i=0;i<125&&!game.solved();i++){
    const a=game.tiles.indexOf(0),b=game.hint()
    assert.equal(Math.abs(a%size-b%size)+Math.abs(Math.floor(a/size)-Math.floor(b/size)),1)
    assert.equal(game.move(b),true)
   }
   assert.equal(game.solved(),true)
   game.tiles.forEach((tile,i)=>assert.equal(tile,(i+1)%(size*size)))
  }
 }
})
