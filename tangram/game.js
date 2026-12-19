import {$,status} from '../shared/play.mjs'
import {rounds,saveRound} from '../shared/round.mjs'
import {levels,orient,alignment,center,signature} from './engine.mjs'

$('game').innerHTML=`<svg id="puzzle" class="stage" viewBox="0 0 420 432" aria-label="七巧板拼图区">
 <g id="target"></g><g id="tray"></g><g pointer-events="none" id="ghost"></g>
 </svg><div class="row"><button id="turn">旋转 90°</button><button id="flip">翻面</button><button id="guides" hidden>显示分块</button></div>`
const colors=['#ed6551','#498de0','#e9a125','#1ab198','#916bda','#e76999','#78b347']
const names=['红色大三角','蓝色大三角','中三角','正方形','紫色小三角','粉色小三角','平行四边形']
const svg=$('puzzle')
let stage,guides,targets,pieces,slots,selected,stack,drag,scale,polys,help
const shape=i=>orient(levels[0][1][i],pieces[i].turn,pieces[i].flip)
const points=p=>p.map(a=>a.join(',')).join(' ')
function fit(p,x,y,k){
 const [cx,cy]=center(p)
 return points(p.map(([a,b])=>[x+k*(a-cx),y+k*(b-cy)]))
}
function render(){
 const count=slots.filter(i=>i!==null).length
 saveRound(count<7&&(count||selected!==null)?{pieces,slots,stack,selected}:null)
 $('progress').textContent=count+' / 7 块'
 $('turn').disabled=selected===null||selected===3
 $('flip').disabled=selected!==6
 $('undo').disabled=!stack.length||count===7
 $('hint').disabled=count===7
 $('guides').hidden=stage<8||count===7
 $('guides').textContent=guides?'隐藏分块':'显示分块'
 $('guides').setAttribute('aria-pressed',String(guides))
 // In the middle tier only the two large triangles are outlined.
 const edge=j=>help===j?'#e88019':guides||slots[j]!==null||stage<16&&j<2?'white':'#dae7eb'
 $('target').innerHTML=polys.map((p,j)=>`<polygon points="${points(p)}" data-slot="${j}" fill="${colors[slots[j]]??(help===j?'#ffdc88':'#dae7eb')}" stroke="${edge(j)}" stroke-width="2" aria-label="位置 ${j+1}" role="button" tabindex="0"/>`).join('')
 $('tray').innerHTML=pieces.map((_,i)=>{
  const x=59+(i%4)*101+(i>3?50:0),y=i<4?289:382
  const used=slots.includes(i)
  return `<g data-piece="${i}" role="button" tabindex="${used?-1:0}" aria-label="${names[i]}">
   <rect x="${x-47}" y="${y-43}" width="94" height="86" rx="14" fill="${used?'#e8efef':'white'}" stroke="${selected===i?'#087f70':'transparent'}" stroke-width="3"/>
   ${used?`<text x="${x}" y="${y+9}" text-anchor="middle" font-size="26" fill="#619c91">✓</text>`:
    `<polygon points="${fit(shape(i),x,y,14)}" fill="${colors[i]}"/>`}</g>`
 }).join('')
}
function choose(i){
 if(slots.includes(i))return
 selected=i;help=null;render()
 status('已选'+names[i]+'，点上面的空位。')
}
function place(j){
 if(selected===null||slots[j]!==null)return
 const i=selected
 const match=alignment(shape(i),targets[j])
 if(!match)return status('这里要用另一种形状，再试试。',true)
 if(signature(shape(i))!==signature(targets[j]))return status(match.flip?'先翻面，再调整方向。':'形状选对了，旋转一下再放。')
 stack.push(j);slots[j]=i;selected=null;help=null;render()
 if(stack.length===7){status('七块拼齐了！');win('拼图完成，七块都放对了！')}
 else status('拼对了！再选一块。')
}
function validDraft(d){
 const index=i=>Number.isInteger(i)&&i>=0&&i<7
 if(!Array.isArray(d?.slots)||d.slots.length!==7||!Array.isArray(d.pieces)||d.pieces.length!==7||
   !Array.isArray(d.stack)||d.stack.length>=7||!d.stack.every(index)||new Set(d.stack).size!==d.stack.length)return false
 if(!d.pieces.every((p,i)=>p&&Number.isInteger(p.turn)&&p.turn>=0&&p.turn<4&&typeof p.flip==='boolean'&&(!p.flip||i===6)))return false
 const used=d.slots.filter(i=>i!==null)
 return used.length===d.stack.length&&new Set(used).size===used.length&&
  (d.selected===null||index(d.selected)&&!used.includes(d.selected))&&
  d.stack.every(j=>{
   const i=d.slots[j]
   return index(i)&&signature(orient(levels[0][1][i],d.pieces[i].turn,d.pieces[i].flip))===signature(targets[j])
  })
}
const win=rounds(levels.map(([name],i)=>(i<8?'':i<16?'进阶 · ':'挑战 · ')+name),(i,draft)=>{
 stage=i;guides=i<8
 targets=levels[i][1]
 const all=targets.flat(),w=Math.max(...all.map(p=>p[0])),h=Math.max(...all.map(p=>p[1]))
 scale=Math.min(380/w,205/h)
 polys=targets.map(p=>p.map(([x,y])=>[210+(x-w/2)*scale,119+(y-h/2)*scale]))
 pieces=targets.map((p,j)=>i===0?{turn:0,flip:false}:{turn:(i+j)%4,flip:j===6&&i%2===0})
 selected=help=drag=null;stack=[];slots=Array(7).fill(null)
 if(validDraft(draft)){
  ;({slots,pieces,selected,stack}=draft)
 }
 $('ghost').replaceChildren()
 render()
 status(i<8?'把下方拼板拖进轮廓，也可以先点拼板再点位置。':i<16?'只标出了两块大三角，试着猜猜剩下的分法。':'只看外轮廓拼一拼，卡住时可显示分块。')
},()=>stack.length<7&&(stack.length>0||selected!==null))
function pos(e){return new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse())}
svg.onpointerdown=e=>{
 if(drag||e.button!==0||stack.length===7)return
 const tile=e.target.closest('[data-piece]')
 if(tile){
  const i=+tile.dataset.piece
  if(slots.includes(i))return
  svg.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,start:pos(e)}
  choose(i)
 }else if(e.target.hasAttribute('data-slot'))place(+e.target.dataset.slot)
}
svg.onpointermove=e=>{
 if(e.pointerId!==drag?.id)return
 const {x,y}=pos(e)
 if(Math.hypot(x-drag.start.x,y-drag.start.y)>6)drag.moved=true
 if(drag.moved)$('ghost').innerHTML=`<polygon points="${fit(shape(selected),x,y,scale)}" fill="${colors[selected]}" opacity=".7"/>`
}
function drop(e){
 if(e.pointerId!==drag?.id)return
 const {moved}=drag
 drag=null;$('ghost').replaceChildren()
 if(moved&&e.type==='pointerup'){
  const {x,y}=pos(e)
  const close=polys.map((p,j)=>{
   const [a,b]=center(p)
   return {j,d:Math.hypot(x-a,y-b)}
  }).filter(({j,d})=>slots[j]===null&&d<scale*.72&&signature(shape(selected))===signature(targets[j])).sort((a,b)=>a.d-b.d)[0]
  const slot=document.elementFromPoint(e.clientX,e.clientY)?.dataset.slot
  if(close)place(close.j)
  else if(slot!==undefined)place(+slot)
 }
}
svg.onpointerup=svg.onpointercancel=svg.onlostpointercapture=drop
svg.onkeydown=e=>{
 if(!['Enter',' '].includes(e.key))return
 e.preventDefault()
 const {piece,slot}=e.target.dataset
 if(piece!==undefined)choose(+piece)
 if(slot!==undefined)place(+slot)
}
$('guides').onclick=()=>{
 guides=!guides;help=null;render()
 status(guides?'按分块线拼图，随时可以隐藏。':'分块已隐藏，继续试试。')
}
$('turn').onclick=()=>{
 const p=pieces[selected];p.turn=(p.turn+1)%4;render();status('转好了，再点目标位置。')
}
$('flip').onclick=()=>{pieces[selected].flip=!pieces[selected].flip;render();status('已翻面。')}
$('undo').onclick=()=>{
 const j=stack.pop();selected=slots[j];slots[j]=null;help=null;render();status('已取回'+names[selected]+'。')
}
$('hint').onclick=()=>{
 selected??=pieces.findIndex((_,i)=>!slots.includes(i))
 help=targets.findIndex((p,j)=>slots[j]===null&&alignment(shape(selected),p))
 const {turn,flip}=alignment(shape(selected),targets[help])
 render();status(names[selected]+'放在黄色位置，'+(flip?'先翻面。':turn?'再旋转 '+turn+' 次。':'方向正确，点一下就能拼上。'))
}
