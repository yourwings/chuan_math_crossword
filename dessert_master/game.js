import {$,show} from '../shared/play.mjs'
import {read,save,tone} from '../shared/catalog.mjs'
import {ingredients,recipes,english,wild} from './recipes.mjs'
import {icon,back,pastry,chef} from './art.mjs'
import {deal,draw,make,amount,plan,payment,canDraw,canMake,choose,standings,valid,available} from './engine.mjs'

import {board} from './board.mjs'
$('board').innerHTML=board
const online=!!$('lobby')
let room,sendCommand,focusId=null,expanded=false,revealed=false
const key='dessert_master:draft'
const draft=!online&&read(key,null)
let game=online?null:valid(draft)?draft:deal()
let covered=!online&&!game.ended&&game.mode==='local',timer,notice='',lastDraw=''
let log=Array.isArray(game?.log)?game.log.filter(line=>typeof line==='string'):[]
const ai=()=>game.mode==='ai'&&game.turn!==0
const waiting=()=>online?room.seat!==game.turn:ai()
const playerName=i=>online?room.members[i].name+(i===room.seat?'（我）':''):game.mode==='local'?'玩家'+'一二三四'[i]:['我','小桃','豆豆','布丁'][i]
const active=()=>!game.ended&&!covered&&!waiting()&&(!online||!room.paused&&room.enabled)
const playerHand=()=>game.players[online?room.seat:game.mode==='ai'?0:game.turn].hand
const element=(tag,text,cls='')=>{
 const node=document.createElement(tag)
 node.textContent=text;node.className=cls
 return node
}
function button(label,html,action,disabled=false){
 const node=document.createElement('button')
 node.setAttribute('aria-label',label)
 node.innerHTML=html
 node.disabled=disabled
 node.onclick=action
 return node
}

function configure(){
 const form=element('div','','options')
 form.innerHTML=`<label>对战方式<select id="mode"><option value="ai">人机对战</option><option value="local">同屏轮流玩</option></select></label>
 <label>总人数<select id="count"><option value="2">2 人</option><option value="3">3 人</option><option value="4">4 人</option></select></label>
 <small>人机模式由你先手，其他玩家由电脑控制。同屏模式换人时会隐藏手牌。</small>`
 const mode=form.querySelector('#mode'),count=form.querySelector('#count')
 mode.value=game.mode;count.value=game.players.length
 show('新对局',game.ended||!read(key,null)?'选择一起做甜点的伙伴。':'开始新对局将清空本局进度。',[
  ['开始新对局',()=>start(mode.value,Number(count.value))],['取消']
 ],form)
}
function start(mode,n){
 clearTimeout(timer)
 game=deal(mode,n)
 covered=mode==='local'
 log=[];notice='';lastDraw='';focusId=null;expanded=false
 save(key,game)
 render()
}
const caption=(name,en)=>'<span class="caption">'+name+'<small lang="en">'+en+'</small></span>'
const ingredient=name=>caption(name,english[name])
function showWon(i){
 const p=game.players[i]
 const list=element('div','','won-list')
 for(const id of p.won){
  const recipe=recipes[id],row=element('div')
  row.innerHTML=pastry(recipe.art)+caption(recipe.name,recipe.en)+'<b>'+recipe.score+' 分</b>'
  list.append(row)
 }
 show(playerName(i)+'的甜点',p.won.length?p.won.length+' 份，试试自己加一加。':'还没有做好的甜点。',[['返回']],list)
}
function inspect(id){
 if(covered||game.ended||!game.menu.includes(id))return
 const recipe=recipes[id],hand=playerHand()
 const {rows,need,left}=plan(hand,id)
 const panel=element('div','','recipe')
 const stars=amount(hand,wild)
 const subs=Object.fromEntries(rows.map(r=>[r.name,r.stars]))
 const canPay=active()&&canMake(game,id)
 const choices=[]
 const summary=element('div','','wild-summary')
 const preview=element('div','','payment')
 panel.innerHTML='<div class="recipe-art">'+pastry(recipe.art)+'<span lang="en">'+recipe.en+'</span></div>'
 const table=element('table')
 table.setAttribute('aria-label','配方和我的手牌，单位为张')
 table.innerHTML='<thead><tr><th>原料</th><th>需要</th><th>我有</th><th>万能补</th><th>还缺</th></tr></thead>'
 const body=element('tbody')
 for(const {name,n,have,stars:used,short} of rows){
  const row=element('tr','',short?'short':'')
  row.innerHTML='<th scope="row"><span class="recipe-name">'+icon(name)+ingredient(name)+'</span></th>'+
   '<td>'+n+'</td><td>'+have+'</td>'
  const cell=element('td','','wild-count')
  if(canPay&&left&&used<n){
   const select=element('select')
   select.setAttribute('aria-label',name+'用几张万能牌')
   for(let k=used;k<=Math.min(n,used+left);k++)select.add(new Option(String(k),String(k)))
   select.onchange=()=>{
    const next={...subs,[name]:Number(select.value)}
    if(payment(hand,id,next))subs[name]=next[name]
    select.value=String(subs[name])
    refresh()
   }
   choices.push([select,name])
   cell.append(select)
  }else cell.textContent=String(used)
  row.append(cell,element('td',short?'缺 '+short:'✓', 'balance'))
  body.append(row)
 }
 table.append(body)
 panel.append(table,summary,preview)
 function refresh(){
  const spent=Object.values(subs).reduce((a,b)=>a+b,0)
  summary.textContent='万能牌 '+stars+' 张 · 补 '+spent+' 张 · 剩 '+(stars-spent)+' 张'
  for(const [select,name] of choices){
   for(const option of select.options)option.disabled=+option.value>subs[name]+stars-spent
  }
  const cards=payment(hand,id,subs)
  if(!cards){
   preview.textContent='还缺 '+need+' 张原料（'+lackText(rows)+'）'
   preview.className='payment insufficient'
  }else{
   const names=[...new Set(cards)].map(name=>name+'×'+amount(cards,name))
   preview.textContent='将打出 '+cards.length+' 张 · '+names.join('、')
  }
 }
 refresh()
 const actions=canPay?[['确认制作',()=>act({make:id,subs})],['再看看']]:[['返回']]
 if(need)actions.unshift([focusId===id?'取消收集':'收集这份',()=>{
  if(!game.menu.includes(id)||game.ended)return
  focusId=focusId===id?null:id
  renderMenu()
  renderMarket()
  if(focusId!==null)$('market').scrollIntoView({block:'center'})
 }])
 const tip=waiting()?'可以提前查看配方，轮到你再行动。':game.drawn?'本回合已摸牌，还要再摸一张。':'每张万能牌只能补 1 张原料。'
 show(recipe.name+' · '+recipe.score+' 分',tip,actions,panel)
}

