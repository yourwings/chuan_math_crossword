import { selectedCity } from './city.mjs';
import { LanMatch } from './lan_match.mjs';
import { LanPeer, newId, readSignal } from './lan_peer.mjs';
import { metroData } from './metro_data.js?v=cities';
import { createRouteMap } from './route_map.mjs?v=cities';

const $ = id => document.getElementById(id);
let map = createRouteMap();
let peer = null, host = false, match = null, state = null, selected = null;
let online = false, pending = false, animating = false, lastHeard = 0, pairing = false;
let queue = Promise.resolve(), generation = 0, received = -1, resultRound = -1, pendingTimer = null;
const name = () => $('player-name').value.trim().slice(0, 16) || (host ? '玩家1' : '玩家2');
const other = () => state?.self === 'player' ? 'ai' : 'player';
const opponent = () => state?.names[other()] || '朋友';
const active = () => online && !pending && !animating && state?.game && !state.game.winner && state.game.turn === state.self;
function status(text, error = false) {
  $('connection-status').textContent = text;
  $('connection-status').classList.toggle('offline', error);
}
function disconnect(message) {
  online = false; pending = false; clearTimeout(pendingTimer);
  status(message, true); render();
}
function makePeer() {
  generation++;
  peer?.close();
  map?.cancel(); queue = Promise.resolve(); animating = false; received = -1;
  online = false; pending = false; clearTimeout(pendingTimer);
  const token = generation;
  const instance = new LanPeer({
    onMessage(message) { if (token === generation) handleMessage(message); },
    onStatus(value) {
      if (token !== generation) return;
      if (value === 'connected') {
        online = true; lastHeard = Date.now();
        status('已直连 · 请保持双方页面打开');
        $('pairing-panel').open = false;
        document.querySelector('.connection-panel').classList.add('connected');
        if (host) publish(); else instance.send({ type: 'hello' });
        render();
      } else if (['disconnected', 'failed', 'closed', 'timeout'].includes(value)) {
        disconnect('连接中断或超时，已暂停操作。可等待恢复，或展开连接信息重新配对。');
      } else status('正在连接朋友…');
    }
  });
  peer = instance;
  return instance;
}
function publish(rejected = false) {
  if (!match) return;
  receiveState(match.snapshot('player'));
  peer?.send({ ...match.snapshot('ai'), city: selectedCity, rejected });
}
function handleMessage(message) {
  if (!message || typeof message !== 'object') return;
  lastHeard = Date.now();
  if (message.type === 'ping') { peer.send({ type: 'pong' }); return; }
  if (message.type === 'pong') {
    if (!online) { online = true; status('连接已恢复'); if (host) publish(); else peer.send({ type: 'hello' }); render(); }
    return;
  }
  if (host) {
    if (message.type === 'hello') publish();
    else if (message.type === 'command' && online) {
      const accepted = match.apply('ai', message.command);
      publish(!accepted);
    }
  } else if (message.type === 'state' && message.self === 'ai') {
    const city = message.city === 'chengdu' ? 'chengdu' : 'beijing';
    if (map?.city !== city) map = createRouteMap(city);
    receiveState(message);
    if (message.rejected) status('操作未执行，已同步最新局面，请重新选择');
  }
}
function receiveState(next) {
  if (!Number.isInteger(next.revision) || next.revision < received) return;
  pending = false; clearTimeout(pendingTimer);
  if (next.revision === received) { render(); return; }
  const first = received < 0;
  received = next.revision;
  animating = true; render();
  const token = generation;
  queue = queue.then(async () => {
    if (token !== generation) return;
    const previousRound = state?.round;
    const previousEvent = state?.event?.revision;
    state = next; selected = null; map?.clearPreview();
    if (!state.game?.winner) { $('game-result').close(); $('game-result').hidden = true; }
    render();
    if (state.game) {
      if (first || previousRound !== state.round || !state.event?.movement || previousEvent === state.event.revision) {
        if (first || previousRound !== state.round) map?.locate(state.game.current.name, true);
      } else await map?.animate(state.event.movement);
    }
    if (token !== generation) return;
    animating = next.revision !== received;
    render();
    showResult();
  }).catch(() => {
    if (token !== generation) return;
    animating = false; if (state?.game) map?.locate(state.game.current.name, true); render();
    status('已同步局面，本次路线动画未能播放');
  });
}
function command(kind, cardId) {
  if (!online || pending || !state || (kind !== 'ready' && !active())) return;
  const cmd = { id: newId(), revision: state.revision, kind, cardId, name: name() };
  pending = true; render();
  pendingTimer = setTimeout(() => {
    if (!pending) return;
    status('正在重新确认最新局面…');
    if (!peer?.send({ type: 'hello' })) disconnect('连接已中断，请重新配对');
  }, 6000);
  if (host) { match.apply('player', cmd); publish(); }
  else if (!peer.send({ type: 'command', command: cmd })) disconnect('发送失败，等待重新连接');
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
  if (!e || e.kind === 'start') return '双方已准备，先出完手牌即可获胜。';
  const who = e.actor === state.self ? '你' : opponent();
  if (e.movement) return `${{metro:'🚇',taxi:'🚕',bus:'🚌'}[e.movement.mode]} ${who}：${e.movement.from} → ${e.movement.to}`;
  if (e.kind === 'play') return `${who}使用${e.card.name}${e.card.type === 'taxi' ? '，并摸了一张牌' : ''}。`;
  return `${who}${e.kind === 'draw' ? '摸了一张牌' : '结束回合'}。`;
}
function render() {
  $('reconnect-room').hidden = !host || !peer;
  $('reconnect-room').disabled = pairing;
  $('ready-panel').hidden = !online || !!state?.game && !state.game.winner;
  const mineReady = state?.ready[state.self];
  $('ready-status').textContent = mineReady ? '你已准备，等待朋友…' : state?.ready[other()] ? '朋友已准备，就等你了' : '双方准备后开始 · 每人 8 张手牌';
  $('ready-button').disabled = !online || pending || mineReady || animating;
  $('ready-button').textContent = state?.game?.winner ? '准备再来一局' : '准备开始';
  $('battle-area').hidden = !state?.game;
  if (!state?.game) return;
  const g = state.game, canAct = active();
  const author = id => id === null ? '起始牌' : id ? (id === state.self ? '你' : state.names[id]) + '出牌' : '';
  $('current-by').textContent = author(g.currentBy);
  $('previous-by').textContent = g.previous ? author(g.previousBy) : '';
  $('current-name').textContent = g.current.name; lines($('current-lines'), g.current.lines);
  $('previous-name').textContent = g.previous?.name || '暂无上一站'; lines($('previous-lines'), g.previous?.lines);
  $('previous-help').textContent = g.previous ? '公交可返回此站' : '起点暂不可使用公交';
  $('player-cards-count').textContent = `我的手牌 · ${g.hand.length} 张`;
  $('opponent-cards-count').textContent = `${opponent()} · ${g.opponentCount} 张`;
  $('deck-count').textContent = `牌堆剩余：${g.deckCount} 张`;
  $('current-turn').textContent = g.winner ? '游戏结束' : g.turn === state.self ? '你的回合' : `${opponent()}的回合`;
  $('game-message').textContent = !online ? '连接中断 · 暂停对局' : pending ? '正在确认操作…' : animating ? '路线演示中…' :
    g.winner ? (g.winner === state.self ? '你获胜了！' : `${opponent()}获胜`) : selected ? `已选择 ${selected.name}` :
    !canAct ? `等待${opponent()}行动` : ({start:'轮到你了', 'metro-second':'可再出一张地铁牌', 'taxi-station':'出租车：选择任意站牌', 'bus-station':'已返回上一站，可再乘一次地铁'})[g.phase];
  $('selection-help').textContent = !online ? '恢复连接后继续，不会自动摸牌或判负。' : g.winner ? '双方准备后可再来一局。' : canAct ? (g.phase === 'start' ? '选择可出的牌，或摸一张牌结束回合。' : '选择地铁站牌，或结束回合。') : '请稍候。';
  $('last-action').textContent = actionText();
  $('turn-status').classList.toggle('turn-ready', canAct);
  $('turn-status').classList.toggle('ai-active', online && !g.winner && g.turn !== state.self);
  $('hand-hint').textContent = canAct ? '✓ 可出牌' : '等待中';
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
      if (!legal) { $('game-message').textContent='这张牌不满足当前出牌条件'; return; }
      selected=chosen?null:card;
      if (selected?.type==='station') map?.preview(selected.name);
      else if(selected?.type==='bus') map?.preview(g.previous.name);
      else map?.clearPreview();
      render();
    };
    $('player-hand').append(button);
  }
  $('play-metro-btn').hidden=!selected; $('play-metro-btn').disabled=!canAct;
  $('play-metro-btn').textContent=selected?.type==='taxi'?'使用出租车':selected?.type==='bus'?'使用公交车':'确认出牌';
  $('draw-card-btn').hidden=g.phase!=='start'||!!selected||!!g.winner; $('draw-card-btn').disabled=!canAct;
  $('end-turn-btn').hidden=g.phase==='start'||!!g.winner; $('end-turn-btn').disabled=!canAct;
  $('cancel-selection-btn').hidden=!selected; $('cancel-selection-btn').disabled=!canAct;
}
function showResult() {
  if (!state?.game?.winner || animating || resultRound===state.round) return;
  resultRound=state.round;
  const dialog=$('game-result');dialog.replaceChildren();dialog.hidden=false;
  const heading=document.createElement('h2');heading.textContent=state.game.winner===state.self?'你获胜了！':`${opponent()}获胜`;
  const text=document.createElement('p');text.textContent=`本局出牌 ${state.game.stats.totalCards} 张。关闭后，双方可准备再来一局。`;
  const close=document.createElement('button');close.className='action-button primary';close.textContent='查看棋局';close.onclick=()=>{dialog.close();dialog.hidden=true;};
  dialog.append(heading,text,close);dialog.showModal();
}
$('game-result').addEventListener('cancel',()=>{$('game-result').hidden=true;});
async function pairingTask(work) {
  if (pairing) return;
  pairing=true;
  for (const id of ['create-room','show-join','apply-signal','reconnect-room']) $(id).disabled=true;
  try { await work(); } catch (error) { status(error.message || '连接失败，请重新生成连接信息',true); }
  finally { pairing=false;for(const id of ['create-room','show-join','apply-signal','reconnect-room']) $(id).disabled=false; }
}
$('create-room').onclick=()=>pairingTask(async()=>{
  if (!host && state?.game && !state.game.winner) throw new Error('正在加入的对局中；若要另建房间，请先刷新本页退出。');
  host=true; match ||= new LanMatch(metroData.stations,name());
  const p=makePeer();
  $('pairing-panel').open=true;
  $('signal-output').value='';$('signal-input').value='';
  $('pairing-help').textContent='① 将邀请信息发给朋友；② 朋友生成回连信息；③ 在下方粘贴回连信息并连接。';
  status('正在生成邀请…'); render();
  $('signal-output').value=await p.offer();
  status('邀请已生成，等待朋友的回连信息');
});
$('reconnect-room').onclick=()=> $('create-room').onclick();
$('show-join').onclick=()=>{
  if (host && peer) { status('本页已经创建房间。请使用重新生成邀请；若要改为加入朋友，请刷新本页。',true); return; }
  host=false;match=null;
  $('pairing-panel').open=true;$('signal-output').value='';$('signal-input').value='';
  $('pairing-help').textContent='① 粘贴房主的邀请并使用；② 把生成的回连信息发回房主；③ 等待房主完成连接。';
  $('signal-input').focus();
};
$('apply-signal').onclick=()=>pairingTask(async()=>{
  const input=$('signal-input').value;
  if (host) {
    if (!peer) throw new Error('请先创建房间');
    await peer.accept(input);status('正在连接，请等待…');
  } else {
    const offer=readSignal(input,'offer');
    const sameRoom=peer?.room===offer.room;
    if(!sameRoom) { state=null;received=-1;resultRound=-1; }
    const p=makePeer();
    // 重连快照直接恢复位置，不重播断线前的动作。
    received=-1;queue=Promise.resolve();animating=false;
    $('signal-output').value='';status('正在生成回连信息…');render();
    $('signal-output').value=await p.answer(input);
    status('回连信息已生成，请发回房主并保持页面打开');
  }
});
$('copy-signal').onclick=async()=>{
  const output=$('signal-output');if(!output.value)return;
  try { if (!navigator.clipboard) throw new Error();await navigator.clipboard.writeText(output.value);status('已复制，请发给对方'); }
  catch { output.focus();output.select();status('连接信息已选中，请长按或使用复制快捷键'); }
};
$('save-signal').onclick=()=>{
  if(!$('signal-output').value)return;
  const url=URL.createObjectURL(new Blob([$('signal-output').value],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=host?'地铁邀请.json':'地铁回连.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('signal-file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  if(file.size>100000){status('连接文件过大，请选择正确文件',true);return;}
  try { $('signal-input').value=await file.text();status('已导入，请点击“使用对方信息”'); } catch { status('文件读取失败',true); }
  e.target.value='';
};
$('ready-button').onclick=()=>command('ready');
$('play-metro-btn').onclick=()=>{if(selected)command('play',selected.id);};
$('draw-card-btn').onclick=()=>command('draw');
$('end-turn-btn').onclick=()=>command('end');
$('cancel-selection-btn').onclick=()=>{selected=null;map?.clearPreview();render();};
setInterval(()=>{
  if(peer?.channel?.readyState==='open') {
    peer.send({type:'ping'});
    if(online && Date.now()-lastHeard>15000) disconnect('暂未收到朋友回应，已暂停。请让双方回到游戏页面。');
  }
},3000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden && peer?.channel?.readyState==='open')peer.send({type:'hello'});});
window.addEventListener('beforeunload',e=>{if(state?.game&&!state.game.winner){e.preventDefault();e.returnValue='';}});
render();
