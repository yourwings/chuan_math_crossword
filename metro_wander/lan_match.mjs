import { BattleGame, createDeck } from './battle_engine.mjs';

// 房主浏览器是本局裁判。引擎内部的 player / ai 在此分别映射为房主 / 加入者，绝不调用 aiStep。
export class LanMatch {
  constructor(stations, name = '玩家1') {
    this.stations = stations;
    this.names = { player: name, ai: '玩家2' };
    this.ready = { player: false, ai: false };
    this.game = null;
    this.round = 0;
    this.revision = 0;
    this.event = null;
    this.seen = new Set();
  }
  apply(actor, command) {
    if (!['player', 'ai'].includes(actor) || !command || typeof command.id !== 'string' || command.id.length > 100) return false;
    const key = `${actor}:${command.id}`;
    if (this.seen.has(key)) return false;
    if (command.revision !== this.revision) return false;
    if (command.kind === 'ready') {
      if (this.game && !this.game.winner || this.ready[actor]) return false;
      this.names[actor] = String(command.name || this.names[actor]).trim().slice(0, 16) || this.names[actor];
      this.ready[actor] = true;
      if (this.ready.player && this.ready.ai) {
        this.game = new BattleGame(createDeck(this.stations));
        this.round++;
        this.game.turn = this.round % 2 ? 'player' : 'ai';
        this.ready = { player: false, ai: false };
        this.event = { kind: 'start', revision: this.revision + 1 };
      }
    } else {
      const g = this.game;
      if (!g || g.winner || g.turn !== actor) return false;
      let result;
      if (command.kind === 'play') {
        const card = g.hands[actor].find(c => c.id === command.cardId);
        if (!card) return false;
        result = g.play(actor, card);
      } else if (command.kind === 'draw') result = g.draw(actor);
      else if (command.kind === 'end') result = g.end(actor);
      else return false;
      if (!result) return false;
      // 公共事件绝不携带摸到的牌或牌堆；各自手牌仅在各自快照中发送。
      this.event = { kind: command.kind, revision: this.revision + 1, actor, card: command.kind === 'play' ? result.card : null,
        movement: result.movement || null };
    }
    this.seen.add(key);
    if (this.seen.size > 1000) this.seen.delete(this.seen.values().next().value);
    this.revision++;
    return true;
  }
  snapshot(actor) {
    const g = this.game;
    const other = actor === 'player' ? 'ai' : 'player';
    return JSON.parse(JSON.stringify({ type: 'state', revision: this.revision, round: this.round,
      self: actor, names: this.names, ready: this.ready, event: this.event,
      game: g ? { hand: g.hands[actor], opponentCount: g.hands[other].length,
        legal: g.legalCards(actor).map(c => c.id), current: g.current, previous: g.previous || null,
        currentBy: g.currentBy, previousBy: g.previousBy,
        turn: g.turn, phase: g.phase, winner: g.winner, deckCount: g.deck.length, stats: g.stats } : null }));
  }
}
