import {$,status} from '../shared/play.mjs'
import {rounds,saveRound} from '../shared/round.mjs'
import {levels,sticks,slots,decode,valid,solutions,format} from './engine.mjs'

$('game').innerHTML='<h2>只移动一根火柴，让等式成立</h2><div class="stage" id="board"></div>'
const coords={a:[1,0],b:[2,1],c:[2,3],d:[1,4],e:[0,3],f:[0,1],g:[1,2],h:[1,2],i:[1,2]}
const labels=['左边第一个数','运算符','左边第二个数','右边的数']
const parts={a:'上方',b:'右上',c:'右下',d:'下方',e:'左下',f:'左上',g:'中间',h:'横向',i:'竖向'}
let initial,placed,selected,solved,suggestion
function render(){
 saveRound(!solved&&(selected||initial!==placed)?{selected,sticks:initial===placed?null:[...placed]}:null)
 $('board').innerHTML='<b aria-label="等号">=</b>'
 for(const slot of slots){
  const [n,s]=slot
  const [x,y]=coords[s],b=document.createElement('button')
  const filled=placed.has(slot)
  const vertical='bcefi'.includes(s)
  b.style.left=([4,24,44,81][n]+x*7.5)+'%'
  b.style.top=(14+y*18)+'%'
  b.className=[vertical?'vertical':'',filled?'stick':'space',slot===selected?'picked':'',slot===suggestion?'suggest':''].join(' ')
  b.disabled=solved||placed!==initial
  b.setAttribute('aria-label',labels[n]+parts[s]+(filled?'火柴':'空位'))
  b.onclick=()=>move(slot)
  $('board').append(b)
 }
 $('progress').textContent=placed===initial?'0 / 1 根':'1 / 1 根'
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
  placed=new Set(initial)
  placed.delete(selected);placed.add(slot);selected=null
  const q=decode(placed)
  solved=valid(q)
  if(solved){status(format(q)+'，等式成立！');win(format(q)+'，只移动了一根火柴！')}
  else status((q?format(q)+' 不成立。':'有数字或符号拼错了。')+'点撤销再试试。',true)
 }
 render()
}
function reset(){
 placed=initial;selected=null;suggestion=null;solved=false
 render();status('点一根火柴，再点一个虚线空位。')
}
const win=rounds(levels.map(()=>true),(i,draft)=>{
 initial=sticks(levels[i]);reset()
 if(draft){
  if(draft.sticks===null&&initial.has(draft.selected))selected=draft.selected
  else if(draft.selected===null&&Array.isArray(draft.sticks)&&draft.sticks.length===initial.size&&
    new Set(draft.sticks).size===initial.size&&draft.sticks.every(s=>slots.includes(s))&&
    draft.sticks.filter(s=>!initial.has(s)).length===1&&!valid(decode(new Set(draft.sticks))))placed=new Set(draft.sticks)
  else return
  render()
  status(selected?'接着选一个虚线空位。':'点撤销，再移动一次。')
 }
},()=>!solved&&(!!selected||placed!==initial))
$('undo').onclick=reset
$('hint').onclick=()=>{
 const [from,to]=solutions(initial)[0]
 if(placed!==initial)reset()
 suggestion=selected===from?to:from
 status(selected===from?'放到亮起的空位试试。':'先选亮起的火柴。')
 render()
}
