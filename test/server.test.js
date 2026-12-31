import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wish-')), 'w.jsonl');
Object.assign(process.env, { WEATHER_URL: '', PORT: '0', ADMIN_TOKEN: 'secret', DATA_FILE: FILE, POSTS_PER_MINUTE: '8', ALLOW_ORIGIN: 'https://a.github.io' });
const { server } = await import('../server.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const base = 'http://localhost:' + server.address().port;
const post = b => fetch(base + '/api/wishes', { method: 'POST', body: JSON.stringify(b) });
test.after(() => { server.closeAllConnections(); server.close() });

test('소망이 다른 접속자에게 전달되고, 관리자가 지우면 사라진다', async () => {
  const s = await fetch(base + '/api/stream'), rd = s.body.pipeThrough(new TextDecoderStream()).getReader();
  let got = '';
  const until = async k => { while (!got.includes(k)) got += (await rd.read()).value };
  await until('event: init');
  const r = await post({ text: '건강하기 <b>' });
  assert.equal(r.status, 201);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://a.github.io');
  const w = await r.json();
  await until('event: wishes'); await until(w.id);
  const del = token => fetch(base + '/api/admin/wishes/' + w.id, { method: 'DELETE', headers: { authorization: 'Bearer ' + token } });
  assert.equal((await del('wrong')).status, 403);
  assert.equal((await del('secret')).status, 200);
  await until('event: remove');
  await rd.cancel();
});
test('잘못된 입력을 거절하고, 많이 보내면 막는다', async () => {
  for (const text of ['', 'ㄱ'.repeat(41), 'https://a.com', '010-1234-5678', '시 발', 'x'.repeat(3000)])
    assert.equal((await post({ text, me: 'tester-0001' })).status, 400);
  assert.equal((await post({ text: '여행 가기', me: 'tester-0002' })).status, 201);
  assert.equal((await post({ text: '또', me: 'tester-0003' })).status, 429);
});
test('다른 경로의 파일은 내주지 않는다', async () => {
  assert.equal((await fetch(base + '/server.js')).status, 404);
  assert.equal((await fetch(base + '/w/../../server.js')).status, 404);
  assert.equal((await fetch(base + '/w/%2e%2e/%2e%2e/.env')).status, 404);
  assert.equal((await fetch(base + '/')).status, 200);
  for (const [f, type] of [['world.js', 'text/javascript; charset=utf-8'], ['w/cup.glb', 'model/gltf-binary'], ['w/land.bin', 'application/octet-stream'], ['w/beach.jpg', 'image/jpeg']])
    assert.equal((await fetch(base + '/' + f)).headers.get('content-type'), type);
});
