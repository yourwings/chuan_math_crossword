import {metroData} from './metro_data.js?v=cities'
import {cityName,selectedCity,withCity} from './city.mjs'
import {createRouteMap} from './route_map.mjs?v=cities'
import {routePlanner} from './solo_routes.mjs'

const $=id=>document.getElementById(id)
const mode=document.body.dataset.mode,challenge=mode==='challenge',custom=mode==='creator'
const modes={solo:['单人漫游','index'],creator:['单人漫游出题版','solo_exploration_creator'],challenge:['挑战模式','challenge_mode']}
const title=modes[mode][0],city=cityName(selectedCity)
const planner=routePlanner(metroData),map=createRouteMap()
const lineNames=new Map(metroData.lines.map(l=>[l.id,l.name]))
const rule=challenge?'用同一手牌找出尽可能多条不同路线。每条得 1 分，提交后可重复使用手牌。':'每条路线得 10 分。每题有 3 次提示，限时 5 分钟。'
$('play').classList.add('configuring')
$('play').innerHTML=`
 <section class="setup" id="setup">
  <div class="trip-label">${city} / 地铁接龙</div>
  <h2>${title}</h2>
  <p>同一条线路上的站可以直接相连。选中地铁牌，确认出牌，接到终点就能提交。</p><p>${rule}</p>
  <label>游戏模式<select id="game-mode"></select></label>
  <label ${challenge?'hidden':''}>难度<select id="difficulty"><option value="easy">简单</option><option value="medium">中等</option><option value="hard">困难</option></select></label>
  <div id="stations" ${custom?'':'hidden'}></div>
  <div ${challenge?'':'hidden'}>
   <label>挑战时间<select id="challenge-time"><option value="180">3 分钟</option><option value="300" selected>5 分钟</option><option value="600">10 分钟</option></select></label>
   <label>手牌数量<select id="cards-count"><option>15</option><option selected>20</option><option>25</option></select></label>
  </div>
  <p id="setup-tip" role="status"></p>
  <button class="action-button primary" id="start">${challenge?'开始挑战':'开始游戏'}</button>
 </section>
 <section class="trip-board">
  <div class="board-top"><span class="trip-label">${city} / ${title}</span><span class="turn-pill" id="timer"></span></div>
  <div class="journey">
   <div class="previous-stop"><span class="eyebrow">当前位置</span><strong id="current-name"></strong><div id="current-lines" class="station-lines"></div></div>
   <div class="track"><span>→</span></div>
   <div class="current-stop"><span class="eyebrow">终点站</span><h2 id="end-name"></h2><div id="end-lines" class="station-lines"></div></div>
  </div>
  <div class="travelers"><span id="score"></span><button id="record">已完成 · 0 条</button><button id="settings">设置</button></div>
 </section>
 <section class="coach"><div class="coach-copy"><strong id="game-message" role="status"></strong><p id="current-path"></p></div></section>
 <section class="hand-section">
  <div class="section-heading"><h2>我的手牌</h2><span id="hand-hint"></span></div>
  <div id="player-hand" class="player-hand"></div>
 </section>
 <div class="action-dock"><div class="action-buttons">
  <button class="quiet-button" id="undo">撤销</button>
  <button class="quiet-button" id="reset-path-btn">清空</button>
  <button class="quiet-button" id="hint-btn" ${challenge?'hidden':''}>提示</button>
  <button class="action-button primary" id="confirm">确认出牌</button>
 </div></div>`

const popup=$('popup'),hand=$('player-hand')
let game,path,selected,hints,score,records,deadline,timer,paused,phase='setup'
const current=()=>path.at(-1)
const message=text=>$('game-message').textContent=text
const remaining=()=>game.hand.filter(name=>!path.includes(name))
const currentMode=$('game-mode')
for(const [key,[label]] of Object.entries(modes))currentMode.add(new Option(label,key))
currentMode.value=mode
currentMode.onchange=()=>{
 const next=currentMode.value
 currentMode.value=mode
 if(Object.hasOwn(modes,next))location.href=withCity(new URL(modes[next][1]+'.html',location.href),selectedCity)
}
function setupTip(){
 const difficulty=$('difficulty').value
 if(custom){
  const from=$('start-station-select').value,to=$('end-station-select').value
  $('start').disabled=!from||!to||from===to
  $('setup-tip').textContent=from&&from===to?'起点和终点不能相同。':'请分别选线路和车站。难度越高，手牌里相似的换乘站越多。'
 }else $('setup-tip').textContent=challenge?'同一条路线只计一次，每条路线内不能重复经过同一站。':
  '每题 10 张地铁牌，至少需要 '+({easy:1,medium:2,hard:3}[difficulty])+' 张才能到达终点。'
}
if(custom){
 $('difficulty').value='medium'
 for(const side of ['start','end']){
  const row=document.createElement('fieldset'),label=side==='start'?'起点':'终点'
  row.innerHTML=`<legend>${label}站</legend><select id="${side}-line-filter" aria-label="${label}线路"></select><select id="${side}-station-select" aria-label="${label}站" disabled><option value="">选择车站</option></select>`
  $('stations').append(row)
  const line=$(side+'-line-filter'),station=$(side+'-station-select')
  line.add(new Option('选择线路',''))
  for(const [id,name] of lineNames)line.add(new Option(name,id))
  line.onchange=()=>{
   station.replaceChildren(new Option('选择车站',''))
   station.disabled=!line.value
   for(const s of planner.stations.values())if(s.lines.some(id=>String(id)===line.value))station.add(new Option(s.name,s.name))
   setupTip()
  }
  station.onchange=()=>{if(station.value)map.locate(station.value,true);setupTip()}
 }
}
$('difficulty').onchange=setupTip
setupTip()

