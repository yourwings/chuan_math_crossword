// Preserve the game's card order and node identities, including during room
// updates. Filtering only affects presentation, never the legal move list.
const hand=document.getElementById('player-hand')
const panel=document.querySelector('.connection-panel')
if(panel){
 const layout=hand.closest('.battle-layout')
 new ResizeObserver(()=>{
  const height=panel.offsetHeight+parseFloat(getComputedStyle(panel).marginBottom)
  layout.style.setProperty('--panel-height',height+'px')
 }).observe(panel)
}
const filter=document.createElement('button')
filter.className='hand-filter'
filter.type='button'
filter.setAttribute('aria-controls','player-hand')
hand.previousElementSibling.append(filter)
hand.tabIndex=0
hand.setAttribute('aria-label','手牌列表，可上下滑动')
let onlyPlayable=false
function sync(){
 const count=hand.querySelectorAll('.playable').length
 const total=hand.children.length
 filter.hidden=!count||count===total
 if(filter.hidden)onlyPlayable=false
 filter.textContent=onlyPlayable?'全部 '+total+' 张':'只看可用 '+count
 filter.setAttribute('aria-pressed',String(onlyPlayable))
 hand.classList.toggle('filtered',onlyPlayable)
 const chosen=hand.querySelector('.selected')
 if(chosen&&chosen.getBoundingClientRect().height){
  const box=hand.getBoundingClientRect(),card=chosen.getBoundingClientRect()
  if(card.top<box.top||card.bottom>box.bottom)hand.scrollTop+=card.top-box.top-5
 }
}
filter.onclick=()=>{
 onlyPlayable=!onlyPlayable
 hand.scrollTop=0
 sync()
}
new MutationObserver(sync).observe(hand,{childList:true})
sync()
