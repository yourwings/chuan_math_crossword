// 对局与房间管理共用一条 WebSocket；房主仍是唯一裁判。
export function serviceURL(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('连接服务须使用 HTTPS（本机测试可使用 HTTP）');
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('请输入连接服务的根地址，不含路径或参数');
  return url.origin;
}
export class RoomLink {
  constructor(url, hooks = {}) {
    this.url = serviceURL(url); this.hooks = hooks; this.stopped = false;
    this.announced = new Set();
  }
  get host() { return this.identity?.id === this.identity?.host; }
  get self() { return this.identity?.id; }
  get connected() { return this.socket?.readyState === 1; }
  async open(name, code, passcode) {
    let saved = {};
    const key = `metro-room:${this.url}:${code}`;
    if (code) { try { saved = JSON.parse(sessionStorage.getItem(key) || '{}'); } catch { /* private browsing */ } }
    let res;
    try {
      res = await fetch(`${this.url}/rooms${code ? `/${code}/join` : ''}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...saved, name, passcode, protocol: 2 }), signal: AbortSignal.timeout(15000)
      });
    } catch (error) {
      const hostname = new URL(this.url).hostname;
      const timeout = ['TimeoutError', 'AbortError'].includes(error?.name);
      throw new Error(`${timeout ? '连接超时' : '无法连接房间服务'}（${hostname}）。请检查网络或稍后重试。${hostname.endsWith('.workers.dev') ? '若仅开启 VPN 后可用，请维护者改用自有服务域名。' : '若网页正常但仍无法加入，请维护者检查服务域名、证书和网页来源配置。'}`);
    }
    let data;
    try { data = await res.json(); if (!data || typeof data !== 'object') throw new Error('invalid response'); }
    catch { throw new Error(`房间服务未返回有效数据（HTTP ${res.status}），请稍后重试，或请维护者检查服务地址和访问拦截设置。`); }
    if (!res.ok) throw new Error(data.error || '连接服务暂不可用');
    if (data.protocol !== 2) throw new Error('连接服务版本较旧，请维护者更新 Cloudflare 服务后再试。');
    this.identity = data;
    if (!this.host) { try { sessionStorage.setItem(key, JSON.stringify({ id: data.id, token: data.token })); } catch { /* private browsing */ } }
    this.hooks.identity?.(data); this.connect();
    this.pulse = setInterval(() => this.tick(), 15000);
  }
  connect() {
    if (this.stopped) return;
    clearTimeout(this.reconnect);
    const url = new URL(`${this.url}/rooms/${this.identity.code}/socket`);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = new URLSearchParams({ id: this.self, token: this.identity.token });
    const ws = this.socket = new WebSocket(url); this.lastSignal = Date.now();
    ws.onopen = () => {
      if (ws !== this.socket || this.stopped) return;
      this.hooks.connection?.(true);
      this.hooks.status?.('已连接在线房间 · 请保持所有玩家页面打开');
      this.signal({ type: 'sync' });
    };
    ws.onmessage = e => {
      if (ws !== this.socket || this.stopped) return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      this.lastSignal = Date.now();
      if (m.type === 'room') {
        this.room = m; this.hooks.roster?.(m); this.updatePeers();
      } else if (m.type === 'relay' && this.room?.members.some(p => p.id === m.from)) {
        if (this.host ? ['hello', 'command'].includes(m.data?.type) : m.from === this.identity.host && m.data?.type === 'state' && m.data.self === this.self) {
          this.hooks.message?.(m.from, m.data);
        }
      } else if (m.type === 'locked') this.hooks.locked?.(m.requestId);
      else if (['closed', 'removed'].includes(m.type)) {
        this.stop(); this.hooks.closed?.(m.type === 'removed' ? '房主已移除此座位，请刷新后重新加入。' : '房间已关闭或到期，请重新创建房间。');
      }
    };
    ws.onclose = e => {
      if (ws !== this.socket || this.stopped) return;
      this.hooks.connection?.(false); this.updatePeers();
      if ([4001, 4003, 4004].includes(e.code)) {
        this.stop(); this.hooks.closed?.('房间已关闭，或此座位已在另一个页面连接。'); return;
      }
      this.hooks.status?.('网络暂时断开，对局已暂停，正在重连…', true);
      this.reconnect = setTimeout(() => this.connect(), 2500);
    };
    ws.onerror = () => this.hooks.status?.('暂时无法连接房间服务，请检查网络。', true);
  }
  updatePeers() {
    const next = new Set(this.connected ? (this.room?.members || []).filter(p => p.online && p.id !== this.self && (this.host || p.id === this.identity.host)).map(p => p.id) : []);
    const previous = this.announced; this.announced = next;
    for (const id of previous) if (!next.has(id)) this.hooks.peer?.(id, false);
    for (const id of next) if (!previous.has(id)) this.hooks.peer?.(id, true);
  }
  signal(message) {
    if (!this.connected || this.stopped) return false;
    try { this.socket.send(JSON.stringify(message)); return true; } catch { return false; }
  }
  send(id, value) {
    if (!this.online(id)) return false;
    return this.signal({ type: 'relay', to: id, data: value });
  }
  online(id) { return this.connected && (id === this.self || !!this.room?.members.find(p => p.id === id)?.online); }
  tick() {
    if (this.stopped) return;
    // 包含连接握手超时，以及设备休眠后恢复时的失效连接。
    if (this.socket?.readyState < 2 && Date.now() - this.lastSignal > 45000) { this.socket.close(); return; }
    if (this.connected) this.signal({ type: 'ping' });
  }
  retry() {
    if (this.stopped) return;
    if (!this.socket || this.socket.readyState > 1) this.connect();
    else { this.tick(); this.signal({ type: 'sync' }); }
  }
  stop() {
    this.stopped = true; clearInterval(this.pulse); clearTimeout(this.reconnect);
    this.socket?.close(); this.announced.clear();
  }
}
