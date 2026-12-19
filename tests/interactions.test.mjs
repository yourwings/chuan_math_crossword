import {test} from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {deal,choose,make,draw,standings} from '../dessert_master/engine.mjs'
import {deduction,limits,blankCount} from '../arithmetic_grid/engine.mjs'

// Exercise the real page handlers in a minimal DOM, without a network server.
function launch(id,storage=new Map()){
 const ids=new Map()
 const get=k=>ids.get(k)
 function discover(html){
  for(const [,name] of html.matchAll(/\bid="([^"]+)"/g))ids.set(name,new Element())
 }
 class Element{
  dataset={};style={};children=[];options=[];value='';disabled=false
  classList={add(){},toggle(){}}
  set innerHTML(html){discover(html);this.children=[]}
  setAttribute(k,v){this[k]=String(v)}
  addEventListener(){}
  append(...children){this.children.push(...children)}
  prepend(el){this.children.unshift(el)}
  add(option){this.options.push(option)}
  replaceChildren(){this.children=[]}
  click(){if(!this.disabled)this.onclick?.()}
  showModal(){this.open=true}
  close(){this.open=false}
  setPointerCapture(){}
  getScreenCTM(){return {inverse(){}}}
 }
 const body=new Element()
 body.dataset.game=id
 discover(readFileSync(id+'/index.html','utf8'))
 const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}
 const document={body,getElementById:get,querySelector:s=>s==='.xc-play'?body:null,
  createElement:()=>new Element(),addEventListener(){}}
 const js=buildSync({entryPoints:[id+'/game.js'],write:false,bundle:true,format:'iife'}).outputFiles[0].text
 runInNewContext(js,{document,window:{addEventListener(){}},localStorage,setInterval(){},
  DOMPoint:class {constructor(x,y){this.x=x;this.y=y}matrixTransform(){return this}},
  Option:class {constructor(text){this.text=text}}
 })
 const dialog=body.children.at(-1)
 const click=(parent,label)=>{
  const button=parent.children.find(x=>String(x.textContent)===String(label))
  assert.ok(button,'missing button '+label)
  button.click()
 }
 return {get,dialog,click,storage,data:()=>JSON.parse(storage.get('xc:'+id+':draft')??'null')}
}
test('一笔画支持松手续画、撤销、重开取消和过关切换',()=>{
 let p=launch('go_one_stroke')
 function tap(clientX,clientY){
  const board=p.get('board')
  board.onpointerdown({pointerId:1,clientX,clientY,button:0})
  board.onpointerup({pointerId:1})
 }
 tap(260,100);tap(100,400)
 p=launch('go_one_stroke',p.storage)
 assert.equal(p.get('progress').textContent,'1 / 3 条')
 p.get('reset').click()
 p.click(p.dialog,'继续玩')
 p.get('undo').click()
 assert.equal(p.get('progress').textContent,'0 / 3 条')
 tap(100,400);tap(420,400);tap(260,100)
 assert.ok(p.dialog.open)
 assert.equal(p.data(),null)
 p.click(p.dialog,'下一关')
 assert.equal(+p.get('level').value,1)
})
test('算术格六档点击数字、运算符和提示，续玩再过关',()=>{
 for(let d=0;d<limits.length;d++){
  let p=launch('arithmetic_grid')
  p.get('difficulty').selectedIndex=d
  p.get('difficulty').onchange()
  p.get('hint').click()
  const key=v=>p.click(p.get('pad'),v)
  let values
  for(let step=0;step<blankCount(d);step++){
   const buttons=p.get('board').children
   const i=buttons.findIndex(b=>b['aria-pressed']==='true')
   values=buttons.map(b=>b.textContent==='?'?null:/^\d+$/.test(b.textContent)?Number(b.textContent):b.textContent)
   const h=deduction(values,d)
   assert.equal(h.i,i)
   for(const c of String(h.v))key(c)
   if(typeof h.v==='number')key('确认')
   if(!step)p=launch('arithmetic_grid',p.storage)
  }
  assert.ok(p.dialog.open)
  assert.equal(p.data(),null)
  p.click(p.dialog,'下一题')
  assert.ok(!p.dialog.open)
 }
})
test('数图形排除错选，恢复后逐个查看组合图形',()=>{
 let p=launch('count_shapes')
 const wrong=p.get('answers').children.find(b=>b.textContent!==3)
 wrong.click()
 p=launch('count_shapes',p.storage)
 assert.ok(p.get('answers').children.find(b=>b.textContent===wrong.textContent).disabled)
 p.click(p.get('answers'),3)
 p.click(p.dialog,'看看答案')
 p.get('more').click()
 assert.equal(p.get('index').textContent,'2 / 3')
})
test('火柴棒移动失败后可撤销，移动正确立即结算',()=>{
 const p=launch('match_math')
 const press=label=>p.get('board').children.find(el=>el['aria-label']===label).click()
 press('右边的数上方火柴');press('左边第二个数右下空位')
 assert.equal(p.get('message').dataset.bad,true)
 p.get('undo').click()
 press('左边第二个数左下火柴');press('左边第二个数右下空位')
 assert.ok(p.dialog.open)
 assert.equal(p.data(),null)
})
test('七巧板点选拼合、撤回、续玩及七块全部完成',()=>{
 let p=launch('tangram')
 function put(i){
  const svg=p.get('puzzle')
  svg.onpointerdown({button:0,pointerId:1,target:{closest:()=>({dataset:{piece:i}})}})
  svg.onpointerup({pointerId:1,type:'pointerup'})
  svg.onpointerdown({button:0,target:{closest:()=>null,hasAttribute:()=>true,dataset:{slot:i}}})
 }
 put(0);put(1)
 p=launch('tangram',p.storage)
 p.get('undo').click()
 assert.equal(p.get('progress').textContent,'1 / 7 块')
 for(let i=1;i<7;i++)put(i)
 assert.ok(p.dialog.open)
 assert.equal(p.data(),null)
})

