import { BattleGame, createDeck } from './battle_engine.mjs';

// 房主是唯一裁判；连接身份决定操作座位，每份快照只包含接收者自己的手牌。
export class RoomMatch {
  constructor(stations, host) {
    this.stations = stations; this.host = host; this.members = []; this.ready = {};
    this.game = null; this.round = 0; this.revision = 0; this.event = null; this.seen = new Set();
  }
  roster(members) {
    const next = members.map(p => ({ id: p.id, name: p.name, online: !!p.online }));
    const updated = this.game
      // 已开局的座位不能被信令层的临时名单覆盖。
      ? this.members.map(p => ({ ...p, online: !!next.find(n => n.id === p.id)?.online })) : next;
    // 心跳后的同步或重复名单不应改变版本、打断正在提交的行动。
    if (JSON.stringify(updated) === JSON.stringify(this.members)) return false;
    this.members = updated;
    for (const p of this.members) if (!p.online) this.ready[p.id] = false;
    this.revision++;
    return true;
  }
  get paused() { return !!this.game && !this.game.finished && this.members.some(p => !p.online && !this.game.rankings.includes(p.id)); }
  get canStart() { return (!this.game || this.game.finished) && this.members.length >= 2 && this.members.every(p => p.online && this.ready[p.id]); }
  apply(actor, cmd) {
    if (!cmd || typeof cmd.id !== 'string' || cmd.id.length > 100 || !this.members.some(p => p.id === actor && p.online)) return false;
    const key = `${actor}:${cmd.id}`;
    if (this.seen.has(key) || cmd.revision !== this.revision) return false;
    if (cmd.kind === 'ready') {
      if (this.game && !this.game.finished || this.ready[actor]) return false;
      this.ready[actor] = true;
    } else if (cmd.kind === 'start') {
      if (actor !== this.host || !this.canStart) return false;
      this.game = new BattleGame(createDeck(this.stations), { players: this.members.map(p => p.id), continueRanking: true });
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
      this.event = { kind: cmd.kind, actor, revision: this.revision + 1, card: cmd.kind === 'play' ? result.card : null, movement: result.movement || null };
    }
    this.seen.add(key); if (this.seen.size > 1000) this.seen.delete(this.seen.values().next().value);
    this.revision++; return true;
  }
  snapshot(actor) {
    if (!this.members.some(p => p.id === actor)) return null;
    const g = this.game;
    return structuredClone({ type: 'state', self: actor, host: this.host, revision: this.revision, round: this.round,
      members: this.members, names: Object.fromEntries(this.members.map(p => [p.id, p.name])), ready: this.ready, canStart: this.canStart, event: this.event,
      game: g ? { hand: g.hands[actor], counts: Object.fromEntries(g.players.map(id => [id, g.hands[id].length])),
        legal: this.paused ? [] : g.legalCards(actor).map(c => c.id), current: g.current, previous: g.previous || null,
        turn: g.turn, phase: g.phase, finished: g.finished, rankings: g.rankings, paused: this.paused, deckCount: g.deck.length, stats: g.stats } : null });
  }
}
