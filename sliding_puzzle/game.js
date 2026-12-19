import {$,guard,onLeave,complete} from '../shared/play.mjs'
import {createPuzzle} from './engine.mjs'

const board=$('puzzle-board'),selector=$('board-size'),hint=$('hint-btn')
const message=$('game-status'),start=$('start-btn'),restart=$('restart-btn')
let size=Number(selector.value),puzzle,moves,started,timer,hints
const playing=()=>!!puzzle&&!puzzle.solved()
onLeave(()=>playing()&&moves>0)

function updateTime(){
 const seconds=started?Math.floor((Date.now()-started)/1000):0
 $('timer').textContent='时间: '+[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
function render(){
 $('moves').textContent=moves
 Array.from(board.children).forEach((cell,i)=>{
  const value=puzzle?.tiles[i]??(i+1)%(size*size)
  cell.className='puzzle-cell'
  cell.classList.toggle('empty',value===0)
  cell.classList.toggle('correct',!!puzzle&&value===i+1)
  cell.textContent=value||''
  cell.disabled=!playing()||!value
 })
}
function prepare(next){
 clearInterval(timer)
 size=next
 selector.value=String(size)
 puzzle=started=null
 moves=0
 start.disabled=false
 restart.disabled=true
 hint.hidden=true
 message.textContent='开始后，移动方块拼出下面的顺序。'
 board.style.gridTemplateColumns='repeat('+size+',1fr)'
 board.replaceChildren(...Array.from({length:size*size},(_,i)=>{
  const cell=document.createElement('button')
  cell.onclick=()=>play(i)
  return cell
 }))
 updateTime()
 render()
}
function begin(){
 clearInterval(timer)
 puzzle=createPuzzle(size)
 moves=0
 hints=3
 start.disabled=true
 restart.disabled=false
 hint.hidden=false
 message.textContent='点空格旁的数字，每局可提示 3 次。'
 started=Date.now()
 updateTime()
 timer=setInterval(updateTime,500)
 render()
}
function play(i){
 if(!playing())return
 if(!puzzle.move(i)){
  message.textContent='只能移动空格上、下、左、右的数字。'
  return
 }
 moves++
 render()
 message.textContent=''
 if(!puzzle.solved())return
 clearInterval(timer)
 updateTime()
 hint.hidden=true
 restart.disabled=true
 start.disabled=false
 message.textContent='恭喜！你完成了拼图！'
 complete(size+' × '+size+' · '+moves+' 步 · '+$('timer').textContent,begin,'再玩一次')
}
hint.onclick=()=>{
 if(!playing()||board.querySelector('.hint'))return
 if(!hints){message.textContent='本局提示已用完。';return}
 const cell=board.children[puzzle.hint()]
 cell.classList.add('hint')
 message.textContent='试试移动 '+cell.textContent+'，剩余提示 '+(--hints)+' 次。'
}
selector.onchange=()=>{
 const next=Number(selector.value)
 selector.value=String(size)
 if([3,4,5].includes(next)&&next!==size)guard(playing(),()=>prepare(next),null,'更改棋盘')
}
start.onclick=restart.onclick=begin
prepare([3,4,5].includes(size)?size:4)
