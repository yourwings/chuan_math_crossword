import { LanPeer, newId } from './lan_peer.mjs';

export function serviceURL(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('连接服务须使用 HTTPS（本机测试可使用 HTTP）');
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('请输入连接服务的根地址，不含路径或参数');
  return url.origin;
}
export class RoomLink {
  constructor(url, hooks = {}) {
    this.url = serviceURL(url);
    if (globalThis.isSecureContext === false) throw new Error('设备直连需要安全网页，请使用已部署的 HTTPS 页面（本机可用 localhost）');
    if (!globalThis.RTCPeerConnection) throw new Error('此浏览器未提供 WebRTC 设备直连功能，请换用支持此功能的 Safari、Chrome 或 Edge 普通页面');
    this.hooks = hooks; this.peers = new Map(); this.stopped = false;
  }
  get host() { return this.identity?.id === this.identity?.host; }
  get self() { return this.identity?.id; }
  get connected() { return this.socket?.readyState === 1; }
  async open(name, code) {
    let saved = {};
    const key = `metro-room:${this.url}:${code}`;
    if (code) { try { saved = JSON.parse(sessionStorage.getItem(key) || '{}'); } catch {} }
    const res = await fetch(`${this.url}/rooms${code ? `/${code}/join` : ''}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, ...saved }), signal: AbortSignal.timeout(15000) });
    const data = await res.json(); if (!res.ok) throw new Error(data.error || '连接服务暂不可用');
    this.identity = data;
    if (!this.host) { try { sessionStorage.setItem(key, JSON.stringify({ id: data.id, token: data.token })); } catch {} }
    this.hooks.identity?.(data); this.connect();
    this.pulse = setInterval(() => this.tick(), 3000);
  }
  connect() {
    if (this.stopped) return;
    const url = new URL(`${this.url}/rooms/${this.identity.code}/socket`);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = new URLSearchParams({ id: this.self, token: this.identity.token });
    const ws = this.socket = new WebSocket(url); this.lastSignal = Date.now();
    ws.onopen = () => { this.hooks.status?.('房间服务已连接，正在连接朋友…'); this.signal({ type: 'sync' }); };
    ws.onmessage = e => {
      if (ws !== this.socket || this.stopped) return;
      this.lastSignal = Date.now();
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'room') {
        this.room = m; this.hooks.roster?.(m);
        for (const [id] of this.peers) if (!m.members.some(p => p.id === id)) this.drop(id);
        if (this.host) for (const p of m.members) if (p.id !== this.self && p.online && !this.peers.has(p.id)) this.offer(p.id);
      } else if (m.type === 'signal') this.incoming(m).catch(error => this.hooks.status?.(error.message || '直连未成功，正在重试；请确认同一 Wi-Fi 允许设备互访。', true));
      else if (m.type === 'locked') this.hooks.locked?.(m.requestId);
      else if (['closed', 'removed'].includes(m.type)) {
        this.stop(); this.hooks.closed?.(m.type === 'removed' ? '房主已移除此座位，请刷新后重新加入。' : '房间已关闭或到期，请重新创建房间。');
      }
    };
    ws.onclose = e => {
      if (ws !== this.socket || this.stopped) return;
      if ([4001,4003,4004].includes(e.code)) { this.stop(); this.hooks.closed?.('房间已关闭，或此座位已在另一个页面连接。'); return; }
      this.hooks.status?.('房间服务暂时断开，正在重连…', true);
      this.reconnect = setTimeout(() => this.connect(), 2500);
    };
    ws.onerror = () => this.hooks.status?.('暂时无法连接房间服务，请检查网络和服务地址。', true);
  }
  signal(message) { if (!this.connected) return false; this.socket.send(JSON.stringify(message)); return true; }
  drop(id) {
    const old = this.peers.get(id); if (!old) return;
    this.peers.delete(id); old.peer.close(); this.hooks.peer?.(id, false);
  }
  make(id, nonce) {
    this.drop(id);
    const entry = { nonce, online: false, heard: Date.now(), created: Date.now() };
    const peer = new LanPeer({
      onMessage: m => {
        if (this.peers.get(id) !== entry) return;
        entry.heard = Date.now();
        if (m?.type === 'ping') { peer.send({ type: 'pong' }); return; }
        if (m?.type === 'pong') return;
        this.hooks.message?.(id, m);
      },
      onStatus: status => {
        if (this.peers.get(id) !== entry) return;
        if (status === 'connected') { entry.online = true; entry.heard = Date.now(); this.hooks.peer?.(id, true); peer.send({ type: 'hello' }); }
        else if (['failed','closed','disconnected','timeout'].includes(status)) this.drop(id);
      }
    });
    entry.peer = peer; this.peers.set(id, entry); return entry;
  }
  async offer(id) {
    try {
      const entry = this.make(id, newId()); const data = await entry.peer.offer();
      if (this.peers.get(id) !== entry) return;
      this.signal({ type: 'signal', to: id, kind: 'offer', nonce: entry.nonce, data }); entry.peer.watchConnection();
    } catch (error) { this.drop(id); this.hooks.status?.(error.message || '直连失败，正在重试。请使用同一 Wi-Fi，关闭访客网络隔离。', true); }
  }
  async incoming(m) {
    if (!this.room?.members.some(p => p.id === m.from)) return;
    if (this.host) {
      if (m.kind === 'retry') { if (!this.peers.has(m.from)) this.offer(m.from); }
      else if (m.kind === 'answer') {
        const entry = this.peers.get(m.from);
        if (entry?.nonce === m.nonce) await entry.peer.accept(m.data);
      }
    } else if (m.from === this.identity.host && m.kind === 'offer') {
      const entry = this.make(m.from, m.nonce);
      const data = await entry.peer.answer(m.data);
      if (this.peers.get(m.from) === entry) this.signal({ type: 'signal', to: m.from, kind: 'answer', nonce: m.nonce, data });
    }
  }
  send(id, value) { return this.peers.get(id)?.peer.send(value) || false; }
  online(id) { return id === this.self || !!this.peers.get(id)?.online; }
  tick() {
    if (this.connected) {
      this.signal({ type: 'ping' });
      if (Date.now() - this.lastSignal > 15000) this.socket.close();
    }
    for (const [id, p] of this.peers) {
      if (p.online) { p.peer.send({ type: 'ping' }); if (Date.now() - p.heard > 15000) this.drop(id); }
      else if (Date.now() - p.created > 35000) this.drop(id);
    }
    if (!this.connected || !this.room) return;
    if (this.host) {
      for (const p of this.room.members) if (p.id !== this.self && p.online && !this.peers.has(p.id)) this.offer(p.id);
    } else if (!this.peers.has(this.identity.host)) this.signal({ type: 'signal', to: this.identity.host, kind: 'retry', nonce: newId() });
  }
  stop() {
    this.stopped = true; clearInterval(this.pulse); clearTimeout(this.reconnect);
    for (const [id] of this.peers) this.drop(id);
    this.socket?.close();
  }
}
