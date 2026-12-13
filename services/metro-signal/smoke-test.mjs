// 仅对本机 Worker 测试；包括拒绝恶意消息和频率限制，不用于线上服务压测。
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { RoomMatch } from '../../metro_wander/room_match.mjs';
import { metroData } from '../../metro_wander/metro_data.js';
const base = process.env.SIGNAL_TEST_URL || 'http://127.0.0.1:8787';
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname)) throw new Error('此测试只能运行于本机 Worker');
const passcode = process.env.SIGNAL_TEST_PASSCODE || 'local-family';
const origin = 'http://127.0.0.1:5174';
const sockets = [], links = [];
const ip = `192.0.2.${1 + Math.floor(Math.random() * 200)}`;
async function until(predicate, description = '预期状态', timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const result = predicate(); if (result) return result; await new Promise(r => setTimeout(r, 20)); }
  throw new Error(`等待超时：${description}`);
}
async function post(path, input = {}, expected = 200, from = origin, address = ip) {
  const r = await fetch(`${base}${path}`, { method: 'POST', headers: { Origin: from, 'Content-Type': 'application/json', 'CF-Connecting-IP': address }, body: JSON.stringify({ protocol: 2, passcode, ...input }) });
  const data = await r.json(); assert.equal(r.status, expected, JSON.stringify(data));
  if (from === origin) assert.equal(r.headers.get('Access-Control-Allow-Origin'), origin);
  return data;
}
function socketURL(identity) {
  const url = new URL(`${base}/rooms/${identity.code}/socket`); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = new URLSearchParams({ id: identity.id, token: identity.token }); return url;
}
async function connect(identity) {
  const ws = new WebSocket(socketURL(identity), { origin, headers: { 'CF-Connecting-IP': ip } }); sockets.push(ws); ws.messages = [];
  ws.on('message', raw => ws.messages.push(JSON.parse(raw)));
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); }); return ws;
}
async function wait(ws, predicate) {
  return until(() => { const i = ws.messages.findIndex(predicate); return i < 0 ? null : ws.messages.splice(i, 1)[0]; }, 'WebSocket 消息');
}
const send = (ws, m) => ws.send(JSON.stringify(m));
async function rejectedSocket(identity) {
  await new Promise((resolve, reject) => {
    const bad = new WebSocket(socketURL(identity), { origin, headers: { 'CF-Connecting-IP': ip } });
    bad.on('unexpected-response', (_, r) => { assert.equal(r.statusCode, 403); r.resume(); bad.terminate(); resolve(); });
    bad.on('error', () => {}); bad.on('open', () => { bad.close(); reject(new Error('非法身份通过')); });
  });
}
try {
  const health = await (await fetch(`${base}/health`)).json(); assert.equal(health.protocol, 2); assert.equal(health.configured, true);
  await post('/rooms', {}, 403, 'https://untrusted.example');
  await post('/rooms', { passcode: undefined }, 403);
  await post('/rooms', { passcode: 'wrong-password' }, 403);
  await post('/rooms', { protocol: 1 }, 426);
  const h = await post('/rooms', { name: '测试房主' }); assert.match(h.code, /^\d{6}$/); const host = await connect(h);
  await post(`/rooms/${h.code}/join`, { passcode: 'wrong-password' }, 403);
  const members = await Promise.all(Array.from({ length: 4 }, (_, i) => post(`/rooms/${h.code}/join`, { name: `测试朋友${i + 1}` })));
  const guests = []; for (const m of members) guests.push(await connect(m));
  await post(`/rooms/${h.code}/join`, { name: '第六人' }, 409);
  const roster = await wait(host, m => m.type === 'room' && m.members.length === 5 && m.members.every(p => p.online));
  assert.equal(JSON.stringify(roster).includes('token'), false); assert.equal(JSON.stringify(roster).includes(passcode), false);
  const snapshot = { type: 'state', self: members[0].id, host: h.id, revision: 1, game: { hand: ['private'] } };
  send(host, { type: 'relay', to: members[0].id, from: 'spoof', data: snapshot });
  const received = await wait(guests[0], m => m.type === 'relay'); assert.equal(received.from, h.id); assert.deepEqual(received.data, snapshot);
  send(guests[0], { type: 'relay', to: h.id, from: h.id, data: { type: 'command', command: { id: 'cmd1', revision: 1, kind: 'draw', actor: h.id } } });
  const command = await wait(host, m => m.type === 'relay'); assert.equal(command.from, members[0].id); assert.equal(command.data.command.actor, undefined);
  await rejectedSocket({ ...h, token: 'wrong' });
  const other = await post('/rooms', { name: '另一房间' }); const outsider = await connect(other);
  await rejectedSocket({ ...other, code: h.code });
  send(host, { type: 'relay', to: other.id, data: { ...snapshot, self: other.id } });
  send(guests[0], { type: 'relay', to: members[1].id, data: snapshot });
  send(guests[0], { type: 'relay', to: h.id, data: snapshot });
  send(host, { type: 'relay', to: members[1].id, data: snapshot }); // 手错收件人也不能转发
  send(guests[0], { type: 'lock', requestId: 'not-host' });
  send(host, { type: 'sync' }); await wait(host, m => m.type === 'room' && !m.locked);
  send(host, { type: 'lock', requestId: 'start' }); await wait(host, m => m.type === 'locked' && m.requestId === 'start');
  await post(`/rooms/${h.code}/join`, { name: '开局后加入' }, 409);
  const resumed = await post(`/rooms/${h.code}/join`, { id: members[0].id, token: members[0].token }); assert.equal(resumed.id, members[0].id);
  const restored = await connect(resumed); await wait(restored, m => m.type === 'room' && m.locked);
  send(host, { type: 'ping' }); await wait(host, m => m.type === 'pong');
  await new Promise(r => setTimeout(r, 100));
  assert.equal(outsider.messages.some(m => m.type === 'relay'), false);
  assert.equal(guests[1].messages.some(m => m.type === 'relay'), false);
  assert.equal(host.messages.some(m => m.type === 'relay' && m.data.type === 'state'), false);
  send(host, { type: 'close' }); await wait(restored, m => m.type === 'closed'); await post(`/rooms/${h.code}/join`, {}, 404);
  // 超大消息在解析前关闭；另一连接验证消息洪泛限制。
  const bigClosed = new Promise(resolve => outsider.once('close', resolve)); outsider.send('x'.repeat(128 * 1024 + 1));
  assert.equal(await bigClosed, 1009);
  const flooding = await connect(other); const floodClosed = new Promise(resolve => flooding.once('close', resolve));
  for (let i = 0; i < 110; i++) send(flooding, { type: 'unknown' });
  assert.equal(await floodClosed, 4008);
  const rateIP = `198.51.100.${1 + Math.floor(Math.random() * 200)}`;
  for (let i = 0; i < 31; i++) await post('/rooms', { passcode: 'wrong-password' }, i < 30 ? 403 : 429, origin, rateIP);
  console.log('PASS: 真实 Worker 口令、CORS、五人上限、身份防冒用、私有定向转发、跨房间隔离、锁房重连、大小和频率限制。');

  // 真实 RoomLink + RoomMatch + Worker：五个独立浏览器环境，无 WebRTC。
  const source = readFileSync(new URL('../../metro_wander/room_link.mjs', import.meta.url), 'utf8').replace(/export /g, '');
  let match, hostLink; const states = new Map();
  const publish = (ack, rejected = false, recipient) => {
    for (const m of match.members) {
      const state = { ...match.snapshot(m.id), ack: m.id === recipient ? ack : null, rejected: m.id === recipient && rejected };
      if (m.id === hostLink.self) states.set(m.id, state); else hostLink.send(m.id, state);
    }
  };
  for (let i = 0; i < 5; i++) {
    const storage = new Map(); const clientIP = `203.0.113.${1 + i}`;
    const context = vm.createContext({ URL, URLSearchParams, AbortSignal, setTimeout, clearTimeout, setInterval, clearInterval,
      sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
      WebSocket: class extends WebSocket { constructor(url) { super(url, { origin, headers: { 'CF-Connecting-IP': clientIP } }); } },
      fetch: (url, init) => fetch(url, { ...init, headers: { ...init.headers, Origin: origin, 'CF-Connecting-IP': clientIP } })
    });
    const Link = vm.runInContext(`${source}\nRoomLink;`, context);
    const link = new Link(base, {
      identity() { if (link.host) { hostLink = link; match = new RoomMatch(metroData.stations, link.self); } },
      roster(room) { if (link.host && match.roster(room.members.map(m => ({ ...m, online: link.online(m.id) })))) publish(); },
      connection() { if (link.host && link.room && match.roster(link.room.members.map(m => ({ ...m, online: link.online(m.id) })))) publish(); },
      sync() { if (!link.host) link.send(hostLink.self, { type: 'hello' }); },
      peer(id, online) { if (!link.host && online) link.send(id, { type: 'hello' }); },
      message(id, m) {
        if (link.host) {
          if (m.type === 'hello') link.send(id, { ...match.snapshot(id), synced: true });
          if (m.type === 'command') { const ok = match.apply(id, m.command); publish(m.command.id, !ok, id); }
        } else states.set(link.self, m);
      }
    });
    links.push(link); await link.open(`真实玩家${i}`, i ? hostLink.identity.code : undefined, passcode);
    await until(() => states.has(link.self), '首次状态同步');
  }
  const synced = () => links.every(l => states.get(l.self)?.revision === match.revision);
  await until(synced);
  // 在真实中转上只丢弃一个自动心跳，验证普通 ping 复核和原连接复用。
  const slow = links[1], originalSocket = slow.socket, receive = originalSocket.onmessage;
  let skipped = false;
  originalSocket.onmessage = e => {
    if (!skipped && JSON.parse(e.data).type === 'pong') { skipped = true; return; }
    receive(e);
  };
  for (const link of links) link.tick();
  await until(() => skipped && slow.stats.recoveredProbes === 1 && hostLink.stats.rtt != null, '心跳复核', 8000);
  assert.equal(slow.socket, originalSocket); assert.equal(slow.stats.drops, 0);
  originalSocket.onmessage = receive;
  console.log('PASS: 首次心跳回应遗漏后复核成功，五人房间保留原连接。');
  for (const link of links) {
    const cmd = { id: crypto.randomUUID(), revision: match.revision, kind: 'ready' };
    if (link.host) { assert.equal(match.apply(link.self, cmd), true); publish(); }
    else link.send(hostLink.self, { type: 'command', command: cmd });
    await until(() => match.ready[link.self] && synced(), '全员准备');
  }
  hostLink.signal({ type: 'lock', requestId: 'real-start' }); await until(() => hostLink.room.locked);
  assert.equal(match.apply(hostLink.self, { id: crypto.randomUUID(), revision: match.revision, kind: 'start' }), true); publish(); await until(synced);
  for (const link of links) {
    const state = states.get(link.self); assert.equal(state.game.hand.length, 8); assert.equal(state.game.hands, undefined);
    assert.deepEqual(Array.from(state.game.hand, c => c.id), match.game.hands[link.self].map(c => c.id));
  }
  for (const link of links) {
    const cmd = { id: crypto.randomUUID(), revision: match.revision, kind: 'draw' };
    if (link.host) { assert.equal(match.apply(link.self, cmd), true); publish(); }
    else link.send(hostLink.self, { type: 'command', command: cmd });
    await until(() => states.get(link.self)?.game.hand.length === 9 && synced(), '轮流摸牌');
    if (!link.host) {
      link.send(hostLink.self, { type: 'command', command: cmd });
      await until(() => states.get(link.self)?.rejected, '重复操作拒绝'); assert.equal(match.game.hands[link.self].length, 9);
    }
  }
  const before = JSON.stringify(match.game), guest = links[1]; guest.socket.close();
  await until(() => match.paused, '掉线暂停');
  await until(() => !match.paused && guest.connected && synced(), '自动恢复', 8000);
  assert.equal(JSON.stringify(match.game), before);
  hostLink.socket.close(); await until(() => links.slice(1).every(l => !l.online(hostLink.self)), '房主掉线通知');
  await until(() => hostLink.connected && !match.paused && synced(), '房主恢复', 8000);
  assert.equal(JSON.stringify(match.game), before);
  hostLink.signal({ type: 'close' });
  console.log('PASS: 真实五客户端准备、锁房、开局、私有手牌、轮流行动、重复命令过滤、客人及房主断线重连保留原局面。');
} finally {
  for (const link of links) link.stop();
  for (const ws of sockets) ws.terminate();
}
