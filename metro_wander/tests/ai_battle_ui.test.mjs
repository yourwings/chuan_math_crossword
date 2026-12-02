// 无浏览器依赖的控制器回归测试：真实事件处理器 + 可控 DOM/计时器。
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { BattleGame, createDeck, CARD_TYPE } from '../battle_engine.mjs';
import { network } from '../data/beijing-network.mjs';
import { metroData } from '../metro_data.js';
function setup(map = null) {
  const nodes = new Map();
  class Element {
    constructor() {
      this.children = []; this.style = {}; this.events = {}; this.disabled = false;
      this.classes = new Set();
      this.classList = {
        add: value => this.classes.add(value),
        toggle: (value, on) => on ? this.classes.add(value) : this.classes.delete(value)
      };
    }
    set id(value) { this._id = value; nodes.set(value, this); }
    get id() { return this._id; }
    appendChild(child) { this.children.push(child); child.parentElement = this; return child; }
    prepend(child) { this.children.unshift(child); }
    replaceChildren() { this.children = []; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    setAttribute() {}
    addEventListener(event, callback) { this.events[event] = callback; }
    click() { if (!this.disabled) this.events.click?.(); }
  }
  const html = readFileSync(new URL('../ai_battle.html', import.meta.url), 'utf8');
  for (const [, id] of html.matchAll(/id="([^"]+)"/g)) { const el = new Element(); el.id = id; }
  const actions = new Element();
  actions.appendChild(nodes.get('new-game-btn'));
  const timers = new Map(); let nextTimer = 0;
  const context = vm.createContext({ createRouteMap: () => map, network, BattleGame, createDeck, CARD_TYPE, metroData,
    document: { getElementById: id => nodes.get(id), createElement: () => new Element(), querySelector: () => actions },
    setTimeout: fn => { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout: id => timers.delete(id)
  });
  const source = readFileSync(new URL('../ai_battle.js', import.meta.url), 'utf8').replace(/^import .*;\n/gm, '');
  vm.runInContext(source, context);
  return { nodes, timers, run: code => vm.runInContext(code, context) };
}
test('页面正常初始化，模式选择后可取消，取消后可以摸牌', () => {
  const ui = setup();
  assert.equal(ui.nodes.get('player-hand').children.length, 8);
  ui.run("mode = 'station'; selected = game.hands.player[0]; render()");
  assert.equal(ui.nodes.get('cancel-selection-btn').disabled, false);
  ui.nodes.get('cancel-selection-btn').click();
  assert.equal(ui.run('mode'), null);
  assert.equal(ui.run('selected'), null);
  ui.nodes.get('draw-card-btn').click();
  assert.equal(ui.run('game.hands.player.length'), 9);
  assert.equal(ui.run('game.turn'), 'ai');
  assert.equal(ui.nodes.get('draw-card-btn').disabled, true);
  assert.equal(ui.nodes.get('cancel-selection-btn').disabled, true);
  assert.equal(ui.timers.size, 1);
});
test('追加出牌阶段取消选择不会允许摸牌或功能牌；结束只能执行一次', () => {
  const ui = setup();
  ui.run(`game.hands.player = [{type:'station', name:'测试站', lines:game.current.lines}, {type:'taxi', name:'出租车'}];
    game.phase = 'metro-second'; selected = game.hands.player[0]; mode = 'station'; render();`);
  ui.nodes.get('cancel-selection-btn').click();
  assert.equal(ui.nodes.get('draw-card-btn').disabled, true);
  assert.equal(ui.nodes.get('play-taxi-btn').disabled, true);
  assert.equal(ui.nodes.get('end-turn-btn').hidden, false);
  ui.nodes.get('end-turn-btn').click();
  ui.nodes.get('end-turn-btn').click();
  assert.equal(ui.run('game.turn'), 'ai');
  assert.equal(ui.timers.size, 1);
});
test('玩家点选手牌后确认出牌，AI过程锁定按钮并在结束后恢复', () => {
  const ui = setup();
  ui.run(`game.hands.player = [{type:'station', name:'测试站', lines:game.current.lines}, {type:'taxi', name:'出租车'}];
    game.hands.ai = [{type:'station', name:'AI站', lines:['不存在的线路']}]; render();`);
  ui.nodes.get('player-card-0').click();
  assert.ok(ui.run('selected'));
  ui.nodes.get('play-metro-btn').click();
  assert.equal(ui.run('game.current.name'), '测试站');
  assert.equal(ui.run('game.turn'), 'ai');
  assert.equal(ui.nodes.get('play-taxi-btn').disabled, true);
  const [id, callback] = [...ui.timers][0]; ui.timers.delete(id); callback();
  assert.equal(ui.run('game.turn'), 'player');
  assert.equal(ui.nodes.get('draw-card-btn').disabled, false);
});
test('AI等待期间重开清除旧任务；即使旧回调被调用也不能污染新局', () => {
  const ui = setup();
  ui.nodes.get('draw-card-btn').click();
  const oldCallback = [...ui.timers.values()][0];
  ui.nodes.get('new-game-btn').click();
  assert.equal(ui.nodes.get('restart-confirm').hidden, false);
  ui.nodes.get('confirm-restart-btn').click();
  assert.equal(ui.timers.size, 0);
  const before = ui.run('JSON.stringify(game)');
  oldCallback();
  assert.equal(ui.run('JSON.stringify(game)'), before);
  assert.equal(ui.nodes.get('end-turn-btn').hidden, true);
  assert.equal(ui.nodes.get('player-hand').children.length, 8);
});
test('最后一张出租车不会显示胜利，摸到地铁后继续出牌才结算', () => {
  const ui = setup();
  ui.run(`game.hands.player = [{type:'taxi', name:'出租车'}];
    game.deck = [{type:'station', name:'新站', lines:[999]}]; render();`);
  ui.nodes.get('player-card-0').click();
  ui.nodes.get('play-taxi-btn').click();
  assert.equal(ui.nodes.get('game-result').style.display, 'none');
  assert.equal(ui.nodes.get('draw-card-btn').disabled, true);
  ui.nodes.get('player-card-0').click();
  ui.nodes.get('play-metro-btn').click();
  assert.equal(ui.nodes.get('game-result').style.display, 'block');
  assert.equal(ui.run('game.winner'), 'player');
  assert.equal(ui.timers.size, 0);
});

test('只显示选中车票对应的确认按钮，换票后恢复拿票入口', () => {
  const ui = setup();
  ui.run(`game.hands.player = [{type:'station', name:'测试站', lines:game.current.lines}, {type:'taxi', name:'出租车'}]; render();`);
  assert.equal(ui.nodes.get('play-metro-btn').hidden, true);
  assert.equal(ui.nodes.get('play-taxi-btn').hidden, true);
  ui.nodes.get('player-card-0').click();
  assert.equal(ui.nodes.get('play-metro-btn').hidden, false);
  assert.equal(ui.nodes.get('play-taxi-btn').hidden, true);
  assert.equal(ui.nodes.get('draw-card-btn').hidden, true);
  ui.nodes.get('player-card-1').click();
  assert.equal(ui.nodes.get('play-metro-btn').hidden, true);
  assert.equal(ui.nodes.get('play-taxi-btn').hidden, false);
  ui.nodes.get('cancel-selection-btn').click();
  assert.equal(ui.nodes.get('draw-card-btn').hidden, false);
  assert.equal(ui.nodes.get('play-taxi-btn').hidden, true);
});
test('误点不可用车票只提示，不出牌、不切换回合', () => {
  const ui = setup();
  ui.run(`game.hands.player = [{type:'station', name:'不通的站', lines:[999]}]; render();`);
  const before = ui.run('JSON.stringify(game)');
  ui.nodes.get('player-card-0').click();
  assert.equal(ui.run('JSON.stringify(game)'), before);
  assert.match(ui.nodes.get('game-message').textContent, /不满足/);
});
test('取消重开保留本局；不支持语音时提供可读提示', () => {
  const ui = setup();
  const before = ui.run('JSON.stringify(game)');
  ui.nodes.get('new-game-btn').click();
  ui.nodes.get('keep-playing-btn').click();
  assert.equal(ui.nodes.get('restart-confirm').hidden, true);
  assert.equal(ui.run('JSON.stringify(game)'), before);
  ui.nodes.get('read-hint-btn').click();
  assert.match(ui.nodes.get('game-message').textContent, /暂不支持语音/);
  assert.equal(ui.run('JSON.stringify(game)'), before);
});

test('路线动画播放期间锁定行动，结束后才安排 AI', async () => {
  let finish;
  const animation = new Promise(resolve => { finish=resolve; });
  const ui=setup({locate(){},animate(){return animation;}});
  ui.run(`game.hands.player = [{type:'station',name:'测试站',lines:game.current.lines},{type:'taxi',name:'出租车'}]; render();`);
  ui.nodes.get('player-card-0').click();ui.nodes.get('play-metro-btn').click();
  assert.equal(ui.run('mapBusy'),true);assert.equal(ui.timers.size,0);
  assert.equal(ui.nodes.get('draw-card-btn').disabled,true);
  finish();await animation;await Promise.resolve();
  assert.equal(ui.run('mapBusy'),false);assert.equal(ui.timers.size,1);
});
test('重开后旧路线动画完成不会调度旧 AI 或改变新局', async () => {
  let finish;
  const animation=new Promise(resolve=>{finish=resolve;});
  const ui=setup({locate(){},animate(){return animation;}});
  ui.run(`game.hands.player = [{type:'station',name:'测试站',lines:game.current.lines},{type:'taxi',name:'出租车'}]; render();`);
  ui.nodes.get('player-card-0').click();ui.nodes.get('play-metro-btn').click();
  ui.nodes.get('confirm-restart-btn').click();
  const before=ui.run('JSON.stringify(game)');
  finish();await animation;await Promise.resolve();
  assert.equal(ui.run('JSON.stringify(game)'),before);assert.equal(ui.timers.size,0);
});


test('上一站完整展示线路，公交预览不改变位置', () => {
  const previews=[];
  const ui=setup({locate(){},preview(name){previews.push(name);},clearPreview(){}});
  ui.run(`game.table = [{type:'station',name:'宣武门',lines:[2,4]}, {type:'station',name:'建国门',lines:[1,2]}];
    game.hands.player = [{type:'bus',name:'公交车'}]; render();`);
  assert.deepEqual(ui.nodes.get('previous-lines').children.map(tag=>tag.children[1].textContent), ['2号线','4号线']);
  const before=ui.run('JSON.stringify(game)');
  ui.nodes.get('player-card-0').click();
  assert.deepEqual(previews,['宣武门']);
  assert.equal(ui.run('JSON.stringify(game)'),before);
});
test('选站、换站和取消同步地图预览，预览不提前出牌', () => {
  const previews=[];let cleared=0;
  const ui=setup({locate(){},preview(name){previews.push(name);},clearPreview(){cleared++;}});
  ui.run(`game.hands.player = ['甲站','乙站'].map(name=>({type:'station',name,lines:game.current.lines})); render();`);
  const before=ui.run('JSON.stringify(game)');
  ui.nodes.get('player-card-0').click();
  ui.nodes.get('player-card-1').click();
  assert.deepEqual(previews,['甲站','乙站']);
  assert.equal(ui.run('JSON.stringify(game)'),before);
  ui.nodes.get('cancel-selection-btn').click();
  assert.equal(cleared,1);
  assert.equal(ui.run('selected'),null);
});
test('AI 行动期间突出对手状态，完成后明确交还回合', () => {
  const ui=setup();
  ui.run(`game.hands.ai = [{type:'station',name:'不通站',lines:[999]}];`);
  ui.nodes.get('draw-card-btn').click();
  assert.ok(ui.nodes.get('turn-status').classes.has('ai-active'));
  const [id,callback]=[...ui.timers][0];ui.timers.delete(id);callback();
  assert.match(ui.nodes.get('last-action').textContent,/AI 摸了一张牌/);
  assert.match(ui.nodes.get('game-message').textContent,/AI 已结束回合.*轮到你了/);
  assert.ok(ui.nodes.get('turn-status').classes.has('turn-ready'));
  assert.equal(ui.nodes.get('turn-status').classes.has('ai-active'),false);
});
test('胜利弹窗等待最后一次路线播放结束，查看棋局后不重复弹出', async () => {
  let finish;
  const animation=new Promise(resolve=>{finish=resolve;});
  const ui=setup({locate(){},animate(){return animation;}});
  ui.run(`game.hands.player = [{type:'station',name:'终点',lines:game.current.lines}]; render();`);
  ui.nodes.get('player-card-0').click();ui.nodes.get('play-metro-btn').click();
  const dialog=ui.nodes.get('game-result');
  assert.equal(ui.run('game.winner'),'player');
  assert.equal(dialog.hidden,true);assert.equal(dialog.open,false);
  finish();await animation;await Promise.resolve();
  assert.equal(dialog.hidden,false);assert.equal(dialog.open,true);
  dialog.children.find(el=>el.textContent==='查看棋局').click();
  ui.run('render()');
  assert.equal(dialog.open,false);assert.equal(dialog.hidden,true);
  assert.equal(ui.run('game.winner'),'player');
});
