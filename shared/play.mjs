import {games,read,save,icon,soundButton,tone} from './catalog.mjs'
export const $=id=>document.getElementById(id)
const id=document.body.dataset.game
const game=games.find(g=>g.id===id)
save('recent',[id,...read('recent',[]).filter(x=>x!==id)].slice(0,10))
const bar=document.createElement('nav')
bar.className='xc-bar'
bar.innerHTML=`<a href="../index.html" aria-label="返回大厅">${icon('back')}<span>游戏大厅</span></a>
<h1>${game.title}</h1><div><button id="xc-help" aria-label="游戏规则">${icon('help')}<span>规则</span></button><button id="xc-audio"></button></div>`
document.body.prepend(bar)
soundButton($('xc-audio'))
const dialog=document.createElement('dialog')
dialog.className='xc-dialog'
dialog.setAttribute('aria-labelledby','xc-title')
document.body.append(dialog)
export function show(title,message,actions,details){
 dialog.oncancel=null
 dialog.replaceChildren()
 const h=document.createElement('h2'),p=document.createElement('p')
 h.id='xc-title';h.textContent=title;p.textContent=message
 dialog.append(h,p)
 if(details)dialog.append(details)
 actions.forEach(([label,callback],i)=>{
  const b=document.createElement('button')
  b.textContent=label
  if(i===0)b.className='primary'
  b.onclick=()=>{dialog.close();callback?.()}
  dialog.append(b)
 })
 dialog.showModal()
}
$('xc-help').onclick=()=>{
 const rules=$('rules-content')??document.querySelector('.game-instructions > ul')
 const details=rules?.cloneNode(true)
 if(details){
  details.removeAttribute('id')
  details.style.display='block'
  details.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'))
 }
 show(game.title+' · 玩法',details?'':game.rule,[['知道了']],details)
}
export function status(message,bad=false){
 $('message').textContent=message
 $('message').dataset.bad=bad
}
export function complete(message,next,label='下一关'){
 tone(true)
 show('挑战成功！',message,[[label,next],['看看答案'],['回大厅',()=>location.href='../index.html']])
}
export function guard(changed,action,cancel,label='重新开始',message='本局的操作将会清空。'){
 if(!changed)return action()
 show('要'+label+'吗？',message,[['继续玩',cancel],[label,action]])
 dialog.oncancel=()=>{cancel?.();dialog.oncancel=null}
}
// Only warn on exit when progress would actually be lost.
let pending=()=>false
export function onLeave(check){pending=check}
if(id!=='metro_wander'){
 const back=bar.querySelector?.('a')
 if(back)back.onclick=e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||!pending())return
  e.preventDefault()
  guard(true,()=>location.assign(back.href),null,'回大厅','离开后本局进度将丢失。')
 }
 // Keep the same start row above the board on legacy games.
 const root=document.querySelector('.game-container')
 const start=$('start-btn'),restart=$('restart-btn')
 if(root&&start&&restart){
  const controls=start.closest('.controls')
  if(controls){
   controls.classList.add('xc-controls')
   root.prepend(controls)
   const sync=()=>{
    start.hidden=start.disabled&&!restart.disabled
    restart.hidden=restart.disabled
   }
   new MutationObserver(sync).observe(controls,{subtree:true,attributes:true,attributeFilter:['disabled']})
   sync()
  }
  onLeave(()=>start.disabled&&!restart.disabled)
 }
 if(!document.querySelector('.xc-play')){
  for(const button of document.querySelectorAll('#restart-btn,#resetButton')){
   button.addEventListener('click',e=>{
    if(!e.isTrusted)return
    e.stopImmediatePropagation()
    guard(true,()=>button.click())
   },true)
  }
 }
 // Legacy keyboard shortcuts must not play through a modal.
 document.addEventListener('keydown',e=>{
  if(dialog.open)e.stopImmediatePropagation()
 },true)
}
