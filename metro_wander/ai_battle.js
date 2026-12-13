import { createRouteMap } from './route_map.mjs?v=cities';
import { metroData } from './metro_data.js?v=cities';
import { BattleGame, createDeck, CARD_TYPE } from './battle_engine.mjs';

const $ = id => document.getElementById(id);
const buttons = { station: $('play-metro-btn'), taxi: $('play-taxi-btn'), bus: $('play-bus-btn') };
let game, selected = null, mode = null, aiTimer = null;
const routeMap = createRouteMap();
let mapBusy = false;
let debugMode = false;
let lastAction = '';
let lastDrawn = null;
let lastActor = 'player';
let movementMode = null;
let turnNotice = '';
let resultDismissed = false;
const endButton = document.createElement('button');
endButton.id = 'end-turn-btn';
endButton.className = 'action-button';
endButton.textContent = '结束回合';
endButton.className = 'action-button secondary';
document.querySelector('.action-buttons').appendChild(endButton);
const debugButton = document.createElement('button');
debugButton.className = 'quiet-button';
debugButton.textContent = '显示对手车票（调试）';
$('new-game-btn').parentElement.appendChild(debugButton);

function initializeGame() {
  clearTimeout(aiTimer);
  aiTimer = null;
  game = new BattleGame(createDeck(metroData.stations));
  selected = null;
  mode = null;
  lastAction = '对局开始。先出完手牌即可获胜。';
  lastDrawn = null;
  lastActor = 'player';
  movementMode = null;
  turnNotice = '';
  resultDismissed = false;
  $('restart-confirm').hidden = true;
  globalThis.speechSynthesis?.cancel();
  mapBusy = false;
  routeMap?.locate(game.current.name, true);
  render();
}
function phaseMessage() {
  if (mapBusy) return `${lastActor === 'ai' ? 'AI' : '你'}正在${{metro:'乘地铁',taxi:'乘出租车',bus:'坐公交回退'}[movementMode] || '移动'}…`;
  if (game.winner) return game.winner === 'player' ? '你获胜了！' : 'AI 获胜';
  if (game.turn === 'ai') return 'AI 回合';
  if (selected) return selected.type === 'station' ? `前往 ${selected.name}`
    : selected.type === 'taxi' ? '出租车：前往任意站' : `公交：返回 ${game.previous?.name}`;
  if (turnNotice) return turnNotice;
  if (!game.legalCards('player').length) return '暂无可出牌，请摸牌';
  return ({ start: '你的回合',
    'metro-second': '可再出一张地铁牌',
    'taxi-station': '出租车：选择任意地铁站',
    'bus-station': '已返回上一站，可再乘一次地铁' })[game.phase];
}
function selectionHelp() {
  if (mapBusy) return '沿线路前往目的站，播放结束后继续。';
  if (game.winner) return '本局结束，可以重新挑战。';
  if (game.turn === 'ai') return '对手正在选择行动。';
  if (selected?.type === 'taxi') return '先摸一张牌，再可打出任意地铁站牌。';
  if (selected?.type === 'bus') return '返回上一站，再可出一张同线路地铁牌。';
  if (selected) return '确认出牌，或选择另一张手牌。';
  if (game.phase !== 'start') return '继续出牌，或结束回合。';
  return game.legalCards('player').length ? '出同线路地铁牌或功能牌，也可以摸牌。' : '摸一张牌后轮到对手。';
}
function render(message = '') {
  const active = game.turn === 'player' && !game.winner && !mapBusy;
  $('player-cards-count').textContent = `我的手牌 · ${game.hands.player.length} 张`;
  $('ai-cards-count').textContent = `AI 手牌 · ${game.hands.ai.length} 张`;
  $('deck-count').textContent = `牌堆剩余: ${game.deck.length}`;
  $('current-turn').textContent = game.winner ? '游戏结束' : mapBusy ? '路线演示中' : active ? '你的回合' : 'AI 回合';
  $('game-message').textContent = message || phaseMessage();
  $('selection-help').textContent = selectionHelp();
  $('last-action').textContent = lastAction;
  $('turn-status').classList.toggle('ai-active', !game.winner && (mapBusy ? lastActor === 'ai' : game.turn === 'ai'));
  $('turn-status').classList.toggle('turn-ready', !game.winner && !mapBusy && game.turn === 'player');
  const author = id => id === null ? '起始牌' : id ? (id === 'player' ? '你' : 'AI') + '出牌' : '';
  $('current-by').textContent = author(game.currentBy);
  $('previous-by').textContent = game.previous ? author(game.previousBy) : '';
  $('current-name').textContent = game.current.name;
  $('previous-name').textContent = game.previous?.name || '暂无上一站';
  $('previous-help').textContent = game.previous ? '公交可返回此站' : '起点暂不可使用公交';
  $('previous-lines').replaceChildren();
  if (game.previous) appendLines($('previous-lines'), game.previous.lines);
  $('current-lines').replaceChildren();
  appendLines($('current-lines'), game.current.lines);
  $('hand-hint').textContent = mapBusy ? '正在移动' : active ? '✓ 可出牌' : '等待对手出牌';
  $('position-info').textContent = `当前位置：${game.current.name} ｜ 上一站：${game.previous?.name || '暂无'}`;
  for (const actor of ['player', 'ai']) {
    const area = $(actor + '-hand');
    area.replaceChildren();
    if (actor === 'ai' && !debugMode) continue;
    game.hands[actor].forEach((card, index) => {
      const el = createCardElement(card, actor === 'player');
      el.id = `${actor}-card-${index}`;
      if (actor === 'player') {
        const legal = active && game.canPlay('player', card);
        el.classList.toggle('selected', selected === card);
        el.classList.toggle('unplayable', !legal);
        el.classList.toggle('playable', legal);
        const badge = document.createElement('span');
        badge.className = 'card-status';
        badge.textContent = selected === card ? '✓ 已选择' : card === lastDrawn ? (legal ? '✓ 新摸牌' : '新摸牌') : legal ? '✓ 可出牌' : active ? '暂不可出' : '等待中';
        el.prepend(badge);
        el.tabIndex = active ? 0 : -1;
        el.setAttribute('aria-disabled', String(!active));
        el.setAttribute('aria-label', `${card.name}，${card.type === 'station' ? card.lines.map(lineName).join('、') + '，' : ''}${legal ? '可出牌' : '暂不可出'}`);
        el.setAttribute('aria-pressed', String(selected === card));
        const choose = () => {
          if (!active) return;
          if (!legal) {
            render(card.type === 'bus' && !game.previous ? '没有上一站，暂不可使用公交' : '此牌不满足当前出牌条件');
            return;
          }
          selected = selected === card ? null : card;
          mode = selected?.type || null;
          turnNotice = '';
          if (selected?.type === 'station') routeMap?.preview?.(selected.name);
          else if (selected?.type === 'bus') routeMap?.preview?.(game.previous.name);
          else routeMap?.clearPreview?.();
          render();
          if (selected) buttons[selected.type].focus?.({ preventScroll: true });
          else $(`player-card-${index}`).focus?.({ preventScroll: true });
        };
        el.addEventListener('click', choose);

      }
      area.appendChild(el);
    });
  }
  $('ai-hand').style.display = debugMode ? 'flex' : 'none';
  $('ai-hand-title').hidden = !debugMode;
  $('table-cards').replaceChildren();
  game.table.slice(-8).forEach(card => {
    const el = createCardElement(card);
    if (card === game.current || card === game.previous) {
      const label = document.createElement('small');
      label.textContent = card === game.current ? '当前位置' : '上一站';
      el.prepend(label);
    }
    $('table-cards').appendChild(el);
  });
  for (const [type, button] of Object.entries(buttons)) {
    button.hidden = !active || selected?.type !== type;
    button.disabled = !active || !selected || selected.type !== type || !game.canPlay('player', selected);
    button.classList.toggle('mode-active', mode === type);
  }
  $('draw-card-btn').disabled = !active || game.phase !== 'start';
  $('draw-card-btn').hidden = !!game.winner || game.phase !== 'start' || !!selected;
  $('cancel-selection-btn').hidden = !active || !selected;
  $('cancel-selection-btn').disabled = !active || (!selected && !mode);
  endButton.hidden = !active || game.phase === 'start';
  endButton.disabled = !active || game.phase === 'start';
  const result = $('game-result');
  const showResult = !!game.winner && !mapBusy && !resultDismissed;
  result.hidden = !showResult;
  result.style.display = showResult ? 'block' : 'none';
  if (!showResult) result.close?.();
  if (showResult) {
    result.className = `game-result ${game.winner === 'player' ? 'win' : 'lose'}`;
    result.replaceChildren();
    const title = document.createElement('h2'); title.textContent = phaseMessage();
    const text = document.createElement('p'); text.textContent = `本局出牌 ${game.stats.totalCards} 张 · 地铁 ${game.stats.metroStations} 次 · 出租车 ${game.stats.taxiRides} 次 · 公交 ${game.stats.busRides} 次`;
    const again = document.createElement('button'); again.className = 'action-button primary';
    again.textContent = '再来一局'; again.addEventListener('click', initializeGame);
    const review = document.createElement('button'); review.className = 'quiet-button';
    review.textContent = '查看棋局'; review.addEventListener('click', dismissResult);
    result.appendChild(title); result.appendChild(text); result.appendChild(again); result.appendChild(review);
    if (!result.open) { result.showModal?.(); again.focus?.(); }
  }
}
function afterAction(message, movement = null, actor = 'player') {
  selected = null;
  mode = null;
  lastAction = message;
  lastActor = actor;
  movementMode = movement?.mode || null;
  turnNotice = actor === 'ai' && game.turn === 'player' && !game.winner ? 'AI 已结束回合 · 轮到你了' : '';
  routeMap?.clearPreview?.();
  const actionGame = game;
  const animation = movement ? routeMap?.animate(movement) : null;
  mapBusy = !!animation;
  render();
  const resume = () => {
    if (game !== actionGame) return;
    mapBusy = false;
    render();
    scheduleAI();
  };
  if (animation) animation.then(resume); else resume();
}
function scheduleAI() {
  if (game.turn === 'ai' && !game.winner && aiTimer === null) {
    const scheduledGame = game;
    aiTimer = setTimeout(() => {
      if (game !== scheduledGame || game.turn !== 'ai' || game.winner) return;
      aiTimer = null;
      const result = game.aiStep();
      const message = result.action === 'draw' ? (result.card ? 'AI 摸了一张牌。' : '无可摸牌，AI 结束回合。')
        : result.action === 'end' ? 'AI 结束回合。' : `AI 打出 ${result.card.name}。${result.card.type === 'taxi' ? '并摸了一张牌。' : ''}`;
      const icon = result.action === 'draw' ? '🎴' : {metro:'🚇', taxi:'🚕', bus:'🚌'}[result.movement?.mode || result.card?.type] || '✓';
      const detail = result.movement ? `${icon} AI：${result.movement.from} → ${result.movement.to}` : `${icon} ${message}`;
      afterAction(detail, result.movement, 'ai');
    }, 1600);
  }
}
for (const [type, button] of Object.entries(buttons)) {
  button.addEventListener('click', () => {
    if (game.turn !== 'player' || game.winner || mapBusy) return;
    if (selected?.type === type) {
      const card = selected;
      const result = game.play('player', card);
      if (result) {
        lastDrawn = result.drawn || null;
        afterAction(`你打出 ${card.name}。${type === 'taxi' ? (result.drawn ? `摸到：${result.drawn.name}。` : '无可摸牌。') : ''}`, result.movement);
      }
    } else {
      selected = null;
      mode = type;
      render(`请选择${{ station: '同线路地铁', taxi: '出租车', bus: '公交车' }[type]}牌，再点击乘车按钮。`);
    }
  });
}
$('draw-card-btn').addEventListener('click', () => {
  if (mapBusy) return;
  const result = game.draw('player');
  if (result) { lastDrawn = result.card || null; afterAction(result.card ? `新摸牌：${result.card.name}！下回合可用。` : '无可摸牌，结束回合。'); }
});
endButton.addEventListener('click', () => { if (!mapBusy && game.end('player')) afterAction('你结束了回合。'); });
$('cancel-selection-btn').addEventListener('click', () => {
  if (game.turn !== 'player' || game.winner || mapBusy) return;
  selected = null;
  mode = null;
  routeMap?.clearPreview?.();
  render();
});
function dismissResult() {
  resultDismissed = true;
  $('game-result').close?.();
  render();
}
$('game-result').addEventListener('cancel', event => { event.preventDefault(); dismissResult(); });
$('new-game-btn').addEventListener('click', () => { $('restart-confirm').hidden = false; });
$('confirm-restart-btn').addEventListener('click', initializeGame);
$('keep-playing-btn').addEventListener('click', () => { $('restart-confirm').hidden = true; });
$('read-hint-btn').addEventListener('click', () => {
  if (!globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance) {
    render('此浏览器暂不支持语音，请查看文字提示。');
    return;
  }
  const speech = new SpeechSynthesisUtterance(`当前站：${game.current.name}。${$('game-message').textContent}。${selectionHelp()}`);
  speech.lang = 'zh-CN'; speech.rate = 0.85;
  speechSynthesis.cancel(); speechSynthesis.speak(speech);
});
debugButton.addEventListener('click', () => {
  debugMode = !debugMode;
  debugButton.textContent = debugMode ? '隐藏对手车票' : '显示对手车票（调试）';
  render();
});
initializeGame();

