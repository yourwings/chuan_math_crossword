import { BattleGame, createDeck } from './battle_engine.mjs';

const GRACE_MS = 30000;
// 仅在房间服务中裁决。存档含全部手牌，只有 snapshot 可以发送给玩家。
export class RoomMatch {
  constructor(stations, host) {
    this.stations = stations; this.host = host; this.members = []; this.ready = {};
    this.game = null; this.round = 0; this.revision = 0; this.event = null; this.seen = new Set();
  }
  save() {
    const { members, ready, round, revision, event, seen } = this;
    // 随机函数和类原型不能写入 Durable Object，恢复时不能重新洗牌。
    const { random, ...cards } = this.game || {};
    return { members, ready, round, revision, event, seen: [...seen], game: this.game ? cards : null };
  }
  static restore(stations, host, saved) {
    const match = new RoomMatch(stations, host);
    if (!saved) return match;
    const game = saved.game && Object.assign(Object.create(BattleGame.prototype), saved.game, { random: Math.random });
    // 旧版可能已产生冠军但仍在等待其他人出完。恢复时直接补齐名次。
    if (game?.winner && game.rankings.length < game.players.length) game.settle(game.winner);
    return Object.assign(match, saved, { game, seen: new Set(saved.seen) });
  }
  roster(members, now = Date.now()) {
    const seats = this.game ? this.members : members;
    const updated = seats.map(({ id, name, graceUntil }) => {
      const online = !!members.find(p => p.id === id)?.online;
      const active = this.game && !this.game.finished;
      // 0 表示宽限已到。其他人的加入、重连、心跳不能重置计时。
      const until = !online && active ? (graceUntil ?? now + GRACE_MS) : null;
      return { id, name, online, graceUntil: until !== null && until <= now ? 0 : until };
    });
    // 心跳后的同步或重复名单不应改变版本、打断正在提交的行动。
    if (JSON.stringify(updated) === JSON.stringify(this.members)) return false;
    this.members = updated;
    for (const p of this.members) if (!p.online) this.ready[p.id] = false;
    this.revision++;
    return true;
  }
  get paused() {
    const g = this.game;
    return !!g && !g.finished && this.members.some(p => !p.online
      && (g.turn === p.id || !p.graceUntil));
  }
  get nextDeadline() {
    if (this.game?.finished) return Infinity;
    return Math.min(...this.members.map(p => p.graceUntil || Infinity));
  }
  get canStart() { return (!this.game || this.game.finished) && this.members.length >= 2 && this.members.every(p => p.online && this.ready[p.id]); }
  apply(actor, cmd) {
    if (!cmd || typeof cmd.id !== 'string' || !cmd.id || cmd.id.length > 100 || !this.members.some(p => p.id === actor && p.online)) return false;
    const key = `${actor}:${cmd.id}`;
    if (this.seen.has(key) || !Number.isSafeInteger(cmd.revision) || cmd.revision > this.revision) return false;
    // 房间版本也记录上下线。其他人退出或重连，不应让正在途中的出牌失效。
    // 每次开局和牌局操作都会推进 event.revision，跨行动的旧命令仍然拒绝。
    if (cmd.revision < (this.event?.revision ?? 0)) return false;
    if (cmd.kind === 'ready') {
      if (this.game && !this.game.finished || this.ready[actor]) return false;
      this.ready[actor] = true;
    } else if (cmd.kind === 'start') {
      if (actor !== this.host || !this.canStart || cmd.revision !== this.revision) return false;
      this.game = new BattleGame(createDeck(this.stations), { players: this.members.map(p => p.id) });
      this.round++; this.game.turn = this.members[(this.round - 1) % this.members.length].id;
      this.ready = {}; this.event = { kind: 'start', revision: this.revision + 1 };
    } else {
      const g = this.game;
      if (!g || g.finished || this.paused || g.turn !== actor) return false;
      let result;
      if (cmd.kind === 'play') {
        const card = g.hands[actor].find(c => c.id === cmd.cardId);
        if (!card) return false;
        result = g.play(actor, card);
      } else if (cmd.kind === 'draw') result = g.draw(actor);
      else if (cmd.kind === 'end') result = g.end(actor);
      else return false;
      if (!result) return false;
      if (g.finished) for (const member of this.members) member.graceUntil = null;
      this.event = { kind: cmd.kind, actor, revision: this.revision + 1, card: cmd.kind === 'play' ? result.card : null, movement: result.movement || null };
    }
    this.seen.add(key); if (this.seen.size > 128) this.seen.delete(this.seen.values().next().value);
    this.revision++; return true;
  }
  snapshot(actor) {
    if (!this.members.some(p => p.id === actor)) return null;
    const g = this.game;
    return structuredClone({ type: 'state', self: actor, host: this.host, revision: this.revision, round: this.round,
      members: this.members, names: Object.fromEntries(this.members.map(p => [p.id, p.name])), ready: this.ready, canStart: this.canStart, event: this.event,
      game: g ? { hand: g.hands[actor], counts: Object.fromEntries(g.players.map(id => [id, g.hands[id].length])),
        legal: this.paused ? [] : g.legalCards(actor).map(c => c.id), current: g.current, previous: g.previous || null,
        currentBy: g.currentBy, previousBy: g.previousBy,
        turn: g.finished ? null : g.turn, phase: g.phase, finished: g.finished, rankings: g.rankings, paused: this.paused, deckCount: g.deck.length, stats: g.stats } : null });
  }
}