function act(action){
 if(game.ended||covered)return
 if(online){
  if(!active())return
  return sendCommand(action.make!==undefined?{kind:'play',cardId:action.make,subs:action.subs}:{kind:'draw',slot:action.draw})
 }
 const actor=game.turn,before=game.round,who=playerName(actor)
 let event
 if(action.make!==undefined){
  const id=action.make
  if(!make(game,id,action.subs))return
  event=who+'做了'+recipes[id].name+'，+'+recipes[id].score+' 分'
  lastDraw=''
  tone(true)
 }else{
  const blind=action.draw==='blind'
  const name=draw(game,action.draw)
  if(!name)return
  event=who+(blind?'摸了一张暗牌':name===wild?'拿了万能牌，算两次':'拿了'+name)
  if(!aiPlayer(actor))lastDraw=name
  tone()
 }
 log.push('第 '+before+' 轮 · '+event)
 const changed=actor!==game.turn||before!==game.round
 covered=!game.ended&&game.mode==='local'&&changed
 if(covered){lastDraw='';focusId=null;expanded=false}
 notice=event
 save(key,{...game,log})
 render()
}
const aiPlayer=i=>game.mode==='ai'&&i!==0
function schedule(){
 clearTimeout(timer)
 if(game.ended||!ai())return
 timer=setTimeout(()=>{
  if(document.querySelector('dialog[open]')||document.hidden)return schedule()
  act(choose(game))
 },game.drawn?650:1050)
}

