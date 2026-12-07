// 自动配对客户端的协议测试：虚拟网络可确定性地触发断线及重连。
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../room_link.mjs',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
const flush=async()=>{for(let i=0;i<70;i++)await Promise.resolve();};
function setup(){
  let seq=0,now=100000;const members=[],sockets=new Map(),offers=new Map();
  const deliver=(ws,m)=>queueMicrotask(()=>{if(ws?.readyState===1)ws.onmessage?.({data:JSON.stringify(m)});});
  const roster=()=>{for(const ws of sockets.values())deliver(ws,{type:'room',host:'p1',code:'123456',members:members.map(p=>({...p,online:sockets.get(p.id)?.readyState===1}))});};
  class Socket{
    constructor(url){this.readyState=0;this.id=new URL(url).searchParams.get('id');queueMicrotask(()=>{sockets.get(this.id)?.close();sockets.set(this.id,this);this.readyState=1;this.onopen?.();roster();});}
    send(raw){const m=JSON.parse(raw);if(m.type==='signal')deliver(sockets.get(m.to),{...m,from:this.id});else if(m.type==='sync')roster();else if(m.type==='ping')deliver(this,{type:'pong'});else if(m.type==='lock')deliver(this,{type:'locked',requestId:m.requestId});}
    close(){if(this.readyState!==1)return;this.readyState=3;if(sockets.get(this.id)===this)sockets.delete(this.id);queueMicrotask(()=>this.onclose?.({code:1006}));roster();}
  }
  class Peer{
    constructor(hooks){this.hooks=hooks;this.open=false;}
    async offer(){this.id=String(++seq);offers.set(this.id,this);return this.id;}
    async answer(data){this.remote=offers.get(data);this.remote.remote=this;return data;}
    async accept(data){assert.equal(data,this.id);this.open=this.remote.open=true;this.hooks.onStatus('connected');this.remote.hooks.onStatus('connected');}
    watchConnection(){}
    send(m){if(!this.open)return false;const remote=this.remote;queueMicrotask(()=>{if(remote.open)remote.hooks.onMessage(structuredClone(m));});return true;}
    close(){this.open=false;if(this.remote?.open){this.remote.open=false;this.remote.hooks.onStatus('disconnected');}}
  }
  const clients=[];
  function client(){const storage=new Map(),timers=new Map();let timer=0;const messages=[],statuses=[];
    const context=vm.createContext({RTCPeerConnection:Peer,LanPeer:Peer,newId:()=>String(++seq),URL,URLSearchParams,AbortSignal,WebSocket:Socket,
      sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
      fetch:async(url,opts)=>{const input=JSON.parse(opts.body);let member=members.find(p=>p.id===input.id&&input.token===p.token);if(!member){member={id:`p${members.length+1}`,token:`token${members.length+1}`,name:input.name};members.push(member);}return{ok:true,json:async()=>({...member,host:'p1',code:'123456'})};},
      Date:{now:()=>now},setInterval:()=>1,clearInterval(){},setTimeout:fn=>{timers.set(++timer,fn);return timer;},clearTimeout:id=>timers.delete(id)});
    const Link=vm.runInContext(`${source}\nRoomLink;`,context);const link=new Link('https://signal.example',{message:(id,m)=>messages.push({id,m}),status:t=>statuses.push(t)});
    const value={link,messages,statuses,timers};clients.push(value);return value;}
  return{client,clients,advance:ms=>{now+=ms;}};
}
test('真实自动配对逻辑完成五人星形连接，游戏消息直接发给指定座位',async()=>{
  const s=setup();for(let i=0;i<5;i++){const c=s.client();await c.link.open(`玩家${i}`,i?'123456':undefined);await flush();}
  const [host,...guests]=s.clients;assert.equal(host.link.peers.size,4);
  for(const c of guests){assert.equal(c.link.peers.size,1);assert.ok(c.link.online(host.link.self));assert.ok(host.link.online(c.link.self));}
  assert.ok(host.link.send(guests[2].link.self,{type:'state',hand:['private']}));await flush();
  for(let i=0;i<guests.length;i++)assert.equal(guests[i].messages.filter(x=>x.m.type==='state').length,i===2?1:0);
  guests[0].link.send(host.link.self,{type:'command',actor:'spoof'});await flush();
  assert.equal(host.messages.at(-1).id,guests[0].link.self);
  for(const c of s.clients)c.link.stop();
});
test('断开数据通道后自动重新配对，其他玩家的通道保持连接',async()=>{
  const s=setup();for(let i=0;i<3;i++){const c=s.client();await c.link.open(`玩家${i}`,i?'123456':undefined);await flush();}
  const [host,a,b]=s.clients;const unaffected=host.link.peers.get(b.link.self);
  a.link.drop(host.link.self);assert.equal(host.link.online(a.link.self),false);
  a.link.tick();host.link.tick();await flush();
  assert.ok(a.link.online(host.link.self));assert.ok(host.link.online(a.link.self));assert.equal(host.link.peers.get(b.link.self),unaffected);
  for(const c of s.clients)c.link.stop();
});
test('房间服务掉线时保留已连接数据通道，恢复 WebSocket 不重发游戏行动',async()=>{
  const s=setup(),host=s.client(),guest=s.client();await host.link.open('房主');await flush();await guest.link.open('朋友','123456');await flush();
  const peer=guest.link.peers.get(host.link.self);guest.link.socket.close();await flush();assert.ok(guest.link.online(host.link.self));
  for(const cb of guest.timers.values())cb();await flush();assert.ok(guest.link.connected);assert.equal(guest.link.peers.get(host.link.self),peer);
  assert.equal(host.messages.some(x=>x.m.type==='command'),false);host.link.stop();guest.link.stop();
});

test('不支持 WebRTC 或不安全的网页在请求建房前明确报错',()=>{
  const load=values=>vm.runInContext(`${source}\nRoomLink;`,vm.createContext({URL,...values}));
  const Missing=load({});assert.throws(()=>new Missing('https://signal.example'),/WebRTC/);
  const Insecure=load({RTCPeerConnection:class{},isSecureContext:false});assert.throws(()=>new Insecure('https://signal.example'),/HTTPS/);
});
