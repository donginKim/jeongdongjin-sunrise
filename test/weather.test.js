import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

test('서버가 날씨를 받아 접속한 사람에게 나눠 준다', async () => {
  const src = http.createServer((q, s) => s.end(JSON.stringify({ current: { temperature_2m: -6.6, weather_code: 71, cloud_cover: 90, wind_speed_10m: 5, wind_direction_10m: 300 } })));
  await new Promise(r => src.listen(0, r));
  Object.assign(process.env, { PORT: '0', WEATHER_URL: `http://localhost:${src.address().port}/`, DATA_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wx-')), 'w.jsonl') });
  const { server } = await import('../server.js');
  if (!server.listening) await new Promise(r => server.once('listening', r));
  await new Promise(r => setTimeout(r, 300));
  const res = await fetch(`http://localhost:${server.address().port}/api/stream`), reader = res.body.getReader(), text = new TextDecoder().decode((await reader.read()).value);
  assert.deepEqual(JSON.parse(text.split('data: ')[1]).weather, { temp: -6.6, code: 71, cloud: 90, wind: 5, dir: 300 });
  await reader.cancel(); server.closeAllConnections(); server.close(); src.closeAllConnections(); src.close();
});
