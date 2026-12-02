export function readSignal(text, expected) {
  if (typeof text !== 'string' || text.length > 100000) throw new Error('连接信息过长或格式不正确');
  let data;
  try { data = JSON.parse(text.trim()); } catch { throw new Error('请粘贴完整连接信息，或导入连接文件'); }
  if (!data || data.app !== 'metro-lan' || data.version !== 1 || data.type !== expected ||
      typeof data.room !== 'string' || !/^[a-f0-9]{32}$/.test(data.room) ||
      typeof data.sdp !== 'string' || !data.sdp.startsWith('v=0') || !data.sdp.includes('m=application')) {
    throw new Error(expected === 'offer' ? '这不是有效的邀请信息' : '这不是有效的回连信息');
  }
  return data;
}
export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}
export class LanPeer {
  constructor({ onMessage, onStatus }) {
    if (!globalThis.RTCPeerConnection) throw new Error('此浏览器不支持设备直连，请使用 Safari、Chrome 或 Edge 的普通浏览器页面');
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.pc = new RTCPeerConnection({ iceServers: [] }); // 仅局域网候选，无 STUN / TURN / 信令服务。
    this.pc.ondatachannel = e => this.bind(e.channel);
    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState !== 'connected') this.onStatus(this.pc.connectionState);
    };
  }
  bind(channel) {
    if (this.channel) { channel.close(); return; }
    this.channel = channel;
    channel.onopen = () => { clearTimeout(this.connectTimer); this.onStatus('connected'); };
    channel.onclose = () => this.onStatus('disconnected');
    channel.onerror = () => this.onStatus('failed');
    channel.onmessage = e => {
      if (typeof e.data !== 'string' || e.data.length > 100000) return;
      try { this.onMessage(JSON.parse(e.data)); } catch { /* 忽略损坏的对局消息。 */ }
    };
  }
  async gather(description) {
    await this.pc.setLocalDescription(description);
    if (this.pc.iceGatheringState !== 'complete') await new Promise((resolve, reject) => {
      const done = () => {
        clearTimeout(timer); this.pc.removeEventListener('icegatheringstatechange', check);
        this.pc.removeEventListener('connectionstatechange', check);
      };
      const check = () => {
        if (this.pc.signalingState === 'closed') { done(); reject(new Error('连接已取消')); }
        else if (this.pc.iceGatheringState === 'complete') { done(); resolve(); }
      };
      const timer = setTimeout(() => { done(); reject(new Error('未能收集完整连接信息，请重新生成')); }, 12000);
      this.pc.addEventListener('icegatheringstatechange', check);
      this.pc.addEventListener('connectionstatechange', check);
      check();
    });
    const sdp = this.pc.localDescription.sdp;
    if (!sdp.includes('a=candidate:')) throw new Error('没有可用的局域网连接地址，请检查网络或换用其他浏览器');
    return JSON.stringify({ app: 'metro-lan', version: 1, room: this.room, type: this.pc.localDescription.type, sdp });
  }
  async offer(room = newId()) {
    this.room = room;
    this.bind(this.pc.createDataChannel('metro-battle', { ordered: true }));
    return this.gather(await this.pc.createOffer());
  }
  async answer(text) {
    const data = readSignal(text, 'offer');
    this.room = data.room;
    await this.pc.setRemoteDescription({ type: data.type, sdp: data.sdp });
    const result = await this.gather(await this.pc.createAnswer());
    this.watchConnection();
    return result;
  }
  async accept(text) {
    const data = readSignal(text, 'answer');
    if (data.room !== this.room) throw new Error('回连信息不属于这次邀请，请使用最新生成的一组信息');
    await this.pc.setRemoteDescription({ type: data.type, sdp: data.sdp });
    this.watchConnection();
  }
  watchConnection() {
    clearTimeout(this.connectTimer);
    this.connectTimer = setTimeout(() => { if (this.channel?.readyState !== 'open') this.onStatus('timeout'); }, 30000);
  }
  send(value) {
    if (this.channel?.readyState !== 'open') return false;
    try { this.channel.send(JSON.stringify(value)); return true; } catch { return false; }
  }
  close() {
    clearTimeout(this.connectTimer);
    this.pc.onconnectionstatechange = null;
    if (this.channel) { this.channel.onclose = null; this.channel.onerror = null; this.channel.onopen = null; }
    this.channel?.close(); this.pc.close();
  }
}
