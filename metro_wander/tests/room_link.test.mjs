// 执行真实传输层，用可控 WebSocket 网络验证断线、重连与消息方向。
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../room_link.mjs', import.meta.url), 'utf8').replace(/export /g, '');
const flush = async () => { for (let i = 0; i < 70; i++) await Promise.resolve(); };
function setup() {
  let now = 100000; const members = [], sockets = new Map(), requests = [];
  const deliver = (ws, m) => queueMicrotask(() => { if (ws?.readyState === 1) ws.onmessage?.({ data: JSON.stringify(m) }); });
  const roster = () => { for (const ws of sockets.values()) deliver(ws, { type: 'state', self: ws.id, host: 'p1', revision: 1, synced: true, members: members.map(p => ({ ...p, online: sockets.get(p.id)?.readyState === 1 })) }); };
  class Socket {
    constructor(url) {
      this.readyState = 0; this.id = new URL(url).searchParams.get('id');
      queueMicrotask(() => { sockets.get(this.id)?.close(4001); sockets.set(this.id, this); this.readyState = 1; this.onopen?.(); roster(); });
    }
    send(raw) {
      const m = JSON.parse(raw);
      if (m.type === 'sync') roster();
      else if (m.type === 'ping') deliver(this, { type: 'pong' });
    }
    close(code = 1006) {
      if (this.readyState > 1) return;
      this.readyState = 3; if (sockets.get(this.id) === this) sockets.delete(this.id);
      queueMicrotask(() => this.onclose?.({ code })); roster();
    }
  }
  const clients = [];
  function client() {
    const storage = new Map(), timers = new Map(), delays = new Map(); let timer = 0;
    const messages = [], statuses = [], connections = [], peers = [];
    const network = { onLine: true };
    const context = vm.createContext({ URL, URLSearchParams, AbortSignal, WebSocket: Socket, navigator: network,
      sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
      fetch: async (url, opts) => {
        const input = JSON.parse(opts.body); requests.push(input);
        if (input.passcode !== 'test-family') return { ok: false, json: async () => ({ error: '家庭口令不正确' }) };
        let member = members.find(p => p.id === input.id && input.token === p.token);
        if (!member) { member = { id: `p${members.length + 1}`, token: `token${members.length + 1}`, name: input.name }; members.push(member); }
        return { ok: true, json: async () => ({ ...member, host: 'p1', code: '123456', protocol: 3 }) };
      },
      Date: { now: () => now }, setInterval: () => 1, clearInterval() {},
      setTimeout: (fn, ms) => { timers.set(++timer, fn); delays.set(timer, ms); return timer; }, clearTimeout: id => timers.delete(id)
    });
    const Link = vm.runInContext(`${source}\nRoomLink;`, context);
    const link = new Link('https://signal.example', { state: m => messages.push(m), status: t => statuses.push(t), connection: value => connections.push(value), peer: (id, value) => peers.push({ id, value }) });
    const value = { link, messages, statuses, timers, connections, peers, storage, network, delays, fire(id) { const cb = timers.get(id); timers.delete(id); cb?.(); } }; clients.push(value); return value;
  }
  async function connect(count) {
    for (let i = 0; i < count; i++) { const c = client(); await c.link.open(`玩家${i}`, i ? '123456' : undefined, 'test-family'); await flush(); }
  }
  return { client, clients, requests, connect, deliver, advance: ms => { now += ms; } };
}
test('无 WebRTC 也能建立五人在线房间，私有快照只发指定座位', async () => {
  const s = setup(); await s.connect(5); const [host, ...guests] = s.clients;
  for (const c of guests) { assert.ok(c.link.online(host.link.self)); assert.ok(host.link.online(c.link.self)); }
  const target = guests[2];
  s.deliver(target.link.socket, { type: 'state', self: target.link.self, host: host.link.self, revision: 2,
    members: target.link.room.members, game: { hand: ['private'] } });
  await flush();
  for (const c of s.clients) assert.equal(c.messages.filter(m => m.game).length, c === target ? 1 : 0);
  for (const c of s.clients) c.link.stop();
});
test('断线立即标记不可操作，自动恢复同一座位，不重发出牌命令', async () => {
  const s = setup(); await s.connect(3); const [host, a, b] = s.clients;
  const unchanged = b.link.socket, identity = a.link.identity;
  a.link.socket.close(); await flush();
  assert.equal(a.link.online(host.link.self), false); assert.equal(host.link.online(a.link.self), false);
  assert.equal(a.link.signal({ type: 'command' }), false);
  assert.equal(a.connections.at(-1), false);
  for (const cb of [...a.timers.values()]) cb(); await flush();
  assert.ok(a.link.online(host.link.self)); assert.ok(host.link.online(a.link.self));
  assert.equal(a.link.identity, identity); assert.equal(b.link.socket, unchanged);
  assert.equal(host.messages.some(x => x.type === 'command'), false);
  for (const c of s.clients) c.link.stop();
});
test('房主掉线通知全部玩家，恢复后重新触发同步入口', async () => {
  const s = setup(); await s.connect(3); const [host, ...guests] = s.clients;
  host.link.socket.close(); await flush();
  for (const guest of guests) assert.equal(guest.peers.at(-1).value, false);
  host.link.retry(); await flush();
  for (const guest of guests) assert.equal(guest.peers.at(-1).value, true);
  for (const c of s.clients) c.link.stop();
});
test('口令错误不建房；成功只在 HTTP 请求携带口令，重连身份不含口令', async () => {
  const s = setup(), c = s.client();
  await assert.rejects(c.link.open('我', undefined, 'wrong'), /口令/); assert.equal(c.link.identity, undefined);
  await c.link.open('我', undefined, 'test-family'); await flush();
  const guest = s.client(); await guest.link.open('朋友', '123456', 'test-family'); await flush();
  assert.equal(s.requests.at(-1).protocol, 3);
  assert.equal(JSON.stringify([...guest.storage.values()]).includes('test-family'), false);
  c.link.stop(); guest.link.stop();
});
test('阻止客人伪装裁判和发错收件人的快照；拒绝过时连接的消息', async () => {
  const s = setup(); await s.connect(3); const [host, a, b] = s.clients;
  s.deliver(a.link.socket, { type: 'relay', from: b.link.self, data: { type: 'state', self: a.link.self } });
  s.deliver(a.link.socket, { type: 'relay', from: host.link.self, data: { type: 'state', self: b.link.self } });
  const count = a.messages.length;
  s.deliver(a.link.socket, { ...a.link.room, self: b.link.self, revision: 2 });
  s.deliver(a.link.socket, { ...a.link.room, host: b.link.self, revision: 2 });
  s.deliver(a.link.socket, { ...a.link.room, revision: 0 });
  await flush(); assert.equal(a.messages.length, count);
  const old = a.link.socket; old.close(); await flush(); a.link.retry(); await flush();
  old.onmessage({ data: JSON.stringify({ type: 'closed' }) }); assert.equal(a.link.stopped, false);
  for (const c of s.clients) c.link.stop();
});
function expireProbe(s, c) {
  const id = c.link.watchdog;
  assert.ok(c.timers.has(id));
  s.advance(c.delays.get(id)); c.fire(id);
}
test('两次心跳超时关闭失效连接，被替换的座位停止重连', async () => {
  const s = setup(); await s.connect(2); const [host, guest] = s.clients;
  guest.link.socket.send = () => {}; guest.link.tick();
  expireProbe(s,guest); assert.equal(guest.link.connected,true);
  expireProbe(s,guest); await flush(); assert.equal(guest.link.connected, false);
  assert.match(guest.link.stats.lastIssue, /两次心跳/);
  guest.link.retry(); await flush(); guest.link.socket.close(4001); await flush();
  assert.equal(guest.link.stopped, true); assert.equal(guest.timers.size, 0); host.link.stop();
});
test('拒绝不安全的远程服务地址；本机开发可用 HTTP', () => {
  const Link = vm.runInContext(`${source}\nRoomLink;`, vm.createContext({ URL }));
  assert.doesNotThrow(() => new Link('https://signal.example'));
  assert.doesNotThrow(() => new Link('http://127.0.0.1:8787'));
  assert.throws(() => new Link('http://signal.example'), /HTTPS/);
  assert.throws(() => new Link('https://user:secret@signal.example'), /根地址/);
});

