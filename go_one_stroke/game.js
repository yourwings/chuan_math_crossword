import {$,status} from '../shared/play.mjs'
import {rounds,saveRound} from '../shared/round.mjs'
import {levels} from './levels.mjs'
import {remaining,moves,starts,hint} from './engine.mjs'

$('game').innerHTML=`<svg class="stage" id="board" viewBox="0 0 520 520" aria-label="连线棋盘">
 <defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse" x="20" y="20"><path d="M40 0H0V40" fill="none" stroke="#975d27" opacity=".25" stroke-width="2"/></pattern></defs>
 <rect x="20" y="20" width="480" height="480" fill="url(#grid)" stroke="#b38147"/>
 <g id="drawing"></g></svg>`
const board=$('board')
let level,path,finished,drag
function draw(suggestion){
 saveRound(path.length&&!finished?path:null)
 const rest=remaining(level,path),current=path.at(-1)
 const targets=moves(level,path)
 const pt=i=>level.nodes[i].x+','+level.nodes[i].y
 const line=(a,b,c)=>`<path d="M${pt(a)} L${pt(b)}" stroke="${c}" stroke-width="6"/>`
 $('drawing').innerHTML=path.slice(1).map((b,i)=>line(path[i],b,'#1aa88d')).join('')+
 rest.map(([a,b])=>line(a,b,'#654a35')).join('')+
 level.nodes.map(({x,y},i)=>`<g transform="translate(${x} ${y})" data-id="${i}" role="button" tabindex="0" aria-label="棋子 ${i+1}">
 ${targets.includes(i)?'<circle r="23" fill="#fff6cd" stroke="#e98e16" stroke-width="4"/>':''}
 ${i===suggestion?'<circle r="32" fill="none" stroke="#ee4b27" stroke-width="7"/>':''}
 <circle r="17" fill="${i===current?'#ef5935':path.includes(i)?'#097f70':'#273d46'}"/>
 <text y="6" font-size="17" text-anchor="middle" fill="white">${i+1}</text></g>`).join('')
 $('progress').textContent=level.edges.length-rest.length+' / '+level.edges.length+' 条'
 $('undo').disabled=!path.length||finished
 $('hint').disabled=finished
 if(finished)status('全部连完了！')
 else if(!path.length)status('点亮圈里的棋子开始，可拖动或逐个点。')
 else if(!starts(rest).includes(current))status('剩下的线已经无法一笔走完，撤销试试。',true)
 else status('从 '+(current+1)+' 号继续，亮圈是可以走的棋子。')
}
const win=rounds(levels.map(()=>true),(i,draft)=>{
 level=levels[i];path=[];finished=false;drag=null
 if(Array.isArray(draft)&&draft.length<=level.edges.length){
  for(const v of draft){
   if(!moves(level,path).includes(v))break
   path.push(v)
  }
 }
 draw()
},()=>path.length>0&&!finished)
function step(v,tap){
 if(finished||v===path.at(-1))return
 if(!moves(level,path).includes(v)){
  if(v===path.at(-2)){path.pop();draw()}
  else if(tap)status(path.length?'这条路不能走，试试亮圈里的棋子。':'从亮圈里的棋子出发才能一笔走完。',true)
  return
 }
 path.push(v)
 finished=path.length===level.edges.length+1
 draw()
 if(finished){drag=null;win('一笔走完了 '+level.edges.length+' 条线！')}
}
function hit(e){
 const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse())
 let nearest=-1,distance=32
 level.nodes.forEach((n,i)=>{
  const d=Math.hypot(n.x-p.x,n.y-p.y)
  if(d<distance){nearest=i;distance=d}
 })
 return nearest
}
board.onpointerdown=e=>{
 if(drag!=null||finished||e.button!==0)return
 const i=hit(e)
 if(i<0)return
 board.setPointerCapture(e.pointerId)
 drag=e.pointerId
 step(i,true)
}
board.onpointermove=e=>{
 if(drag!==e.pointerId)return
 const i=hit(e)
 if(i>=0)step(i,false)
}
board.onlostpointercapture=board.onpointercancel=board.onpointerup=e=>{if(e.pointerId===drag)drag=null}
board.onkeydown=e=>{
 if(['Enter',' '].includes(e.key)){
  e.preventDefault()
  const id=e.target.dataset.id
  step(+id,true)
  if(!finished)board.querySelector('[data-id="'+id+'"]')?.focus()
 }
}
$('undo').onclick=()=>{path.pop();draw()}
$('hint').onclick=()=>{
 const v=hint(level,path)
 if(v===undefined)return status('先撤销一步，直到剩余路线能一笔走完。',true)
 draw(v);status('试试 '+(v+1)+' 号棋子，后面的线还可以全部走完。')
}
