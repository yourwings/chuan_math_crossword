import {$,guard,complete} from './play.mjs'
import {read,save} from './catalog.mjs'
// Persist progress per game. A level change discards the current draft only after confirmation.
export function saveRound(state){
 const id=document.body.dataset.game
 save(id+':draft',state?{level:+$('level').value,state}:null)
}

export function rounds(labels,load,changed){
 const key=document.body.dataset.game
 const select=$('level')
 const done=new Set(read(key+':done',[]))
 let index=read(key+':level',0)
 if(!Number.isInteger(index)||!labels[index])index=0
 const title=i=>(done.has(i)?'✓ ':'')+'第 '+(i+1)+' 关'+(labels[i]===true?'':' · '+labels[i])
 labels.forEach((_,i)=>select.add(new Option(title(i),i)))
 function start(i,draft){
  index=i
  select.value=i
  save(key+':level',i)
  $('next').hidden=true
  load(i,draft)
 }
 function change(i){
  select.value=index
  guard(changed(),()=>start(i))
 }
 select.onchange=()=>change(+select.value)
 $('reset').onclick=()=>change(index)
 if($('random'))$('random').onclick=()=>change((index+1+Math.floor(Math.random()*(labels.length-1)))%labels.length)
 const next=()=>start((index+1)%labels.length)
 $('next').onclick=next
 const draft=read(key+':draft',null)
 start(index,draft?.level===index?draft.state:null)
 return message=>{
  saveRound(null)
  done.add(index)
  select.options[index].text=title(index)
  save(key+':done',[...done])
  $('next').hidden=false
  $('next').textContent=index===labels.length-1?'回到第一关':'下一关'
  complete(message,next,$('next').textContent)
 }
}
