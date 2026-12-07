import { GuessGame, rangeValues } from './engine.mjs';
const $ = id => document.getElementById(id);
let game;
const input = $('guess-input');
const presetButtons = [...document.querySelectorAll('[data-max]')];
function error(message = '') { $('input-error').textContent = message; input.setAttribute('aria-invalid', String(!!message)); }
function render() {
  $('round-range').textContent = `${game.min}～${game.max}`;
  $('attempt-count').textContent = game.attempts;
  $('remaining-range').textContent = game.low === game.high ? String(game.low) : `${game.low}～${game.high}`;
  $('range-label').textContent = game.won ? '答案就是' : game.low === game.high ? '只剩一个可能啦' : '答案还可能在';
  $('range-min').textContent = game.min; $('range-max').textContent = game.max;
  const size = game.max - game.min + 1;
  $('range-fill').style.left = `${100 * (game.low - game.min) / size}%`;
  $('range-fill').style.width = `${100 * (game.high - game.low + 1) / size}%`;
  $('guess-form').hidden = game.won; $('success').hidden = !game.won;
  $('final-count').textContent = game.attempts;
  $('history-empty').hidden = game.attempts > 0;
  $('history').replaceChildren();
  for (const entry of [...game.history].reverse()) {
    const item = document.createElement('li');
    for (const [tag, cls, text] of [['span','attempt',`第${entry.attempt}次`],['strong','',entry.number],['span',entry.result,{low:'↑ 猜小了',high:'↓ 猜大了',correct:'✓ 猜对了'}[entry.result]]]) {
      const element = document.createElement(tag); element.className = cls; element.textContent = text; item.append(element);
    }
    $('history').append(item);
  }
}
function start(min = 1, max = 100) {
  game = new GuessGame(min, max); input.value = ''; error();
  $('feedback').dataset.kind = 'start'; $('feedback-icon').textContent = '?';
  $('feedback-title').textContent = '我藏好了一个数字';
  $('feedback-detail').textContent = `它在 ${game.min}～${game.max} 之间，猜猜看吧。`;
  render();
}
$('guess-form').addEventListener('submit', event => {
  event.preventDefault();
  const result = game.guess(input.value);
  if (result.error) { error(result.error); input.focus(); input.select(); return; }
  error(); $('feedback').dataset.kind = result.result;
  $('feedback-icon').textContent = { low:'↑', high:'↓', correct:'✓' }[result.result];
  $('feedback-title').textContent = result.result === 'correct' ? `猜对了！就是 ${result.number}` : `${result.number} 猜${result.result === 'low' ? '小' : '大'}了`;
  $('feedback-detail').textContent = result.result === 'correct' ? `你用了 ${game.attempts} 次找到答案！` : result.result === 'low' ? '答案比它大，再往大一点猜。' : '答案比它小，再往小一点猜。';
  input.value = ''; render();
  if (game.won) $('play-again').focus(); else input.focus();
});
input.addEventListener('input', () => error());
for (const button of document.querySelectorAll('[data-key]')) button.addEventListener('click', () => {
  if (game.won) return;
  const key = button.dataset.key;
  const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
  if (key === 'clear') input.value = '';
  else if (key === 'back') { input.value = input.value.slice(0, a === b ? Math.max(0, a-1) : a) + input.value.slice(b); }
  else { const next = input.value.slice(0,a) + key + input.value.slice(b); if (next.length <= 8) input.value = next; }
  error(); input.focus(); input.setSelectionRange(input.value.length, input.value.length);
});
function markPreset() {
  for (const button of presetButtons) button.setAttribute('aria-pressed', String($('minimum').value === '1' && $('maximum').value === button.dataset.max));
}
function openSettings() {
  $('minimum').value = game.min; $('maximum').value = game.max; $('range-error').textContent = ''; markPreset(); $('settings').showModal();
}
for (const id of ['settings-button','change-range']) $(id).addEventListener('click',openSettings);
for (const id of ['cancel-settings','close-settings']) $(id).addEventListener('click',()=> $('settings').close());
for (const button of presetButtons) button.addEventListener('click',()=> { $('minimum').value='1'; $('maximum').value=button.dataset.max; $('range-error').textContent=''; markPreset(); });
for (const id of ['minimum','maximum']) $(id).addEventListener('input',()=> { $('range-error').textContent=''; markPreset(); });
$('range-form').addEventListener('submit',event=> {
  event.preventDefault();
  try { const {min,max} = rangeValues($('minimum').value,$('maximum').value); start(min,max); $('settings').close(); input.focus(); }
  catch (e) { $('range-error').textContent=e.message; }
});
$('play-again').addEventListener('click',()=> { start(game.min,game.max); input.focus(); });
start();