function renderPlayers(){
 $('round').textContent=game.ended?'算一算':game.final?'最后一轮':'第 '+game.round+' 轮'
 $('round').classList.toggle('last',game.final)
 $('players').hidden=game.ended
 if(game.ended){$('players').replaceChildren();return}
 $('players').replaceChildren(...game.players.map((p,i)=>{
  const label=playerName(i)
  const el=button(label+'，甜点 '+p.won.length+' / 6 份，手牌 '+p.hand.length+' 张，查看甜点',chef(i)+
   '<span><b></b><small>甜点 '+p.won.length+'/6 份 · 手牌 '+p.hand.length+' 张</small></span><strong>›</strong>',()=>showWon(i))
  el.querySelector('b').textContent=label
  if(!game.ended&&game.turn===i)el.className='active'
  return el
 }))
}
function lackText(rows){
 return rows.filter(r=>r.short).map(r=>r.name+(r.short>1?'×'+r.short:'')).join('、')
}
function renderMenu(){
 const hand=playerHand()
 if(!game.menu.includes(focusId))focusId=null
 $('menu-info').textContent=game.drawn&&!waiting()?'本回合已选摸牌':'点甜点看配方 · 余 '+game.desserts.length+' 张'
 $('menu').replaceChildren(...game.menu.map(id=>{
  const {name,en,score,art}=recipes[id],{rows,need}=plan(hand,id)
  const ready=!need&&!game.drawn&&active()
  const spent=rows.reduce((sum,r)=>sum+r.stars,0)
  const hint=(spent?'万能补 '+spent+' 张 · ':'')+(need?'缺 '+lackText(rows):game.drawn&&!waiting()?'下回合制作':'✓ 已集齐')
  const needs=rows.map(({name:key,n,stars,short})=>{
   const state=short?'lack':stars?'wild':'have'
   const mark=short?'−'+short:stars?'★'+stars:'✓'
   return '<span class="'+state+'" title="'+key+' '+english[key]+' × '+n+'">'+icon(key)+
    '<i>'+mark+'</i>'+(n>1?'<b>×'+n+'</b>':'')+'</span>'
  }).join('')
  const el=button(name+' '+en+'，'+score+' 分，'+hint,
   '<div class="cake">'+pastry(art)+'</div>'+caption(name,en)+'<span class="points">'+score+' 分</span>'+
   '<div class="cost">'+needs+'</div><small>'+hint+'</small>',()=>inspect(id))
  el.className=[ready?'ready':'',need?'missing':'',focusId===id?'target':''].join(' ')
  return el
 }))
}
function renderMarket(){
 const hand=playerHand()
 const target=focusId!==null?plan(hand,focusId):null
 const focus=$('focus-recipe')
 focus.hidden=!target
 if(target)focus.textContent=recipes[focusId].name+' · '+(target.need?'缺 '+lackText(target.rows):'已集齐')+'　×'
 const hasWild=game.market.includes(wild)
 $('draw-info').textContent=waiting()?'等待对手行动':!available(game)?'原料已空，请制作甜点':
  game.drawn?hasWild?'还可摸 1 张，不能拿明牌万能牌':'还要摸 1 张':hasWild?'拿 1 张万能牌，算摸 2 次':available(game)===1?'仅剩 1 张，摸完换人':game.deck.length?'点明牌或暗牌，任选 2 张':'点明牌，任选 2 张'
 const tiles=game.market.map((name,i)=>{
  const isWild=name===wild
  const el=button('明牌 '+(i+1)+'，摸'+name+' '+english[name]+(isWild?'，算两次':''),
   icon(name)+ingredient(name)+(isWild?'<em>限首摸</em>':''),()=>act({draw:i}),!active()||!canDraw(game,i))
  if(isWild)el.className='wild'
  if(target?.need&&!el.disabled&&plan([...hand,name],focusId).need<target.need)el.classList.add('useful')
  return el
 })
 const blind=button('摸一张暗牌，剩余 '+game.deck.length+' 张',back+caption('暗牌','Deck')+'<em>'+game.deck.length+'</em>',()=>act({draw:'blind'}),!active()||!canDraw(game,'blind'))
 blind.className='blind'
 $('market').replaceChildren(...tiles,blind)
 $('hand').classList.toggle('compact',!expanded)
 $('expand-hand').textContent=expanded?'收起':'展开'
 $('expand-hand').setAttribute('aria-expanded',String(expanded))
 $('hand-info').textContent='共 '+hand.length+' 张'+(lastDraw?' · 刚摸到'+lastDraw:'')
 $('hand').replaceChildren(...[...ingredients,wild].map(name=>{
  const n=amount(hand,name),item=element('div','',n?'':'empty')
  item.setAttribute('aria-label',name+' '+english[name]+' '+n+' 张')
  item.innerHTML=icon(name)+ingredient(name)+'<b>'+n+'</b>'
  if(lastDraw===name)item.classList.add('new-card')
  if(target?.rows.some(r=>r.name===name&&r.use)||name===wild&&target?.rows.some(r=>r.stars))item.classList.add('using')
  return item
 }))
}

