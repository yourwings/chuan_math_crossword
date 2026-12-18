import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate, solve, check} from '../game_24points/engine.mjs'

test('24 点保留中间运算括号，支持分数解和重复牌', () => {
    const numbers = [3, 3, 8, 8]
    const puzzle = {numbers, target: 24}
    assert.equal(check('8 ÷ (3 − 8 ÷ 3)', puzzle), null)
    assert.equal(check(solve(numbers), puzzle), null)
    assert.equal(solve([1, 1, 1, 1]), null)
    assert.ok(check('8/(3-8/3)', puzzle, false))
    for (const invalid of ['8/3-8/3', '8/(3-8/3) + 1', '8/(3-8/3);', '3*8', '8/(3-3)*8', '3**3-8+8']) {
        assert.ok(check(invalid, puzzle))
    }
})

test('24 点四种模式和兜底题均有符合规则的提示答案', () => {
    let seed = 734
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
    for (const mode of ['standard', 'easy', 'medium', 'hard']) {
        for (let i = 0; i < 60; i++) {
            const puzzle = generate(mode, i ? random : () => 0)
            if (mode === 'easy') assert.ok(puzzle.target >= 1 && puzzle.target <= 20)
            else assert.equal(puzzle.target, 24)
            assert.equal(check(puzzle.solution, puzzle, mode !== 'easy'), null, JSON.stringify(puzzle))
        }
    }
})
