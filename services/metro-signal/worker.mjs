// 保存房间成员；只定向转发对局消息，不持久化手牌。房主浏览器负责裁判。
const json = (value, status = 200) => Response.json(value, { status });
const id = () => crypto.randomUUID();
const label = value => String(value || '朋友').trim().slice(0, 16) || '朋友';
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
    if (url.pathname === '/health' && request.method === 'GET') return json({ ok: true, protocol: 2, configured: configured(env) });
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
    if (!origin || !allowed.includes(origin)) return json({ error: '此网页尚未获准连接，请配置 ALLOWED_ORIGINS' }, 403);
    const cors = { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let response;
    try {
      const path = url.pathname.match(/^\/rooms\/(\d{6})\/(join|socket)$/);
      const create = url.pathname === '/rooms' && request.method === 'POST';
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
        if (input?.protocol !== 2) return new Response(JSON.stringify({ error: '游戏已更新，请刷新网页后重试。' }), { status: 426, headers: { ...cors, 'Content-Type': 'application/json' } });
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
          const room = env.ROOMS.get(env.ROOMS.idFromName(`room:${code}`));
          response = await room.fetch('https://room/create', { method: 'POST', body: JSON.stringify({ code, name: label(input.name) }) });
          if (response.status !== 409) break;
        }
      } else {
        const room = env.ROOMS.get(env.ROOMS.idFromName(`room:${path[1]}`));
        const target = new URL(`https://room/${path[2]}`); target.search = url.search;
        // 家庭口令只在入口校验，不转存到房间或透传给其他玩家。
        response = await room.fetch(join ? new Request(target, { method: 'POST', body: JSON.stringify({ name: input.name, id: input.id, token: input.token }) }) : new Request(target, request));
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
        room = { protocol: 2, code: input.code, host: host.id, members: [host], locked: false, expires: Date.now() + TTL };
        await this.ctx.storage.put('room', room); await this.ctx.storage.setAlarm(room.expires);
        return json({ protocol: 2, code: room.code, id: host.id, token: host.token, host: host.id });
      }
      if (!room) return json({ error: '房间不存在或已过期' }, 404);
      if (room.protocol !== 2) return json({ error: '这是旧版房间，请房主刷新网页并创建新房间。' }, 409);
      if (url.pathname === '/join') {
        const input = await body(request);
        const existing = room.members.find(m => m.id === input.id && m.token === input.token);
        if (existing) return json({ protocol: 2, code: room.code, id: existing.id, token: existing.token, host: room.host });
        if (room.locked) return json({ error: '本房间已开局，请等待房主创建新房间' }, 409);
        if (room.members.length >= 5) return json({ error: '房间已满（最多 5 人）' }, 409);
        const member = { id: id(), token: id(), name: label(input.name) };room.members.push(member);
        await this.ctx.storage.put('room', room);this.broadcast(room);
        return json({ protocol: 2, code: room.code, id: member.id, token: member.token, host: room.host });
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
    if (ws.readyState !== 1) return;
    if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > MAX_MESSAGE) { ws.close(1009, 'too large'); return; }
    const attachment = ws.deserializeAttachment();
    if (!attachment) return;
    if (Date.now() - attachment.window > 10000) { attachment.window = Date.now(); attachment.count = 0; }
    attachment.count++;ws.serializeAttachment(attachment);
    if (attachment.count > 100) { ws.close(4008, 'rate limit'); return; }
    let m;try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.type === 'ping') { send(ws, { type: 'pong' });return; }
    await this.ctx.blockConcurrencyWhile(async () => {
      const room = await this.ctx.storage.get('room');
      if (!room || room.expires <= Date.now()) { await this.expire();return; }
      const from = attachment.id;
      if (!room.members.some(p => p.id === from)) return;
      if (m.type === 'relay') {
        const target = room.members.find(p => p.id === m.to);
        if (!target || target.id === from || !m.data || typeof m.data !== 'object') return;
        let data;
        if (from === room.host) {
          if (m.data.type !== 'state' || m.data.self !== target.id || m.data.host !== room.host || !Number.isSafeInteger(m.data.revision)) return;
          data = m.data;
        } else {
          if (target.id !== room.host) return;
          if (m.data.type === 'hello') data = { type: 'hello' };
          else if (m.data.type === 'command') {
            const cmd = m.data.command;
            if (!cmd || typeof cmd.id !== 'string' || cmd.id.length > 100 || !Number.isSafeInteger(cmd.revision) || !['ready', 'start', 'play', 'draw', 'end'].includes(cmd.kind)) return;
            if (cmd.kind === 'play' && !Number.isSafeInteger(cmd.cardId)) return;
            data = { type: 'command', command: { id: cmd.id, revision: cmd.revision, kind: cmd.kind, ...(cmd.kind === 'play' ? { cardId: cmd.cardId } : {}) } };
          } else return;
        }
        for (const socket of this.ctx.getWebSockets()) if (socket.readyState === 1 && socket.deserializeAttachment()?.id === target.id) send(socket, { type: 'relay', from, data });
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
