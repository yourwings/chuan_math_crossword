import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeck } from '../battle_engine.mjs';

test('成都入口发成都牌，出题可以到达长线上的非换乘站，也能跨线到资阳', async t => {
  // 在独立的测试进程模拟本页 URL，和浏览器一样先选择城市再加载牌库。
  globalThis.location = new URL('https://example.test/metro_wander/index.html?city=chengdu');
  globalThis.window = {};
  t.after(() => { delete globalThis.location; delete globalThis.window; });
  t.mock.method(console, 'log', () => {});
  const { metroData, areStationsConnected } = await import('../metro_data.js?v=cities');
  const { findPath } = await import('../path_finder.js?v=cities');
  const deck = createDeck(metroData.stations);
  assert.ok(deck.some(c => c.name === '春熙路'));
  assert.ok(!deck.some(c => c.name === '西单'));
  for (const [start, end] of [['天府广场', '熊猫大道'], ['熊猫大道', '资阳北站']]) {
    const path = await findPath(start, end, 8, 3, true);
    assert.equal(path?.at(-1), end);
    let from = start;
    for (const stop of path) {
      assert.ok(areStationsConnected(from, stop), from + ' → ' + stop);
      from = stop;
    }
  }
});
