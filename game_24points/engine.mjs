// 每次合并两张牌，保留子表达式的括号，提示与实际计算顺序一致。
const close = (a, b) => Math.abs(a - b) < 1e-8

export function solve(numbers, target = 24, allowDivision = true) {
    function search(cards) {
        if (cards.length === 1) {
            return close(cards[0].value, target) ? cards[0].text.slice(1, -1) : null
        }
        for (let i = 0; i < cards.length; i++) {
            for (let j = i + 1; j < cards.length; j++) {
                const a = cards[i], b = cards[j]
                const rest = cards.filter((_, k) => k !== i && k !== j)
                const moves = [
                    [a.value + b.value, a, '+', b], [a.value * b.value, a, '*', b],
                    [a.value - b.value, a, '-', b], [b.value - a.value, b, '-', a]
                ]
                if (allowDivision && !close(b.value, 0)) moves.push([a.value / b.value, a, '/', b])
                if (allowDivision && !close(a.value, 0)) moves.push([b.value / a.value, b, '/', a])
                for (const [value, left, op, right] of moves) {
                    const text = '(' + left.text + op + right.text + ')'
                    const answer = search([...rest, {value, text}])
                    if (answer) return answer
                }
            }
        }
        return null
    }
    return search(numbers.map(value => ({value, text: String(value)})))
}

export function generate(mode, random = Math.random) {
    const difficulty = mode === 'standard' ? ['easy', 'medium', 'hard'][Math.floor(random() * 3)] : mode
    const target = mode === 'easy' ? Math.floor(random() * 20) + 1 : 24
    const max = difficulty === 'easy' ? 10 : 13
    for (let attempt = 0; attempt < 40; attempt++) {
        const numbers = Array.from({length: 4}, () => Math.floor(random() * max) + 1)
        const solution = solve(numbers, target, mode !== 'easy')
        if (!solution) continue
        if (difficulty === 'hard' && attempt < 12 && !solution.includes('/')) continue
        return {numbers, solution, target, difficulty}
    }
    // 兜底仍按本题目标出题。两个 1 可以相减为零或相乘为一。
    const numbers = mode === 'easy'
        ? [Math.max(1, Math.floor(target / 2)), Math.ceil(target / 2), 1, 1]
        : [3, 3, 8, 8]
    return {numbers, solution: solve(numbers, target, mode !== 'easy'), target, difficulty}
}

// 仅解析四则运算、整数牌和括号，不把输入当作脚本执行。
export function check(input, puzzle, allowDivision = true) {
    const expression = input.replaceAll('×', '*').replaceAll('÷', '/').replaceAll('−', '-')
    if (!allowDivision && expression.includes('/')) return '简单模式只能用加、减、乘。'
    if (expression.length > 100) return '算式太长了，请检查一下。'
    const tokens = expression.match(/\d+|\S/g) || []
    const cards = puzzle.numbers.slice()
    let index = 0
    function atom() {
        const token = tokens[index++]
        if (token === '(') {
            const value = sum()
            if (tokens[index++] !== ')') throw new Error('请检查括号。')
            return value
        }
        if (!/^[1-9]\d*$/.test(token)) throw new Error('请检查数字和运算符的位置。')
        const pos = cards.indexOf(Number(token))
        if (pos < 0) throw new Error('每张数字牌只能用一次。')
        cards.splice(pos, 1)
        return Number(token)
    }
    function product() {
        let value = atom()
        while (tokens[index] === '*' || tokens[index] === '/') {
            const op = tokens[index++], n = atom()
            if (op === '/' && close(n, 0)) throw new Error('不能除以零。')
            value = op === '*' ? value * n : value / n
        }
        return value
    }
    function sum() {
        let value = product()
        while (tokens[index] === '+' || tokens[index] === '-') {
            const op = tokens[index++], n = product()
            value = op === '+' ? value + n : value - n
        }
        return value
    }
    try {
        const value = sum()
        if (index !== tokens.length) return '请检查括号和运算符。'
        if (cards.length) return '四张数字牌都要用到。'
        return close(value, puzzle.target) ? null : '结果是 ' + Number(value.toFixed(6)) + '，再试一次。'
    } catch (error) {
        return error.message
    }
}
