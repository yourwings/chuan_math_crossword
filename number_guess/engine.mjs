export function integer(value) {
  const text = String(value ?? '').normalize('NFKC').trim();
  return /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : null;
}
export function rangeValues(minimum, maximum) {
  const min = integer(minimum), max = integer(maximum);
  if (min === null || max === null || min < 0 || max > 9999 || min >= max) {
    throw new Error('请填写 0～9999 的整数，最小数要比最大数小。');
  }
  return { min, max };
}
export class GuessGame {
  #answer;
  constructor(min = 1, max = 100, random = Math.random) {
    Object.assign(this, rangeValues(min, max));
    this.low = this.min; this.high = this.max; this.history = []; this.won = false;
    const value = random();
    if (!(value >= 0 && value < 1)) throw new Error('随机数必须在 0（含）至 1（不含）之间');
    this.#answer = this.min + Math.floor(value * (this.max - this.min + 1));
  }
  get attempts() { return this.history.length; }
  guess(raw) {
    if (this.won) return { error: '这一局已经猜中了，点“再玩一局”吧。' };
    const number = integer(raw);
    if (number === null) return { error: '先输入一个整数，再点“猜一下”。' };
    if (number < this.min || number > this.max) return { error: `这一局请猜 ${this.min}～${this.max} 之间的数字。` };
    const old = this.history.find(item => item.number === number);
    if (old) return { error: `${number} 已经猜过啦，${old.result === 'low' ? '猜小了' : '猜大了'}。换一个数试试，这次不计次数。` };
    const result = number === this.#answer ? 'correct' : number < this.#answer ? 'low' : 'high';
    if (result === 'low') this.low = Math.max(this.low, number + 1);
    else if (result === 'high') this.high = Math.min(this.high, number - 1);
    else { this.won = true; this.low = this.high = number; }
    const entry = { number, result, attempt: this.attempts + 1 };
    this.history.push(entry); return entry;
  }
}
