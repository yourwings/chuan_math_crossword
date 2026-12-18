import {games,categories,icon,read,save,soundButton} from './catalog.mjs'
import {picture} from './pictures.mjs'
const $=id=>document.getElementById(id)
let filter=0
try{filter=Number(sessionStorage.getItem('xc:filter'))||0}catch{}
if(!Number.isInteger(filter)||filter<0||filter>7)filter=0
const tabs=categories.map((name,i)=>{
 const button=document.createElement('button')
 button.innerHTML=icon(['all','math','logic','eye','dice','book'][i])+name
 $('categories').append(button)
 return button
})
for(const [id,label] of [['recent','最近玩过'],['favorites','我的收藏']]){
 $(id).innerHTML=icon(id==='recent'?'clock':'star')+'<span>'+label+'</span>'
 $(id).setAttribute('aria-label',label)
 tabs.push($(id))
}
tabs.forEach((button,i)=>button.onclick=()=>{filter=i===filter?0:i;render()})
soundButton($('sound'))
$('random').innerHTML=icon('dice')+' 随机挑一个'

function render(){
 try{sessionStorage.setItem('xc:filter',String(filter))}catch{}
 tabs.forEach((b,i)=>b.setAttribute('aria-pressed',i===filter))
 const favorites=read('favorites',[])
 const list=filter===6?read('recent',[]).map(id=>games.find(g=>g.id===id)).filter(Boolean):
 games.filter(g=>!filter || (filter===7?favorites.includes(g.id):filter===g.category))
 const pool=list.length?list:games
 $('random').onclick=()=>{location.href=pool[Math.floor(Math.random()*pool.length)].href}
 $('games').replaceChildren()
 if(!list.length){
  const text=filter===6?'还没有玩过游戏，去挑一个吧！':'点游戏右上角的星星，就能收藏到这里。'
  $('games').innerHTML='<p class="empty">'+text+'<button>查看全部游戏</button></p>'
  $('games').querySelector('button').onclick=()=>tabs[0].click()
 }
 for(const g of list){
  const resume=read(g.id+':draft',null)
  const card=document.createElement('article')
  card.innerHTML=`<a href="${g.href}"><div class="art">${picture(g.id)}${resume?'<b class="resume">继续玩</b>':g.fresh?'<b>新游戏</b>':''}</div>
  <div class="caption"><h2>${g.title}</h2><small>${g.subtitle}</small>${icon('right')}</div></a>
  <button class="star" aria-pressed="${favorites.includes(g.id)}" aria-label="收藏${g.title}">${icon('star')}</button>`
  const star=card.querySelector('button')
  star.onclick=()=>{
   const set=new Set(read('favorites',[]))
   set.has(g.id)?set.delete(g.id):set.add(g.id)
   save('favorites',[...set])
   if(filter===7)render()
   else star.setAttribute('aria-pressed',set.has(g.id))
  }
  $('games').append(card)
 }
}
render()
window.addEventListener('pageshow',e=>{if(e.persisted)render()})
if('serviceWorker' in navigator && !['127.0.0.1','localhost','[::1]'].includes(location.hostname)){
 navigator.serviceWorker.register('./sw.js').catch(console.warn)
}
