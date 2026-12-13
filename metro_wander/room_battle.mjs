import { selectedCity, withCity } from './city.mjs';
import { RoomLink } from './room_link.mjs?v=cities';
import { newId } from './lan_peer.mjs';
import { SIGNAL_URL } from './room_config.mjs';
import { toCanvas } from './vendor/qrcode.mjs';
import { createRouteMap } from './route_map.mjs?v=cities';

const $ = id => document.getElementById(id);
let map = createRouteMap();
let link = null, host = false, state = null, selected = null;
let online = false, pending = false, animating = false, pendingTimer = null, pendingId = null;
let received = -1, resultRound = -1;
let animationId = 0, animationTimer = null, syncing = false;
let noticeTimer = null, longWait = false, waitingFor = '', closedReason = '';
let lastStateAt = 0, commandAt = 0, lastAckMs = null, peerDrops = 0, lastSyncAt = 0;
function displayName(id) {
  const name = state.names[id];
  if (state.members.filter(p => p.name === name).length < 2) return name;
  return name + '（' + (state.members.findIndex(p => p.id === id) + 1) + '号）';
}
const opponent = () => displayName(state.game.turn);
function rankOf(id) {
  const g = state?.game;
  if (!g?.finished || !id) return 0;
  // 同样张数并列，后一名跳过并列人数。旧版已出完的玩家保留原名次。
  if (g.counts[id] === 0) return g.rankings.indexOf(id) + 1;
  return g.rankings.findIndex(other => g.counts[other] === g.counts[id]) + 1;
}
const active = () => online && !syncing && !pending && !animating && state?.game && !state.game.finished && !state.game.paused && state.game.turn === state.self;
function status(text, error = false) { $('connection-status').textContent = text; $('connection-status').classList.toggle('offline', error); }
function diagnostics() {
  const panel = $('network-details');
  if (panel.hidden || !link?.stats) return;
  const { rtt, drops, recoveredProbes, lastIssue } = link.stats;
  const ms = n => n == null ? '暂无' : `${n} 毫秒`;
  panel.textContent = [
    `本机到房间往返：${ms(rtt)} · 上次操作确认：${ms(lastAckMs)}`,
    `本机掉线 ${drops} 次 · 心跳复核通过 ${recoveredProbes} 次 · 其他玩家离线 ${peerDrops} 次`,
    `最近连接异常：${lastIssue || '无'} · 局面版本：${received < 0 ? '同步中' : received}`
  ].join('\n');
}
// 立即锁住操作，短暂抖动只显示同步中；持续等待才提示具体是哪一端。
function connectionNotice() {
  if (!link?.identity) return;
  diagnostics();
  const reason = !link.connected ? 'self' : syncing ? 'sync' : state?.game?.paused ? 'peer' : '';
  if (closedReason || !reason) {
    clearTimeout(noticeTimer); noticeTimer = null; longWait = false;
    if (closedReason) status(closedReason, true);
    else if (waitingFor) status('在线对战已连接 · 进度自动保存');
    waitingFor = '';
    return;
  }
  if (!waitingFor) {
    noticeTimer = setTimeout(() => { longWait = true; render(); }, 2500);
  }
  waitingFor = reason;
  const messages = {
    self: navigator.onLine === false ? '本机已离线，网络恢复后自动连接' : '本机正在重连，请保持页面打开',
    peer: '等待其他玩家重新连接，回来后自动继续',
    sync: '正在恢复最新局面，请稍候'
  };
  status(longWait ? messages[reason] : '正在同步房间…', longWait);
}
function clearPending() {
  pending = false; pendingId = null; clearTimeout(pendingTimer);
}
function requestState(force = false) {
  if (!link?.connected) return;
  lastSyncAt = Date.now();
  link.signal(force ? { type: 'sync' } : { type: 'sync', revision: received });
}
function finishAnimation() {
  animationId++; clearTimeout(animationTimer); animationTimer = null;
  map?.cancel?.(); animating = false;
}
function receiveState(next) {
  if (!Number.isSafeInteger(next.revision) || next.revision < received) return;
  lastStateAt = Date.now();
  const ack = pendingId && next.ack === pendingId;
  const resumed = syncing && next.synced;
  if (ack) {
    lastAckMs = Math.max(0, lastStateAt - commandAt);
    clearPending();
  }
  if (next.synced) { syncing = false; lastSyncAt = 0; }
  if (next.rejected && ack) status('局面已更新，请重新选择操作。', true);
  if (next.revision === received) {
    // 空闲校准不重建手牌，避免在按下和抬手之间替换按钮。
    if (ack || resumed) render();
    return;
  }
  const previous = state;
  received = next.revision;
  // 裁判快照立即生效。地图动画不能阻塞手牌、回合或后续快照。
  state = next;
  if (state.game) $('invite-panel').open = false;
  const sameAction = previous?.round === next.round && previous?.event?.revision === next.event?.revision;
  selected = sameAction && selected && next.game?.turn === next.self
    ? next.game.hand.find(c => c.id === selected.id && (next.game.paused || next.game.legal.includes(c.id))) || null : null;
  if (!selected) map?.clearPreview();
  if (!state.game?.finished) { $('game-result').close(); $('game-result').hidden = true; }
  const newRound = previous?.round !== next.round;
  // 比如手机已经摸牌换人时，平板可能仍在播放上一人出完手牌的动画。
  if (animating && !sameAction && !next.event?.movement && next.game) {
    finishAnimation();
    map?.locate(next.game.current.name);
  }
  const newMovement = next.event?.movement && previous?.event?.revision !== next.event.revision;
  if (newRound || newMovement || document.hidden || next.game?.paused) {
    finishAnimation();
    if (state.game) {
      if (newRound || document.hidden || next.game.paused) map?.locate(state.game.current.name, true);
      else {
        const id = animationId;
        const finish = (snap = false) => {
          if (id !== animationId) return;
          finishAnimation();
          if (snap) map?.locate(state.game.current.name);
          render(); showResult();
        };
        try {
          const playback = map?.animate(next.event.movement);
          if (playback) {
            animating = true;
            // 后台暂停 rAF、地图异常都不得无限锁住行动。
            animationTimer = setTimeout(() => finish(true), 2200);
            Promise.resolve(playback).then(() => finish(), () => finish(true));
          }
        } catch { finish(true); }
      }
    }
  }
  if (selected && !next.game.paused && previous?.game?.paused) previewSelection();
  render(); showResult();
}
function previewSelection() {
  if (selected?.type === 'station') map?.preview(selected.name);
  else if (selected?.type === 'bus') map?.preview(state.game.previous.name);
  else map?.clearPreview();
}
function command(kind, cardId) {
  if (!online || syncing || pending || !state || (!['ready','start'].includes(kind) && !active())) return;
  const cmd = { id: newId(), revision: state.revision, kind, cardId };
  pending = true; pendingId = cmd.id; commandAt = Date.now(); render();
  pendingTimer = setTimeout(() => {
    if (pendingId !== cmd.id) return;
    clearPending(); syncing = true;
    requestState(true);
    link.tick(); render();
  }, 3500);
  if (!link.signal({ type: 'command', command: cmd })) {
    clearPending(); syncing = true; link.retry(); render();
  }
}
function renderLobby() {
  $('room-entry').hidden = !!link?.identity;
  $('room-lobby').hidden = !link?.identity;
  if (!link?.identity) return;
  $('invite-code').textContent = link.identity.code;
  const members = state?.members || [];
  const game = state?.game;
  const playing = !!game && !game.finished;
  $('room-size').textContent = `${members.length} / 5 人`;
  $('members').replaceChildren();
  for (const p of members) {
    const item = document.createElement('span'); item.className = 'member';
    const rank = rankOf(p.id);
    const acting = playing && !game.paused && p.online && game.turn === p.id;
    const who = displayName(p.id) + (p.id === link.self ? '（你）' : '') + (p.id === link.identity.host ? ' · 房主' : '');
    const presence = !p.online ? '离线' : state.ready[p.id] ? '已准备' : '待准备';
    let detail;
    if (playing) detail = game.counts[p.id] + '张' + (!p.online ? ' · 离线' : acting ? ' · 行动中' : '');
    else detail = (rank ? '第' + rank + '名 · ' : '') + presence;
    const label = document.createElement('span');
    label.textContent = who + ' · ' + detail;
    item.classList.toggle('member-turn', acting);
    item.classList.toggle('member-ranked', rank === 1);
    item.append(label);
    if (host && !state?.game && p.id !== link.self) { const remove = document.createElement('button'); remove.textContent = '移除'; remove.className = 'quiet-button'; remove.onclick = () => link.signal({ type: 'remove', id: p.id }); item.append(remove); }
    $('members').append(item);
  }
  document.querySelector('.connection-panel').classList.toggle('playing', playing);
  $('ready-panel').hidden = playing;
  const mine = state?.ready[state.self];
  $('ready-button').disabled = playing || !online || syncing || !state || !!mine || pending || animating;
  $('ready-button').textContent = mine ? '已准备' : state?.game?.finished ? '准备下一局' : '准备开始';
  $('ready-status').textContent = members.length < 2 ? '邀请至少一位朋友加入' : state?.canStart ? '全员已准备，等待房主开始' : '每人 8 张手牌 · 全员准备后由房主开局';
  $('start-button').hidden = !host;
  $('start-button').disabled = !online || syncing || !state?.canStart || pending || animating;
  $('start-button').textContent = pending && host && state?.canStart ? '正在开局…' : '开始游戏';
}
function lineName(id) {
  return typeof id === 'number' ? `${id}号线` : ({sdjc:'首都机场线',dxjc:'大兴机场线',cp:'昌平线',yz:'亦庄线',fs:'房山线',xj:'西郊线',yf:'燕房线',S1:'S1线',S3:'S3资阳线'})[id] || id;
}
function lines(container, values = []) {
  container.replaceChildren();
  for (const id of values) {
    const tag = document.createElement('span'); tag.className = 'line-tag';
    const dot = document.createElement('span'); dot.className = 'line-dot'; dot.style.backgroundColor = map?.colors?.[id] || '#777';
    const label = document.createElement('span'); label.textContent = lineName(id);
    tag.append(dot, label); container.append(tag);
  }
}
function actionText() {
  const e = state.event;
  if (!e || e.kind === 'start') return '全员已准备，先出完即获胜，其余按剩余手牌数排名。';
  const who = e.actor === state.self ? '你' : displayName(e.actor);
  if (e.movement) return `${{metro:'🚇',taxi:'🚕',bus:'🚌'}[e.movement.mode]} ${who}：${e.movement.from} → ${e.movement.to}`;
  if (e.kind === 'play') return `${who}使用${e.card.name}${e.card.type === 'taxi' ? '，并摸了一张牌' : ''}。`;
  return `${who}${e.kind === 'draw' ? '摸了一张牌' : '结束回合'}。`;
}
function render() {
  connectionNotice();
  renderLobby();
  $('battle-area').hidden = !state?.game;
  if (!state?.game) return;
  const g = state.game, canAct = active();
  const author = id => id === null ? '起始牌' : id ? (id === state.self ? '你' : displayName(id)) + '出牌' : '';
  $('current-by').textContent = author(g.currentBy);
  $('previous-by').textContent = g.previous ? author(g.previousBy) : '';
  $('current-name').textContent = g.current.name; lines($('current-lines'), g.current.lines);
  $('previous-name').textContent = g.previous?.name || '暂无上一站'; lines($('previous-lines'), g.previous?.lines);
  $('previous-help').textContent = g.previous ? '公交可返回此站' : '起点暂不可使用公交';
  const rank = rankOf(state.self);
  const myTurn = !g.finished && g.turn === state.self;
  $('player-cards-count').textContent = (rank ? '第 ' + rank + ' 名 · 剩余 ' : '我的手牌 · ') + g.hand.length + ' 张';
  $('opponent-cards-count').textContent = state.members.filter(p => p.id !== state.self)
    .map(p => displayName(p.id) + ' ' + g.counts[p.id] + '张').join(' · ');
  $('deck-count').textContent = '牌堆剩余：' + g.deckCount + ' 张';
  $('current-turn').textContent = g.finished ? '游戏结束' : g.paused ? '对局暂停' : myTurn ? '你的回合' : opponent() + '的回合';
  const phaseTip = {
    start: g.legal.length ? '轮到你了' : '没有可出的牌，请摸一张',
    'metro-second': '可再出一张地铁牌', 'taxi-station': '出租车：选择任意站牌', 'bus-station': '已返回上一站，可再乘一次地铁'
  };
  let message, help;
  if (g.finished) {
    message = '比赛结束 · 你获得第 ' + rank + ' 名';
    help = '全员准备后，房主可开始下一局。';
  } else if (!myTurn) {
    message = '等待' + opponent() + '行动';
    help = '请稍候。';
  } else {
    message = selected ? '已选择 ' + selected.name : phaseTip[g.phase];
    help = g.phase === 'start' ? (g.legal.length ? '选择可出的牌，或摸一张牌结束回合。' : '摸牌后自动结束回合。') : '选择地铁站牌，或结束回合。';
  }
  if (closedReason) { message = '房间连接已结束'; help = closedReason; }
  else if (waitingFor) {
    message = longWait ? '对局暂停 · 保留当前手牌' : '正在同步最新局面…';
    help = waitingFor === 'peer' ? '等待' + state.members.filter(p => !p.online).map(p => displayName(p.id)).join('、') + '重新连接。' : '同步后自动继续，无需重复出牌。';
  } else if (pending && !rank) message = '正在确认操作…';
  else if (animating && myTurn) { message = '路线演示中…'; help = '演示结束后轮到你。'; }
  $('game-message').textContent = message;
  $('selection-help').textContent = help;
  const lastRank = rankOf(state.event?.actor);
  $('last-action').textContent = actionText() + (lastRank && state.event?.kind === 'play' ? ' · 第 ' + lastRank + ' 名！' : '');
  $('turn-status').classList.toggle('turn-ready', canAct);
  $('turn-status').classList.toggle('ai-active', online && !g.finished && !g.paused && !myTurn);
  $('hand-section').hidden = g.finished && !g.hand.length;
  $('action-dock').hidden = !myTurn;
  $('hand-hint').textContent = g.finished ? '已结束' : !canAct ? '等待中' : g.legal.length ? '✓ 可出牌' : '请摸牌';
  $('player-hand').replaceChildren();
  for (const card of g.hand) {
    const legal = g.legal.includes(card.id), chosen = selected?.id === card.id;
    const button = document.createElement('button'); button.type = 'button';
    button.className = `card ${card.type} ${legal && canAct ? 'playable' : 'unplayable'}${chosen ? ' selected' : ''}`;
    button.disabled = !canAct; button.setAttribute('aria-pressed', String(chosen));
    button.setAttribute('aria-label', `${card.name}，${legal ? '可出牌' : '暂不可出'}`);
    for (const [cls, text] of [['card-status',chosen?'✓ 已选择':legal&&canAct?'✓ 可出牌':'暂不可出'],['card-icon',{station:'🚇',taxi:'🚕',bus:'🚌'}[card.type]],['station-name',card.name]]) {
      const span=document.createElement('span');span.className=cls;span.textContent=text;button.append(span);
    }
    const detail=document.createElement('span');
    if (card.lines) { detail.className='station-lines'; lines(detail,card.lines); }
    else { detail.className='card-hint';detail.textContent=card.type==='taxi'?'摸一张 · 任意站':'返回上一站'; }
    button.append(detail);
    button.onclick=()=>{
      if (!active()) return;
      if (!legal) { if (card.type==='station') map?.preview(card.name); $('game-message').textContent='已在地图定位此站，当前不能出这张牌'; return; }
      selected=chosen?null:card;
      previewSelection();
      render();
    };
    $('player-hand').append(button);
  }
  $('play-metro-btn').hidden=!selected; $('play-metro-btn').disabled=!canAct;
  $('play-metro-btn').textContent=selected?.type==='taxi'?'使用出租车':selected?.type==='bus'?'使用公交车':'确认出牌';
  $('draw-card-btn').hidden=!myTurn||g.phase!=='start'||!!selected; $('draw-card-btn').disabled=!canAct;
  $('end-turn-btn').hidden=!myTurn||g.phase==='start'; $('end-turn-btn').disabled=!canAct;
  $('cancel-selection-btn').hidden=!selected; $('cancel-selection-btn').disabled=!canAct;
}
function showResult() {
  if (!state?.game?.finished || animating || resultRound===state.round) return;
  resultRound=state.round;
  const dialog=$('game-result');dialog.replaceChildren();dialog.hidden=false;
  const heading=document.createElement('h2');heading.textContent=`比赛结束 · 你获得第 ${rankOf(state.self)} 名`;
  const text = document.createElement('p');
  text.className = 'standings';
  text.textContent = state.game.rankings.map(id => {
    const count = state.game.counts[id];
    const tied = count && state.game.rankings.some(other => other !== id && state.game.counts[other] === count);
    return `${tied ? '并列' : ''}第 ${rankOf(id)} 名：${displayName(id)}${id === state.self ? '（你）' : ''} · 剩 ${count} 张`;
  }).join('\n');
  const close=document.createElement('button');close.className='action-button primary';close.textContent='查看棋局';close.onclick=()=>{dialog.close();dialog.hidden=true;};
  dialog.append(heading,text,close);dialog.showModal();
}
$('game-result').addEventListener('cancel',()=>{$('game-result').hidden=true;});

