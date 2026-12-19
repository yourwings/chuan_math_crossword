import {edition as dessertEdition} from '../dessert_master/recipes.mjs'
import {games,categories,icon,read,save,soundButton} from './catalog.mjs'
import {picture} from './pictures.mjs'
const $=id=>document.getElementById(id)
let filter=0
try{filter=Number(sessionStorage.getItem('xc:filter'))||0}catch{}
if(!Number.isInteger(filter)||filter<0||filter>7)filter=0
const search=$('search')
try{search.value=sessionStorage.getItem('xc:search')||''}catch{}
search.oninput=()=>render()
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
tabs.forEach((button,i)=>button.onclick=()=>{filter=i===filter?0:i;search.value='';render()})
soundButton($('sound'))
$('random').innerHTML=icon('dice')+' 随机挑一个'

function render(){
 try{sessionStorage.setItem('xc:filter',String(filter));sessionStorage.setItem('xc:search',search.value)}catch{}
 tabs.forEach((b,i)=>b.setAttribute('aria-pressed',i===filter))
 const favorites=read('favorites',[])
 const base=filter===6?read('recent',[]).map(id=>games.find(g=>g.id===id)).filter(Boolean):
 games.filter(g=>!filter || (filter===7?favorites.includes(g.id):filter===g.category))
 const q=(search.value||'').trim().toLowerCase()
 const list=base.filter(g=>(g.title+g.subtitle+categories[g.category]).toLowerCase().includes(q))
 $('total').textContent=list.length+' 款游戏'
 $('random').disabled=!list.length
 $('random').onclick=()=>{if(list.length)location.href=list[Math.floor(Math.random()*list.length)].href}
 $('games').replaceChildren()
 if(!list.length){
  const text=q?'没有匹配的游戏，试试其他关键词。':filter===6?'还没有玩过游戏，去挑一个吧！':'点游戏右上角的星星，就能收藏到这里。'
  $('games').innerHTML='<p class="empty">'+text+'<button>查看全部游戏</button></p>'
  $('games').querySelector('button').onclick=()=>{filter=0;search.value='';render()}
 }
 for(const g of list){
  const draft=read(g.id+':draft',null)
  const resume=draft&&(
   Number.isInteger(draft.level)&&draft.level>=0&&draft.state&&typeof draft.state==='object'||
   g.id==='dessert_master'&&draft.edition===dessertEdition&&Array.isArray(draft.players)||
   g.id==='arithmetic_grid'&&Array.isArray(draft.puzzle?.blanks)||
   g.id==='chuan_grocery_store'&&!draft.paid&&Array.isArray(draft.cart)&&draft.cart.some(n=>Number.isInteger(n)&&n>0)
  )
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