test('大厅筛选、收藏和取消收藏、随机选择、最近玩过与续玩标记',()=>{
 class Node{
  children=[]
  append(child){this.children.push(child)}
  replaceChildren(){this.children=[]}
  setAttribute(key,value){this[key]=String(value)}
  querySelector(selector){assert.equal(selector,'button');return this.button??=new Node()}
  click(){this.onclick()}
 }
 const nodes=new Map([...readFileSync('index.html','utf8').matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,new Node()]))
 const get=id=>nodes.get(id)
 const storage=new Map([['xc:recent','["missing","tangram","tangram"]'],['xc:tangram:draft','{"level":0,"state":{"selected":2}}']])
 const js=buildSync({entryPoints:['shared/hall.mjs'],bundle:true,write:false,format:'iife'}).outputFiles[0].text
 const location={}
 runInNewContext(js,{
  document:{getElementById:get,createElement:()=>new Node(),addEventListener(){}},
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  window:{addEventListener(){}},navigator:{},location
 })
 const games=get('games')
 assert.equal(games.children.length,21)
 get('search').value='杂货'
 get('search').oninput()
 assert.equal(games.children.length,1)
 assert.match(games.children[0].innerHTML,/小川杂货店/)
 get('search').value='找不到这个游戏'
 get('search').oninput()
 assert.equal(get('random').disabled,true)
 get('random').click()
 assert.equal(location.href,undefined)
 get('categories').children[5].click()
 assert.equal(games.children.length,2)
 games.children[0].button.click()
 get('favorites').click()
 assert.equal(games.children.length,1)
 get('random').click()
 assert.equal(location.href,'chengyu_chain/index.html')
 games.children[0].button.click()
 assert.equal(games.children.length,0)
 get('recent').click()
 assert.equal(games.children.length,1)
 assert.match(games.children[0].innerHTML,/继续玩/)
})

test('关卡和算术格忽略损坏的进度，不保留不能继续的草稿',()=>{
 for(const id of ['go_one_stroke','count_shapes','match_math','tangram','arithmetic_grid']){
  const storage=new Map([
   ['xc:'+id+':level','9999'],['xc:'+id+':done','"bad"'],
   ['xc:'+id+':draft',JSON.stringify({level:0,state:{slots:[],selected:100,sticks:1,choices:{},misses:'x'},d:0,puzzle:{}})]
  ])
  const page=launch(id,storage)
  assert.equal(page.data(),null,id)
  assert.ok(!page.dialog.open)
 }
})

test('双步火柴题可以逐步提示、撤回、保存第一步并在第二步结算',()=>{
 for(let i=36;i<60;i++){
  let game=launch('match_math',new Map([['xc:match_math:level',String(i)]]))
  function step(){
   for(let n=0;n<2;n++){
    game.get('hint').click()
    const highlighted=game.get('board').children.find(b=>b.className.includes('suggest'))
    assert.ok(highlighted&&!highlighted.disabled)
    highlighted.click()
   }
  }
  step()
  assert.equal(game.data().state.history.length,1)
  game.get('undo').click()
  assert.equal(game.data(),null)
  step()
  game=launch('match_math',game.storage)
  assert.equal(game.get('progress').textContent,'1 / 2 根')
  step()
  assert.ok(game.dialog.open)
  assert.equal(game.data(),null)
 }
})
test('异形图手填模式拒绝小数，保存草稿并按大小回顾',()=>{
 const page=launch('count_shapes',new Map([['xc:count_shapes:level','35']]))
 const [entry,submit]=page.get('answers').children
 entry.value='9.6';submit.click()
 assert.equal(page.get('message').dataset.bad,true)
 entry.value='96';entry.oninput()
 const next=launch('count_shapes',page.storage)
 assert.equal(next.get('answers').children[0].value,'96')
 next.click(next.get('answers'),'提交')
 assert.ok(next.dialog.open)
 next.click(next.dialog,'看看答案')
 next.get('group').click()
 assert.notEqual(next.get('index').textContent,'1 / 96')
})

test('甜点大师先按座次展示所有甜点，刷新保留算分页，手动公布结果后才能看到排名',()=>{
 const g=deal('local',4)
 while(!g.ended){
  assert.ok(g.round<100)
  const a=choose(g)
  assert.ok(a.make!==undefined?make(g,a.make):draw(g,a.draw))
 }
 const storage=new Map([['xc:dessert_master:draft',JSON.stringify(g)]])
 const p=launch('dessert_master',storage)
 assert.ok(p.get('players').hidden)
 assert.ok(p.get('table').hidden)
 assert.ok(p.get('curtain').hidden)
 assert.equal(p.get('round').textContent,'算一算')
 const result=p.get('result')
 assert.equal(result.className,'review')
 assert.equal(result.children.length,5)
 g.players.forEach((player,i)=>{
  const section=result.children[i]
  assert.equal(section.children[0].textContent,'玩家'+'一二三四'[i]+'的甜点')
  assert.equal(section.children[1].children.length,player.won.length||1)
 })
 assert.equal(result.children.at(-1)['aria-label'],'查看最终结果')
 assert.ok(p.data().ended)
 result.children.at(-1).click()
 assert.equal(result.className,'ranking')
 assert.equal(p.get('round').textContent,'已结算')
 assert.match(result.children[0].textContent,new RegExp('玩家'+'一二三四'[standings(g)[0].id]))
 assert.equal(p.data(),null)
 result.children.at(-1).click()
 assert.equal(result.className,'review')
})