test('网络失败或超时给出可操作中文提示，不暴露口令；服务错误保留原提示',async()=>{
  const load=fetch=>vm.runInContext(`${source}\nRoomLink;`,vm.createContext({URL,AbortSignal,fetch,sessionStorage:{getItem:()=>null}}));
  const Network=load(async()=>{throw new TypeError('Failed to fetch');});
  await assert.rejects(new Network('https://signal.team.workers.dev').open('家人',undefined,'private-passcode'),e=>/自有服务域名/.test(e.message)&&!e.message.includes('private-passcode'));
  await assert.rejects(new Network('https://metro.example.com').open('家人',undefined,'private-passcode'),/证书和网页来源/);
  const Timeout=load(async()=>{throw Object.assign(new Error('aborted'),{name:'TimeoutError'});});
  await assert.rejects(new Timeout('https://metro.example.com').open('家人'),/连接超时/);
  const Blocked=load(async()=>({status:403,json:async()=>{throw new SyntaxError('HTML challenge');}}));
  await assert.rejects(new Blocked('https://metro.example.com').open('家人'),/HTTP 403/);
  const Wrong=load(async()=>({ok:false,status:403,json:async()=>({error:'家庭口令不正确'})}));
  await assert.rejects(new Wrong('https://metro.example.com').open('家人'),/家庭口令不正确/);
});