function lineName(line) {
  return typeof line === 'number' ? `${line}号线` : ({ S3:'S3资阳线', S1:'S1线', sdjc:'首都机场线', dxjc:'大兴机场线', cp:'昌平线', yz:'亦庄线', fs:'房山线', xj:'西郊线', yf:'燕房线', yzt1:'亦庄T1线' })[line] || String(line);
}
function appendLines(container, lines, highlight = false) {
  for (const line of lines) {
    const tag = document.createElement('span'); tag.className = 'line-tag';
    if (highlight && game.current.lines.includes(line)) tag.classList.add('matched');
    const dot = document.createElement('span'); dot.className = 'line-dot';
    dot.style.backgroundColor = routeMap?.colors?.[line] || '#777';
    dot.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span'); label.textContent = lineName(line);
    tag.appendChild(dot); tag.appendChild(label); container.appendChild(tag);
  }
}
function createCardElement(card, interactive = false) {
  const el = document.createElement(interactive ? 'button' : 'div');
  if (interactive) el.type = 'button';
  el.className = `card ${card.type}`;
  const icon = document.createElement('span'); icon.className = 'card-icon';
  icon.textContent = { station:'🚇', taxi:'🚕', bus:'🚌' }[card.type];
  icon.setAttribute('aria-hidden', 'true'); el.appendChild(icon);
  const name = document.createElement('span'); name.className = 'station-name'; name.textContent = card.name;
  el.appendChild(name);
  if (card.type === CARD_TYPE.STATION) {
    const lines = document.createElement('span'); lines.className = 'station-lines';
    appendLines(lines, card.lines, interactive && game.phase !== 'taxi-station'); el.appendChild(lines);
  } else {
    const hint = document.createElement('span'); hint.className = 'card-hint';
    hint.textContent = card.type === 'taxi' ? '摸一张 · 任意站' : '返回上一站'; el.appendChild(hint);
  }
  return el;
}
