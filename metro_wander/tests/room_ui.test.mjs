// 执行真实页面控制器与裁判；只替换 DOM、浏览器连接和动画时钟。
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { RoomMatch } from '../room_match.mjs';
import { metroData } from '../metro_data.js';
import { selectedCity, withCity } from '../city.mjs';
const source=readFileSync(new URL('../room_battle.mjs',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
const html=readFileSync(new URL('../room_battle.html',import.meta.url),'utf8');
const flush=async()=>{for(let i=0;i<80;i++)await Promise.resolve();};
function setup(names = []) {
  let seq=0;const links=[];const newId=()=>String(++seq).padStart(32,'0');
  const match=new RoomMatch(metroData.stations,'p0');
  function publish(sender,cmd,rejected=false) {
    for(const link of links)if(link.connected) {
      const value=match.snapshot(link.self);
      if(link===sender){
        if(cmd){value.ack=cmd.id;value.rejected=rejected;}
        else value.synced=true;
      }
      link.deliver(value);
    }
  }
  function roster(sender) {
    match.roster(links.map(l=>({id:l.self,name:l.name,online:l.connected})));
    publish(sender);
  }
  function setHand(id,cards) {
    match.game.turn=id;
    match.game.hands[id]=cards.map(c=>({...c,type:'station',lines:match.game.current.lines}));
    match.revision++;publish();
  }
  class Link {
    constructor(url,hooks){this.url=url;this.hooks=hooks;this.stopped=false;}
    get self(){return this.identity.id;}
    async open(name){
      this.name=name;this.connected=true;this.identity={id:`p${links.length}`,host:'p0',code:'123456'};
      links.push(this);this.hooks.identity(this.identity);this.hooks.connection(true);roster(this);
    }
    deliver(value){
      if(this.dropState){this.dropState=false;return;}
      queueMicrotask(()=>this.hooks.state(value));
    }
    signal(m){
      if(!this.connected)return false;
      if(m.type==='command'){
        const ok=match.apply(this.self,m.command);
        publish(this,m.command,!ok);
      }else if(m.type==='sync'&&m.revision!==match.revision)this.deliver({...match.snapshot(this.self),synced:true});
      return true;
    }
    tick(){} retry(){this.signal({type:'sync'});} stop(){this.stopped=true;this.connected=false;}
    offline(){
      this.connected=false;this.hooks.connection(false);
      for(const l of links)if(l.connected)l.hooks.peer(this.self,false);
      roster();
    }
    restore(){this.connected=true;this.hooks.connection(true);roster(this);}
  }
  function page(){
    class Element {
      constructor(){this.children=[];this.value='';this.hidden=false;this.disabled=false;this.open=false;this.style={};this.events={};this.classes=new Set();this.classList={add:c=>this.classes.add(c),toggle:(c,on)=>on?this.classes.add(c):this.classes.delete(c)};}
      append(...els){this.children.push(...els);}replaceChildren(...els){this.children=[...els];}setAttribute(k,v){this[k]=v;}addEventListener(k,fn){this.events[k]=fn;}
      click(){if(!this.disabled&&!this.hidden)return this.onclick?.();}focus(){}select(){}showModal(){this.open=true;}close(){this.open=false;}
    }
    const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,new Element()]));
    const timeouts=new Map();let timer=0;const panel=new Element();
    const map={moves:[],previews:[],animate(m){this.moves.push(m);return this.wait||null;},locate(){},clearPreview(){},preview(n){this.previews.push(n);},hold(){this.wait=new Promise(r=>this.finish=r);}};
    const context=vm.createContext({RoomLink:Link,newId,selectedCity,withCity,SIGNAL_URL:'https://example.workers.dev',toCanvas:()=>Promise.resolve(),createRouteMap:()=>map,URL,URLSearchParams,
      location:{hostname:'example.github.io',href:'https://example.github.io/project/metro_wander/room_battle.html',hash:''},
      document:{getElementById:id=>nodes.get(id),createElement:()=>new Element(),querySelector:()=>panel,addEventListener(){}},window:{addEventListener(){}},navigator:{},
      setTimeout:fn=>{timeouts.set(++timer,fn);return timer;},clearTimeout:id=>timeouts.delete(id),console});
    vm.runInContext(source,context);
    return{nodes,map,timeouts,run:c=>vm.runInContext(c,context),click:id=>nodes.get(id).click()};
  }
  const pages=[];
  async function connect(n=5){for(let i=0;i<n;i++){const p=page();pages.push(p);p.nodes.get('family-passcode').value='test-family';p.nodes.get('player-name').value=names[i] ?? `朋友${i}`;p.nodes.get('room-code').value='123456';await p.click(i?'join-room':'create-room');await flush();}}
  async function start(n=5){await connect(n);for(const p of pages){p.click('ready-button');await flush();}pages[0].click('start-button');await flush();}
  return{pages,links,connect,start,match,setHand};
}
test('五页面房间码加入、全员准备、房主开局，手牌与回合一致',async()=>{
  const s=setup();await s.start();
  for(const p of s.pages){assert.equal(p.nodes.get('player-hand').children.length,8);assert.equal(p.nodes.get('members').children.length,5);assert.equal(p.run('state.game.finished'),false);}
  assert.match(s.pages[0].nodes.get('invite-url').value,/\/project\/metro_wander\/room_battle.html#room=123456$/);
  assert.equal(s.match.game.players.length,5);
  for(let i=0;i<5;i++){assert.equal(s.pages[i].nodes.get('draw-card-btn').disabled,false);s.pages[i].click('draw-card-btn');await flush();}
  for(const p of s.pages){assert.equal(p.nodes.get('player-hand').children.length,9);assert.equal(p.run('state.game.turn'),'p0');}
});
test('未轮到离线玩家时可继续出牌，重连不重新发牌；丢失回应可同步恢复',async()=>{
  const s=setup();await s.start(3);const saved=JSON.stringify(s.match.game);
  s.links[1].offline();await flush();assert.equal(s.pages[0].nodes.get('draw-card-btn').disabled,false);
  s.links[1].restore();await flush();assert.equal(JSON.stringify(s.match.game),saved);
  s.pages[0].click('draw-card-btn');await flush();
  // 操作已在服务器执行，丢失确认时只拉取结果。
  s.links[1].dropState=true;
  s.pages[1].click('draw-card-btn');await flush();assert.equal(s.pages[1].run('pending'),true);
  for(const cb of [...s.pages[1].timeouts.values()])cb();await flush();
  assert.equal(s.pages[1].run('pending'),false);assert.equal(s.pages[1].nodes.get('player-hand').children.length,9);
});
test('选牌预览地图、动画中不可操作；前三名完成后其余继续，最终显示全部排名',async()=>{
  const s=setup();await s.start();const [host]=s.pages;
  for(let i=0;i<4;i++){
    s.setHand(`p${i}`,[{id:999+i,name:`终点${i}`}]);await flush();
    const p=s.pages[i];p.nodes.get('player-hand').children[0].click();assert.equal(p.map.previews.at(-1),`终点${i}`);
    for(const page of s.pages)page.map.hold();
    p.click('play-metro-btn');await flush();assert.equal(p.run('animating'),true);assert.equal(p.nodes.get('game-result').open,false);
    for(const page of s.pages){page.map.finish();page.map.wait=null;}await flush();
    if(i<3){assert.equal(host.run('state.game.finished'),false);assert.equal(p.nodes.get('game-result').open,false);assert.match(p.nodes.get('game-message').textContent,/继续观战/);}
  }
  for(const p of s.pages){assert.equal(p.nodes.get('game-result').open,true);assert.equal(p.run('state.game.rankings.length'),5);p.nodes.get('game-result').children.at(-1).click();p.click('ready-button');await flush();}
  host.click('start-button');await flush();assert.equal(host.run('state.round'),2);assert.equal(s.pages[1].nodes.get('draw-card-btn').disabled,false);
});
test('完整五页面对战到结算，手牌、位置、版本与排名一致',async()=>{
  const s=setup();await s.start();let actions=0;
  while(!s.pages[0].run('state.game.finished')&&actions++<5000){
    const id=s.pages[0].run('state.game.turn');const p=s.pages[Number(id.slice(1))];
    const card=p.nodes.get('player-hand').children.find(c=>c.className.includes('playable')&&!c.className.includes('unplayable'));
    if(card){card.click();p.click('play-metro-btn');}else p.click(p.nodes.get('end-turn-btn').hidden?'draw-card-btn':'end-turn-btn');await flush();
    for(const page of s.pages){assert.equal(page.run('state.revision'),s.pages[0].run('state.revision'));assert.equal(page.run('state.game.current.name'),s.pages[0].run('state.game.current.name'));}
  }
  assert.ok(s.pages[0].run('state.game.finished'));for(const p of s.pages)assert.ok(p.nodes.get('game-result').open);
});

// 手机可立即连出两张牌，平板的第一段动画仍未结束。
for (const actor of ['p0', 'p1']) test(`快速连出两张地铁牌：${actor} 操作，另一端动画卡住也立即同步回合`, async () => {
  const s=setup();await s.start(2);const [host]=s.pages;
  s.setHand(actor,[0,1,2].map(i=>({id:900+i,name:'站'+i})));await flush();
  const player=s.pages[Number(actor.slice(1))], observer=s.pages[actor==='p0'?1:0];
  observer.map.hold();
  for(let i=0;i<2;i++){player.nodes.get('player-hand').children[0].click();player.click('play-metro-btn');await flush();}
  const next=actor==='p0'?'p1':'p0';
  for(const page of s.pages){assert.equal(page.run('state.game.turn'),next);assert.equal(page.run('state.revision'),s.match.revision);assert.equal(page.run('state.game.current.name'),'站1');}
  // 卡住的动画到期后解锁；迟到的旧动画不能回滚局面。
  for(const cb of [...observer.timeouts.values()])cb();await flush();
  assert.equal(observer.run('animating'),false);assert.equal(observer.run('active()'),true);
  observer.map.finish();await flush();assert.equal(observer.run('state.game.turn'),next);
});
test('即使最终回合通知丢失，心跳校准也能恢复，不重复摸牌',async()=>{
  const s=setup();await s.start(2);const [host,guest]=s.pages;
  s.links[1].dropState=true;host.click('draw-card-btn');await flush();
  assert.equal(guest.run('state.game.turn'),'p0');
  guest.run('lastStateAt=0');s.links[1].hooks.sync();await flush();
  assert.equal(guest.run('state.game.turn'),'p1');assert.equal(guest.run('state.revision'),host.run('state.revision'));
  assert.equal(host.run('state.game.hand.length'),9);
});
test('先前的同步回应不能提前解锁正在提交的命令',async()=>{
  const s=setup();await s.start(2);s.pages[0].click('draw-card-btn');await flush();const guest=s.pages[1];
  s.links[1].signal=()=>true;guest.click('draw-card-btn');
  guest.run('receiveState({...state,synced:true})');
  assert.equal(guest.run('pending'),true);assert.equal(guest.run('active()'),false);
});
test('短暂断开立即禁止提交，自动恢复后保留已选车票，不闪断线警告',async()=>{
  const s=setup();await s.start(2);const [host,guest]=s.pages;
  s.setHand('p0',[{id:990,name:'换乘站'},{id:991,name:'终点'}]);await flush();
  host.nodes.get('player-hand').children[0].click();
  s.links[0].offline();await flush();
  assert.equal(host.nodes.get('play-metro-btn').disabled,true);
  for(const p of s.pages) assert.equal(p.nodes.get('connection-status').classes.has('offline'),false);
  s.links[0].restore();await flush();
  assert.equal(host.run('selected?.id'),990);assert.equal(host.nodes.get('play-metro-btn').disabled,false);
  for(const p of [host,guest]){assert.equal(p.timeouts.size,0);assert.match(p.nodes.get('connection-status').textContent,/已连接/);}
});
test('持续断网区分本机与对方，恢复后清提示；本机离线不重复记作房主离线',async()=>{
  const s=setup();await s.start(2);const [host,guest]=s.pages;
  host.click('draw-card-btn');await flush();s.links[1].offline();await flush();
  for(const p of s.pages)for(const cb of [...p.timeouts.values()])cb();
  assert.match(host.nodes.get('connection-status').textContent,/其他玩家/);
  assert.match(guest.nodes.get('connection-status').textContent,/本机/);
  assert.equal(guest.run('peerDrops'),0);assert.equal(host.run('peerDrops'),1);
  s.links[1].restore();await flush();
  for(const p of s.pages)assert.equal(p.nodes.get('connection-status').classes.has('offline'),false);
});
test('迟到的服务器确认不会导致重复操作或提前解锁',async()=>{
  const s=setup();await s.start(2);const [host,guest]=s.pages;
  host.click('draw-card-btn');await flush();
  const original=s.links[1].hooks.state,queue=[];
  s.links[1].hooks.state=(...args)=>queue.push(args);
  guest.click('draw-card-btn');await flush();
  guest.timeouts.get(guest.run('pendingTimer'))();await flush();
  guest.timeouts.get(guest.run('noticeTimer'))();
  assert.match(guest.nodes.get('connection-status').textContent,/恢复最新局面/);
  assert.equal(guest.run('active()'),false);
  for(const args of queue)original(...args);await flush();
  assert.equal(guest.run('state.game.hand.length'),9);assert.equal(guest.run('syncing'),false);
  assert.equal(guest.nodes.get('connection-status').classes.has('offline'),false);
});
test('空闲校准和重复名单不替换手牌按钮；连接详情不包含身份凭据',async()=>{
  const s=setup();await s.start(2);const guest=s.pages[1];
  const before=guest.nodes.get('player-hand').children[0];
  s.links[1].signal({type:'sync'});await flush();
  assert.equal(guest.nodes.get('player-hand').children[0],before);
  s.links[1].stats={rtt:180,drops:1,recoveredProbes:2,lastIssue:'连接关闭（1006）'};
  guest.nodes.get('network-details').hidden=true;guest.click('network-info');
  const text=guest.nodes.get('network-details').textContent;
  assert.match(text,/180 毫秒/);assert.match(text,/1006/);assert.doesNotMatch(text,/123456|test-family|朋友0/);
});

test('旧动画迟到完成、重复及过期快照都不能解锁新动画或回滚回合',async()=>{
  const s=setup();await s.start(2);const [host,guest]=s.pages;
  s.setHand('p0',[0,1,2].map(i=>({id:900+i,name:'站'+i})));await flush();
  guest.map.hold();host.nodes.get('player-hand').children[0].click();host.click('play-metro-btn');await flush();
  guest.run('var olderState=state');const finishOld=guest.map.finish;
  guest.map.hold();host.nodes.get('player-hand').children[0].click();host.click('play-metro-btn');await flush();
  finishOld();await flush();guest.run('receiveState({...state,synced:true});receiveState(olderState)');
  assert.equal(guest.run('animating'),true);assert.equal(guest.run('state.game.turn'),'p1');assert.equal(guest.map.moves.length,2);
  guest.map.finish();await flush();assert.equal(guest.run('active()'),true);
});
test('房主离线后客人可继续，轮到房主时自动暂停并保留座位',async()=>{
  const s=setup();await s.start(2);const [host,guest]=s.pages;
  host.click('draw-card-btn');await flush();
  s.links[0].offline();await flush();
  assert.equal(guest.run('active()'),true);
  guest.click('draw-card-btn');await flush();
  assert.equal(guest.run('state.game.turn'),'p0');
  assert.equal(guest.run('state.game.paused'),true);
  s.links[0].restore();await flush();
  assert.equal(host.run('active()'),true);
  assert.equal(host.run('state.game.counts.p1'),9);
});


test('三人局第一名观战，重名玩家可区分，摸牌换人不被上一段动画锁住，末名自动结算', async () => {
  const s = setup(['小川','朋友','朋友']);
  await s.start(3);
  const [winner, second, third] = s.pages;
  s.setHand('p2', [{id:900, name:'末站'}]);
  s.setHand('p0', [{id:901, name:'首站'}]);
  await flush();
  third.map.hold();
  winner.nodes.get('player-hand').children[0].click();
  winner.click('play-metro-btn');
  await flush();
  assert.equal(winner.nodes.get('hand-section').hidden, true);
  assert.match(winner.nodes.get('game-message').textContent, /第 1 名.*观战/);
  assert.match(winner.nodes.get('selection-help').textContent, /还剩 2 人.*朋友（2号）/);
  assert.match(third.nodes.get('current-turn').textContent, /朋友（2号）/);
  for (const p of s.pages) {
    assert.equal(p.nodes.get('action-dock').hidden, p !== second);
    assert.equal(p.nodes.get('ready-panel').hidden, true);
    assert.equal(p.nodes.get('game-result').open, false);
  }
  second.click('draw-card-btn');
  await flush();
  assert.equal(third.run('active()'), true);
  assert.match(second.nodes.get('current-turn').textContent, /朋友（3号）/);
  third.map.finish();
  third.map.wait = null;
  await flush();
  third.nodes.get('player-hand').children[0].click();
  third.click('play-metro-btn');
  await flush();
  for (const p of s.pages) {
    assert.equal(p.nodes.get('game-result').open, true);
    assert.equal(p.run('state.game.turn'), null);
    assert.equal(p.run('state.game.rankings.join()'), 'p0,p2,p1');
    assert.equal(p.nodes.get('action-dock').hidden, true);
    p.nodes.get('game-result').children.at(-1).click();
  }
  second.click('ready-button');
  await flush();
  assert.match(winner.nodes.get('members').children[1].children[0].textContent, /第3名.*已准备/);
});