function review(){
 revealed=false
 $('turn').textContent='自己算一算'
 $('message').textContent=game.final?'本轮结束，先把每人的甜点分数加起来。':'无人可行动，先算算自己的分数。'
 $('round').textContent='算一算'
 const result=$('result')
 result.className='review'
 result.replaceChildren()
 for(const [i,p] of game.players.entries()){
  const block=element('section')
  const heading=element('h2',playerName(i)+'的甜点')
  heading.append(element('small',p.won.length+' 份 · 剩 '+p.hand.length+' 张原料'))
  const cards=element('div','','collection')
  for(const id of p.won){
   const r=recipes[id],card=element('article')
   card.innerHTML=pastry(r.art)+caption(r.name,r.en)+'<b>'+r.score+' 分</b>'
   cards.append(card)
  }
  if(!p.won.length)cards.append(element('p','还没有甜点'))
  block.append(heading,cards)
  result.append(block)
 }
 result.append(button('查看最终结果','查看最终结果',finish))
}

function finish(){
 revealed=true
 if(!online)save(key,null)
 $('round').textContent='已结算'
 const rows=standings(game),winners=rows.filter(r=>r.winner)
 const tied=rows.filter(r=>r.score===rows[0].score).length>1
 const names=winners.map(r=>playerName(r.id)).join('、')
 const title=winners.length>1?names+' 并列第一':names+' 获胜！'
 $('turn').textContent='对局结束'
 $('message').textContent=game.final?'最后一轮已完成':'无人可以继续行动，提前计分。'
 const result=$('result')
 result.className='ranking'
 result.innerHTML=chef(rows[0].id)
 result.append(element('h2',title),element('p',tied?winners.length>1?'总分与剩余手牌数相同。':'总分相同，剩余原料牌更少者获胜。':'按甜点总分排名。'))
 for(const r of rows){
  const row=element('div')
  row.innerHTML='<span>'+r.count+' 份 · 剩 '+r.cards+' 张牌</span><strong>'+r.score+' 分</strong>'
  row.prepend(element('b',playerName(r.id)))
  result.append(row)
 }
 if(!online)result.append(button('再玩一次','再玩一次',()=>start(game.mode,game.players.length)))
 else $('rematch').hidden=false
 result.append(button('回看甜点','回看甜点',review))
}
function render(){
 renderPlayers()
 $('result').hidden=!game.ended
 if(!game.ended)$('result').replaceChildren()
 $('curtain').hidden=!covered
 $('table').hidden=covered||game.ended
 if(covered||game.ended){
  $('hand').replaceChildren();$('menu').replaceChildren();$('market').replaceChildren()
  $('hand-info').textContent=''
  if(game.ended)return online&&revealed?finish():review()
  $('portrait').innerHTML=chef(game.turn)
  $('next-chef').textContent='请交给'+playerName(game.turn)
  $('turn').textContent='准备接棒'
  $('message').textContent=notice||'先手 4 张，其余 5 张，第三位起含万能牌。'
  return
 }
 $('turn').textContent=waiting()?playerName(game.turn)+'的回合':game.mode==='local'?playerName(game.turn)+'的回合':'你的回合'
 $('message').textContent=waiting()?(notice?notice+' · ':'')+'对手行动中':game.drawn?'已摸 1 张，请再选 1 张原料':
  notice||(available(game)<2?'请查看可用原料和配方':'摸 2 张原料，或制作 1 份甜点')
 renderMenu()
 renderMarket()
 if(online&&room.paused){
  $('turn').textContent='暂停中'
  $('message').textContent='等待掉线玩家回来，重连后继续'
 }else if(!online)schedule()
}
$('ready').onclick=()=>{covered=false;notice='';render()}
$('new').onclick=configure
$('history').onclick=()=>{
 const list=element('ol','','events')
 for(const line of log.slice().reverse())list.append(element('li',line))
 show('对局记录',log.length?'暗牌内容仅自己可见。':'暂无操作记录。',[['返回']],list)
}
$('focus-recipe').onclick=()=>{focusId=null;renderMenu();renderMarket()}
$('expand-hand').onclick=()=>{expanded=!expanded;renderMarket()}
$('new').hidden=online
$('friends').hidden=online
if(!online)render()

export function renderRoom(next,send){
 if(!online)return
 if(room?.host!==next.host||room?.round!==next.round){
  focusId=null;expanded=false;revealed=false
 }
 if(room?.revision!==next.revision&&document.querySelector('dialog[open] .recipe'))document.querySelector('dialog[open]').close()
 room=next
 sendCommand=send
 game=room.game
 $('board').hidden=!game
 if(!game)return
 log=room.log
 lastDraw=room.lastDraw
 notice=log.at(-1)?.split(' · ').slice(1).join(' · ')||''
 render()
}
