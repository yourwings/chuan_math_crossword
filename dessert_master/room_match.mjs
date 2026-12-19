// Only this referee sees all hands and the order of the decks.
import {deal,draw,make} from './engine.mjs'
import {recipes,wild} from './recipes.mjs'

export class DessertMatch {
 constructor(host){
  this.host=host
  this.members=[]
  this.ready={}
  this.game=null
  this.round=0
  this.revision=0
  this.actionRevision=0
  this.log=[]
  this.seen=[]
  this.lastDraw=[]
 }
 static restore(host,saved){
  return Object.assign(new DessertMatch(host),saved)
 }
 save(){return {...this}}
 get nextDeadline(){return Infinity}
 get paused(){return !!this.game&&!this.game.ended&&this.members.some(m=>!m.online)}
 get canStart(){
  return (!this.game||this.game.ended)&&this.members.length>=2&&this.members.length<=4&&
   this.members.every(m=>m.online&&this.ready[m.id])
 }
 roster(members){
  const next=this.game?this.members.map(m=>({...m,online:members.some(n=>m.id===n.id&&n.online)})):members
  if(JSON.stringify(this.members)===JSON.stringify(next))return false
  this.members=next
  for(const m of next)if(!m.online)delete this.ready[m.id]
  this.revision++
  return true
 }
 apply(actor,cmd){
  const seat=this.members.findIndex(m=>m.id===actor&&m.online)
  if(seat<0||!cmd||!cmd.id||typeof cmd.id!=='string'||cmd.id.length>100||
   !Number.isSafeInteger(cmd.revision)||cmd.revision<this.actionRevision||cmd.revision>this.revision)return false
  const key=actor+':'+cmd.id
  if(this.seen.includes(key))return false
  const g=this.game
  if(cmd.kind==='ready'){
   if(this.ready[actor]||g&&!g.ended)return false
   this.ready[actor]=true
  }else if(cmd.kind==='start'){
   if(actor!==this.host||!this.canStart||cmd.revision!==this.revision)return false
   this.game=deal('local',this.members.length)
   this.ready={}
   this.round++
   this.lastDraw=[]
   this.log=[]
  }else{
   if(!g||g.ended||this.paused||g.turn!==seat||cmd.revision!==this.revision)return false
   const prefix='第 '+g.round+' 轮 · '+this.members[seat].name
   if(cmd.kind==='draw'){
    const name=draw(g,cmd.slot)
    if(!name)return false
    this.lastDraw[seat]=name
    this.log.push(prefix+(cmd.slot==='blind'?'摸了一张暗牌':name===wild?'拿了万能牌，算两次':'拿了'+name))
   }else if(cmd.kind==='play'){
    const {cardId,subs}=cmd
    if(!Number.isInteger(cardId)||subs!==undefined&&(!subs||typeof subs!=='object'||Array.isArray(subs)))return false
    if(!make(g,cardId,subs))return false
    this.lastDraw[seat]=''
    this.log.push(prefix+'做了'+recipes[cardId].name+'，+'+recipes[cardId].score+' 分')
   }else return false
  }
  this.seen.push(key)
  if(this.seen.length>128)this.seen.shift()
  this.revision++
  if(cmd.kind!=='ready')this.actionRevision=this.revision
  return true
 }
 snapshot(self){
  const seat=this.members.findIndex(m=>m.id===self)
  if(seat<0)return null
  const {host,members,ready,canStart,revision,round,log,paused,game:g}=this
  const count=cards=>({length:cards.length})
  return structuredClone({type:'state',host,self,seat,members,ready,canStart,revision,round,log,paused,
   lastDraw:this.lastDraw[seat]||'',game:g?{
    mode:'room',edition:g.edition,menu:g.menu,market:g.market,turn:g.turn,round:g.round,
    final:g.final,ended:g.ended,drawn:g.drawn,deck:count(g.deck),discard:count(g.discard),desserts:count(g.desserts),
    players:g.players.map((p,i)=>({won:p.won,hand:i===seat?p.hand:count(p.hand)}))
   }:null})
 }
}