function dialog(title,body,actions,history=false){
 if(popup.open)popup.close()
 popup.innerHTML='<h2 id="popup-title"></h2><p></p>'
 $('popup-title').textContent=title
 popup.querySelector('p').textContent=body
 if(history&&records.length){
  const list=document.createElement('ol')
  for(const trip of records){
   const li=document.createElement('li')
   li.textContent=trip.join(' → ');list.append(li)
  }
  popup.append(list)
 }
 for(const [text,fn] of actions){
  const button=document.createElement('button')
  button.className=popup.querySelector('button')?'quiet-button':'action-button primary'
  button.textContent=text
  button.onclick=()=>{popup.close();fn?.()}
  popup.append(button)
 }
 popup.showModal()
}
document.querySelector('.home-link').onclick=e=>{
 if(phase!=='active'||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
 e.preventDefault()
 const href=e.currentTarget.href
 dialog('返回游戏大厅？','离开后本局的路线和得分会清空。',[['继续玩'],['回大厅',()=>location.assign(href)]])
}
function settings(){
 clearInterval(timer);phase='setup'
 $('play').classList.add('configuring')
 map.locate('')
 $('route-caption').textContent='准备出发'
 $('map-overview').click()
 setupTip()
}
function tick(){
 const seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000))
 $('timer').textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
 $('timer').classList.toggle('urgent',seconds<30)
 if(seconds||phase!=='active')return
 phase='ended';clearInterval(timer);selected=null
 render('时间到，点「查看成绩」回顾本局。')
 showResults()
}
function showResults(){
 dialog('时间到 · '+score+' 分','本局完成 '+records.length+' 条路线。',[
  [challenge?'重新挑战':'再玩一次',()=>begin(challenge)],['换设置',settings],['查看棋盘']
 ],true)
}
function active(){
 if(phase==='active')tick()
 return phase==='active'
}
function newGame(){
 return planner.deal({mode,difficulty:$('difficulty').value,count:Number($('cards-count').value),
  start:$('start-station-select')?.value,end:$('end-station-select')?.value})
}
function begin(retry=false){
 if(phase==='active')return
 const next=retry?game:newGame()
 if(!next){$('setup-tip').textContent='这两站暂时无法连通，请换一组车站。';return}
 clearInterval(timer);score=0;records=[]
 $('play').classList.remove('configuring')
 deadline=Date.now()+1000*(challenge?Number($('challenge-time').value):300)
 load(next)
 timer=setInterval(tick,300);tick()
}
function load(next){
 game=next;phase='active';path=[game.from];hints=3;selected=null
 map.locate(game.from,true)
 hand.scrollTop=0
 render()
}
function lines(ids,box){
 box.replaceChildren()
 for(const id of ids){
  const tag=document.createElement('span'),dot=document.createElement('i')
  tag.className='line-tag';dot.className='line-dot'
  dot.style.backgroundColor=map.colors[id]||'#738094'
  tag.append(dot,lineNames.get(id));box.append(tag)
 }
}
function render(note){
 const here=current(),cards=remaining(),playing=phase==='active'
 const canFinish=playing&&planner.connects(here,game.to)
 $('current-name').textContent=here;$('end-name').textContent=game.to
 lines(planner.stations.get(here).lines,$('current-lines'))
 lines(planner.stations.get(game.to).lines,$('end-lines'))
 $('score').textContent=score+' 分'
 $('record').textContent='已完成 · '+records.length+' 条'
 $('hand-hint').textContent=cards.length+' 张'+(cards.length>6?' · 上下滑动':'')
 const trail=$('current-path')
 trail.textContent=path.join(' → ')
 trail.scrollLeft=trail.scrollWidth
 $('undo').disabled=!playing||!selected&&path.length===1
 $('reset-path-btn').disabled=!playing||!selected&&path.length===1
 $('hint-btn').disabled=!playing||!hints
 $('hint-btn').textContent='提示 '+hints
 $('confirm').textContent=phase==='won'?(custom?'重新选站':'下一题'):!playing?'查看成绩':selected?'确认出牌':canFinish?'提交路线':'确认出牌'
 $('confirm').disabled=playing&&!selected&&!canFinish
 const scroll=hand.scrollTop
 hand.replaceChildren()
 for(const name of cards){
  const legal=planner.connects(here,name),chosen=name===selected
  const card=document.createElement('button')
  card.className='card station '+(legal?'playable':'unplayable')+(chosen?' selected':'')
  card.disabled=!playing
  card.setAttribute('aria-pressed',String(chosen))
  card.innerHTML='<span class="card-status"></span><span class="card-icon">🚇</span><span class="station-name"></span><span class="station-lines"></span>'
  card.querySelector('.card-status').textContent=chosen?'✓ 已选择':legal?'✓ 可出牌':'暂不可出'
  card.querySelector('.station-name').textContent=name
  lines(planner.stations.get(name).lines,card.lastElementChild)
  card.onclick=()=>{
   if(!active())return
   if(!legal){
    selected=null;render(name+' 和当前站没有共同线路。');map.preview(name)
    return
   }
   select(chosen?null:name)
  }
  hand.append(card)
 }
 hand.scrollTop=scroll
 message(note||(selected?'前往 '+selected+'，再点一次可取消。':canFinish?'已能直达终点，点提交路线。':cards.some(n=>planner.connects(here,n))?'选择与当前站同线的地铁牌。':'没有可用牌，先撤销一步。'))
}
function select(name){
 selected=name
 if(name)map.preview(name)
 else map.clearPreview()
 render()
}
function travel(to){
 const from=current()
 map.animate({mode:'metro',from,to,lines:planner.common(from,to)})
 path.push(to);selected=null;hand.scrollTop=0
}
function nextQuestion(){
 if(custom)return settings()
 const next=newGame()
 if(!next)return settings()
 deadline+=Date.now()-paused
 load(next)
 timer=setInterval(tick,300);tick()
}
function submit(){
 const trip=[...path,game.to]
 if(!planner.valid(game,trip))return
 if(challenge&&records.some(r=>r.join('|')===trip.join('|')))return message('这条路线已提交过，换一种走法吧。')
 records.push(trip);score+=challenge?1:10
 travel(game.to)
 if(challenge){
  path=[game.from]
  render('路线 +1！已回到起点，再找一条。')
  map.locate(game.from,true)
 }else{
  clearInterval(timer);paused=Date.now();phase='won'
  render('路线完成！')
  dialog('到达 '+game.to+' · +10 分',trip.join(' → '),[
   [custom?'重新选站':'下一题',nextQuestion],
   ['查看路线']
  ])
 }
}
$('start').onclick=()=>begin()
$('confirm').onclick=()=>{
 if(phase==='ended')return showResults()
 if(phase==='won'){
  return nextQuestion()
 }
 if(!active())return
 if(!selected)return submit()
 if(!remaining().includes(selected)||!planner.connects(current(),selected))return
 travel(selected);render()
}
$('undo').onclick=()=>{
 if(!active())return
 if(selected)return select(null)
 if(path.length>1)path.pop()
 map.locate(current(),true);render()
}
$('reset-path-btn').onclick=()=>{
 if(!active())return
 path=[game.from];selected=null;map.locate(game.from,true);hand.scrollTop=0;render()
}
$('hint-btn').onclick=()=>{
 if(!active()||challenge||!hints)return
 const route=planner.route(current(),game.to,remaining())
 if(!route)return message('这条路已走不通，撤销一步再试。')
 if(route.length===2)return select(null)
 hints--;select(route[1])
 message('试试 '+selected+'，已为你选好。')
}
$('settings').onclick=()=>{
 if(phase!=='active')return settings()
 if(!active())return
 dialog('返回设置？','本局的得分和路线将清空。',[['继续玩'],['返回设置',settings]])
}
$('record').onclick=()=>dialog('已完成 · '+records.length+' 条',records.length?'本局得分 '+score+' 分':'还没有完成路线。',[['返回']],true)
$('read-hint-btn').onclick=()=>{
 if(!window.speechSynthesis){dialog('玩法提示',rule,[['知道了']]);return}
 speechSynthesis.cancel()
 const text=phase==='setup'?rule:'当前站 '+current()+'，终点 '+game.to+'。'+$('game-message').textContent
 const utterance=new SpeechSynthesisUtterance(text)
 utterance.lang='zh-CN';speechSynthesis.speak(utterance)
}
