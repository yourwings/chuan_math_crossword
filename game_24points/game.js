import { generate, check } from './engine.mjs'

import { $, guard, onLeave } from '../shared/play.mjs'
const input = $('expression-input')
const mode = $('game-mode')
const labels = { easy: '简单', medium: '中等', hard: '困难' }
let currentMode = mode.value
const pending = () => !!puzzle && !solved && !!input.value.trim()
onLeave(() => pending() || score > 0)
let puzzle, score = 0, seconds = 0, solved = false, hinted = false

function message(text, type = '') {
    $('result-message').textContent = text
    $('result-message').className = 'result-message ' + type
}

function nextPuzzle() {
    puzzle = generate(currentMode)
    solved = hinted = false
    input.value = ''
    input.disabled = false
    $('level').textContent = '难度: ' + labels[puzzle.difficulty]
    $('target-number').textContent = puzzle.target
    $('number-cards').replaceChildren(...puzzle.numbers.map(number => {
        const card = document.createElement('button')
        card.className = 'number-card'
        card.textContent = number
        card.onclick = () => { if (!solved && input.value.length + String(number).length <= input.maxLength) input.value += number }
        return card
    }))
    for (const id of ['next-btn', 'check-btn', 'clear-btn', 'hint-btn']) $(id).disabled = false
    message('点数字牌或键盘输入算式。')
}

function submit() {
    if (!puzzle || solved) return
    const error = check(input.value, puzzle, currentMode !== 'easy')
    if (error) return message(error, 'incorrect')
    solved = true
    score += 10
    $('score').textContent = score
    for (const id of ['check-btn', 'clear-btn', 'hint-btn', 'expression-input']) $(id).disabled = true
    message('答对了！加 10 分，试试下一题。', 'correct')
}

$('start-btn').onclick = () => {
    $('start-btn').hidden = true
    $('next-btn').hidden = false
    if (puzzle) return
    nextPuzzle()
    setInterval(() => {
        seconds++
        const time = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0'))
        $('timer').textContent = '时间: ' + time.join(':')
    }, 1000)
}
$('next-btn').onclick = () => guard(pending(), nextPuzzle, null, '换一题', '当前输入的算式将清空。')
$('check-btn').onclick = submit
input.onkeydown = e => { if (e.key === 'Enter') submit() }
$('clear-btn').onclick = () => {
    input.value = ''
    message('')
}
$('hint-btn').onclick = () => {
    if (!hinted) {
        score = Math.max(0, score - 5)
        $('score').textContent = score
        hinted = true
    }
    message('提示答案：' + puzzle.solution + ' = ' + puzzle.target, 'hint')
}
mode.onchange = () => {
    const next = mode.value
    mode.value = currentMode
    if (next === currentMode || !(next === 'standard' || Object.hasOwn(labels, next))) return
    if (puzzle) {
        guard(pending(), () => {
            mode.value = currentMode = next
            nextPuzzle()
        }, null, '切换难度', '会换一道新题，本局分数和时间保留。')
        return
    }
    mode.value = currentMode = next
    $('target-number').textContent = mode.value === 'easy' ? '1～20' : 24
    $('level').textContent = '难度: ' + (labels[mode.value] || '标准')
}
for (const key of document.querySelectorAll('.keyboard-key')) {
    key.onclick = () => {
        if (!puzzle || solved) return
        if (key.textContent === '删除') input.value = input.value.slice(0, -1)
        else if (key.textContent === '清空') $('clear-btn').click()
        else if (input.value.length < input.maxLength) input.value += key.textContent
    }
}
