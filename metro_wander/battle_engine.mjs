// 共用对战规则：唯一实体牌堆，支持 2–5 个座位；默认仍为玩家与 AI 的双人局。
export const CARD_TYPE = { STATION: 'station', TAXI: 'taxi', BUS: 'bus' };
export const connected = (a, b) => !!a && !!b && a.lines.some(line => b.lines.includes(line));
export function shuffle(cards, random = Math.random) {
  const result = [...cards];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function createDeck(stations, taxiCount) {
  const cards = stations.filter(s => s.cardmode === 1).map(s => ({
    type: 'station', name: s.name, lines: [...s.lines]
  }));
  // 每五张站牌配一张出租车（北京 23、成都 21）；模拟器可指定对照组。
  taxiCount ??= Math.round(cards.length / 5);
  for (const [type, name, count] of [['taxi', '出租车', taxiCount], ['bus', '公交车', 5]]) {
    for (let i = 0; i < count; i++) cards.push({ type, name });
  }
  return cards.map((card, id) => ({ ...card, id }));
}
// 开局随机选 5 条至少能接一次的线路，让同线站牌更容易相遇。
// 在已洗匀的站牌中分组，保留组内随机顺序和所有功能牌的位置。回收弃牌仍普通洗牌。
function shuffleOpening(cards, random) {
  const deck = shuffle(cards, random);
  const counts = new Map();
  for (const card of cards) {
    if (card.type !== 'station') continue;
    for (const id of card.lines) counts.set(id, (counts.get(id) || 0) + 1);
  }
  const routes = [...counts.keys()].filter(id => counts.get(id) >= 2);
  if (routes.length <= 5) return deck;
  const focus = new Set(shuffle(routes, random).slice(0, 5));
  const first = [], rest = [];
  for (const card of deck) {
    if (card.type !== 'station') continue;
    if (card.lines.some(id => focus.has(id))) first.push(card);
    else rest.push(card);
  }
  const stations = first.concat(rest);
  let index = 0;
  return deck.map(card => card.type === 'station' ? stations[index++] : card);
}

export class BattleGame {
  constructor(cards, { random = Math.random, shuffled = false, players = ['player', 'ai'] } = {}) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 5 || new Set(players).size !== players.length || players.some(id => typeof id !== 'string' || !id)) throw new Error('需要 2–5 个不同的玩家座位');
    if (cards.length < players.length * 8 + 1) throw new Error('牌组不足以发放初始手牌');
    this.players = [...players];
    this.currentBy = null;
    this.previousBy = null;
    this.rankings = [];
    this.random = random;
    this.deck = shuffled ? [...cards] : shuffleOpening(cards, random);
    this.hands = Object.fromEntries(this.players.map(id => [id, this.deck.splice(0, 8)]));
    if (!this.deck.some(c => c.type === 'station')) throw new Error('发牌后缺少起始地铁站');
    while (this.deck[0].type !== 'station') this.deck.push(this.deck.shift());
    this.table = [this.deck.shift()];
    this.turn = this.players[0];
    this.phase = 'start'; // start / metro-second / taxi-station / bus-station
    this.winner = null;
    this.stats = { totalCards: 0, metroStations: 0, taxiRides: 0, busRides: 0 };
  }
  get finished() { return !!this.winner; }
  get stations() { return this.table.filter(c => c.type === 'station'); }
  get current() { return this.stations.at(-1); }
  get previous() { return this.stations.at(-2); }
  canPlay(actor, card) {
    if (this.finished || actor !== this.turn || !this.players.includes(actor) || !this.hands[actor].includes(card)) return false;
    if (card.type === 'station') return this.phase === 'taxi-station' || connected(this.current, card);
    return this.phase === 'start' && (card.type === 'taxi' || (card.type === 'bus' && !!this.previous));
  }
  legalCards(actor) { return this.hands[actor].filter(c => this.canPlay(actor, c)); }
  drawOne(actor) {
    if (!this.deck.length) {
      // 保留当前位置和上一站；公交回退已经调整了这两张实体牌的顺序。
      const keep = this.stations.slice(-2);
      this.deck = shuffle(this.table.filter(c => !keep.includes(c)), this.random);
      this.table = keep;
    }
    const card = this.deck.shift();
    if (card) this.hands[actor].push(card);
    return card;
  }
  finishTurn() {
    this.phase = 'start';
    if (this.finished) return;
    const index = this.players.indexOf(this.turn);
    this.turn = this.players[(index + 1) % this.players.length];
  }
  settle(actor) {
    this.winner = actor;
    this.phase = 'start';
    this.rankings = [...this.players].sort((a, b) => this.hands[a].length - this.hands[b].length);
  }
  end(actor) {
    if (this.finished || actor !== this.turn || this.phase === 'start') return false;
    this.finishTurn();
    return true;
  }
  draw(actor) {
    if (this.finished || actor !== this.turn || this.phase !== 'start') return false;
    const card = this.drawOne(actor);
    this.finishTurn();
    return { card };
  }
  play(actor, card) {
    if (!this.canPlay(actor, card)) return false;
    const oldPhase = this.phase;
    const from = this.current;
    const previous = this.previous;
    this.hands[actor].splice(this.hands[actor].indexOf(card), 1);
    this.table.push(card);
    this.stats.totalCards++;
    let drawn;
    if (card.type === 'station') {
      this.stats.metroStations++;
      this.previousBy = this.currentBy;
      this.currentBy = actor;
      this.phase = 'metro-second';
    } else if (card.type === 'taxi') {
      this.stats.taxiRides++;
      drawn = this.drawOne(actor); // 必须先结算强制摸牌，再检查胜利。
      this.phase = 'taxi-station';
    } else {
      this.stats.busRides++;
      this.table.splice(this.table.indexOf(previous), 1);
      this.table.push(previous);
      // 公交调换两张站牌的位置，保留各自最初的出牌人。
      [this.previousBy, this.currentBy] = [this.currentBy, this.previousBy];
      this.phase = 'bus-station';
    }
    if (!this.hands[actor].length) this.settle(actor);
    else if (oldPhase !== 'start' || !this.legalCards(actor).length) this.finishTurn();
    const movement = this.current !== from ? { from: from.name, to: this.current.name,
      mode: card.type === 'bus' ? 'bus' : oldPhase === 'taxi-station' ? 'taxi' : 'metro',
      lines: from.lines.filter(line => this.current.lines.includes(line)) } : null;
    return { card, drawn, movement };
  }
  aiStep() {
    if (this.turn !== 'ai' || this.finished) return false;
    return this.autoStep();
  }
  autoStep() {
    if (this.finished) return false;
    const actor = this.turn;
    const legal = this.legalCards(actor);
    // 优先地铁接龙，其次公交，再用出租车；无地铁时也会使用功能牌。
    let card = legal.find(c => c.type === 'station');
    if (card && this.phase === 'start') {
      card = legal.find(c => c.type === 'station' && this.hands[actor].some(other =>
        other !== c && other.type === 'station' && connected(c, other))) || card;
    }
    card ||= legal.find(c => c.type === 'bus') || legal[0];
    if (card) return this.play(actor, card);
    if (this.phase === 'start') return { ...this.draw(actor), action: 'draw' };
    this.end(actor);
    return { action: 'end' };
  }
}
