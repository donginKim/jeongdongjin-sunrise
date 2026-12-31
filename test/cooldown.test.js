import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cool-')), 'w.jsonl');
Object.assign(process.env, { WEATHER_URL: '', PORT: '0', DATA_FILE: FILE, POSTS_PER_MINUTE: '100' });
const { server } = await import('../server.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
test.after(() => { server.closeAllConnections(); server.close() });
const post = async (text, me) => { const r = await fetch(`http://localhost:${server.address().port}/api/wishes`, { method: 'POST', body: JSON.stringify({ text, me }) }); return [r.status, await r.json()] };

test('연달아 보내면 5, 10, 20, 30초로 늘고, 다른 사람은 막지 않고, 1분 쉬면 돌아온다', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  for (const gap of [5, 10, 20, 30, 30]) {
    const [code, w] = await post('새해 소망', 'person-aaaa');
    assert.deepEqual([code, w.wait], [201, gap]);
    t.mock.timers.tick((gap - 1) * 1000);
    const [no, e] = await post('또 소망', 'person-aaaa');
    assert.deepEqual([no, e.wait, e.error], [429, 1, '1초 뒤에 다시 띄울 수 있습니다']);
    t.mock.timers.tick(1000);
  }
  assert.equal((await post('다른 사람', 'person-bbbb'))[0], 201);
  t.mock.timers.tick(60000);
  assert.equal((await post('쉬고 온 소망', 'person-aaaa'))[1].wait, 5);
});
test('거절된 소망은 기다리게 하지 않고, 기기 번호는 저장하지 않는다', async () => {
  assert.equal((await post('', 'person-cccc'))[0], 400);
  assert.equal((await post('바로 되는 소망', 'person-cccc'))[0], 201);
  await new Promise(r => setTimeout(r, 100));
  assert.ok(!fs.readFileSync(FILE, 'utf8').includes('person-'));
});
