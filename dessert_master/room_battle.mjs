import {RoomLink} from '../metro_wander/room_link.mjs'
import {SIGNAL_URL} from '../metro_wander/room_config.mjs'
import {toCanvas} from '../metro_wander/vendor/qrcode.mjs'
import {$,show} from '../shared/play.mjs'
import {tone} from '../shared/catalog.mjs'
import {renderRoom} from './game.js'
import {edition} from './recipes.mjs'
import {chef,pastry} from './art.mjs'

const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname)
const server=local?'http://127.0.0.1:8787':SIGNAL_URL
let link,state,pending,timeout,invite
const code=new URL(location.href).searchParams.get('room')
if(/^\d{6}$/.test(code))$('code').value=code
$('local-help').hidden=!local
$('welcome').innerHTML=pastry('donut')+pastry('forest')+pastry('ice')
const status=text=>{$('connection').textContent=text}
function reset(message){
 clearTimeout(timeout)
 link?.stop()
 link=state=pending=null
 $('access').hidden=false
 for(const id of ['board','waiting','exit','rematch'])$(id).hidden=true
 $('room-title').textContent='朋友对战'
 $('lobby').classList.remove('playing')
 document.querySelector('dialog[open]')?.close()
 status(message)
}

function render(){
 if(!state)return
 const {members,ready,canStart,game,paused,self}=state
 const enabled=link.connected&&!pending
 const waiting=!game
 $('lobby').classList.toggle('playing',!waiting)
 $('waiting').hidden=!waiting
 if(waiting){
  $('seats').replaceChildren(...members.map((member,i)=>{
   const row=document.createElement('div')
   row.innerHTML=chef(i)+'<b></b><span></span>'
   row.querySelector('b').textContent=member.name+(member.id===self?'（我）':'')+(member.id===state.host?' · 房主':'')
   row.querySelector('span').textContent=!member.online?'离线':ready[member.id]?'已准备':'未准备'
   if(link.host&&member.id!==self){
    const remove=document.createElement('button')
    remove.textContent='移除'
    remove.onclick=()=>link.signal({type:'remove',id:member.id})
    row.append(remove)
   }
   return row
  }))
  $('rematch').hidden=false
 }else if(!game.ended)$('rematch').hidden=true
 $('prepare').textContent=ready[self]?'已准备':waiting?'准备':'准备再来一局'
 $('prepare').disabled=!enabled||!!ready[self]
 $('begin').hidden=!link.host
 $('begin').disabled=!enabled||!canStart
 $('begin').textContent=waiting?'开始对局':'开始下一局'
 const n=members.filter(m=>ready[m.id]).length
 status(!link.connected?'正在重新连接…':pending?'正在同步…':paused?'有玩家掉线，重连后自动继续':
  waiting||game.ended&&ready[self]?canStart?'已全部准备，等待房主开始':'已准备 '+n+' / '+members.length+' 人':
  game.ended?'本局结束':'')
 renderRoom({...state,enabled},command)
}
function command(action){
 if(!link?.connected||!state||pending)return
 const id=crypto.randomUUID()
 pending=id
 if(!link.signal({type:'command',command:{...action,id,revision:state.revision}})){
  pending=null
  link.retry()
  return
 }
 timeout=setTimeout(()=>{if(pending===id)link.connect()},6500)
 render()
}
function receive(next){
 if(next.game&&next.game.edition!==edition)return reset('牌组版本不同，请更新页面与房间服务。')
 const ack=pending&&next.ack===pending
 if(ack||next.synced){clearTimeout(timeout);pending=null}
 if(ack&&!next.rejected&&next.game)tone()
 state=next
 render()
 if(ack&&next.rejected)status('局面已更新，请重新选择操作。')
}
function joined(identity){
 const url=new URL(location.href)
 url.searchParams.set('room',identity.code)
 history.replaceState(null,'',url)
 invite=url.href
 $('room-title').textContent='房间 '+identity.code
 $('room-code').textContent=$('code').value=identity.code
 $('access').hidden=true
 $('pass').value=''
 $('exit').hidden=false
 $('exit').textContent=link.host?'解散房间':'离开房间'
 $('qr').hidden=local
 if(local)$('invite-tip').textContent='本机测试请用另一个标签页打开朋友对战，输入房间码加入。'
 else toCanvas($('qr'),invite,{width:160,margin:2}).catch(()=>{$('qr').hidden=true})
 status('正在连接房间…')
}
async function openRoom(create){
 const pass=$('pass').value,code=create?'':$('code').value.trim()
 if(!pass)return status('请填写家庭口令。')
 if(!create&&!/^\d{6}$/.test(code))return status('请填写 6 位数字房间码。')
 $('join').disabled=$('create').disabled=true
 status('正在连接…')
 try{
  link=new RoomLink(server,{
   identity:joined,state:receive,closed:reset,
   connection:ok=>{if(!ok){status('正在重新连接…');render()}},
   sync:()=>link.signal({type:'sync',revision:state?.revision})
  },'dessert')
  await link.open($('nickname').value.trim(),code,pass)
 }catch(error){
  reset(error.message==='接口不存在'?'房间服务尚未更新到甜点大师版本。':error.message)
 }finally{$('join').disabled=$('create').disabled=false}
}
$('create').onclick=()=>openRoom(true)
$('join').onclick=()=>openRoom(false)
$('prepare').onclick=()=>command({kind:'ready'})
$('begin').onclick=()=>command({kind:'start'})
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(invite);status('已复制邀请链接，不含家庭口令。')}
 catch{status('无法复制，请分享房间码。')}
}
$('exit').onclick=()=>{
 const host=link.host
 show(host?'解散房间？':'离开房间？',host?'所有玩家都将退出本房间。':'本局中途离开会暂停对战，可在此标签页用原房间码重新加入。',[
  ['继续玩'],[host?'解散':'离开',()=>{
   if(host){if(!link.connected||!link.signal({type:'close'}))status('连接恢复后才可解散。')}
   else reset('已离开，重新输入家庭口令可回到原座位。')
  }]
 ])
}
window.addEventListener('online',()=>link?.retry(true))
window.addEventListener('pageshow',()=>link?.retry())
document.addEventListener('visibilitychange',()=>{if(!document.hidden)link?.retry()})
