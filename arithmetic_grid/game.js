import {$,status,complete,guard} from '../shared/play.mjs'
import {save,read} from '../shared/catalog.mjs'
import {lines,isOp,operators,generate,check,deduction,limits,validDraft} from './engine.mjs'
$('game').innerHTML=`<div class="row stats"><label><input type="checkbox" id="timed"> 限时 5 分钟</label><span id="timer"></span><span id="score"></span></div>
<div id="board"></div><div id="pad"></div>`
let hintCell=null
let d=read('grid:difficulty',0),puzzle,selected,values,history,finished,draft,started,expired
if(!Number.isInteger(d)||!limits[d])d=0
const difficulty=$('difficulty')
difficulty.selectedIndex=d
const timed=$('timed')
const equals=[3,13,23,15,17,19]
const format=(line,v)=>line.map((i,j)=>(j===3?'= ':'')+(v[i]??'□')).join(' ')
const invalid=()=>lines.filter(l=>check(l,values)===false)
const dirty=()=>!finished&&!!(history.length||draft)
function reset(fresh){
 if(fresh){
  let next=generate(d)
  for(let n=0;n<6&&next.answer.join()===puzzle?.answer.join();n++)next=generate(d)
  puzzle=next
 }
 values=puzzle.values.slice()
 history=[];selected=puzzle.blanks[0];draft='';finished=false;started=Date.now();expired=false
 $('next').hidden=true
 status('先找只有一个空格的算式，横竖都要成立。')
 render()
}
function tick(){
 if(finished)return
 const elapsed=Math.floor((Date.now()-started)/1000)
 const seconds=timed.checked?Math.max(0,300-elapsed):elapsed
 $('timer').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
 if(timed.checked&&seconds===0&&!expired){
  expired=true
  status('时间到，继续练习吧！本题不再计时。')
 }
}
function checkpoint(){
 save('arithmetic_grid:draft',dirty()?{
  puzzle,d,selected,values,draft,history:history.slice(-30),timed:!!timed.checked,elapsed:Date.now()-started
 }:null)
}
window.addEventListener('pagehide',checkpoint)
function render(){
 hintCell=null
 checkpoint()
 tick()
 const rows=lines.filter(l=>l.includes(selected))
 const wrong=invalid()
 const count=puzzle.blanks.filter(i=>values[i]!==null).length
 $('progress').textContent=count+' / '+puzzle.blanks.length+' 格'
 $('score').textContent=lines.filter(l=>check(l,values)&&l.some(i=>puzzle.blanks.includes(i))).length*20+' 分'
 $('undo').disabled=finished||!history.length&&!draft
 $('hint').disabled=finished
 $('board').replaceChildren()
 values.forEach((v,i)=>{
  const blank=puzzle.blanks.includes(i)
  const cell=document.createElement(blank?'button':'div')
  cell.textContent=i===selected&&draft?draft:v??(equals.includes(i)?'=':blank?'?':'')
  if(String(cell.textContent).length>=4)cell.classList.add('long')
  if(rows.some(l=>l.includes(i)||equals[lines.indexOf(l)]===i))cell.classList.add('related')
  if(blank){
   cell.disabled=finished
   cell.classList.toggle('wrong',wrong.some(l=>l.includes(i)))
   cell.setAttribute('aria-pressed',selected===i)
   cell.setAttribute('aria-label',`第${Math.floor(i/5)+1}行第${i%5+1}列 ${cell.textContent}`)
   cell.onclick=()=>{
    draft='';selected=i;render()
    status(lines.filter(l=>l.includes(i)).map(l=>format(l,values)).join('　'))
   }
  }
  $('board').append(cell)
 })
 const keys=isOp(selected)?[...operators(d),'清除']:['1','2','3','4','5','6','7','8','9','0','清除','确认']
 $('pad').replaceChildren()
 $('pad').className=isOp(selected)?'symbols':''
 if(!finished)for(const k of keys){
  const b=document.createElement('button')
  b.textContent=k
  if(k==='确认')b.className='primary'
  b.onclick=()=>input(k)
  $('pad').append(b)
 }
}
function input(k){
 if(finished)return
 let value=null
 if(k!=='清除'){
  if(isOp(selected)){
   if(!operators(d).includes(k))return
   value=k
  }else{
   if(/^\d$/.test(k)){
    if(Number(draft+k)>limits[d])return status('请填 0 到 '+limits[d]+' 的整数。',true)
    draft=String(Number(draft+k))
    render();status('输入 '+draft+'，点确认填入。')
    return
   }
   if(k!=='确认')return
   if(!draft)return status('先输入一个数字。',true)
   value=+draft
  }
 }
 if(k==='清除'&&draft){draft='';render();return status('已清除输入。')}
 if(values[selected]===value)return status('这个格子没有变化。')
 history.push({values:values.slice(),selected})
 values[selected]=value;draft=''
 const wrong=invalid()
 if(wrong.length){
  selected=wrong[0].includes(selected)?selected:wrong[0].find(i=>puzzle.blanks.includes(i))
  status(format(wrong[0],values)+' 不成立，再检查一下。',true)
 }else if(lines.every(l=>check(l,values))){
  tick();finished=true;selected=null;$('next').hidden=false
  status('六道算式全对了！')
 }else if(value!==null){
  selected=deduction(values,d)?.i??puzzle.blanks.find(i=>values[i]===null)
  status('已填入，继续检查横竖算式。')
 }else status('已清除，可以重新填写。')
 render()
 if(finished)complete('横竖 6 道算式全部正确！\n'+$('score').textContent+' · '+(expired?'超时练习':'用时 '+Math.floor((Date.now()-started)/1000)+' 秒'),()=>reset(true),'下一题')
}
$('undo').onclick=()=>{
 if(draft)draft=''
 else if(history.length)({selected,values}=history.pop())
 render();status('已撤销。')
}
$('hint').onclick=()=>{
 draft=''
 const wrong=puzzle.blanks.find(i=>values[i]!==null&&values[i]!==puzzle.answer[i])
 if(wrong!==undefined){
  selected=wrong;render();return status('这个格子和其他条件有冲突，先清除它再试。',true)
 }
 const h=deduction(values,d)
 if(!h)return
 const reveal=hintCell===h.i
 selected=h.i;render();hintCell=h.i
 const [a,op,b,c]=h.line.map(i=>values[i])
 const inverse={'+':'−','−':'+','×':'÷','÷':'×'}
 const why=a===null?[c,inverse[op],b]:b===null?(['−','÷'].includes(op)?[a,op,c]:[c,inverse[op],a]):[a,op??h.v,b]
 const clue=op===null?'试算每个符号，哪个结果是 '+c+'？':'先算 '+why.join(' ')
 status(format(h.line,values)+'　'+(reveal?'这里填 '+h.v:clue+' · 再点提示看答案'))
}
$('reset').onclick=()=>guard(dirty(),()=>reset(false))
$('next').textContent='下一题'
$('next').onclick=$('random').onclick=()=>guard(dirty(),()=>reset(true),null,'换一题')
difficulty.onchange=()=>{
 const newD=difficulty.selectedIndex
 difficulty.selectedIndex=d
 if(!limits[newD]||newD===d)return
 guard(dirty(),()=>{d=newD;difficulty.selectedIndex=d;save('grid:difficulty',d);reset(true)},null,'切换难度')
}
timed.onchange=()=>{
 timed.checked=!timed.checked
 guard(dirty(),()=>{timed.checked=!timed.checked;reset(false)})
}
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||e.target.matches('select,input')||e.metaKey||e.ctrlKey||e.altKey)return
 if(e.key==='Enter'&&e.target.matches('button')&&!draft)return
 const k=({Enter:'确认',Backspace:'清除',Delete:'清除','-':'−','*':'×','/':'÷'})[e.key]??e.key
 if(/^([0-9+−×÷]|确认|清除)$/.test(k)){e.preventDefault();input(k)}
})
const resume=read('arithmetic_grid:draft',null)
if(validDraft(resume,d)){
 ;({puzzle,selected,values,draft,history}=resume)
 timed.checked=resume.timed
 started=Date.now()-resume.elapsed
 finished=false;expired=false
 status('已恢复上次的算术格。')
 render()
}else reset(true)
setInterval(tick,1000)