test('后台停留两分钟后先探测，健康连接不会被主动断开',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1],ws=c.link.socket;
  s.advance(120000);c.link.tick();await flush();
  assert.equal(c.link.socket,ws);assert.equal(c.link.connected,true);assert.equal(c.timers.size,0);
  for(const c of s.clients)c.link.stop();
});
test('心跳无响应且 close 卡住时也会重连，旧 socket 不能再修改状态',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1],old=c.link.socket;
  old.send=()=>{};old.close=()=>{old.readyState=2;};
  c.link.tick();expireProbe(s,c);expireProbe(s,c);
  assert.equal(c.link.connected,false);assert.ok(c.delays.get(c.link.reconnect)<1000);
  c.fire(c.link.reconnect);await flush();
  assert.notEqual(c.link.socket,old);assert.equal(c.link.connected,true);
  old.onclose({code:4001});old.onerror();assert.equal(c.link.stopped,false);
  for(const c of s.clients)c.link.stop();
});
test('挂起期间错过心跳响应，晚到的超时回调只重做探测',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1],ws=c.link.socket,send=ws.send;
  ws.send=()=>{};c.link.tick();s.advance(90000);ws.send=send;
  c.fire(c.link.watchdog);await flush();
  assert.equal(c.link.socket,ws);assert.equal(c.link.connected,true);
  for(const c of s.clients)c.link.stop();
});
test('返回前台主动探测与心跳校准，不额外创建健康连接',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1],ws=c.link.socket;let syncs=0;
  c.link.hooks.sync=()=>syncs++;c.link.retry();await flush();
  assert.equal(syncs,1);assert.equal(c.link.socket,ws);assert.equal(c.timers.size,0);
  for(const c of s.clients)c.link.stop();
});
test('连续短暂连接失败逐步退避；稳定三十秒后恢复快速重连',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1];let previous=0;
  for(let i=0;i<4;i++){
    c.link.socket.close();await flush();const delay=c.delays.get(c.link.reconnect);
    assert.ok(delay>previous);previous=delay;c.fire(c.link.reconnect);await flush();
  }
  s.advance(31000);c.link.tick();await flush();c.link.socket.close();await flush();
  assert.ok(c.delays.get(c.link.reconnect)<1000);
  for(const c of s.clients)c.link.stop();
});
test('限流关闭至少等待十秒，避免立即重复撞限流',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1];c.link.socket.close(4008);await flush();
  assert.ok(c.delays.get(c.link.reconnect)>=10000);
  for(const c of s.clients)c.link.stop();
});

