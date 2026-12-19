// 每个房间由独立的 Durable Object 串行裁决。浏览器只能提交自己的操作。
import { DessertMatch } from '../../dessert_master/room_match.mjs';
import { RoomMatch } from '../../metro_wander/room_match.mjs';
import { getMetroData } from '../../metro_wander/metro_data.js';
const PROTOCOL = 3;
const json = (value, status = 200) => Response.json(value, { status });
const id = () => crypto.randomUUID();
function label(value, members = []) {
  const name = String(value || '').trim().slice(0, 16);
  if (name) return name;
  let number = 1;
  while (members.some(p => p.name === '玩家' + number)) number++;
  return '玩家' + number;
}
const TTL = 12 * 60 * 60 * 1000;
const MAX_MESSAGE = 128 * 1024;
const configured = env => typeof env.FAMILY_PASSCODE === 'string' && env.FAMILY_PASSCODE.trim().length >= 8 && env.FAMILY_PASSCODE.length <= 128;
async function sameSecret(a, b) {
  const digest = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  const left = new Uint8Array(x), right = new Uint8Array(y);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return difference === 0;
}
function send(ws, value) { try { ws.send(JSON.stringify(value)); } catch { /* socket may be closing */ } }
async function body(request) {
  if (!request.body) return {};
  const reader = request.body.getReader(), decoder = new TextDecoder();
  let raw = '', size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4000) { await reader.cancel(); throw new Error('请求过大'); }
    raw += decoder.decode(value, { stream: true });
  }
  return JSON.parse(raw + decoder.decode() || '{}');
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    if (url.pathname === '/health' && request.method === 'GET') return json({ ok: true, protocol: PROTOCOL, configured: configured(env) });
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
    if (!origin || !allowed.includes(origin)) return json({ error: '此网页尚未获准连接，请配置 ALLOWED_ORIGINS' }, 403);
    const cors = { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let response;
    try {
      const dessert = url.pathname.startsWith('/dessert/');
      const namespace = dessert ? 'dessert' : 'room';
      const pathname = dessert ? url.pathname.slice('/dessert'.length) : url.pathname;
      const path = pathname.match(/^\/rooms\/(\d{6})\/(join|socket)$/);
      const create = pathname === '/rooms' && request.method === 'POST';
      const join = path?.[2] === 'join' && request.method === 'POST';
      const socket = path?.[2] === 'socket' && request.method === 'GET';
      if (!create && !join && !socket) return new Response(JSON.stringify({ error: '接口不存在' }), { status: 404, headers: { ...cors, 'Content-Type': 'application/json' } });
      // 创建、加入、WebSocket 握手共用 IP 限流，包含口令错误的请求。
      {
        const address = request.headers.get('CF-Connecting-IP') || 'local';
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address)))].map(x => x.toString(16).padStart(2, '0')).join('');
        const limiter = env.ROOMS.get(env.ROOMS.idFromName(`rate:${hash}`));
        const limit = await limiter.fetch('https://room/rate', { method: 'POST' });
        if (!limit.ok) return new Response(limit.body, { status: limit.status, headers: { ...cors, 'Content-Type': 'application/json' } });
      }
      let input;
      if (create || join) {
        input = await body(request);
        if (input?.protocol !== PROTOCOL) return new Response(JSON.stringify({ error: '游戏已更新，请刷新网页后重试。' }), { status: 426, headers: { ...cors, 'Content-Type': 'application/json' } });
        if (input.city !== undefined && !['beijing', 'chengdu'].includes(input.city)) {
          return new Response(JSON.stringify({ error: '不支持这个城市，请重新选择。' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
        }
        const secret = env.FAMILY_PASSCODE;
        if (!configured(env)) {
          return new Response(JSON.stringify({ error: '家庭口令尚未配置，请维护者运行 npm run setup:online 完成设置。' }), { status: 503, headers: { ...cors, 'Content-Type': 'application/json' } });
        }
        if (typeof input.passcode !== 'string' || input.passcode.length > 128 || !await sameSecret(input.passcode, secret)) {
          return new Response(JSON.stringify({ error: '家庭口令不正确，请向家人确认。' }), { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } });
        }
      }
      if (create) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
          const room = env.ROOMS.get(env.ROOMS.idFromName(`${namespace}:${code}`));
          response = await room.fetch('https://room/create', { method: 'POST', body: JSON.stringify({ code, dessert, name: input.name, city: input.city || 'beijing' }) });
          if (response.status !== 409) break;
        }
      } else {
        const room = env.ROOMS.get(env.ROOMS.idFromName(`${namespace}:${path[1]}`));
        const target = new URL(`https://room/${path[2]}`); target.search = url.search;
        // 家庭口令只在入口校验，不转存到房间或透传给其他玩家。
        response = await room.fetch(join ? new Request(target, { method: 'POST', body: JSON.stringify({ city: input.city, name: input.name, id: input.id, token: input.token, resume: input.resume === true }) }) : new Request(target, request));
      }
    } catch { response = json({ error: '请求格式错误或服务暂不可用' }, 400); }
    if (response.status === 101) return response;
    return new Response(response.body, { status: response.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
};
export class SignalRoom {
  constructor(ctx) {
    this.ctx = ctx;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
  }
  async fetch(request) {
    const url = new URL(request.url);
    // 串行完成成员增删与锁房，防止同时加入超过五人或开局瞬间加入。
    return this.ctx.blockConcurrencyWhile(async () => {
      if (url.pathname === '/rate') {
        const now = Date.now(), old = await this.ctx.storage.get('rate');
        const rate = old && now - old.at < 60000 ? old : { at: now, count: 0 };
        if (rate.count >= 30) return json({ error: '操作过于频繁，请稍后重试' }, 429);
        rate.count++; await this.ctx.storage.put('rate', rate); await this.ctx.storage.setAlarm(now + 120000);
        return json({ ok: true });
      }
      let room = await this.ctx.storage.get('room');
      if (room && room.expires <= Date.now()) { await this.expire(); room = null; }
      if (url.pathname === '/create') {
        if (room) return json({ error: '房间码已占用' }, 409);
        const input = await body(request), host = { id: id(), token: id(), name: label(input.name) };
        room = { protocol: PROTOCOL, dessert: input.dessert === true, city: input.city, code: input.code, host: host.id, members: [host], locked: false, expires: Date.now() + TTL };
        await this.ctx.storage.put('room', room); await this.ctx.storage.setAlarm(room.expires);
        return json({ protocol: PROTOCOL, city: room.city, code: room.code, id: host.id, token: host.token, host: host.id });
      }
      if (!room) return json({ error: '房间不存在或已过期' }, 404);
      if (room.protocol !== PROTOCOL) return json({ error: '这是旧版房间，请房主刷新网页并创建新房间。' }, 409);
      // 旧版房间没有城市字段，继续沿用原来的北京牌库。
      room.city ??= 'beijing';
      if (url.pathname === '/join') {
        const input = await body(request);
        if (room.city === 'chengdu' && !input.city) return json({ error: '这是成都地铁房间，请刷新网页更新后再加入。' }, 426);
        const existing = room.members.find(m => m.id === input.id && m.token === input.token);
        if (existing) return json({ protocol: PROTOCOL, city: room.city, code: room.code, id: existing.id, token: existing.token, host: room.host });
        if (input.resume) return json({ error: '原座位已失效，请重新加入房间。' }, 409);
        if (room.locked) return json({ error: '本房间已开局，请等待房主创建新房间' }, 409);
        const capacity = room.dessert ? 4 : 5;
        if (room.members.length >= capacity) return json({ error: `房间已满（最多 ${capacity} 人）` }, 409);
        const member = { id: id(), token: id(), name: label(input.name, room.members) };
        room.members.push(member);
        await this.update(room);
        return json({ protocol: PROTOCOL, city: room.city, code: room.code, id: member.id, token: member.token, host: room.host });
      }
      if (url.pathname === '/socket') {
        const member = room.members.find(m => m.id === url.searchParams.get('id') && m.token === url.searchParams.get('token'));
        if (!member || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ error: '连接身份无效' }, 403);
        for (const old of this.ctx.getWebSockets()) {
          if (old.deserializeAttachment()?.id !== member.id) continue;
          old.serializeAttachment(null);
          if (old.readyState === 1) old.close(4001, 'replaced');
        }
        const pair = new WebSocketPair(), [client, server] = Object.values(pair);
        this.ctx.acceptWebSocket(server);
        server.serializeAttachment({ id: member.id, window: Date.now(), count: 0 });
        await this.update(room, server);
        return new Response(null, { status: 101, webSocket: client });
      }
      return json({ error: '接口不存在' }, 404);
    });
  }
  // 调用方持有 blockConcurrencyWhile。每次从已提交的存档恢复，休眠和实例重启不影响局面。
  async update(room, requester = null, message = null, alarm = false) {
    const online = new Map();
    for (const socket of this.ctx.getWebSockets()) {
      const seat = socket.deserializeAttachment()?.id;
      if (socket.readyState === 1 && room.members.some(m => m.id === seat)) online.set(seat, socket);
    }
    const actor = requester?.deserializeAttachment()?.id;
    if (requester && online.get(actor) !== requester) return;
    const match = room.dessert ? DessertMatch.restore(room.host, room.match) : RoomMatch.restore(getMetroData(room.city).stations, room.host, room.match);
    const previousDeadline = match.nextDeadline;
    const removing = message?.type === 'remove' && actor === room.host && !room.locked && message.id !== actor;
    if (removing) {
      room.members = room.members.filter(m => m.id !== message.id);
      online.delete(message.id);
    }
    const changed = match.roster(room.members.map(({ id, name }) => ({ id, name, online: online.has(id) })));
    const cmd = message?.type === 'command' ? message.command : null;
    const accepted = cmd && match.apply(actor, cmd);
    if (changed || accepted) {
      room.match = match.save();
      room.locked = !!match.game;
      // 同一笔写入同时保存锁房状态、操作去重记录与牌局，写入成功后才发送结果。
      await this.ctx.storage.put('room', room);
    }
    if (alarm || previousDeadline !== match.nextDeadline) {
      await this.ctx.storage.setAlarm(Math.min(room.expires, match.nextDeadline));
    }
    if (removing) {
      for (const socket of this.ctx.getWebSockets()) {
        if (socket.readyState === 1 && socket.deserializeAttachment()?.id === message.id) {
          send(socket, { type: 'removed' }); socket.close(4003, 'removed');
        }
      }
    }
    for (const [seat, socket] of online) {
      const mine = requester === socket;
      if (!changed && !accepted && !mine) continue;
      if (!changed && message?.type === 'sync' && message.revision === match.revision) continue;
      const snapshot = match.snapshot(seat);
      if (!snapshot) continue;
      if (mine && cmd) { snapshot.ack = cmd.id; snapshot.rejected = !accepted; }
      if (mine && (!message || message.type === 'sync')) snapshot.synced = true;
      send(socket, snapshot);
    }
  }
  async webSocketMessage(ws, raw) {
    if (ws.readyState !== 1) return;
    if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > MAX_MESSAGE) { ws.close(1009, 'too large'); return; }
    const attachment = ws.deserializeAttachment();
    if (!attachment) return;
    if (Date.now() - attachment.window > 10000) { attachment.window = Date.now(); attachment.count = 0; }
    attachment.count++; ws.serializeAttachment(attachment);
    if (attachment.count > 100) { ws.close(4008, 'rate limit'); return; }
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m?.type === 'ping') { send(ws, { type: 'pong' }); return; }
    if (!['command', 'sync', 'remove', 'close'].includes(m?.type)) return;
    if (m.type === 'command') {
      const cmd = m.command;
      if (!cmd || typeof cmd.id !== 'string' || !cmd.id || cmd.id.length > 100 ||
          !Number.isSafeInteger(cmd.revision) || !['ready', 'start', 'play', 'draw', 'end'].includes(cmd.kind) ||
          (cmd.kind === 'play' && !Number.isSafeInteger(cmd.cardId))) return;
    }
    await this.ctx.blockConcurrencyWhile(async () => {
      if (ws.readyState !== 1 || !ws.deserializeAttachment()) return;
      const room = await this.ctx.storage.get('room');
      if (!room || room.expires <= Date.now()) return this.expire();
      if (room.protocol !== PROTOCOL) { ws.close(4004, 'upgrade'); return; }
      if (m.type === 'close') {
        if (attachment.id === room.host) await this.expire();
        return;
      }
      await this.update(room, ws, m);
    });
  }
  async webSocketClose(ws, code) {
    try { ws.close(code === 1000 ? 1000 : 4000, 'closed'); } catch { /* closed already */ }
    await this.ctx.blockConcurrencyWhile(async () => {
      const room = await this.ctx.storage.get('room');
      if (room?.protocol === PROTOCOL) await this.update(room);
    });
  }
  async webSocketError(ws) { await this.webSocketClose(ws, 4000); }
  async expire() {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState === 1) { send(ws, { type: 'closed' }); ws.close(4004, 'room expired'); }
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      const room = await this.ctx.storage.get('room');
      if (!room || room.expires <= Date.now()) return this.expire();
      if (room.protocol === PROTOCOL) await this.update(room, null, null, true);
      else await this.ctx.storage.setAlarm(room.expires);
    });
  }
}
