import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { isBad } from './filter.js';

const env = process.env;
const PORT = Number(env.PORT ?? 3000);
const ADMIN = env.ADMIN_TOKEN || '';
const HOPS = Number(env.TRUST_PROXY || 0); // 앞단 프록시 수. 0이면 X-Forwarded-For를 무시한다
const PER_MIN = Number(env.POSTS_PER_MINUTE || 30);
const MAX_CLIENTS = Number(env.MAX_CLIENTS || 5000);
const FILE = env.DATA_FILE || path.join(import.meta.dirname, 'data', 'wishes.jsonl');
const ORIGIN = env.ALLOW_ORIGIN || ''; // 화면을 다른 주소에 둘 때 그 주소
const KEEP = 500, SHOW = 100;

fs.mkdirSync(path.dirname(FILE), { recursive: true });
let wishes = [];
if (fs.existsSync(FILE)) {
  for (const line of fs.readFileSync(FILE, 'utf8').split('\n')) {
    try {
      const r = JSON.parse(line);
      if (r.del) wishes = wishes.filter(w => w.id !== r.del);
      else if (r.id) wishes.push({ id: r.id, text: r.text, at: r.at }); // 예전 기록의 이름은 쓰지 않는다
    } catch {} // 빈 줄이나 쓰다 만 마지막 줄
  }
  wishes = wishes.slice(-KEEP);
}
const store = r => fs.appendFile(FILE, JSON.stringify(r) + '\n', e => e && console.error('저장 실패', e.message));

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', glb: 'model/gltf-binary', jpg: 'image/jpeg', bin: 'application/octet-stream' };
const files = {}; // 시작할 때 public 폴더를 통째로 읽어 두고, 그 안의 파일만 내준다
const PUB = path.join(import.meta.dirname, 'public');
for (const f of fs.readdirSync(PUB, { recursive: true })) {
  const p = path.join(PUB, f), type = TYPES[path.extname(f).slice(1)];
  if (type && fs.statSync(p).isFile()) files['/' + f] = { type, body: fs.readFileSync(p) };
}
files['/'] = files['/index.html']; files['/admin'] = files['/admin.html'];

// 정동진의 지금 날씨. 서버만 10분에 한 번 받아 와 모두에게 나눠 준다
const WEATHER = env.WEATHER_URL ?? 'https://api.open-meteo.com/v1/forecast?latitude=37.689&longitude=129.0345&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m&wind_speed_unit=ms';
let weather = null, weatherAt = 0;
async function pollWeather() {
  let next = 600000;
  try {
    const r = await fetch(WEATHER, { signal: AbortSignal.timeout(8000) }), c = (await r.json()).current;
    const w = { temp: c.temperature_2m, code: c.weather_code, cloud: c.cloud_cover, wind: c.wind_speed_10m, dir: c.wind_direction_10m };
    if (!Object.values(w).every(Number.isFinite)) throw new Error('날씨 값이 비어 있음');
    weatherAt = Date.now();
    if (JSON.stringify(w) !== JSON.stringify(weather)) all('weather', weather = w);
  } catch (e) {
    console.error('날씨를 받지 못함', e.message); next = 120000;
    if (weather && Date.now() - weatherAt > 7200000) all('weather', weather = null); // 두 시간 넘게 지난 날씨는 쓰지 않는다
  }
  setTimeout(pollWeather, next).unref();
}