const local = ['localhost','127.0.0.1'].includes(location.hostname);
$('service-url').value = local ? 'http://127.0.0.1:8787' : SIGNAL_URL;
$('service-settings').open = !SIGNAL_URL && !local;
const passcodeKey = () => `metro-family:${$('service-url').value.trim()}`;
function restorePasscode() {
  try { $('family-passcode').value = sessionStorage.getItem(passcodeKey()) || ''; } catch { /* private browsing */ }
}
restorePasscode();
$('service-url').addEventListener('change', restorePasscode);
if (local) $('passcode-help').textContent = '本机开发测试口令：local-family（线上使用你设置的家庭口令）';
const inviteCode = new URLSearchParams(location.hash.slice(1)).get('room');
if (/^\d{6}$/.test(inviteCode || '')) $('room-code').value = inviteCode;
async function enter(join, resume = false) {
  if (link?.identity) return;
  const code = $('room-code').value.trim();
  if (join && !/^\d{6}$/.test(code)) { status('请输入朋友分享的 6 位房间码。', true); return; }
  if (!$('service-url').value.trim()) { $('service-settings').open = true; status('连接服务尚未配置，请维护者先部署服务并设置地址。', true); return; }
  const passcode = $('family-passcode').value;
  if (!passcode) { status('请输入家人分享的家庭口令。', true); $('family-passcode').focus(); return; }
  $('create-room').disabled = $('join-room').disabled = true;
  status(resume ? '正在恢复你的座位…' : '正在进入房间…');
  try {
    link = new RoomLink($('service-url').value.trim(), {
      identity(identity) {
        host = identity.id === identity.host; online = false;
        const city = identity.city || 'beijing';
        if (map?.city !== city) map = createRouteMap(city);
        const url = withCity(new URL(location.href), city);
        url.hash = new URLSearchParams({ room: identity.code }).toString();
        $('invite-url').value = url.href;
        $('room-code').value = identity.code;
        try { window.history?.replaceState(null, '', url.href); } catch { /* 受限页面可手动输入房间码 */ }
        toCanvas($('invite-qr'), url.href, { width: 180, margin: 2, errorCorrectionLevel: 'M' }).catch(() => status('二维码生成失败，可使用房间码加入。', true));
        $('invite-panel').open = host; render();
      },
      connection(connected) {
        online = connected; syncing = true;
        if (!connected) clearPending();
        render();
      },
      peer(id, connected) {
        if (!connected && link.connected) { peerDrops++; diagnostics(); }
      },
      state: receiveState, diagnostics,
      sync() {
        const now = Date.now();
        if (now - lastSyncAt < 1500) return;
        if (syncing || now - lastStateAt >= 8000) requestState(syncing);
      },
      closed(message) { online = false; clearPending(); closedReason = message; render(); }
    });
    await link.open($('player-name').value.trim().slice(0,16), join ? code : undefined, passcode, resume, selectedCity);
    try { sessionStorage.setItem(passcodeKey(), passcode); } catch { /* private browsing */ }
  } catch (e) { link?.stop(); link = null; status(e.message || '连接失败，请检查服务地址和网络。', true); render(); }
  finally { $('create-room').disabled = $('join-room').disabled = false; }
}
$('create-room').onclick = () => enter(false);
$('join-room').onclick = () => enter(true);
$('ready-button').onclick = () => command('ready');
$('start-button').onclick = () => {
  if (host && state?.canStart) command('start');
};
$('retry-link').onclick = () => {
  if (link?.stopped) { status('房间已关闭，请刷新后重新创建或加入。', true); return; }
  resumeRoom();
};
$('network-info').onclick = () => {
  const panel = $('network-details');
  panel.hidden = !panel.hidden;
  $('network-info').setAttribute('aria-expanded', String(!panel.hidden));
  diagnostics();
};
$('copy-invite').onclick = async () => {
  try { await navigator.clipboard.writeText($('invite-url').value); status('邀请链接已复制'); }
  catch { $('invite-url').focus(); $('invite-url').select(); status('请长按选中的链接复制，或直接分享房间码。'); }
};
$('play-metro-btn').onclick = () => { if (selected) command('play', selected.id); };
$('draw-card-btn').onclick = () => command('draw');
$('end-turn-btn').onclick = () => command('end');
$('cancel-selection-btn').onclick = () => { selected = null; map?.clearPreview(); render(); };
function resumeRoom(networkChanged = false) {
  if (!link?.identity || link.stopped) return;
  syncing = true; lastSyncAt = Date.now();
  link.retry(networkChanged);
  render();
}
document.addEventListener('visibilitychange', () => {
  if (animating) { finishAnimation(); map?.locate(state.game.current.name); }
  if (!document.hidden) resumeRoom();
  else render();
  showResult();
});
window.addEventListener('online', () => resumeRoom(true));
window.addEventListener('pageshow', e => { if (e.persisted) resumeRoom(); });
render();
// 只有同一标签页同时保有座位和家庭口令才自动续局。邀请链接只含房间码。
if (inviteCode && $('room-code').value && $('family-passcode').value) {
  try {
    const origin = new URL($('service-url').value).origin;
    const seat = JSON.parse(sessionStorage.getItem(`metro-room:${origin}:${inviteCode}`) || 'null');
    if (seat?.id && seat.token) enter(true, true);
  } catch { /* 存储不可用时仍可手动加入 */ }
}
