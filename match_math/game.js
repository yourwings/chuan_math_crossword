import {$,status} from '../shared/play.mjs'
import {rounds,saveRound} from '../shared/round.mjs'
import {levels,sticks,slots,decode,valid,solutions,format,moveLimit} from './engine.mjs'

$('game').innerHTML='<h2 id="rule"></h2><div class="stage" id="board"></div>'
const coords={a:[1,0],b:[2,1],c:[2,3],d:[1,4],e:[0,3],f:[0,1],g:[1,2],h:[1,2],i:[1,2]}
const labels=['左边第一个数','运算符','左边第二个数','右边的数']
const parts={a:'上方',b:'右上',c:'右下',d:'下方',e:'左下',f:'左上',g:'中间',h:'横向',i:'竖向'}
let limit,history,initial,placed,selected,solved,suggestion
function render(){
 saveRound(!solved&&(selected||history.length)?{selected,history}:null)
 $('board').innerHTML='<b aria-label="等号">=</b>'
 for(const slot of slots){
  const [n,s]=slot
  const [x,y]=coords[s],b=document.createElement('button')
  const filled=placed.has(slot)
  const vertical='bcefi'.includes(s)
  b.style.left=([4,24,44,81][n]+x*7.5)+'%'
  b.style.top=(14+y*18)+'%'
  b.className=[vertical?'vertical':'',filled?'stick':'space',slot===selected?'picked':'',slot===suggestion?'suggest':''].join(' ')
  b.disabled=solved||history.length===limit||filled!==initial.has(slot)
  b.setAttribute('aria-label',labels[n]+parts[s]+(filled?'火柴':'空位'))
  b.onclick=()=>move(slot)
  $('board').append(b)
 }
 $('progress').textContent=history.length+' / '+limit+' 根'
 $('undo').disabled=solved||(!selected&&placed===initial)
 $('hint').disabled=solved
}
function move(slot){
 suggestion=null
 if(placed.has(slot)){
  selected=selected===slot?null:slot
  status(selected?'再点一个虚线空位，放下火柴。':'点一根火柴。')
 }else if(!selected)return status('先点一根火柴，再选空位。',true)
 else{
  apply(selected,slot)
  const q=decode(placed)
  solved=history.length===limit&&valid(q)
  if(solved){status(format(q)+'，等式成立！');win(format(q)+'，移动了 '+limit+' 根火柴！')}
  else if(history.length<limit)status('再移动一根不同的火柴，中途数字可以不完整。')
  else status((q?format(q)+' 不成立。':'有数字或符号拼错了。')+'点撤销再试试。',true)
 }
 render()
}
function apply(from,to){
 history.push([from,to])
 placed=new Set(placed)
 placed.delete(from);placed.add(to);selected=null
}
function reset(){
 placed=initial;selected=null;suggestion=null;solved=false;history=[]
}
function restore(draft){
 if(!draft)return
 let moves=draft.history
 // Accept old one-stick saves as well.
 if(!moves&&draft.sticks===null)moves=[]
 if(!moves&&Array.isArray(draft.sticks)&&draft.sticks.length===initial.size&&new Set(draft.sticks).size===initial.size){
  moves=[[[...initial].find(s=>!draft.sticks.includes(s)),draft.sticks.find(s=>!initial.has(s))]]
 }
 if(!Array.isArray(moves)||moves.length>limit)return
 for(const pair of moves){
  if(!Array.isArray(pair)||pair.length!==2)return reset()
  const [from,to]=pair
  if(!initial.has(from)||!placed.has(from)||!slots.includes(to)||initial.has(to)||placed.has(to))return reset()
  apply(from,to)
 }
 if(valid(decode(placed)))return reset()
 if(moves.length<limit&&initial.has(draft.selected)&&placed.has(draft.selected))selected=draft.selected
}
const win=rounds(levels.map((_,i)=>i<20?'入门 · 一根':i<36?'进阶 · 一根':'挑战 · 两根'),(i,draft)=>{
 limit=moveLimit(i);initial=sticks(levels[i]);reset();restore(draft)
 $('rule').textContent='移动'+(limit===1?'一':'两')+'根火柴，让等式成立'
 render()
 status(selected?'接着选一个虚线空位。':history.length===limit?'点撤销，再移动一次。':limit===2?'每根只移动一次，第二步完成后判题。':'点一根火柴，再点一个虚线空位。')
},()=>!solved&&(!!selected||history.length>0))
$('undo').onclick=()=>{
 suggestion=null
 if(selected)selected=null
 else if(history.length){
  const [from,to]=history.pop()
  placed.delete(to);placed.add(from)
  if(!history.length)placed=initial
 }
 render();status('已撤销。')
}
$('hint').onclick=()=>{
 if(history.length===limit)return status('请先撤销上一步。',true)
 const path=solutions(initial,limit).find(steps=>history.every(([from,to])=>steps.includes(from)&&steps.includes(to)))
 if(!path)return status('这一步无法继续，先撤销再试试。',true)
 const from=path.find(s=>initial.has(s)&&placed.has(s))
 const to=path.find(s=>!initial.has(s)&&!placed.has(s))
 suggestion=selected===from?to:from
 status(selected===from?'放到亮起的空位试试。':'先选亮起的火柴。')
 render()
}
