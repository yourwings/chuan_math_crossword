// 对局与房间管理共用一条 WebSocket；房主仍是唯一裁判。
const HEARTBEAT_MS = 10000;
const PROBE_MS = 5000, CONFIRM_MS = 8000;
export function serviceURL(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('连接服务须使用 HTTPS（本机测试可使用 HTTP）');
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('请输入连接服务的根地址，不含路径或参数');
  return url.origin;
}
export class RoomLink {
  constructor(url, hooks = {}) {
    this.url = serviceURL(url); this.hooks = hooks; this.stopped = false;
    this.announced = new Set(); this.ready = false; this.failures = 0;
    this.stats = { drops: 0, recoveredProbes: 0, rtt: null, lastIssue: '' };
  }
  get host() { return this.identity?.id === this.identity?.host; }
  get self() { return this.identity?.id; }
  get connected() { return this.ready && this.socket?.readyState === 1; }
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
    this.pulse = setInterval(() => this.tick(), HEARTBEAT_MS);
  }
  connect() {
    if (this.stopped) return;
    clearTimeout(this.reconnect); clearTimeout(this.watchdog); clearTimeout(this.errorTimer);
    const previous = this.socket; this.socket = null; this.ready = false;
    previous?.close();
    const url = new URL(`${this.url}/rooms/${this.identity.code}/socket`);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = new URLSearchParams({ id: this.self, token: this.identity.token });
    const ws = this.socket = new WebSocket(url);
    // Worker 在握手时已广播名单。不要再发一次 sync，让全房重复处理。
    this.watchdog = setTimeout(() => this.disconnected(ws, null, '连接房间超时'), 15000);
    ws.onmessage = e => {
      if (ws !== this.socket || this.stopped) return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (this.ready && Date.now() - this.healthySince >= 30000) this.failures = 0;
      if (m.type === 'room') {
        const first = !this.ready;
        this.ready = true; this.room = m;
        if (first) {
          clearTimeout(this.watchdog); this.watchdog = null; this.healthySince = Date.now();
          this.stats.rtt = null;
        }
        this.hooks.roster?.(m);
        if (first) {
          this.hooks.connection?.(true);
          this.hooks.diagnostics?.(this.stats);
        }
        this.updatePeers();
      } else if (m.type === 'pong' && this.connected && this.watchdog != null) {
        clearTimeout(this.watchdog); this.watchdog = null;
        // 两次探测的回复无法区分，重试时不把延迟当成有效采样。
        if (this.confirming) this.stats.recoveredProbes++;
        else this.stats.rtt = Math.max(0, Date.now() - this.sentAt);
        this.hooks.diagnostics?.(this.stats);
        if (!this.host) this.hooks.sync?.();
      } else if (m.type === 'relay' && this.connected && this.room?.members.some(p => p.id === m.from)) {
        if (this.host ? ['hello', 'command'].includes(m.data?.type) : m.from === this.identity.host && m.data?.type === 'state' && m.data.self === this.self) {
          this.hooks.message?.(m.from, m.data);
        }
      } else if (m.type === 'locked') this.hooks.locked?.(m.requestId);
      else if (['closed', 'removed'].includes(m.type)) {
        this.stop(); this.hooks.closed?.(m.type === 'removed' ? '房主已移除此座位，请刷新后重新加入。' : '房间已关闭或到期，请重新创建房间。');
      }
    };
    ws.onclose = e => this.disconnected(ws, e.code);
    ws.onerror = () => {
      if (ws !== this.socket || this.stopped) return;
      // error 不含关闭码。优先让 close 区分限流、座位被替换和普通断线。
      clearTimeout(this.errorTimer);
      this.errorTimer = setTimeout(() => this.disconnected(ws, null, '连接出错'), 500);
    };
  }
  disconnected(ws, code, reason) {
    if (ws !== this.socket || this.stopped) return;
    // 不等待 close 握手。网络黑洞可能让 socket 一直停在 CLOSING。
    if (this.ready) this.stats.drops++;
    this.stats.lastIssue = reason || (code === 4008 ? '消息限流（4008）' : `连接关闭（${code}）`);
    this.stats.rtt = null;
    this.socket = null; this.ready = false;
    clearTimeout(this.watchdog); clearTimeout(this.errorTimer); this.watchdog = null;
    this.hooks.diagnostics?.(this.stats);
    ws?.close(); this.hooks.connection?.(false); this.updatePeers();
    if ([4001, 4003, 4004].includes(code)) {
      this.stop(); this.hooks.closed?.('房间已关闭，或此座位已在另一个页面连接。'); return;
    }
    const delay = Math.max(code === 4008 ? 10000 : 0, Math.min(30000, 500 * 2 ** Math.min(this.failures++, 6))) + Math.random() * 250;
    clearTimeout(this.reconnect);
    // 离线时避免无效握手把重试间隔推到 30 秒；online 事件会主动恢复。
    this.reconnect = setTimeout(() => {
      if (globalThis.navigator?.onLine !== false) this.connect();
    }, delay);
  }
  updatePeers() {
    const next = new Set(this.connected ? (this.room?.members || []).filter(p => p.online && p.id !== this.self && (this.host || p.id === this.identity.host)).map(p => p.id) : []);
    const previous = this.announced; this.announced = next;
    for (const id of previous) if (!next.has(id)) this.hooks.peer?.(id, false);
    for (const id of next) if (!previous.has(id)) this.hooks.peer?.(id, true);
  }
  signal(message) {
    if (this.socket?.readyState !== 1 || this.stopped) return false;
    try { this.socket.send(JSON.stringify(message)); return true; } catch { this.disconnected(this.socket, null, '发送失败'); return false; }
  }
  send(id, value) {
    if (!this.online(id)) return false;
    return this.signal({ type: 'relay', to: id, data: value });
  }
  online(id) { return this.connected && (id === this.self || !!this.room?.members.find(p => p.id === id)?.online); }
  probe({ fresh = false, confirm = false, networkChanged = false } = {}) {
    if (!this.connected || (this.watchdog != null && !fresh)) return;
    clearTimeout(this.watchdog);
    const ws = this.socket;
    const timeout = networkChanged ? (confirm ? 5000 : 3000) : (confirm ? CONFIRM_MS : PROBE_MS);
    this.sentAt = Date.now(); this.confirming = confirm;
    const deadline = this.sentAt + timeout;
    const timer = this.watchdog = setTimeout(() => {
      if (this.socket !== ws || this.stopped || this.watchdog !== timer) return;
      this.watchdog = null;
      if (!this.connected) return this.disconnected(ws, null, '连接已失效');
      // 后台计时器可能停摆。返回前台时 retry 会重新计时。
      if (Date.now() - deadline > 3000) return this.probe();
      if (confirm) return this.disconnected(ws, null, '连续两次心跳无响应');
      this.probe({ confirm: true, networkChanged });
    }, timeout);
    // 首次使用自动回复；复核走现有 Worker 的普通 ping 分支，仍需双向通信成功。
    this.signal(confirm ? { type: 'ping', confirm: true } : { type: 'ping' });
  }
  tick() {
    if (this.stopped) return;
    if (this.socket?.readyState === 2 && this.ready) this.disconnected(this.socket, null, '连接正在关闭');
    else this.probe();
  }
  retry(networkChanged = false) {
    if (this.stopped || !this.identity) return;
    if (!this.socket || this.socket.readyState > 1) {
      if (this.socket) this.disconnected(this.socket, null, '连接已失效');
      this.connect();
    }
    else if (this.connected) { this.probe({ fresh: true, networkChanged }); this.signal({ type: 'sync' }); }
  }
  stop() {
    this.stopped = true; this.ready = false;
    clearInterval(this.pulse); clearTimeout(this.reconnect); clearTimeout(this.watchdog); clearTimeout(this.errorTimer);
    this.socket?.close(); this.announced.clear();
  }
}
