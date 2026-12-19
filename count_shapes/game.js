import {$,status} from '../shared/play.mjs'
import {rounds,saveRound} from '../shared/round.mjs'
import {levels} from './engine.mjs'
$('game').innerHTML=`<h2 id="question"></h2>
<svg id="diagram" class="stage" viewBox="0 0 360 300"><g id="lines"></g><g id="mark"></g></svg>
<div id="answers" class="row"></div><div id="review" class="row" hidden><button id="prev">上一个</button><b id="index"></b><button id="more">下一个</button></div>`
let level,index,solved,attempts
function polygon({p},active=false){
 const [w,h]=level.frame
 const scale=Math.min(310/w,250/h)
 const points=p.map(([x,y])=>[180+(x-w/2)*scale,150+(y-h/2)*scale].join(',')).join(' ')
 return `<polygon points="${points}" fill="${active?'#ffba4d99':'none'}" stroke="${active?'#df5b28':'#305670'}" stroke-width="${active?6:4}" stroke-linejoin="round"/>`
}
function review(delta){
 const total=level.shapes.length
 index=(index+delta+total)%total
 $('mark').innerHTML=polygon(level.shapes[index],true)
 $('index').textContent=(index+1)+' / '+total
 status('第 '+(index+1)+' 个'+level.name+'，从小到大数一数。')
}
const win=rounds(levels.map(l=>l.name),(i,draft)=>{
 level=levels[i];index=0;solved=false;attempts=0
 const n=level.shapes.length
 if(draft&&(!Array.isArray(draft.choices)||draft.choices.length!==4||
    new Set(draft.choices).size!==4||!draft.choices.includes(n)||
    !draft.choices.every(v=>Number.isInteger(v)&&v>0&&Math.abs(v-n)<=3)||
    !Array.isArray(draft.misses)||draft.misses.length>3||
    !draft.misses.every(v=>v!==n&&draft.choices.includes(v))))draft=null
 saveRound(draft)
 $('question').textContent='一共有多少个'+level.name+'？'
 $('progress').textContent='观察挑战'
 $('lines').innerHTML=level.shapes.filter(s=>s.size===1).map(s=>polygon(s)).join('')
 $('mark').replaceChildren()
 $('answers').replaceChildren()
 $('answers').hidden=false
 $('review').hidden=true
 $('hint').disabled=false
 status('大大小小的都要算哦。')
 const misses=new Set(draft?.misses??[])
 attempts=misses.size
 const choices=new Set(draft?.choices??[n])
 if(!draft)for(const step of [1,2,3])choices.add(n+(Math.random()<.5&&n>step?-step:step))
 for(const value of [...choices].sort((a,b)=>a-b)){
  const button=document.createElement('button')
  button.textContent=value
  button.disabled=misses.has(value)
  button.onclick=()=>{
   attempts++
   if(value!==n){
    button.disabled=true;misses.add(value)
    saveRound({misses:[...misses],choices:[...choices]})
    return status(value<n?'还有遗漏，看看能拼成更大的吗？':'数多了，检查有没有重复。',true)
   }
   solved=true
   $('hint').disabled=true
   $('answers').hidden=true
   $('review').hidden=false
   review(0)
   win('一共 '+n+' 个'+level.name+'！点「看看答案」逐个查看。')
  }
  $('answers').append(button)
 }
},()=>!solved&&attempts>0)
$('prev').onclick=()=>review(-1)
$('more').onclick=()=>review(1)
$('hint').onclick=()=>{
 const small=level.shapes.filter(s=>s.size===1)
 $('mark').innerHTML=polygon(small[0],true)
 status('像这样最小的有 '+small.length+' 个，再找找更大的。')
}
