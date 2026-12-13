// 双控制器测试使用真实规则与页面事件，仅替换网络、DOM和动画时钟。
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { LanMatch } from '../lan_match.mjs';
import { readSignal } from '../lan_peer.mjs';
import { metroData } from '../metro_data.js';
import { selectedCity, withCity } from '../city.mjs';
const source=readFileSync(new URL('../lan_battle.mjs',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
const html=readFileSync(new URL('../lan_battle.html',import.meta.url),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
function pairSetup() {
  let id=0;const peers=new Map();
  const newId=()=>String(++id).padStart(32,'0');
  class Peer {
    constructor(callbacks){Object.assign(this,callbacks);this.channel={readyState:'connecting'};this.dropState=false;}
    async offer(){this.room=newId();peers.set(this.room,this);return JSON.stringify({app:'metro-lan',version:1,type:'offer',room:this.room,sdp:'v=0\r\nm=application'});}
    async answer(text){const data=readSignal(text,'offer');this.room=data.room;this.remote=peers.get(this.room);this.remote.remote=this;return JSON.stringify({...data,type:'answer'});}
    async accept(text){assert.equal(readSignal(text,'answer').room,this.room);this.channel.readyState=this.remote.channel.readyState='open';this.onStatus('connected');this.remote.onStatus('connected');}
    send(value){if(this.channel.readyState!=='open')return false;if(this.dropState&&value.type==='state'){this.dropState=false;return true;}const remote=this.remote;queueMicrotask(()=>{if(remote.channel.readyState==='open')remote.onMessage(JSON.parse(JSON.stringify(value)));});return true;}
    close(){this.channel.readyState='closed';if(this.remote){this.remote.channel.readyState='closed';this.remote.onStatus('disconnected');}}
  }
  function page() {
    const nodes=new Map();
    class Element {
      constructor(){this.children=[];this.value='';this.hidden=false;this.disabled=false;this.open=false;this.style={};this.events={};const classes=new Set();this.classList={add:c=>classes.add(c),toggle:(c,on)=>on?classes.add(c):classes.delete(c)};}
      append(...els){this.children.push(...els);}replaceChildren(...els){this.children=[...els];}
      setAttribute(k,v){this[k]=v;}addEventListener(k,fn){this.events[k]=fn;}
      click(){if(!this.disabled)return this.onclick?.();}focus(){}select(){}showModal(){this.open=true;}close(){this.open=false;}
    }
    for(const [,id] of html.matchAll(/id="([^"]+)"/g))nodes.set(id,new Element());
    const panel=new Element();const timeouts=new Map();let timer=0;
    const map={moves:[],locates:[],previews:[],animate(m){this.moves.push(m);return this.wait || null;},locate(n){this.locates.push(n);},preview(n){this.previews.push(n);},clearPreview(){},cancel(){this.finish?.();this.wait=null;},hold(){this.wait=new Promise(r=>this.finish=r);}};
    const context=vm.createContext({LanMatch,LanPeer:Peer,readSignal,newId,metroData,selectedCity,createRouteMap:()=>map,
      document:{getElementById:id=>nodes.get(id),createElement:()=>new Element(),querySelector:()=>panel,addEventListener(){}},window:{addEventListener(){}},
      setTimeout:fn=>{timeouts.set(++timer,fn);return timer;},clearTimeout:id=>timeouts.delete(id),setInterval(){},console});
    vm.runInContext(source,context);
    return {nodes,map,timeouts,run:code=>vm.runInContext(code,context),click:id=>nodes.get(id).click()};
  }
  const a=page(),b=page();
  async function connect(){await a.click('create-room');b.nodes.get('signal-input').value=a.nodes.get('signal-output').value;await b.click('apply-signal');a.nodes.get('signal-input').value=b.nodes.get('signal-output').value;await a.click('apply-signal');await flush();}
  async function start(){await connect();a.click('ready-button');await flush();b.click('ready-button');await flush();}
  return {a,b,connect,start};
}
test('两端真实页面事件完成配对、准备、发牌、轮流摸牌和私有手牌显示',async()=>{
  const {a,b,start}=pairSetup();await start();
  assert.equal(a.nodes.get('player-hand').children.length,8);assert.equal(b.nodes.get('player-hand').children.length,8);
  assert.equal(a.nodes.get('draw-card-btn').disabled,false);assert.equal(b.nodes.get('draw-card-btn').disabled,true);
  assert.equal(a.nodes.get('reconnect-room').hidden,false);assert.equal(b.nodes.get('reconnect-room').hidden,true);
  a.click('draw-card-btn');await flush();
  assert.equal(a.nodes.get('player-hand').children.length,9);assert.equal(b.nodes.get('draw-card-btn').disabled,false);
  b.click('draw-card-btn');await flush();
  assert.equal(b.nodes.get('player-hand').children.length,9);assert.equal(a.nodes.get('draw-card-btn').disabled,false);
  assert.match(a.nodes.get('opponent-cards-count').textContent,/9 张/);
  assert.equal(a.run('state.revision'),b.run('state.revision'));
});
test('重新配对暂停操作并保留牌局，加入者从最新快照恢复',async()=>{
  const {a,b,start,connect}=pairSetup();await start();a.click('draw-card-btn');await flush();
  const before=a.run('JSON.stringify(match.game)');
  a.run('peer.close()');await flush();assert.equal(b.nodes.get('draw-card-btn').disabled,true);
  await connect();
  assert.equal(a.run('JSON.stringify(match.game)'),before);
  assert.equal(b.nodes.get('player-hand').children.length,8);
  assert.equal(b.nodes.get('draw-card-btn').disabled,false);
  assert.equal(a.run('state.revision'),b.run('state.revision'));
});
test('动画期间锁定操作、选牌联动地图，胜利后准备不重播旧动作',async()=>{
  const {a,b,start}=pairSetup();await start();
  a.run(`match.game.hands.player=[{id:999,type:'station',name:'终点',lines:match.game.current.lines}];match.revision++;publish();`);await flush();
  a.nodes.get('player-hand').children[0].click();assert.deepEqual(a.map.previews,['终点']);
  a.map.hold();b.map.hold();a.click('play-metro-btn');await flush();
  assert.equal(a.run('animating'),true);assert.equal(a.nodes.get('game-result').open,false);
  a.map.finish();b.map.finish();await flush();
  assert.equal(a.nodes.get('game-result').open,true);assert.equal(b.nodes.get('game-result').open,true);
  assert.equal(a.map.moves.length,1);assert.equal(b.map.moves.length,1);
  a.nodes.get('game-result').children.at(-1).click();b.nodes.get('game-result').children.at(-1).click();
  a.click('ready-button');await flush();assert.equal(a.map.moves.length,1);assert.equal(b.map.moves.length,1);
  b.click('ready-button');await flush();
  assert.equal(a.run('state.round'),2);assert.equal(b.run('state.round'),2);
  assert.equal(a.nodes.get('player-hand').children.length,8);assert.equal(b.nodes.get('draw-card-btn').disabled,false);
});
test('操作结果未及时收到时主动请求快照，不重复摸牌',async()=>{
  const {a,b,start}=pairSetup();await start();a.click('draw-card-btn');await flush();
  a.run('peer.dropState=true');b.click('draw-card-btn');await flush();assert.equal(b.run('pending'),true);
  for(const callback of [...b.timeouts.values()])callback();await flush();
  assert.equal(b.run('pending'),false);assert.equal(b.nodes.get('player-hand').children.length,9);
  assert.equal(a.run('match.game.hands.ai.length'),9);
});
test('完整双页面对战到结算，手牌、位置、版本始终同步',async()=>{
  const {a,b,start}=pairSetup();await start();
  for(let i=0;i<3000&&!a.run('state.game.winner');i++){
    const page=a.run('state.game.turn')==='player'?a:b;
    const card=page.nodes.get('player-hand').children.find(el=>el.className.includes('playable')&&!el.className.includes('unplayable'));
    if(card){card.click();page.click('play-metro-btn');}
    else page.click(page.nodes.get('end-turn-btn').hidden?'draw-card-btn':'end-turn-btn');
    await flush();
    assert.equal(a.run('state.revision'),b.run('state.revision'));
    assert.equal(a.run('state.game.current.name'),b.run('state.game.current.name'));
    assert.equal(a.run('state.game.hand.length'),b.run('state.game.opponentCount'));
  }
  assert.ok(a.run('state.game.winner'));assert.equal(a.nodes.get('game-result').open,true);assert.equal(b.nodes.get('game-result').open,true);
});
