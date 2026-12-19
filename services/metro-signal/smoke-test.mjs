// 仅对本机 Worker 测试；包括拒绝恶意消息和频率限制，不用于线上服务压测。
import assert from 'node:assert/strict';
import { chengduData } from '../../metro_wander/data/chengdu-network.mjs';
import WebSocket from 'ws';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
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
  const r = await fetch(`${base}${path}`, { method: 'POST', headers: { Origin: from, 'Content-Type': 'application/json', 'CF-Connecting-IP': address }, body: JSON.stringify({ protocol: 3, passcode, ...input }) });
  const data = await r.json(); assert.equal(r.status, expected, JSON.stringify(data));
  if (from === origin) assert.equal(r.headers.get('Access-Control-Allow-Origin'), origin);
  return data;
}
function socketURL(identity) {
  const url = new URL(`${base}/rooms/${identity.code}/socket`); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = new URLSearchParams({ id: identity.id, token: identity.token }); return url;
}
async function connect(identity, address = ip, prefix = '') {
  const url = socketURL(identity);
  url.pathname = prefix + url.pathname;
  const ws = new WebSocket(url, { origin, headers: { 'CF-Connecting-IP': address } }); sockets.push(ws); ws.messages = [];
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
// 三个真实客户端只凭各自收到的手牌和合法操作打到结算，不修改裁判数据。
async function playThree() {
  const address = '192.0.2.231';
  const create = path => post(path, { name: '  ' }, 200, origin, address);
  const host = await create('/rooms');
  const join = () => create('/rooms/' + host.code + '/join');
  const seats = [host, await join(), await join()];
  const peers = new Map();
  for (const seat of seats) peers.set(seat.id, await connect(seat, address));
  const room = await wait(peers.get(host.id), m => m.members?.length === 3 && m.members.every(p => p.online));
  const act = (actor, kind, revision, cardId) => send(peers.get(actor), {
    type: 'command', command: { id: crypto.randomUUID(), revision, kind, cardId }
  });
  for (const seat of seats) act(seat.id, 'ready', room.revision);
  const ready = await wait(peers.get(host.id), m => m.canStart);
  act(host.id, 'start', ready.revision);

  assert.deepEqual(room.members.map(p => p.name), ['玩家1', '玩家2', '玩家3']);
  let previous = ready.revision;
  for (let step = 0; step < 600; step++) {
    const states = await Promise.all([...peers.values()].map(ws => wait(ws, m => m.game && m.revision > previous)));
    const { game, revision } = states[0];
    for (const m of states) {
      assert.equal(m.revision, revision);
      assert.equal(m.game.turn, game.turn);
      assert.equal(m.game.phase, game.phase);
      assert.equal(m.game.paused, false);
      assert.deepEqual(m.game.rankings, game.rankings);
      assert.deepEqual(m.game.counts, game.counts);
      assert.equal(m.game.currentBy, game.currentBy);
      assert.equal(m.game.previousBy, game.previousBy);
      assert.equal(m.game.hand.length, game.counts[m.self]);
      if (m.self !== game.turn) assert.deepEqual(m.game.legal, []);
    }
    if (game.finished) {
      assert.equal(game.turn, null);
      const [first, second, third] = game.rankings;
      assert.equal(game.counts[first], 0);
      assert.ok(game.counts[second] > 0 && game.counts[second] <= game.counts[third]);
      assert.equal(new Set(game.rankings).size, 3);
      peers.get(first).close();
      const others = seats.filter(p => p.id !== first);
      for (const p of others) await wait(peers.get(p.id), m => m.members.some(s => s.id === first && !s.online));
      const returning = await connect(seats.find(s => s.id === first), address);
      peers.set(first, returning);
      const restored = await wait(returning, m => m.synced);
      assert.deepEqual(restored.game.rankings, game.rankings);
      assert.equal(restored.game.hand.length, 0);
      assert.equal(restored.game.turn, game.turn);
      send(peers.get(host.id), { type: 'close' });
      console.log('PASS: 三人真实对局，首位出完即结算，重连后排名一致，三端名次、回合及手牌数一致。');
      return;
    }
    assert.deepEqual(game.rankings, []);
    const { legal, phase } = states.find(m => m.self === game.turn).game;
    previous = revision;
    act(game.turn, legal.length ? 'play' : phase === 'start' ? 'draw' : 'end', revision, legal[0]);
  }
  assert.fail('三人牌局未结算');
}

// Exercise the dessert namespace with independent sockets, including a mid-turn reconnect.
async function playDessert() {
  const address = '192.0.2.237';
  const create = (path, expected=200) => post(path, {}, expected, origin, address);
  const host = await create('/dessert/rooms');
  const path = '/dessert/rooms/' + host.code + '/join';
  const seats = [host, await create(path), await create(path), await create(path)];
  await create(path, 409);
  const peers = await Promise.all(seats.map(seat => connect(seat, address, '/dessert')));
  const full = await wait(peers[0], m => m.members?.length === 4 && m.members.every(p => p.online));
  const act = (i, kind, revision, extra = {}) => send(peers[i], {
    type: 'command', command: {id: crypto.randomUUID(), kind, revision, ...extra}
  });
  peers.forEach((_,i) => act(i, 'ready', full.revision));
  const ready = await wait(peers[0], m => m.canStart);
  act(0, 'start', ready.revision);
  const games = await Promise.all(peers.map(ws => wait(ws, m => m.game)));
  games.forEach(({game:g}, i) => {
    assert.equal(g.players[i].hand.length, i ? 5 : 4);
    assert.equal(g.players[i].hand.includes('万能牌'), i >= 2);
    assert.equal(g.deck.length, 36);
    assert.ok(!Array.isArray(g.deck) && !Array.isArray(g.desserts));
    assert.equal(g.players.filter(p => Array.isArray(p.hand)).length, 1);
  });
  act(1, 'draw', games[1].revision, {slot:'blind'});
  await wait(peers[1], m => m.rejected);
  act(0, 'draw', games[0].revision, {slot:'blind'});
  const first = await wait(peers[0], m => m.game?.drawn === 1);
  const other = await wait(peers[1], m => m.game?.drawn === 1);
  assert.ok(first.lastDraw && !other.lastDraw);
  assert.match(other.log.at(-1), /暗牌$/);
  peers[0].close();
  await wait(peers[1], m => m.paused);
  peers[0] = await connect(host, address, '/dessert');
  const restored = await wait(peers[0], m => m.synced);
  assert.deepEqual(restored.game, first.game);
  act(0, 'draw', restored.revision, {slot:'blind'});
  await wait(peers[1], m => m.game?.turn === 1);
  send(peers[0], {type:'close'});
  await wait(peers[1], m => m.type === 'closed');
  console.log('PASS: 甜点四人建房、私有手牌、越权拒绝、半回合断线恢复与解散。');
}

try {
  const health = await (await fetch(`${base}/health`)).json(); assert.equal(health.protocol, 3); assert.equal(health.configured, true);
  await post('/rooms', {}, 403, 'https://untrusted.example');
  await post('/rooms', { passcode: undefined }, 403);
  await post('/rooms', { passcode: 'wrong-password' }, 403);
  await post('/rooms', { protocol: 2 }, 426);
  await post('/rooms', { city: 'unknown' }, 400);
  const h = await post('/rooms', { name: '测试房主' }); assert.equal(h.city, 'beijing'); assert.match(h.code, /^\d{6}$/); const host = await connect(h);
  await post(`/rooms/${h.code}/join`, { passcode: 'wrong-password' }, 403);
  const members = await Promise.all(Array.from({ length: 4 }, (_, i) => post(`/rooms/${h.code}/join`, { name: `测试朋友${i + 1}` })));
  const guests = []; for (const m of members) guests.push(await connect(m));
  await post(`/rooms/${h.code}/join`, { name: '第六人' }, 409);
  const roster = await wait(host, m => m.type === 'state' && m.members.length === 5 && m.members.every(p => p.online));
  assert.equal(JSON.stringify(roster).includes('token'), false); assert.equal(JSON.stringify(roster).includes(passcode), false);
  const command = (ws, kind, revision, extra = {}) => {
    const cmd = { id: crypto.randomUUID(), revision, kind, ...extra };
    send(ws, { type: 'command', command: cmd });
    return cmd.id;
  };
  const spoof = { type: 'state', self: members[0].id, host: h.id, revision: 999, game: { hand: ['private'] } };
  send(host, { type: 'relay', to: members[0].id, data: spoof });
  send(host, spoof);
  send(guests[0], { type: 'remove', id: members[1].id });
  const badStart = command(host, 'start', roster.revision);
  assert.ok((await wait(host, m => m.ack === badStart)).rejected);
  for (const ws of [host, ...guests]) command(ws, 'ready', roster.revision);
  const ready = await wait(host, m => m.canStart);
  const notHost = command(guests[0], 'start', ready.revision, { actor: h.id });
  assert.ok((await wait(guests[0], m => m.ack === notHost)).rejected);
  command(host, 'start', ready.revision);
  const first = await wait(host, m => m.game);
  assert.equal(first.game.turn, h.id);
  const privateStates = await Promise.all(guests.map(ws => wait(ws, m => m.game)));
  const dealt = [first, ...privateStates];
  for (const [i, m] of dealt.entries()) {
    assert.equal(m.self, [h,...members][i].id); assert.equal(m.game.hand.length, 8);
    for (const key of ['deck','table','hands']) assert.equal(m.game[key], undefined);
    assert.equal(m.match, undefined); assert.equal(m.seen, undefined);
  }
  assert.equal(new Set(dealt.flatMap(m => m.game.hand.map(c => c.id))).size,40);
  const impersonate = command(guests[0], 'draw', first.revision, { actor: h.id });
  assert.ok((await wait(guests[0], m => m.ack === impersonate)).rejected);
  await rejectedSocket({ ...h, token: 'wrong' });
  const other = await post('/rooms', { name: '另一房间' }); const outsider = await connect(other);
  await rejectedSocket({ ...other, code: h.code });
  send(host, { type: 'relay', to: other.id, data: { ...spoof, self: other.id } });
  await post(`/rooms/${h.code}/join`, { name: '开局后加入' }, 409);
  const resumed = await post(`/rooms/${h.code}/join`, { ...members[0], resume: true });
  const restored = await connect(resumed);
  assert.deepEqual((await wait(restored, m => m.synced)).game, privateStates[0].game);
  send(host, { type: 'ping' }); await wait(host, m => m.type === 'pong');
  assert.equal(outsider.messages.some(m => m.type === 'relay' || m.game), false);
  assert.equal(guests.some(ws => ws.messages.some(m => m.type === 'relay' || m.revision === 999)), false);
  send(host, { type: 'close' }); await wait(restored, m => m.type === 'closed'); await post(`/rooms/${h.code}/join`, {}, 404);
  // 超大消息在解析前关闭；另一连接验证消息洪泛限制。
  const bigClosed = new Promise(resolve => outsider.once('close', resolve)); outsider.send('x'.repeat(128 * 1024 + 1));
  assert.equal(await bigClosed, 1009);
  const flooding = await connect(other); const floodClosed = new Promise(resolve => flooding.once('close', resolve));
  for (let i = 0; i < 110; i++) send(flooding, { type: 'unknown' });
  assert.equal(await floodClosed, 4008);
  const rateIP = `198.51.100.${1 + Math.floor(Math.random() * 200)}`;
  for (let i = 0; i < 31; i++) await post('/rooms', { passcode: 'wrong-password' }, i < 30 ? 403 : 429, origin, rateIP);
  console.log('PASS: 真实 Worker 口令、CORS、五人上限、身份防冒用、服务端裁判、拒绝伪造局面、跨房间隔离、锁房重连、大小和频率限制。');

  await playDessert();
  await playThree();

  // 五个客户端均不加载游戏引擎，只有 Worker 发牌和裁决。
  const source = readFileSync(new URL('../../metro_wander/room_link.mjs', import.meta.url), 'utf8').replace(/export /g, '');
  const states = new Map();
  for (let i = 0; i < 5; i++) {
    const storage = new Map(); const clientIP = `203.0.113.${1 + i}`;
    const context = vm.createContext({ URL, URLSearchParams, AbortSignal, setTimeout, clearTimeout, setInterval, clearInterval,
      sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
      WebSocket: class extends WebSocket { constructor(url) { super(url, { origin, headers: { 'CF-Connecting-IP': clientIP } }); } },
      fetch: (url, init) => fetch(url, { ...init, headers: { ...init.headers, Origin: origin, 'CF-Connecting-IP': clientIP } })
    });
    const Link = vm.runInContext(`${source}\nRoomLink;`, context);
    const link = new Link(base, {
      state(m) { states.set(link.self, m); }
    });
    links.push(link); await link.open(`真实玩家${i}`, i ? links[0].identity.code : undefined, passcode, false, i ? 'beijing' : 'chengdu');
    assert.equal(link.identity.city, 'chengdu');
    await until(() => states.has(link.self), '首次状态同步');
  }
  const [hostLink, guest] = links;
  await post(`/rooms/${hostLink.identity.code}/join`, {}, 426);
  const synced = () => links.every(l => states.get(l.self)?.revision === hostLink.room.revision);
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
  for (const link of links) command(link.socket, 'ready', link.room.revision);
  await until(() => hostLink.room.canStart && synced(), '全员准备');
  command(hostLink.socket, 'start', hostLink.room.revision);
  await until(() => hostLink.room.game && synced(), '开局');
  const deck = new Map(chengduData.stations.filter(s => s.cardmode).map(s => [s.name, s.lines]));
  for (const link of links) {
    const { current, hand } = link.room.game;
    for (const card of [current, ...hand]) {
      if (card.type === 'station') assert.deepEqual([...card.lines], deck.get(card.name), card.name);
    }
    const cmd = { id: crypto.randomUUID(), revision: link.room.revision, kind: 'draw' };
    link.signal({ type: 'command', command: cmd });
    await until(() => link.room.ack === cmd.id && synced(), '轮流摸牌');
    assert.equal(link.room.game.hand.length, 9);
    link.signal({ type: 'command', command: cmd });
    await until(() => link.room.rejected, '拒绝重复操作');
    assert.equal(link.room.game.hand.length, 9);
  }
  const before = JSON.stringify(hostLink.room.game);
  hostLink.socket.close();
  await until(() => guest.room.game.paused, '轮到离线房主立即等待');
  await until(() => hostLink.connected && !guest.room.game.paused && synced(), '房主自动恢复', 8000);
  assert.equal(JSON.stringify(hostLink.room.game), before);
  guest.socket.close();
  await until(() => !hostLink.online(guest.self), '客人暂离');
  assert.equal(hostLink.room.game.paused, false);
  await until(() => guest.connected && synced() && hostLink.online(guest.self), '客人自动恢复', 8000);
  assert.equal(JSON.stringify(hostLink.room.game), before);
  console.log('PASS: 成都房间五客户端跨城市加入、轮流行动、重复命令过滤、房主和客人重连保留原局面。');

  command(hostLink.socket, 'draw', hostLink.room.revision);
  await until(() => guest.room.game.turn === guest.self && synced(), '轮到客人');
  const savedHost = hostLink.identity;
  hostLink.stop();
  await until(() => !guest.online(savedHost.id), '房主离线');
  command(guest.socket, 'draw', guest.room.revision);
  await until(() => guest.room.game.turn === links[2].self, '房主离线后仍能行动');
  assert.equal(guest.room.game.paused, false);
  await until(() => guest.room.game.paused, '实测 30 秒宽限期到期自动暂停', 38000);
  const resumeHost = await post(`/rooms/${savedHost.code}/join`, { ...savedHost, resume: true });
  assert.equal(resumeHost.city, 'chengdu');
  const back = await connect(resumeHost);
  const current = await wait(back, m => m.synced);
  assert.equal(current.game.hand.length, 10); assert.equal(current.game.turn, links[2].self);
  await until(() => !guest.room.game.paused, '恢复原房主');
  send(back, { type: 'close' });
  console.log('PASS: 房主离线后客人仍可出手，30 秒宽限结束自动暂停，原座位恢复后继续。');
} finally {
  for (const link of links) link.stop();
  for (const ws of sockets) ws.terminate();
}