test('持续收到单向消息也不能掩盖心跳未回应，仍会重建连接',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1];c.link.socket.send=()=>{};c.link.tick();
  for(let i=0;i<2;i++){
    s.deliver(c.link.socket,c.link.room);await flush();expireProbe(s,c);
  }
  assert.equal(c.link.connected,false);
  for(const c of s.clients)c.link.stop();
});
test('新连接收到名单之前不可用；握手超时也会安排下一次重连',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1];c.link.socket.close();await flush();c.link.retry();
  assert.equal(c.link.connected,false);assert.equal(c.link.online(s.clients[0].link.self),false);
  await flush();assert.equal(c.link.connected,true);
  // 模拟已建立 TCP/WebSocket、却始终没有收到房间名单。
  c.link.connect();const ws=c.link.socket;ws.onmessage=()=>{};await flush();
  assert.equal(c.link.connected,false);expireProbe(s,c);
  assert.equal(c.link.socket,null);assert.ok(c.timers.has(c.link.reconnect));
  for(const c of s.clients)c.link.stop();
});
test('首个心跳迟到 9 秒仍能复用原连接，两次回应只触发一次校准',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1],ws=c.link.socket;
  let syncs=0;const probes=[];
  ws.send=raw=>probes.push(JSON.parse(raw));c.link.hooks.sync=()=>syncs++;
  c.link.tick();expireProbe(s,c);s.advance(4000);
  assert.deepEqual(probes,[{type:'ping'},{type:'ping',confirm:true}]);
  s.deliver(ws,{type:'pong'});s.deliver(ws,{type:'pong'});await flush();
  assert.equal(syncs,1);assert.equal(c.link.stats.recoveredProbes,1);
  assert.equal(c.link.stats.drops,0);assert.equal(c.link.socket,ws);assert.equal(c.timers.size,0);
  assert.deepEqual(c.connections,[true]);
  for(const c of s.clients)c.link.stop();
});
test('先收到 error 再关闭时保留真实关闭码，座位被替换不重抢',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1],ws=c.link.socket;
  ws.onerror();ws.close(4001);await flush();
  assert.equal(c.link.stopped,true);assert.equal(c.timers.size,0);
  assert.match(c.link.stats.lastIssue,/4001/);
  for(const c of s.clients)c.link.stop();
});
test('房主也直接向服务校准局面并测量往返延迟',async()=>{
  const s=setup();await s.connect(2);const host=s.clients[0];
  let syncs=0;host.link.hooks.sync=()=>syncs++;host.link.tick();s.advance(120);await flush();
  assert.equal(host.link.stats.rtt,120);assert.equal(syncs,1);
  for(const c of s.clients)c.link.stop();
});
test('系统报告离线时停止反复握手，网络恢复立刻重连，健康连接不重建',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1];
  c.network.onLine=false;c.link.socket.close();await flush();c.fire(c.link.reconnect);await flush();
  assert.equal(c.link.socket,null);assert.equal(c.timers.size,0);
  c.network.onLine=true;c.link.retry(true);await flush();
  const socket=c.link.socket;assert.ok(c.link.connected);c.link.retry(true);await flush();
  assert.equal(c.link.socket,socket);assert.equal(c.link.stats.drops,1);
  for(const c of s.clients)c.link.stop();
});
test('网络切换后旧连接假在线，双次探测共 8 秒后自动重连',async()=>{
  const s=setup();await s.connect(2);const c=s.clients[1],ws=c.link.socket;
  ws.send=()=>{};c.link.retry(true);
  let elapsed=c.delays.get(c.link.watchdog);expireProbe(s,c);
  assert.equal(c.link.socket,ws);
  elapsed+=c.delays.get(c.link.watchdog);expireProbe(s,c);
  assert.equal(elapsed,8000);c.fire(c.link.reconnect);await flush();
  assert.ok(c.link.connected);assert.notEqual(c.link.socket,ws);
  for(const c of s.clients)c.link.stop();
});

test('房主与客人都保存座位，刷新后使用原身份请求续局，不再建房',async()=>{
  const s=setup();await s.connect(2);
  for(const c of [...s.clients]){
    const identity=c.link.identity;
    assert.ok([...c.storage.values()].some(value=>JSON.parse(value).id===identity.id));
    c.link.stop();
    const fresh=s.client();for(const [k,v] of c.storage)fresh.storage.set(k,v);
    await fresh.link.open('刷新',identity.code,'test-family',true);await flush();
    assert.equal(s.requests.at(-1).resume,true);assert.equal(fresh.link.self,identity.id);
    assert.equal(fresh.link.host,identity.id===identity.host);fresh.link.stop();
  }
});
