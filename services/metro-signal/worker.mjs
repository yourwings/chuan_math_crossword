// 只保存房间成员与转发 WebRTC 信令，禁止转发游戏状态和手牌。
const json = (value, status = 200) => Response.json(value, { status });
const id = () => crypto.randomUUID();
const label = value => String(value || '朋友').trim().slice(0, 16) || '朋友';
const TTL = 12 * 60 * 60 * 1000;
function send(ws, value) { try { ws.send(JSON.stringify(value)); } catch { /* socket may be closing */ } }
async function body(request) {
  const raw = await request.text();
  if (raw.length > 4000) throw new Error('请求过大');
  return JSON.parse(raw || '{}');
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    if (url.pathname === '/health' && request.method === 'GET') return json({ ok: true, protocol: 1 });
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
    if (!origin || !allowed.includes(origin)) return json({ error: '此网页尚未获准连接，请配置 ALLOWED_ORIGINS' }, 403);
    const cors = { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let response;
    try {
      if (request.method === 'POST') {
        const address = request.headers.get('CF-Connecting-IP') || 'local';
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address)))].map(x => x.toString(16).padStart(2, '0')).join('');
        const limiter = env.ROOMS.get(env.ROOMS.idFromName(`rate:${hash}`));
        const limit = await limiter.fetch('https://room/rate', { method: 'POST' });
        if (!limit.ok) return new Response(limit.body, { status: limit.status, headers: { ...cors, 'Content-Type': 'application/json' } });
      }
      if (url.pathname === '/rooms' && request.method === 'POST') {
        const input = await body(request);
        for (let attempt = 0; attempt < 5; attempt++) {
          const code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
          const room = env.ROOMS.get(env.ROOMS.idFromName(`room:${code}`));
          response = await room.fetch('https://room/create', { method: 'POST', body: JSON.stringify({ code, name: label(input.name) }) });
          if (response.status !== 409) break;
        }
      } else {
        const path = url.pathname.match(/^\/rooms\/(\d{6})\/(join|socket)$/);
        if (!path || (path[2] === 'join' ? request.method !== 'POST' : request.method !== 'GET')) response = json({ error: '接口不存在' }, 404);
        else {
          const room = env.ROOMS.get(env.ROOMS.idFromName(`room:${path[1]}`));
          const target = new URL(`https://room/${path[2]}`); target.search = url.search;
          response = await room.fetch(new Request(target, request));
        }
      }
    } catch { response = json({ error: '请求格式错误或服务暂不可用' }, 400); }
    if (response.status === 101) return response;
    return new Response(response.body, { status: response.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
};
export class SignalRoom {
  constructor(ctx) { this.ctx = ctx; }
  async fetch(request) {
    const url = new URL(request.url);
    // 串行完成成员增删与锁房，防止同时加入超过五人或开局瞬间加入。
    return this.ctx.blockConcurrencyWhile(async () => {
      if (url.pathname === '/rate') {
        const now = Date.now(), old = await this.ctx.storage.get('rate');
        const rate = old && now - old.at < 60000 ? old : { at: now, count: 0 };
        rate.count++; await this.ctx.storage.put('rate', rate); await this.ctx.storage.setAlarm(now + 120000);
        return rate.count > 30 ? json({ error: '操作过于频繁，请稍后重试' }, 429) : json({ ok: true });
      }
      let room = await this.ctx.storage.get('room');
      if (room && room.expires <= Date.now()) { await this.expire(); room = null; }
      if (url.pathname === '/create') {
        if (room) return json({ error: '房间码已占用' }, 409);
        const input = await body(request), host = { id: id(), token: id(), name: label(input.name) };
        room = { code: input.code, host: host.id, members: [host], locked: false, expires: Date.now() + TTL };
        await this.ctx.storage.put('room', room); await this.ctx.storage.setAlarm(room.expires);
        return json({ code: room.code, id: host.id, token: host.token, host: host.id });
      }
      if (!room) return json({ error: '房间不存在或已过期' }, 404);
      if (url.pathname === '/join') {
        const input = await body(request);
        const existing = room.members.find(m => m.id === input.id && m.token === input.token);
        if (existing) return json({ code: room.code, id: existing.id, token: existing.token, host: room.host });
        if (room.locked) return json({ error: '本房间已开局，请等待房主创建新房间' }, 409);
        if (room.members.length >= 5) return json({ error: '房间已满（最多 5 人）' }, 409);
        const member = { id: id(), token: id(), name: label(input.name) };room.members.push(member);
        await this.ctx.storage.put('room', room);this.broadcast(room);
        return json({ code: room.code, id: member.id, token: member.token, host: room.host });
      }
      if (url.pathname === '/socket') {
        const member = room.members.find(m => m.id === url.searchParams.get('id') && m.token === url.searchParams.get('token'));
        if (!member || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ error: '连接身份无效' }, 403);
        for (const old of this.ctx.getWebSockets()) if (old.deserializeAttachment()?.id === member.id) old.close(4001, 'replaced');
        const pair = new WebSocketPair(), [client, server] = Object.values(pair);
        this.ctx.acceptWebSocket(server);
        server.serializeAttachment({ id: member.id, window: Date.now(), count: 0 });
        this.broadcast(room);
        return new Response(null, { status: 101, webSocket: client });
      }
      return json({ error: '接口不存在' }, 404);
    });
  }
  roster(room) {
    const online = new Set(this.ctx.getWebSockets().filter(w => w.readyState === 1).map(w => w.deserializeAttachment()?.id));
    return { type: 'room', code: room.code, host: room.host, locked: room.locked,
      members: room.members.map(m => ({ id: m.id, name: m.name, online: online.has(m.id) })) };
  }
  broadcast(room) { const value = this.roster(room); for (const ws of this.ctx.getWebSockets()) send(ws, value); }
  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 30000) { ws.close(1009, 'too large'); return; }
    let m;try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const attachment = ws.deserializeAttachment();
    if (!attachment) return;
    if (Date.now() - attachment.window > 10000) { attachment.window = Date.now(); attachment.count = 0; }
    attachment.count++;ws.serializeAttachment(attachment);
    if (attachment.count > 100) { ws.close(4008, 'rate limit'); return; }
    if (m.type === 'ping') { send(ws, { type: 'pong' });return; }
    await this.ctx.blockConcurrencyWhile(async () => {
      const room = await this.ctx.storage.get('room');
      if (!room || room.expires <= Date.now()) { await this.expire();return; }
      const from = attachment.id;
      if (!room.members.some(p => p.id === from)) return;
      if (m.type === 'signal') {
        const target = room.members.find(p => p.id === m.to);
        if (!target || (from !== room.host && target.id !== room.host)) return;
        if (!['offer', 'answer', 'retry'].includes(m.kind) || typeof m.nonce !== 'string' || m.nonce.length > 64) return;
        if (m.kind !== 'retry' && (typeof m.data !== 'string' || m.data.length > 25000)) return;
        for (const socket of this.ctx.getWebSockets()) if (socket.deserializeAttachment()?.id === target.id) send(socket, { type: 'signal', from, kind: m.kind, nonce: m.nonce, data: m.data });
      } else if (m.type === 'lock' && from === room.host) {
        room.locked = true;await this.ctx.storage.put('room', room);this.broadcast(room);send(ws, { type: 'locked', requestId: m.requestId });
      } else if (m.type === 'remove' && from === room.host && !room.locked && m.id !== room.host) {
        room.members = room.members.filter(p => p.id !== m.id);await this.ctx.storage.put('room', room);
        for (const socket of this.ctx.getWebSockets()) if (socket.deserializeAttachment()?.id === m.id) { send(socket, { type: 'removed' });socket.close(4003, 'removed'); }
        this.broadcast(room);
      } else if (m.type === 'close' && from === room.host) await this.expire();
      else if (m.type === 'sync') this.broadcast(room);
    });
  }
  async webSocketClose(ws, code) {
    try { ws.close(code === 1000 ? 1000 : 4000, 'closed'); } catch { /* closed already */ }
    const room = await this.ctx.storage.get('room');if(room)this.broadcast(room);
  }
  async webSocketError(ws) { await this.webSocketClose(ws, 4000); }
  async expire() {
    for (const ws of this.ctx.getWebSockets()) { send(ws, { type: 'closed' });ws.close(4004, 'room expired'); }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
  async alarm() { await this.expire(); }
}
