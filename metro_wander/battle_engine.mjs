// AI 对战规则：唯一实体牌堆；玩家和 AI 共用同一套行动校验。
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
export function createDeck(stations) {
  const cards = stations.filter(s => s.cardmode === 1).map(s => ({
    type: 'station', name: s.name, lines: [...s.lines]
  }));
  for (const [type, name] of [['taxi', '出租车'], ['bus', '公交车']]) {
    for (let i = 0; i < 5; i++) cards.push({ type, name });
  }
  return cards.map((card, id) => ({ ...card, id }));
}
export class BattleGame {
  constructor(cards, { random = Math.random, shuffled = false } = {}) {
    this.random = random;
    this.deck = shuffled ? [...cards] : shuffle(cards, random);
    this.hands = { player: this.deck.splice(0, 8), ai: this.deck.splice(0, 8) };
    if (!this.deck.some(c => c.type === 'station')) throw new Error('发牌后缺少起始地铁站');
    while (this.deck[0].type !== 'station') this.deck.push(this.deck.shift());
    this.table = [this.deck.shift()];
    this.turn = 'player';
    this.phase = 'start'; // start / metro-second / taxi-station / bus-station
    this.winner = null;
    this.stats = { totalCards: 0, metroStations: 0, taxiRides: 0, busRides: 0 };
  }
  get stations() { return this.table.filter(c => c.type === 'station'); }
  get current() { return this.stations.at(-1); }
  get previous() { return this.stations.at(-2); }
  canPlay(actor, card) {
    if (this.winner || actor !== this.turn || !this.hands[actor].includes(card)) return false;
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
    this.turn = this.turn === 'player' ? 'ai' : 'player';
  }
  end(actor) {
    if (this.winner || actor !== this.turn || this.phase === 'start') return false;
    this.finishTurn();
    return true;
  }
  draw(actor) {
    if (this.winner || actor !== this.turn || this.phase !== 'start') return false;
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
      this.phase = 'metro-second';
    } else if (card.type === 'taxi') {
      this.stats.taxiRides++;
      drawn = this.drawOne(actor); // 必须先结算强制摸牌，再检查胜利。
      this.phase = 'taxi-station';
    } else {
      this.stats.busRides++;
      this.table.splice(this.table.indexOf(previous), 1);
      this.table.push(previous);
      this.phase = 'bus-station';
    }
    if (!this.hands[actor].length) this.winner = actor;
    else if (oldPhase !== 'start' || !this.legalCards(actor).length) this.finishTurn();
    const movement = this.current !== from ? { from: from.name, to: this.current.name,
      mode: card.type === 'bus' ? 'bus' : oldPhase === 'taxi-station' ? 'taxi' : 'metro',
      lines: from.lines.filter(line => this.current.lines.includes(line)) } : null;
    return { card, drawn, movement };
  }
  aiStep() {
    if (this.turn !== 'ai' || this.winner) return false;
    const legal = this.legalCards('ai');
    // 优先地铁接龙，其次公交，再用出租车；无地铁时也会使用功能牌。
    let card = legal.find(c => c.type === 'station');
    if (card && this.phase === 'start') {
      card = legal.find(c => c.type === 'station' && this.hands.ai.some(other =>
        other !== c && other.type === 'station' && connected(c, other))) || card;
    }
    card ||= legal.find(c => c.type === 'bus') || legal[0];
    if (card) return this.play('ai', card);
    if (this.phase === 'start') return { ...this.draw('ai'), action: 'draw' };
    this.end('ai');
    return { action: 'end' };
  }
}
