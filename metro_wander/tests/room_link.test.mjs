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
  const roster = () => { for (const ws of sockets.values()) deliver(ws, { type: 'room', host: 'p1', code: '123456', members: members.map(p => ({ ...p, online: sockets.get(p.id)?.readyState === 1 })) }); };
  class Socket {
    constructor(url) {
      this.readyState = 0; this.id = new URL(url).searchParams.get('id');
      queueMicrotask(() => { sockets.get(this.id)?.close(4001); sockets.set(this.id, this); this.readyState = 1; this.onopen?.(); roster(); });
    }
    send(raw) {
      const m = JSON.parse(raw);
      if (m.type === 'relay') deliver(sockets.get(m.to), { ...m, from: this.id });
      else if (m.type === 'sync') roster();
      else if (m.type === 'ping') deliver(this, { type: 'pong' });
      else if (m.type === 'lock') deliver(this, { type: 'locked', requestId: m.requestId });
    }
    close(code = 1006) {
      if (this.readyState > 1) return;
      this.readyState = 3; if (sockets.get(this.id) === this) sockets.delete(this.id);
      queueMicrotask(() => this.onclose?.({ code })); roster();
    }
  }
  const clients = [];
  function client() {
    const storage = new Map(), timers = new Map(); let timer = 0;
    const messages = [], statuses = [], connections = [], peers = [];
    const context = vm.createContext({ URL, URLSearchParams, AbortSignal, WebSocket: Socket,
      sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
      fetch: async (url, opts) => {
        const input = JSON.parse(opts.body); requests.push(input);
        if (input.passcode !== 'test-family') return { ok: false, json: async () => ({ error: '家庭口令不正确' }) };
        let member = members.find(p => p.id === input.id && input.token === p.token);
        if (!member) { member = { id: `p${members.length + 1}`, token: `token${members.length + 1}`, name: input.name }; members.push(member); }
        return { ok: true, json: async () => ({ ...member, host: 'p1', code: '123456', protocol: 2 }) };
      },
      Date: { now: () => now }, setInterval: () => 1, clearInterval() {},
      setTimeout: fn => { timers.set(++timer, fn); return timer; }, clearTimeout: id => timers.delete(id)
    });
    const Link = vm.runInContext(`${source}\nRoomLink;`, context);
    const link = new Link('https://signal.example', { message: (id, m) => messages.push({ id, m }), status: t => statuses.push(t), connection: value => connections.push(value), peer: (id, value) => peers.push({ id, value }) });
    const value = { link, messages, statuses, timers, connections, peers, storage }; clients.push(value); return value;
  }
  async function connect(count) {
    for (let i = 0; i < count; i++) { const c = client(); await c.link.open(`玩家${i}`, i ? '123456' : undefined, 'test-family'); await flush(); }
  }
  return { client, clients, requests, connect, deliver, advance: ms => { now += ms; } };
}
test('无 WebRTC 也能建立五人在线房间，私有快照只发指定座位', async () => {
  const s = setup(); await s.connect(5); const [host, ...guests] = s.clients;
  for (const c of guests) { assert.ok(c.link.online(host.link.self)); assert.ok(host.link.online(c.link.self)); }
  assert.ok(host.link.send(guests[2].link.self, { type: 'state', self: guests[2].link.self, game: { hand: ['private'] } })); await flush();
  for (let i = 0; i < guests.length; i++) assert.equal(guests[i].messages.filter(x => x.m.type === 'state').length, i === 2 ? 1 : 0);
  guests[0].link.send(host.link.self, { type: 'command', actor: 'spoof' }); await flush();
  assert.equal(host.messages.at(-1).id, guests[0].link.self);
  for (const c of s.clients) c.link.stop();
});
test('断线立即标记不可操作，自动恢复同一座位，不重发出牌命令', async () => {
  const s = setup(); await s.connect(3); const [host, a, b] = s.clients;
  const unchanged = b.link.socket, identity = a.link.identity;
  a.link.socket.close(); await flush();
  assert.equal(a.link.online(host.link.self), false); assert.equal(host.link.online(a.link.self), false);
  assert.equal(a.link.send(host.link.self, { type: 'command' }), false);
  assert.equal(a.connections.at(-1), false);
  for (const cb of [...a.timers.values()]) cb(); await flush();
  assert.ok(a.link.online(host.link.self)); assert.ok(host.link.online(a.link.self));
  assert.equal(a.link.identity, identity); assert.equal(b.link.socket, unchanged);
  assert.equal(host.messages.some(x => x.m.type === 'command'), false);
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
  assert.equal(s.requests.at(-1).protocol, 2);
  assert.equal(JSON.stringify([...guest.storage.values()]).includes('test-family'), false);
  c.link.stop(); guest.link.stop();
});
test('阻止客人伪装裁判和发错收件人的快照；拒绝过时连接的消息', async () => {
  const s = setup(); await s.connect(3); const [host, a, b] = s.clients;
  s.deliver(a.link.socket, { type: 'relay', from: b.link.self, data: { type: 'state', self: a.link.self } });
  s.deliver(a.link.socket, { type: 'relay', from: host.link.self, data: { type: 'state', self: b.link.self } });
  await flush(); assert.equal(a.messages.length, 0);
  const old = a.link.socket; old.close(); await flush(); a.link.retry(); await flush();
  old.onmessage({ data: JSON.stringify({ type: 'closed' }) }); assert.equal(a.link.stopped, false);
  for (const c of s.clients) c.link.stop();
});
test('心跳超时关闭失效连接，被替换的座位停止重连', async () => {
  const s = setup(); await s.connect(2); const [host, guest] = s.clients;
  s.advance(46000); guest.link.tick(); await flush(); assert.equal(guest.link.connected, false);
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
