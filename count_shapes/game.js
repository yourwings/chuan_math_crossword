import {$,status} from '../shared/play.mjs'
import {rounds,saveRound} from '../shared/round.mjs'
import {levels} from './engine.mjs'
$('game').innerHTML=`<h2 id="question"></h2>
<svg id="diagram" class="stage" viewBox="0 0 360 300"><g id="lines"></g><g id="mark"></g></svg>
<div id="answers" class="row"></div><div id="review" class="row" hidden><button id="prev">上一个</button><b id="index"></b><button id="more">下一个</button><button id="group">下一种大小</button></div>`
let level,index,solved,attempts,entry
function points(p){
 const [w,h]=level.frame
 const scale=Math.min(310/w,250/h)
 return p.map(([x,y])=>[180+(x-w/2)*scale,150+(y-h/2)*scale].join(',')).join(' ')
}
function polygon({p},active=false){
 return '<polygon points="'+points(p)+'" fill="'+(active?'#ffba4d99':'none')+'" stroke="'+(active?'#df5b28':'#305670')+'" stroke-width="'+(active?5:3)+'" stroke-linejoin="round"/>'
}
function review(delta){
 const total=level.shapes.length
 index=(index+delta+total)%total
 $('mark').innerHTML=polygon(level.shapes[index],true)
 $('index').textContent=(index+1)+' / '+total
 const same=level.shapes.filter(s=>Math.abs(s.size-level.shapes[index].size)<1e-6)
 status('第 '+(index+1)+' 个'+level.name+'，同样大小的有 '+same.length+' 个。')
}
function submit(value){
 if(solved)return
 const n=level.shapes.length
 attempts++
 if(value!==n)return status(value<n?'还有遗漏，看看能拼成更大的吗？':'数多了，检查有没有重复。',true)
 solved=true
 $('hint').disabled=true
 $('answers').hidden=true
 $('review').hidden=false
 review(0)
 win('一共 '+n+' 个'+level.name+'！点「看看答案」逐个查看。')
}
const win=rounds(levels.map((l,i)=>(i<12?'':i<24?'进阶 · ':'挑战 · ')+(l.title??l.name)),(i,draft)=>{
 level=levels[i];index=0;solved=false;attempts=0;entry=null
 const n=level.shapes.length
 $('question').textContent='一共有多少个'+level.name+'？'
 $('progress').textContent=i<12?'入门':i<24?'进阶':'挑战'
 $('lines').innerHTML=level.segments?level.segments.map(p=>'<polyline points="'+points(p)+'" fill="none" stroke="#305670" stroke-width="3" stroke-linecap="round"/>').join(''):level.shapes.filter(s=>s.size===1).map(s=>polygon(s)).join('')
 $('mark').replaceChildren()
 $('answers').replaceChildren()
 $('answers').hidden=false
 $('review').hidden=true
 $('hint').disabled=false
 status(level.name==='正方形'?'大小都要数，别漏掉斜放的正方形。':'正着、倒着、斜着的都要算。')
 if(i>=24){
  entry=document.createElement('input')
  entry.inputMode='numeric';entry.maxLength=3;entry.placeholder='输入个数'
  entry.setAttribute('aria-label','图形个数')
  entry.value=/^\d{1,3}$/.test(draft?.value)?String(draft.value):''
  entry.oninput=()=>saveRound(/^\d{1,3}$/.test(entry.value)?{value:entry.value}:null)
  entry.oninput()
  const button=document.createElement('button')
  button.textContent='提交';button.className='primary'
  button.onclick=()=>{
   if(!/^\d{1,3}$/.test(entry.value)||Number(entry.value)<1)return status('请输入 1 到 999 之间的整数。',true)
   submit(Number(entry.value))
   if(!solved)entry.select()
  }
  entry.onkeydown=e=>{if(e.key==='Enter'&&!e.repeat)button.click()}
  $('answers').append(entry,button)
  return
 }
 if(draft&&(!Array.isArray(draft.choices)||draft.choices.length!==4||
    new Set(draft.choices).size!==4||!draft.choices.includes(n)||
    !draft.choices.every(v=>Number.isInteger(v)&&v>0&&Math.abs(v-n)<=3)||
    !Array.isArray(draft.misses)||draft.misses.length>3||
    !draft.misses.every(v=>v!==n&&draft.choices.includes(v))))draft=null
 saveRound(draft)
 const misses=new Set(draft?.misses??[])
 attempts=misses.size
 const choices=new Set(draft?.choices??[n])
 if(!draft)for(const step of [1,2,3])choices.add(n+(Math.random()<.5&&n>step?-step:step))
 for(const value of [...choices].sort((a,b)=>a-b)){
  const button=document.createElement('button')
  button.textContent=value
  button.disabled=misses.has(value)
  button.onclick=()=>{
   if(value!==n){
    button.disabled=true;misses.add(value)
    saveRound({misses:[...misses],choices:[...choices]})
   }
   submit(value)
  }
  $('answers').append(button)
 }
},()=>!solved&&(attempts>0||!!entry?.value))
$('prev').onclick=()=>review(-1)
$('more').onclick=()=>review(1)
$('group').onclick=()=>{
 const next=level.shapes.findIndex(s=>s.size>level.shapes[index].size+1e-6)
 review(Math.max(0,next)-index)
}
$('hint').onclick=()=>{
 const small=level.shapes.filter(s=>Math.abs(s.size-level.shapes[0].size)<1e-6)
 $('mark').innerHTML=polygon(small[0],true)
 status('像这样最小的有 '+small.length+' 个，再找找更大的。')
}
