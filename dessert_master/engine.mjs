import {ingredients,recipes,edition,wild} from './recipes.mjs'
import {shuffled} from '../shared/util.mjs'

export function deal(mode='ai',count=2){
 if(!['ai','local'].includes(mode)||![2,3,4].includes(count))throw new RangeError('无效的对局设置')
 const ordinary=shuffled(ingredients.flatMap(name=>Array(7).fill(name)))
 const jokers=Array(4).fill(wild)
 const players=Array.from({length:count},(_,i)=>{
  const hand=ordinary.splice(0,i===1?5:4)
  if(i>=2)hand.push(jokers.pop())
  return {hand,won:[]}
 })
 const deck=shuffled([...ordinary,...jokers])
 const desserts=shuffled(recipes.map(r=>r.id))
 return {edition,mode,players,deck,discard:[],market:deck.splice(0,5),desserts,
  menu:desserts.splice(0,6),turn:0,round:1,drawn:0,final:false,ended:false}
}

export const amount=(hand,name)=>hand.filter(x=>x===name).length
export const score=p=>p.won.reduce((sum,id)=>sum+recipes[id].score,0)

// Allocate each wild once. Prefer matching ingredients and keep unused wilds.
export function plan(hand,id){
 let left=amount(hand,wild),need=0
 const rows=Object.entries(recipes[id].cost).map(([name,n])=>{
  const have=amount(hand,name),use=Math.min(have,n)
  const stars=Math.min(left,n-use)
  left-=stars
  const short=n-use-stars
  need+=short
  return {name,n,have,use,stars,short}
 })
 return {rows,need,left}
}
export const missing=(hand,id)=>plan(hand,id).need
export const available=g=>g.market.length+g.deck.length+g.discard.length
export const canMake=(g,id)=>!g.ended&&!g.drawn&&g.menu.includes(id)&&!missing(g.players[g.turn].hand,id)
export function canDraw(g,slot){
 if(g.ended)return false
 if(slot==='blind')return !!g.deck.length
 return Number.isInteger(slot)&&slot>=0&&slot<g.market.length&&(!g.drawn||g.market[slot]!==wild)
}
const hasDraw=g=>canDraw(g,'blind')||g.market.some((_,i)=>canDraw(g,i))
export function standings(g){
 const rows=g.players.map((p,id)=>({id,score:score(p),cards:p.hand.length,count:p.won.length}))
 rows.sort((a,b)=>b.score-a.score||a.cards-b.cards)
 return rows.map(r=>({...r,winner:r.score===rows[0].score&&r.cards===rows[0].cards}))
}

function recycle(g){
 if(!g.deck.length&&g.discard.length){
  g.deck=shuffled(g.discard)
  g.discard=[]
 }
}
function refill(g,index){
 while(g.market.length<5&&(g.deck.length||g.discard.length)){
  recycle(g)
  g.market.splice(index++,0,g.deck.pop())
 }
 recycle(g)
}
function advance(g){
 g.drawn=0
 for(let k=0;k<g.players.length;k++){
  if(g.turn===g.players.length-1){
   if(g.final){g.ended=true;return}
   g.round++
  }
  g.turn=(g.turn+1)%g.players.length
  if(hasDraw(g)||g.menu.some(id=>canMake(g,id)))return
 }
 g.ended=true
}

export function draw(g,slot){
 if(!canDraw(g,slot))return null
 const blind=slot==='blind'
 const name=blind?g.deck.pop():g.market.splice(slot,1)[0]
 g.players[g.turn].hand.push(name)
 refill(g,blind?g.market.length:slot)
 g.drawn+=!blind&&name===wild?2:1
 if(g.drawn===2||!hasDraw(g))advance(g)
 return name
}

