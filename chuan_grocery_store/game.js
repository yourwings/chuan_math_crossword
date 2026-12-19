import {$,guard,show,status} from '../shared/play.mjs'
import {read,save,tone} from '../shared/catalog.mjs'
import {create,valid,change,pay,totals,levels} from './engine.mjs'

const key='chuan_grocery_store:draft'
const draft=read(key,null),difficulty=$('difficulty-select')
let shop
const money=n=>n+' 元'
function start(level,saved){
 shop=saved??create(level)
 difficulty.value=level
 $('products-container').replaceChildren(...shop.products.map(({emoji,name,price},i)=>{
  const tile=document.createElement('button')
  tile.className='product'
  tile.innerHTML='<span>'+emoji+'</span>'+name+'<strong>'+money(price)+'</strong><b hidden></b>'
  tile.onclick=()=>adjust(i,1)
  return tile
 }))
 update(saved?'已恢复购物车。':'点商品加一件，同款可以多次购买。')
}
function adjust(i,delta){
 if(shop.paid)return
 const p=shop.products[i]
 if(!change(shop,i,delta)){
  status('还差 '+money(p.price-totals(shop).left)+'，先减掉一些商品吧。',true)
  return
 }
 update(p.name+' × '+shop.cart[i]+'，小计 '+money(shop.cart[i]*p.price))
}
function update(message){
 const {total,left,items,kinds}=totals(shop)
 save(key,!shop.paid&&items?shop:null)
 $('player-money').textContent=money(shop.budget)
 $('cart-total').textContent=money(total)
 $('balance-amount').textContent=money(left)
 $('cart-title').textContent=(shop.paid?'购物小票':'购物车')+' · '+items+' 件'
 $('clear-cart-btn').hidden=shop.paid
 $('clear-cart-btn').disabled=shop.paid||!items
 $('view-cart').textContent=shop.paid?'查看小票':'购物车 ('+items+')'
 $('checkout-btn').disabled=!items
 $('checkout-btn').textContent=shop.paid?'再玩一次':'去结算 · '+money(total)
 const cart=$('cart-items')
 const focused=document.activeElement?.getAttribute('aria-label')
 cart.replaceChildren()
 shop.products.forEach(({name,price},i)=>{
  const count=shop.cart[i],tile=$('products-container').children[i]
  tile.disabled=shop.paid
  tile.classList.toggle('picked',!!count)
  tile.classList.toggle('low',price>left)
  tile.setAttribute('aria-label',name+'，'+money(price)+'，已选 '+count+' 件，点按加一件')
  const badge=tile.querySelector('b')
  badge.hidden=!count;badge.textContent='×'+count
  if(!count)return
  const line=document.createElement('div')
  line.className='cart-line'
  const info=document.createElement('div')
  info.innerHTML='<strong>'+name+'</strong><small>'+price+' × '+count+' = '+money(price*count)+'</small>'
  line.append(info)
  if(!shop.paid){
   for(const [label,delta] of [['−',-1],[String(count),0],['+',1],['移除',-count]]){
    const b=document.createElement(delta?'button':'b')
    b.textContent=label
    if(delta){
     b.setAttribute('aria-label',name+({'−':'减一件','+':'加一件','移除':'全部移除'})[label])
     b.onclick=()=>adjust(i,delta)
     b.disabled=delta>0&&price>left
    }
    line.append(b)
   }
  }
  cart.append(line)
 })
 if(!kinds)cart.textContent='还没有挑选商品'
 if(focused)Array.from(cart.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')===focused)?.focus({preventScroll:true})
 status(message)
}
function checkout(){
 if(shop.paid)return start(shop.level)
 const {total,left,items,kinds}=totals(shop)
 if(!items||left<0)return
 const list=document.createElement('ul')
 shop.cart.forEach((n,i)=>{
  if(!n)return
  const li=document.createElement('li'),p=shop.products[i]
  li.textContent=p.name+'　'+p.price+' × '+n+' = '+money(p.price*n)
  list.append(li)
 })
 show('核对购物清单',kinds+' 种，共 '+items+' 件。合计 '+money(total)+'，还剩 '+money(left)+'。',[['确认结算',()=>{
  if(!pay(shop))return
  const text=money(shop.budget)+' − '+money(total)+' = '+money(left)
  update('已结算，'+text)
  tone(true)
  show('购物成功！','买了 '+items+' 件商品，剩余零钱\n'+text,[['再玩一次',()=>start(shop.level)],['查看小票',()=>$('view-cart').click()],['回大厅',()=>location.href='../index.html']])
 }],['继续挑选']],list)
}
const dirty=()=>!shop.paid&&totals(shop).items>0
$('view-cart').onclick=()=>$('cart').scrollIntoView({block:'start'})
$('checkout-btn').onclick=checkout
$('clear-cart-btn').onclick=()=>guard(dirty(),()=>{
 if(shop.paid)return
 shop.cart.fill(0);update('已清空购物车。')
},null,'清空购物车','将移除已选的全部商品。')
$('restart-game-btn').onclick=()=>guard(dirty(),()=>start(shop.level),null,'换一批','钱包和商品会更新，购物车会清空。')
difficulty.onchange=()=>{
 const level=difficulty.value
 difficulty.value=shop.level
 if(Object.hasOwn(levels,level)&&level!==shop.level)guard(dirty(),()=>start(level),null,'切换难度','钱包和商品会更新，购物车会清空。')
}
if(valid(draft))start(draft.level,draft)
else start('easy')