const clients = new Set();
let pending = [], sentCount = -1;
function send(res, event, data) {
  if (res.writableLength > 262144) return res.destroy(); // 너무 느린 연결은 끊고 재접속하게 둔다
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
const all = (event, data) => { for (const c of clients) send(c, event, data) };
if (WEATHER) pollWeather();
// 접속이 몰려도 견디도록 새 소망은 1초마다 묶어서 보낸다
setInterval(() => {
  if (pending.length) { all('wishes', pending.slice(-50)); pending = [] }
  if (clients.size !== sentCount) all('count', sentCount = clients.size);
}, 1000).unref();
setInterval(() => { for (const c of clients) c.write(': ping\n\n') }, 25000).unref();

const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();
// 한 사람이 연달아 보내면 점점 오래 기다리게 한다. 1분 동안 쉬면 처음으로 돌아간다
const GAPS = [5, 10, 20, 30], REST = 60000, turns = new Map();
setInterval(() => { const t = Date.now(); for (const [k, v] of turns) if (t - v.at > REST) turns.delete(k) }, 30000).unref();
const waitOf = k => { const v = turns.get(k); return v ? Math.max(0, Math.ceil((v.until - Date.now()) / 1000)) : 0 };
function sent(k) {
  const t = Date.now(), v = turns.get(k), n = v && t - v.at < REST ? v.n + 1 : 0, gap = GAPS[Math.min(n, GAPS.length - 1)];
  turns.set(k, { n, at: t, until: t + gap * 1000 }); return gap;
}
function ip(req) {
  const list = (req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  return (HOPS > 0 && list.at(-HOPS)) || req.socket.remoteAddress;
}
const clean = v => typeof v === 'string'
  ? v.normalize('NFC').replace(/[\p{Cc}\u2028-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim() : '';
const size = s => [...s].length;
function problem(text) {
  if (!text) return '소망을 적어 주세요';
  if (size(text) > 40) return '소망은 40자까지 적을 수 있습니다';
  const s = text.toLowerCase();
  if (/https?:|www\.|\.(com|net|kr|io|me)\b/.test(s)) return '링크는 넣을 수 없습니다';
  if (/\d{2,3}[-. ]?\d{3,4}[-. ]?\d{4}/.test(s)) return '전화번호는 넣을 수 없습니다';
  if (isBad(text)) return '새해에는 고운 말로 적어 주세요';
}
const hash = s => createHash('sha256').update(s).digest();
const isAdmin = req => ADMIN && timingSafeEqual(hash(req.headers.authorization || ''), hash('Bearer ' + ADMIN));
function json(res, code, data) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function body(req) {
  const parts = []; let n = 0;
  for await (const c of req) { if ((n += c.length) > 2048) return null; parts.push(c) }
  try { return JSON.parse(Buffer.concat(parts).toString()) } catch { return null }
}

export const server = http.createServer(async (req, res) => {
  try {
    const url = req.url.split('?')[0];
    res.setHeader('x-content-type-options', 'nosniff');
    if (ORIGIN && (url === '/api/stream' || url === '/api/wishes')) res.setHeader('access-control-allow-origin', ORIGIN);
    if (req.method === 'GET' && files[url]) {
      res.writeHead(200, {
        'content-type': files[url].type, 'cache-control': 'no-cache',
        'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'"
      });
      return res.end(files[url].body);
    }
    if (req.method === 'GET' && url === '/healthz') return json(res, 200, { ok: true, clients: clients.size });
    if (req.method === 'GET' && url === '/api/stream') {
      if (clients.size >= MAX_CLIENTS) return json(res, 503, { error: '접속자가 많습니다' });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
      clients.add(res);
      res.on('close', () => clients.delete(res));
      return send(res, 'init', { now: Date.now(), count: clients.size, weather, wishes: wishes.slice(-SHOW) });
    }
    if (req.method === 'POST' && url === '/api/wishes') {
      const who = ip(req), n = (hits.get(who) || 0) + 1;
      hits.set(who, n);
      if (n > PER_MIN) return json(res, 429, { error: '잠시 뒤에 다시 띄워 주세요' });
      const b = await body(req);
      if (!b) return json(res, 400, { error: '보낸 내용을 읽을 수 없습니다' });
      const key = who + ' ' + (/^[\w-]{8,40}$/.test(b.me) ? b.me : ''), wait = waitOf(key); // 임의의 기기 번호. 저장하지 않는다
      if (wait) return json(res, 429, { error: `${wait}초 뒤에 다시 띄울 수 있습니다`, wait });
      const text = clean(b.text), bad = problem(text);
      if (bad) return json(res, 400, { error: bad });
      const w = { id: randomUUID(), text, at: Date.now() };
      wishes.push(w);
      if (wishes.length > KEEP) wishes.shift();
      pending.push(w); store(w);
      return json(res, 201, { ...w, wait: sent(key) });
    }
    if (url.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return json(res, 403, { error: '관리자 암호가 맞지 않습니다' });
      if (req.method === 'GET' && url === '/api/admin/wishes') return json(res, 200, wishes);
      if (req.method === 'GET' && url === '/api/admin/ip') return json(res, 200, { ip: ip(req), forwarded: req.headers['x-forwarded-for'] || '' });
      const id = url.match(/^\/api\/admin\/wishes\/([\w-]+)$/)?.[1];
      if (req.method === 'DELETE' && id) {
        if (!wishes.some(w => w.id === id)) return json(res, 404, { error: '이미 없습니다' });
        wishes = wishes.filter(w => w.id !== id);
        pending = pending.filter(w => w.id !== id);
        store({ del: id }); all('remove', id);
        return json(res, 200, { ok: true });
      }
    }
    json(res, 404, { error: '없는 주소입니다' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: '서버 오류입니다' }); else res.destroy();
  }
});
server.listen(PORT, () => console.log(`http://localhost:${server.address().port}` + (ADMIN ? '' : ' (ADMIN_TOKEN이 없어 소망을 지울 수 없음)')));
process.on('SIGTERM', () => { for (const c of clients) c.end(); server.close(() => process.exit(0)) });
