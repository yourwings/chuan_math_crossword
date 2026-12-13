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
const HAND_SIZE = 8;
const MIN_TRANSFERS = 5;
const OPENING_RESERVE = 5; // 起点及开局摸牌

export function createDeck(stations, taxiCount = 9) {
  const cards = stations.filter(s => s.cardmode === 1).map(s => ({
    type: 'station', name: s.name, lines: [...s.lines]
  }));
  for (const [type, name, count] of [['taxi', '出租车', taxiCount], ['bus', '公交车', 5]]) {
    for (let i = 0; i < count; i++) cards.push({ type, name });
  }
  return cards.map((card, id) => ({ ...card, id }));
}
// 先抽一条线路，再优先选与已选线路有共同换乘站的线路。
// 按人数扩展到能覆盖起手、起点和几次摸牌，避免小局线路过散、大局后排拿不到同组站牌。
function openingStations(cards, dealt, random) {
  const routes = new Map();
  for (const card of cards) {
    if (card.type !== 'station') continue;
    for (const id of card.lines) {
      if (!routes.has(id)) routes.set(id, []);
      routes.get(id).push(card);
    }
  }
  const remaining = shuffle([...routes.values()].filter(line => line.length >= 2), random);
  const priority = new Set();
  let selected = 0;
  while (remaining.length && (selected < 2 || priority.size < dealt + OPENING_RESERVE)) {
    const index = remaining.findIndex(line => line.some(card => priority.has(card)));
    const [line] = remaining.splice(Math.max(0, index), 1);
    for (const card of line) priority.add(card);
    selected++;
  }
  return priority;
}

function shuffleOpening(cards, random, playerCount) {
  const dealt = HAND_SIZE * playerCount;
  const deck = shuffle(cards, random);
  const priority = openingStations(cards, dealt, random);
  const first = [], rest = [];
  for (const card of deck) {
    if (card.type !== 'station') continue;
    if (priority.has(card)) first.push(card);
    else rest.push(card);
  }
  const stations = first.concat(rest);
  let index = 0;
  const ordered = deck.map(card => card.type === 'station' ? stations[index++] : card);

  balanceHands(ordered, dealt, random);
  return ordered;
}

// 只用未发的换乘站补起手，换下来的牌随机放回，避免后续连续摸到出租车。
function balanceHands(ordered, dealt, random) {
  const transfer = card => card.type === 'station' && card.lines.length > 1;
  const returned = [];
  let spareStations = ordered.slice(dealt).filter(c => c.type === 'station').length;
  for (let start = 0; start < dealt; start += HAND_SIZE) {
    const hand = ordered.slice(start, start + HAND_SIZE);
    const replace = [], optional = [];
    let hasTaxi = false;
    hand.forEach((card, i) => {
      if (card.type === 'taxi') {
        if (hasTaxi) replace.push(start + i);
        hasTaxi = true;
      } else if (!transfer(card)) optional.push(start + i);
    });
    const missing = MIN_TRANSFERS - hand.filter(transfer).length - replace.length;
    if (missing > 0) replace.push(...optional.slice(0, missing));
    for (const i of replace) {
      if (spareStations <= 1) break; // 留出起点
      const next = ordered.findIndex((card, j) => j >= dealt && transfer(card));
      if (next < 0) break;
      returned.push(ordered[i]);
      ordered[i] = ordered.splice(next, 1)[0];
      spareStations--;
    }
  }
  for (const card of returned) {
    const spot = dealt + Math.floor(random() * (ordered.length - dealt + 1));
    ordered.splice(spot, 0, card);
  }
  return ordered;
}
export class BattleGame {
  constructor(cards, { random = Math.random, shuffled = false, players = ['player', 'ai'] } = {}) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 5 || new Set(players).size !== players.length || players.some(id => typeof id !== 'string' || !id)) throw new Error('需要 2–5 个不同的玩家座位');
    if (cards.length < players.length * HAND_SIZE + 1) throw new Error('牌组不足以发放初始手牌');
    this.players = [...players];
    this.currentBy = null;
    this.previousBy = null;
    this.rankings = [];
    this.random = random;
    this.deck = shuffled ? [...cards] : shuffleOpening(cards, random, players.length);
    this.hands = Object.fromEntries(this.players.map(id => [id, this.deck.splice(0, HAND_SIZE)]));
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
