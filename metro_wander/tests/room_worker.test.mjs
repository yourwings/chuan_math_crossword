import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../services/metro-signal/worker.mjs';
const origin = 'https://family.example';
function env(secret) {
  const calls = [];
  return { FAMILY_PASSCODE: secret, ALLOWED_ORIGINS: origin, calls, ROOMS: {
    idFromName: key => key,
    get: key => ({ fetch: async (url, init) => {
      calls.push({ key, url: String(url), body: init?.body });
      return Response.json({ ok: true });
    } })
  } };
}
const request = (input, path = '/rooms') => new Request(`https://worker.example${path}`, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ protocol: 2, ...input }) });
test('未配置、空口令、短口令都拒绝建房和加入，不触及房间存储', async () => {
  for (const secret of [undefined, '', 'short', ' '.repeat(8), 'x'.repeat(129)]) {
    const bindings = env(secret);
    for (const path of ['/rooms', '/rooms/123456/join']) {
      const r = await worker.fetch(request({ passcode: secret }, path), bindings);
      assert.equal(r.status, 503); assert.equal(r.headers.get('Access-Control-Allow-Origin'), origin);
    }
    assert.ok(bindings.calls.every(c => c.key.startsWith('rate:')));
  }
});
test('口令必须完全一致，成功只把房主昵称交给房间，不存储口令', async () => {
  const bindings = env('family-test-123');
  for (const passcode of [undefined, null, 12345678, 'FAMILY-test-123', 'family-test-123 ']) {
    assert.equal((await worker.fetch(request({ passcode }), bindings)).status, 403);
  }
  assert.ok(bindings.calls.every(c => c.key.startsWith('rate:')));
  assert.equal((await worker.fetch(request({ passcode: 'family-test-123', name: '家人' }), bindings)).status, 200);
  const saved = bindings.calls.find(c => c.key.startsWith('room:'));
  assert.equal(JSON.parse(saved.body).name, '家人'); assert.equal(saved.body.includes('family-test-123'), false);
});
test('超大请求、无效协议与未知路径不创建房间，健康检查不暴露口令', async () => {
  const bindings = env('family-test-123');
  assert.equal((await worker.fetch(request({ passcode: 'family-test-123', name: '字'.repeat(4000) }), bindings)).status, 400);
  assert.equal((await worker.fetch(request({ protocol: 1 }), bindings)).status, 426);
  assert.equal((await worker.fetch(request({}, '/rooms/not-a-room/join'), bindings)).status, 404);
  assert.ok(bindings.calls.every(c => c.key.startsWith('rate:')));
  const health = await (await worker.fetch(new Request('https://worker.example/health'), bindings)).json();
  assert.deepEqual(health, { ok: true, protocol: 2, configured: true });
});