// Use the same exact payment for the confirmation preview and the referee.
export function payment(hand,id,substitutions={}){
 if(!substitutions||typeof substitutions!=='object'||Array.isArray(substitutions))return null
 const {rows,need}=plan(hand,id)
 if(need||Object.keys(substitutions).some(name=>!Object.hasOwn(recipes[id].cost,name)))return null
 const used=[]
 let remaining=amount(hand,wild)
 for(const {name,n,have,stars} of rows){
  const count=Object.hasOwn(substitutions,name)?substitutions[name]:stars
  if(!Number.isInteger(count)||count<0||count>remaining||count>n||n-count>have)return null
  remaining-=count
  used.push(...Array(n-count).fill(name),...Array(count).fill(wild))
 }
 return used
}

export function make(g,id,substitutions){
 const slot=g.menu.indexOf(id)
 if(g.ended||g.drawn||slot<0)return false
 const p=g.players[g.turn],used=payment(p.hand,id,substitutions)
 if(!used)return false
 for(const name of used)g.discard.push(...p.hand.splice(p.hand.indexOf(name),1))
 p.won.push(id)
 if(g.desserts.length)g.menu[slot]=g.desserts.pop()
 else g.menu.splice(slot,1)
 refill(g,g.market.length)
 if(p.won.length===6)g.final=true
 advance(g)
 return true
}

// Compare the value of a visible wild against two ordinary draws, never
// looking at the contents of the blind pile or another player's hand.
export function choose(g){
 if(g.ended)return null
 const {hand}=g.players[g.turn]
 const ranked=g.menu.map(id=>({id,need:missing(hand,id),points:recipes[id].score}))
  .sort((a,b)=>a.need-b.need||b.points-a.points)
 if(!g.drawn&&!ranked[0].need)return {make:ranked[0].id}
 let best=-1,slot=null
 if(canDraw(g,'blind')){best=0;slot='blind'}
 g.market.forEach((name,i)=>{
  if(!canDraw(g,i))return
  const value=ranked.reduce((sum,{id,need,points})=>{
   if(!need||missing([...hand,name],id)>=need)return sum
   return sum+points/(need*need)
  },0)/(name===wild?2:1)
  if(value>best){best=value;slot=i}
 })
 return {draw:slot}
}

// An ended draft is kept only while players are adding up their own cards.
export function valid(g){
 if(!g||g.edition!==edition||!['ai','local'].includes(g.mode)||typeof g.ended!=='boolean')return false
 if(!Array.isArray(g.players)||![2,3,4].includes(g.players.length)||
    !Number.isInteger(g.turn)||!g.players[g.turn]||![0,1].includes(g.drawn)||
    !Number.isSafeInteger(g.round)||g.round<1||typeof g.final!=='boolean')return false
 if(![g.deck,g.market,g.discard,g.desserts,g.menu].every(Array.isArray)||
    !g.players.every(p=>p&&Array.isArray(p.hand)&&Array.isArray(p.won)&&p.won.length<=6))return false
 const cards=[...g.deck,...g.market,...g.discard,...g.players.flatMap(p=>p.hand)]
 const ids=[...g.desserts,...g.menu,...g.players.flatMap(p=>p.won)]
 if(cards.length!==60||amount(cards,wild)!==4||!ingredients.every(n=>amount(cards,n)===7)||
    ids.length!==recipes.length||new Set(ids).size!==ids.length||!ids.every(id=>Number.isInteger(id)&&recipes[id])||
    g.menu.length!==Math.min(6,g.menu.length+g.desserts.length)||
    g.market.length!==Math.min(5,available(g))||g.discard.length&&!g.deck.length||
    g.final!==g.players.some(p=>p.won.length===6))return false
 if(g.ended)return !g.drawn&&(g.final?g.turn===g.players.length-1:
  !available(g)&&g.players.every(p=>g.menu.every(id=>missing(p.hand,id)>0)))
 return g.players.every((p,i)=>p.won.length<6||i<g.turn)&&(hasDraw(g)||g.menu.some(id=>canMake(g,id)))
}
