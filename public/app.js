{
const $ = id => document.getElementById(id);
const RISE = Date.UTC(2026, 11, 31, 22, 39); // 2027-01-01 07:39 KST
const cv = $('sky');
let g = cv.getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let W = 0, H = 0, footH = 0, headH = 0, thumb = false, mode = 'live', sim = -40, last = 0, offset = 0;
let wishes = [], queue = [], turn = 0, flying = [];
const now = () => Date.now() + offset; // 서버 시계에 맞춘 현재 시각

// 분(일출 기준), 하늘 위, 중간, 수평선, 바다 위, 바다 아래, 별 밝기
const KEYS = [
  [-90, '070b1f', '0d1533', '182447', '0e1734', '060a1a', 1],
  [-45, '0f1a42', '24305f', '5a4468', '232a50', '0a1028', .8],
  [-25, '1f2f66', '5a4a80', 'c8625c', '4a3f66', '141a38', .3],
  [-8, '2e4a86', 'a5668a', 'f58a52', '8a5868', '1d2646', 0],
  [2, '36609e', 'd0808a', 'ffb060', 'b56e62', '22365c', 0],
  [14, '3a70ac', 'c9a09c', 'ffd08a', 'a08474', '234a70', 0],
  [35, '3677b2', '86aecb', 'f6dfb8', '6a92a8', '1f527a', 0]
];
const rgb = h => [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16));
function palette(m) {
  m = clamp(m, -90, 35);
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] < m) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = (m - a[0]) / (b[0] - a[0]);
  const c = [1, 2, 3, 4, 5].map(k => {
    const x = rgb(a[k]), y = rgb(b[k]);
    return 'rgb(' + x.map((v, j) => Math.round(v + (y[j] - v) * t)) + ')';
  });
  return { c, stars: a[6] + (b[6] - a[6]) * t };
}
const rand = s => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x) };
const stars = Array.from({ length: 130 }, (_, i) => [rand(i + 1), rand(i + 200), rand(i + 400)]);

function grad(y0, y1, stops) {
  const q = g.createLinearGradient(0, y0, 0, y1);
  stops.forEach(([p, c]) => q.addColorStop(p, c));
  return q;
}
function glow(x, y, r, color, a) {
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, `rgba(${color},${a})`);
  q.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = q;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}
function cliff(hz, m) {
  const u = Math.min(W * .4, H * .62), lit = clamp((m + 30) / 50, 0, 1);
  const dark = `rgb(${18 + 34 * lit},${16 + 24 * lit},${32 + 14 * lit})`;
  g.fillStyle = dark;
  g.beginPath();
  g.moveTo(0, hz - u * .36);
  g.bezierCurveTo(u * .3, hz - u * .4, u * .62, hz - u * .37, u * .78, hz - u * .3);
  g.bezierCurveTo(u * .88, hz - u * .2, u * .84, hz - u * .1, u, hz + 3);
  g.lineTo(0, hz + 3);
  g.fill();
  // 절벽 위 배 모양 호텔
  const x = u * .16, y = hz - u * .37, w = u * .56;
  g.fillStyle = `rgb(${44 + 150 * lit},${42 + 106 * lit},${66 + 76 * lit})`;
  g.beginPath();
  g.moveTo(x, y - u * .1); g.lineTo(x + w * 1.08, y - u * .125);
  g.quadraticCurveTo(x + w, y - u * .02, x + w * .88, y + u * .02);
  g.lineTo(x + w * .06, y + u * .02); g.fill();
  [[.1, .74, .145], [.17, .56, .19], [.26, .34, .235]].forEach(([a, b, h]) =>
    g.fillRect(x + w * a, y - u * h, w * b, u * .05));
  g.fillRect(x + w * .4, y - u * .29, w * .08, u * .06);
  g.fillStyle = `rgba(255,214,140,${1 - lit * .75})`;
  [[.13, 15, .13], [.2, 11, .175], [.29, 6, .22]].forEach(([a, n, h]) => {
    for (let i = 0; i < n; i++) g.fillRect(x + w * (a + i * .046), y - u * h, w * .02, u * .014);
  });
}
function pine(m) {
  const u = Math.min(H * .5, W * .55), x = W - u * .2, b = H;
  g.strokeStyle = g.fillStyle = '#110e1c';
  g.lineCap = 'round';
  g.lineWidth = u * .045;
  g.beginPath(); g.moveTo(x + u * .06, b);
  g.bezierCurveTo(x + u * .1, b - u * .4, x - u * .1, b - u * .6, x, b - u * 1.02); g.stroke();
  g.lineWidth = u * .018;
  [[-.36, .86], [.2, .95], [-.2, 1.08], [-.24, .68]].forEach(([dx, dy]) => {
    g.beginPath(); g.moveTo(x - u * .01, b - u * (dy - .12));
    g.quadraticCurveTo(x + u * dx * .5, b - u * dy, x + u * dx, b - u * dy); g.stroke();
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.ellipse(x + u * (dx + (i - 2.5) * .055), b - u * (dy + .02 + rand(i + dx * 9) * .035), u * .075, u * .032, 0, 0, 7);
      g.fill();
    }
  });
}
function wrap(s, max) {
  const out = ['']; // 글자 단위로 줄을 나눈다
  for (const ch of s) {
    if (g.measureText(out.at(-1) + ch).width > max && out.at(-1)) out.push('');
    out[out.length - 1] += ch;
  }
  return out;
}
function next() {
  let s = queue.shift();
  if (!s && wishes.length) {
    const c = wishes[turn++ % wishes.length];
    if (!flying.some(f => f.id === c.id)) s = c;
  }
  return s && { id: s.id, text: s.text };
}
// TV 배경에서는 소망이 방송 자막처럼 화면 아래로 흐른다
function ticker(x, bottom, w, dt) {
  const fs = clamp(w * .03, 14, 20), h = fs * 2;
  g.save(); g.beginPath(); g.rect(x, bottom - h, w, h); g.clip();
  g.fillStyle = '#0b1026c8'; g.fillRect(x, bottom - h, w, h);
  g.font = `${fs}px "Gowun Dodum",sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
  if (!thumb) {
    const prev = flying.at(-1);
    if (!prev || prev.x + prev.w + fs * 3 < w) {
      const s = next();
      if (s) flying.push({ id: s.id, text: s.text, w: g.measureText(s.text).width, x: w });
    }
    flying.forEach((f, i) => {
      const p = flying[i - 1];
      f.w = g.measureText(f.text).width; // TV 크기가 바뀌면 글자 폭도 바뀐다
      f.x -= (still ? 30 : 65) * dt / 1000;
      if (p) f.x = Math.max(f.x, p.x + p.w + fs * 3);
    });
    flying = flying.filter(f => f.x + f.w > 0);
    g.fillStyle = '#ffe9c9';
    flying.forEach(f => g.fillText(f.text, x + f.x, bottom - h / 2 + 1));
  }
  g.restore();
}
function lanterns(t, dt, left, top, width, bottom) {
  if (thumb) return;
  const fs = clamp(W * .022, 14, 18), lh = fs * 1.4;
  g.font = `${fs}px "Gowun Dodum",sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // 새로 온 소망을 먼저 띄우고, 없으면 지난 소망을 차례로 다시 띄운다
  const prev = flying.at(-1);
  if (!prev || prev.y + prev.h / 2 < bottom - lh * 2.4) {
    const s = next();
    if (s) {
      const lines = wrap(s.text, Math.min(width - 70, 340));
      const w = Math.max(...lines.map(l => g.measureText(l).width)) + 30, h = lines.length * lh + 14;
      flying.push({ id: s.id, lines, w, h, x: clamp(left + width * (.2 + .6 * Math.random()), left + w / 2 + 10, left + width - w / 2 - 10), y: bottom });
    }
  }
  const speed = (still ? 12 : 26) + Math.min(queue.length, 20) * 2;
  flying = flying.filter(f => f.y > top);
  flying.forEach((f, i) => {
    f.y -= speed * dt / 1000;
    const x = f.x + (still ? 0 : Math.sin(t / 1700 + f.x) * 6), y = f.y;
    g.globalAlpha = clamp(Math.min((bottom - y) / 30, (y - top) / 60), 0, 1);
    glow(x, y, f.w * .7, '255,170,90', .25);
    g.fillStyle = '#ffe9c9';
    g.beginPath(); g.roundRect(x - f.w / 2, y - f.h / 2, f.w, f.h, 18); g.fill();
    g.fillStyle = '#43182a';
    f.lines.forEach((l, j) => g.fillText(l, x, y + (j - (f.lines.length - 1) / 2) * lh + 1));
  });
  g.globalAlpha = 1;
}
function seascape(m, t, hz, rk) {
  const R = Math.min(H * rk, W * .1), p = palette(m), c = p.c;
  g.fillStyle = grad(0, hz, [[0, c[0]], [.62, c[1]], [1, c[2]]]);
  g.fillRect(0, 0, W, hz + 1);
  g.fillStyle = '#fff';
  stars.forEach(([x, y, z], i) => {
    g.globalAlpha = p.stars * (.35 + z * .6) * (still ? 1 : .8 + .2 * Math.sin(t / 700 + i));
    g.beginPath(); g.arc(x * W, y * hz * .85, .6 + z, 0, 7); g.fill();
  });
  g.globalAlpha = 1;
  // 해: 윗부분이 수평선에 닿는 순간이 0분, 다 올라오기까지 약 3분
  const up = m <= 0 ? m * R * .645 : H * .42 * (1 - Math.exp(-m * R * .645 / (H * .42)));
  const sx = W * .56 + up * .55 * Math.min(1, W / H), sy = hz + R - up;
  const dawn = clamp((m + 40) / 40, 0, 1);
  g.save();
  g.beginPath(); g.rect(0, 0, W, hz); g.clip();
  glow(sx, Math.min(sy, hz), Math.max(W, H) * .55, '255,150,80', .55 * dawn);
  if (m > 0) {
    glow(sx, sy, R * 4, '255,225,150', .75);
    const e = clamp(m / 15, 0, 1);
    g.fillStyle = `rgb(255,${92 + 146 * e | 0},${48 + 142 * e | 0})`;
    g.beginPath(); g.arc(sx, sy, R, 0, 7); g.fill();
  }
  // 옅은 구름 띠
  for (let i = 0; i < 7; i++) {
    const y = hz * (.52 + i * .06), w = W * (.22 + rand(i + 9) * .25);
    const x = ((rand(i + 60) * 1.3 * W + (still ? 0 : t * .002)) % (W * 1.4)) - W * .2;
    g.fillStyle = `rgba(255,${150 + i * 9},${130 + i * 6},${.06 + .2 * dawn})`;
    g.beginPath(); g.ellipse(x, y, w, H * .006 + rand(i) * H * .007, 0, 0, 7); g.fill();
  }
  g.restore();
  g.fillStyle = grad(hz, H, [[0, c[3]], [1, c[4]]]);
  g.fillRect(0, hz, W, H - hz);
  // 물결과 해 그림자
  for (let i = 0; i < 46; i++) {
    const d = i / 46, y = hz + 2 + d * d * (H - hz), k = still ? 0 : t / 900;
    g.fillStyle = `rgba(255,255,255,${.03 + .05 * dawn})`;
    g.fillRect((rand(i + 5) * W + Math.sin(k + i) * 14) - W * .1, y, W * (.08 + d * .2), 1 + d * 2);
    if (m > 0) {
      const w = R * (.7 + d * 2.6) * (.6 + .4 * Math.sin(k * 2.2 + i * 1.9)) * clamp(m / 3, .15, 1);
      g.fillStyle = `rgba(255,${170 + 40 * clamp(m / 15, 0, 1) | 0},110,${.85 - d * .5})`;
      g.fillRect(sx - w + Math.sin(k + i * 2.4) * R * .3 * d, y, w * 2, 1.5 + d * 4);
    }
  }
  cliff(hz, m);
  if (m > 1) {
    g.strokeStyle = '#2b2030'; g.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const x = ((W * (.3 + i * .09) + (still ? 0 : t * .018)) % (W * 1.2)) - W * .1;
      const y = hz * (.62 + rand(i + 3) * .2), f = still ? 3 : 3 + 3 * Math.sin(t / 170 + i * 2);
      g.beginPath(); g.moveTo(x - 10, y - f); g.quadraticCurveTo(x - 4, y - 4, x, y);
      g.quadraticCurveTo(x + 4, y - 4, x + 10, y - f); g.stroke();
    }
  }
}
// ---- 1인칭 소품: s는 손 크기, side는 손이 들어오는 쪽(1 오른쪽, -1 왼쪽) ----
function line(color, w, ...p) {
  g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round';
  g.beginPath(); g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.stroke();
}
function box(color, x, y, w, h, r = 0) {
  g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill();
}
function oval(color, x, y, a, b, r = 0) {
  g.fillStyle = color; g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill();
}
function hold(x, y, s, side, skin, shade, sleeve, thing) {
  for (let i = 0; i < 4; i++) line(i % 2 ? shade : skin, s * .19, x, y - s * .28 + i * s * .19, x - side * s * .42, y - s * .3 + i * s * .19);
  thing();
  line(sleeve, s * .78, x + side * s * 1.25, y + s * 1.15, x + side * s * 2.6, y + s * 4.5);
  line(skin, s * .46, x + side * s * .62, y + s * .15, x + side * s * 1.02, y + s * .75);
  oval(skin, x + side * s * .56, y, s * .3, s * .46, side * -.25);
  line(shade, s * .27, x + side * s * .5, y - s * .12, x + side * s * .06, y - s * .27);
  line(skin, s * .22, x + side * s * .5, y - s * .14, x + side * s * .06, y - s * .29);
}
function steam(x, y, s, t) {
  for (let i = -1; i < 2; i += 2) {
    const k = still ? 0 : Math.sin(t / 800 + i) * s * .1;
    g.strokeStyle = '#ffffff55'; g.lineWidth = s * .07;
    g.beginPath(); g.moveTo(x + i * s * .12, y);
    g.bezierCurveTo(x + i * s * .3 + k, y - s * .3, x - i * s * .1 - k, y - s * .5, x + i * s * .16 + k, y - s * .85); g.stroke();
  }
}
function paperCup(x, y, s) {
  g.fillStyle = '#f4ead9';
  g.beginPath(); g.moveTo(x - s * .4, y - s * .7); g.lineTo(x + s * .4, y - s * .7);
  g.lineTo(x + s * .3, y + s * .65); g.lineTo(x - s * .3, y + s * .65); g.fill();
  box('#3b2630', x - s * .44, y - s * .82, s * .88, s * .16, s * .05);
  box('#b98a5e', x - s * .37, y - s * .4, s * .74, s * .62, s * .03);
}
function mug(x, y, s) {
  oval('#00000040', x, y + s * .56, s * .8, s * .16);
  oval('#e9dccb', x, y + s * .5, s * .74, s * .15);
  box('#fbf3e6', x - s * .4, y - s * .5, s * .8, s, s * .14);
  oval('#e2d2bd', x, y - s * .48, s * .4, s * .11);
  oval('#4a2719', x, y - s * .47, s * .34, s * .08);
}
function beer(x, y, s) {
  g.fillStyle = '#e8a02c';
  g.beginPath(); g.moveTo(x - s * .42, y - s * .75); g.lineTo(x + s * .42, y - s * .75);
  g.lineTo(x + s * .33, y + s * .75); g.lineTo(x - s * .33, y + s * .75); g.fill();
  box('#ffffff50', x - s * .28, y - s * .6, s * .09, s * 1.15, s * .04);
  box('#fff4dc', x - s * .45, y - s * .98, s * .9, s * .32, s * .14);
}
function remote(x, y, s) {
  g.save(); g.translate(x, y); g.rotate(-.18);
  box('#17151d', -s * .24, -s * .95, s * .48, s * 1.7, s * .1);
  oval('#d9402b', 0, -s * .78, s * .07, s * .07);
  for (let i = 0; i < 6; i++) oval('#8d8798', (i % 2 - .5) * s * .2, -s * .56 + (i >> 1) * s * .15, s * .05, s * .05);
  g.restore();
}
function table(y, a, b) {
  g.fillStyle = grad(y, H, [[0, a], [1, b]]); g.fillRect(0, y, W, H - y);
  g.fillStyle = '#ffffff30'; g.fillRect(0, y, W, 3);
}
// 창문이나 TV 안쪽에 바다를 그린다
function sea(x, y, w, h, hz, rk, m, t, tree) {
  const o = [W, H];
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
  [W, H] = [w, h];
  seascape(m, t, hz, rk);
  if (tree) pine(m);
  [W, H] = o;
  g.restore();
}
function clock(m) {
  if (m < -90) return '해 뜨기 전';
  const k = 459 + Math.floor(Math.min(m, 260));
  return `오전 ${Math.floor(k / 60)}:${two(k % 60)}`;
}
function tv(top, bottom, m, t, dt) {
  const w = Math.min(W * .92, (bottom - top) * 1.72), h = w / 1.78;
  const x = (W - w) / 2, y = top + (bottom - top - h) / 2;
  glow(x + w / 2, y + h / 2, w * .85, m > -25 ? '255,150,90' : '80,110,210', .3);
  box('#08070b', x - 7, y - 7, w + 14, h + 14, 8);
  sea(x, y, w, h, h * .64, .085, m, t, true);
  const f = clamp(w * .026, 11, 18);
  g.font = `${f}px "Gowun Dodum",sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left';
  box('#d9402b', x + f * .7, y + f * .7, f * 3, f * 1.7, 4);
  g.fillStyle = '#fff'; g.fillText('LIVE', x + f * 1.1, y + f * 1.6);
  const s = '정동진 ' + clock(m), tw = g.measureText(s).width;
  box('#0b1026b0', x + f * 4, y + f * .7, tw + f, f * 1.7, 4);
  g.fillStyle = '#fff'; g.fillText(s, x + f * 4.5, y + f * 1.6);
  ticker(x, y + h, w, dt);
  return { x, y, w, h };
}
function plant(x, y, s) {
  for (let i = -3; i < 4; i++) oval(i % 2 ? '#35543f' : '#2a4534', x + i * s * .16, y - s * (.95 - Math.abs(i) * .12), s * .11, s * .5, i * .32);
  box('#b9674a', x - s * .27, y - s * .52, s * .54, s * .52, s * .07);
}
const unit = () => clamp(Math.min(W * .15, (H - footH - headH) * .17), 12, 78);

const SCENES = {
  beach: { name: '정동진 앞바다', draw(m, t, dt) {
    const base = H - footH, s = unit(), hz = Math.min(H * .57, base - s * 1.7);
    sea(0, 0, W, H, hz, .06, m, t);
    const lit = clamp((m + 30) / 50, 0, 1), y = Math.max(hz + s * .9, base - s * .75);
    g.fillStyle = grad(y, H, [[0, `rgb(${30 + 110 * lit | 0},${25 + 70 * lit | 0},${42 + 38 * lit | 0})`], [1, '#17121f']]);
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(W * .3, y - s * .3, W * .6, y + s * .4, W, y);
    g.lineTo(W, H); g.lineTo(0, H); g.fill();
    pine(m);
    lanterns(t, dt, 0, headH, W, hz * .96);
    const x = W * .32, cy = base - s * .8;
    steam(x, cy - s * .9, s, t);
    hold(x, cy, s, -1, '#c23b32', '#98292a', '#26324f', () => {});
    hold(x, cy, s, 1, '#c23b32', '#98292a', '#26324f', () => paperCup(x, cy, s));
  } },
  cafe: { name: '바다 앞 카페 통창', draw(m, t, dt) {
    const base = H - footH, s = unit(), ty = base - s * .95, lit = clamp((m + 20) / 35, 0, 1);
    const e = Math.max(8, W * .018), hz = ty * .74;
    sea(0, 0, W, ty, hz, .065, m, t);
    // 유리에 비친 빛과 창틀
    g.fillStyle = '#ffffff0d';
    [.42, .5].forEach((a, i) => { g.beginPath(); g.moveTo(W * a, 0); g.lineTo(W * (a + .06 - i * .03), 0); g.lineTo(W * (a - .14 - i * .03), ty); g.lineTo(W * (a - .2), ty); g.fill() });
    const frame = `rgb(${34 + 50 * lit | 0},${26 + 28 * lit | 0},${28 + 18 * lit | 0})`;
    g.fillStyle = frame;
    g.fillRect(0, 0, W, e); g.fillRect(0, 0, e, ty); g.fillRect(W - e, 0, e, ty); g.fillRect(0, ty - e * 1.4, W, e * 1.4);
    (W > 700 ? [.46, .82] : [.8]).forEach(a => g.fillRect(W * a, 0, e * .7, ty));
    (W > 700 ? [.62, .9] : [.88]).forEach(a => {
      const x = W * a, y = Math.max(s * .7, headH * .5);
      line('#1c1518', 2, x, 0, x, y);
      glow(x, y + s * .25, s * 1.8, '255,205,130', .45 - .25 * lit);
      g.fillStyle = '#2b1d1c'; g.beginPath(); g.arc(x, y + s * .3, s * .4, Math.PI, 0); g.fill();
      oval('#ffe2ad', x, y + s * .32, s * .2, s * .1);
    });
    lanterns(t, dt, e, headH, W - e * 2, hz);
    table(ty, `rgb(${84 + 84 * lit | 0},${50 + 52 * lit | 0},${38 + 26 * lit | 0})`, '#2a1815');
    const px = W * .28, py = ty + s * .42;
    oval('#00000040', px, py + s * .1, s * .95, s * .22); oval('#f1e6d6', px, py, s * .9, s * .22);
    g.fillStyle = '#f6dfb1'; g.beginPath(); g.moveTo(px - s * .5, py); g.lineTo(px + s * .5, py - s * .05); g.lineTo(px + s * .5, py - s * .5); g.lineTo(px - s * .5, py - s * .42); g.fill();
    g.fillStyle = '#fff8ea'; g.fillRect(px - s * .5, py - s * .55, s, s * .16); oval('#d9402b', px + s * .15, py - s * .62, s * .13, s * .13);
    const x = W * .64, y = ty + s * .12;
    steam(x, y - s * .6, s, t);
    hold(x, y, s, 1, '#e8b594', '#cf9274', '#d8cbb8', () => mug(x, y, s));
  } },
  home: { name: '우리 집 거실 TV', compact: true, draw(m, t, dt) {
    const base = H - footH, s = unit(), lit = clamp((m + 20) / 45, 0, 1);
    g.fillStyle = grad(0, H, [[0, `rgb(${36 + 50 * lit | 0},${36 + 34 * lit | 0},${56 + 22 * lit | 0})`], [1, '#17141f']]); g.fillRect(0, 0, W, H);
    const cy = base - s * 1.55;
    g.fillStyle = '#241c25'; g.fillRect(0, cy + s * .7, W, H);
    box('#5c4038', W * .06, cy, W * .88, s * .75, 5);
    g.fillStyle = '#3d2a28'; [.28, .5, .72].forEach(a => g.fillRect(W * a, cy + s * .1, 2, s * .55));
    const r = tv(headH + 10, cy - 12, m, t, dt);
    box('#08070b', W / 2 - s * .6, r.y + r.h + 6, s * 1.2, Math.max(4, cy - r.y - r.h - 6));
    if (r.x > s * 1.4) {
      plant(W * .94 - s * .5, cy, s * 1.5);
      box('#d9c7ae', s * .5, cy - s * 2.6, s * 1.1, s * 1.4, 3); box('#6f8fae', s * .62, cy - s * 2.48, s * .86, s * 1.16);
      oval('#f0a868', s * 1.05, cy - s * 1.8, s * .2, s * .2);
    }
    // 담요를 덮고 뻗은 내 다리와 발
    const x = W * .42;
    [-1, 1].forEach(k => {
      oval('#f2e8da', x + k * s * .5, base - s * .75, s * .33, s * .6, k * .16);
      line('#d9402b', s * .09, x + k * s * .5 - s * .22, base - s * .92, x + k * s * .5 + s * .22, base - s * .92);
    });
    g.fillStyle = grad(base - s * .5, H, [[0, '#a8483f'], [1, '#5b2430']]);
    g.beginPath(); g.moveTo(x - s * 3.2, H); g.bezierCurveTo(x - s * 2, base, x - s * 1.2, base - s * .5, x - s * .5, base - s * .48);
    g.quadraticCurveTo(x, base - s * .2, x + s * .5, base - s * .48);
    g.bezierCurveTo(x + s * 1.2, base - s * .5, x + s * 2, base, x + s * 3.2, H); g.fill();
    line('#ffffff22', s * .1, x - s * 1.3, base - s * .1, x + s * 1.3, base - s * .1);
    const hx = W * .8, hy = base - s * .5;
    hold(hx, hy, s, 1, '#e8b594', '#cf9274', '#7a88a8', () => remote(hx, hy, s));
  } },
  bar: { name: '동네 술집 TV', compact: true, draw(m, t, dt) {
    const base = H - footH, s = unit(), ty = base - s * .7;
    g.fillStyle = grad(0, H, [[0, '#3b1c1a'], [1, '#1d0f12']]); g.fillRect(0, 0, W, H);
    g.fillStyle = '#00000030'; for (let x = 0; x < W; x += 64) g.fillRect(x, 0, 2, ty);
    const r = tv(headH + 10, ty - s * 1.15, m, t, dt);
    if (r.x > 90) {
      ['파전', '어묵탕', '골뱅이', '두부김치'].forEach((n, i) => {
        const x = i < 2 ? r.x * (.25 + i * .4) : W - r.x * (.65 - (i - 2) * .4), y = r.y + r.h * .12;
        box('#f0dfb8', x - 15, y, 30, n.length * 22 + 14, 2);
        g.fillStyle = '#3a1518'; g.font = '17px "Gowun Batang",serif'; g.textAlign = 'center';
        [...n].forEach((c, j) => g.fillText(c, x, y + 19 + j * 22));
      });
    }
    (W > 700 ? [.7, .92] : [.9]).forEach(a => {
      const x = W * a, y = headH * .3;
      line('#120a0b', 2, x, 0, x, y); glow(x, y + 14, s * 2.2, '255,160,80', .5);
      g.fillStyle = '#c23b32'; g.beginPath(); g.arc(x, y + s * .3, s * .38, Math.PI, 0); g.fill();
    });
    // 앞자리에서 같이 보는 손님들의 뒷모습
    [[.1, '#1b1420', 1], [.3, '#251a22', .88], [.93, '#1f1620', 1.02]].forEach(([a, c, k]) => {
      const x = W * a, u = s * k;
      oval(c, x, ty + u * .35, u * 1.05, u * .95); oval(c, x, ty - u * .8, u * .42, u * .5);
      line('#ff9a5a40', 2, x + u * .3, ty - u * 1.1, x + u * .4, ty - u * .8);
    });
    const cx = W * .3 + s * 1.05, cy = ty - s * (1.1 + (still ? 0 : .06 * Math.sin(t / 900)));
    line('#251a22', s * .28, W * .3 + s * .6, ty, cx, cy + s * .3); beer(cx, cy, s * .36);
    table(ty, '#7a4526', '#2b1512');
    // 내 술상
    const bx = W * .14;
    box('#2f7d4f', bx - s * .2, ty - s * .5, s * .4, s * 1.15, s * .1); box('#2f7d4f', bx - s * .09, ty - s * .92, s * .18, s * .5, s * .05);
    box('#e9f3e4', bx - s * .2, ty - s * .12, s * .4, s * .4); box('#d8dde0', bx - s * .1, ty - s * .98, s * .2, s * .1, 2);
    const px = W * .42, py = ty + s * .42;
    oval('#00000050', px, py + s * .08, s * 1.05, s * .25); oval('#e8e0d4', px, py, s, s * .24);
    oval('#d79a3d', px, py - s * .05, s * .8, s * .17);
    [-.5, -.2, .1, .4].forEach((a, i) => line(i % 2 ? '#4f7a3f' : '#c8492f', s * .07, px + a * s, py - s * .1, px + (a + .18) * s, py));
    const x = W * .72, y = base - s * .95;
    hold(x, y, s, 1, '#e8b594', '#cf9274', '#3f4c3a', () => beer(x, y, s));
  } }
};
let scene = 'beach';
try { const v = localStorage.getItem('scene'); if (Object.hasOwn(SCENES, v)) scene = v } catch {}
function draw(m, t, dt) { SCENES[scene].draw(m, t, dt) }
const two = n => String(n).padStart(2, '0');
function put(id, s) { if ($(id).textContent !== s) $(id).textContent = s }
function words(m) {
  if (mode === 'live') {
    const s = Math.ceil((RISE - now()) / 1000);
    put('count', s > 0 ? `해 뜨기까지 ${Math.floor(s / 3600)}시간 ${two(Math.floor(s / 60) % 60)}분 ${two(s % 60)}초`
      : '2027년 새해가 밝았습니다');
    put('note', s > 0 ? '2027년 1월 1일 오전 7시 39분, 이 화면에서 해가 뜹니다' : '새해 복 많이 받으세요');
  } else {
    const k = 459 + Math.floor(m);
    put('count', `미리보기 오전 ${Math.floor(k / 60)}시 ${two(k % 60)}분`);
    put('note', m >= 0 ? '새해 복 많이 받으세요' : '수평선이 밝아지고 있습니다');
  }
}
function setMode(v) {
  mode = v;
  $('live').setAttribute('aria-pressed', v === 'live');
  $('play').setAttribute('aria-pressed', v === 'play');
}
// 해가 뜨면 새해 인사가 뜨고, 바닷가에서는 폭죽이 터진다
let party = 0;
const FIRE = ['255,90,60', '255,210,90', '255,122,192', '127,227,255', '165,139,255'], rnd = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453; return v - Math.floor(v) };
function greet(m, dt) {
  const up = m >= 0, live = mode === 'live'; $('hny').classList.toggle('on', up); party = up ? party + dt : 0;
  if (!up || scene !== 'beach' || live && m > 60) return; const sec = live ? m * 60 : party, few = still || live && m > 10;
  for (let j = 0; j < 5; j++) {
    const at = sec - j * 1.04, n = Math.floor(at / 5.2), a = at - n * 5.2 - rnd(j, n) * .5; if (n < 0 || a < 0 || a > 4 || few && (j > 1 || rnd(n, j + 20) > .5)) continue;
    const h = k => rnd(j * 13 + k, n + 1), side = (n + j) % 2 ? 1 : -1, x = W * (side > 0 ? .8 + .14 * h(1) : .12 + .22 * h(1)), y = H * (.2 + .14 * h(3)), R = Math.min(W, H) * (.1 + .05 * h(6)), c = FIRE[Math.floor(h(8) * 5)], b = a - 1.25;
    if (b < 0) { const q = 1 - (1 - a / 1.25) ** 2, py = H * .56 + (y - H * .56) * q; g.strokeStyle = 'rgba(255,215,150,.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + 16 * (1 - a / 1.25)); g.stroke(); continue }
    const o = 1 - Math.exp(-2.5 * b), o0 = 1 - Math.exp(-2.5 * Math.max(0, b - .16)), al = Math.max(0, 1 - b / 2.5); g.strokeStyle = `rgba(${c},${al})`; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i < 54; i++) { const t = i * 2.39996, r = R * Math.sqrt((i + .5) / 54), dy = b * b * R * .1; g.moveTo(x + Math.cos(t) * r * o0, y + Math.sin(t) * r * o0 + dy); g.lineTo(x + Math.cos(t) * r * o, y + Math.sin(t) * r * o + dy) } g.stroke();
  }
}
function frame(t) {
  const dt = Math.min(100, t - last); last = t;
  if (mode === 'play') {
    sim += dt * 70 / 60000;
    if (sim >= 30) { sim = 30; setMode('scrub') }
  }
  const m = mode === 'live' ? (now() - RISE) / 60000 : sim;
  $('scrub').value = clamp(m, -40, 30);
  draw(m, t, dt); words(m); greet(m, dt / 1000);
  requestAnimationFrame(frame);
}
function size() {
  const r = Math.min(2, devicePixelRatio || 1);
  if (W !== cv.clientWidth) flying = []; // 화면을 돌리면 새 폭에 맞춰 다시 띄운다
  W = cv.clientWidth; H = cv.clientHeight;
  footH = document.querySelector('footer').offsetHeight;
  headH = document.querySelector('header').offsetHeight;
  cv.width = W * r; cv.height = H * r;
  g.setTransform(r, 0, 0, r, 0, 0);
}
const ro = new ResizeObserver(size);
ro.observe(cv); ro.observe(document.querySelector('header')); ro.observe(document.querySelector('footer')); size();

$('live').onclick = () => setMode('live');
$('play').onclick = () => { sim = -40; setMode('play') };
$('scrub').oninput = e => { sim = +e.target.value; setMode('scrub') };
function setScene(k) {
  scene = k; flying = [];
  document.body.classList.toggle('compact', !!SCENES[k].compact);
  try { localStorage.setItem('scene', k) } catch {}
}
setScene(scene);
// 배경 고르기: 지금 하늘 그대로 작은 그림을 그려 보여 준다
$('bg').onclick = () => {
  $('choices').replaceChildren(...Object.entries(SCENES).map(([k, v]) => {
    const b = document.createElement('button'), c = document.createElement('canvas');
    b.setAttribute('aria-pressed', k === scene);
    c.width = 480; c.height = 300;
    const old = [g, W, H, footH, headH];
    g = c.getContext('2d'); g.scale(2, 2);
    [W, H, footH, headH, thumb] = [240, 150, 0, 0, true];
    v.draw(4, 0, 0);
    [g, W, H, footH, headH] = old; thumb = false;
    b.append(c, v.name);
    b.onclick = () => { setScene(k); $('scenes').close() };
    return b;
  }));
  $('scenes').showModal();
};
$('bgclose').onclick = () => $('scenes').close();
// 화면만 보기: 메뉴를 숨기고, 되는 브라우저에서는 전체 화면으로 바꾼다
const clean = v => { document.body.classList.toggle('clean', v); $(v ? 'back' : 'full').focus() };
$('full').onclick = () => { clean(true); $('stage').requestFullscreen?.().catch(() => {}) };
$('back').onclick = () => { clean(false); if (document.fullscreenElement) document.exitFullscreen() };
document.onfullscreenchange = () => { if (!document.fullscreenElement && document.body.classList.contains('clean')) clean(false) };

function add(list) {
  const fresh = list.filter(w => !wishes.some(x => x.id === w.id));
  wishes = [...wishes, ...fresh].slice(-100);
  return fresh;
}
function showList() {
  if (!$('panel').open) return;
  const rows = wishes.length ? wishes.toReversed() : [{ text: '아직 소망이 없습니다. 첫 소망을 띄워 주세요.' }];
  $('list').replaceChildren(...rows.map(w => {
    const li = document.createElement('li');
    li.textContent = w.text;
    return li;
  }));
}
const people = n => put('people', `지금 ${n.toLocaleString('ko')}명이 함께 보고 있습니다`);
// GitHub Pages에서 열면 소망 서버가 다른 주소에 있다
const API = location.hostname.endsWith('.github.io') ? 'https://wishes-production-71634f78.up.railway.app' : '';
let es;
const WX = [[0, '맑음'], [1, '대체로 맑음'], [2, '구름 조금'], [3, '흐림'], [48, '안개'], [57, '이슬비'], [67, '비'], [77, '눈'], [82, '소나기'], [86, '소낙눈'], [99, '천둥번개']], WIND = ['북풍', '북동풍', '동풍', '남동풍', '남풍', '남서풍', '서풍', '북서풍'];
const setWx = w => put('wx', w ? `${WX.find(n => w.code <= n[0])?.[1] ?? '흐림'}, ${Math.round(w.temp) || 0}℃, ${WIND[Math.round(w.dir / 45) % 8]} ${Math.round(w.wind)}m/s` : '');
function connect() {
  es = new EventSource(API + '/api/stream');
  const on = (k, f) => es.addEventListener(k, e => { f(JSON.parse(e.data)); showList() });
  on('init', d => { offset = d.now - Date.now(); wishes = d.wishes; people(d.count) });
  on('wishes', d => { queue = [...queue, ...add(d)].slice(-40) });
  on('remove', id => { for (const k of [wishes, queue, flying]) { const i = k.findIndex(w => w.id === id); if (i >= 0) k.splice(i, 1) } });
  on('count', people);
  on('weather', setWx);
  on('init', d => setWx(d.weather || null));
  es.onerror = () => {
    put('people', '소망 서버에 연결하고 있습니다');
    if (es.readyState === 2) setTimeout(connect, 3000 + Math.random() * 5000);
  };
}
connect();
// 연달아 보내면 서버가 정한 시간만큼 버튼에 남은 초를 보여 주고 기다린다
const ME = (() => { let v; try { v = localStorage.getItem('me') } catch {} if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('me', v) } catch {} } return v })();
function cool(sec) {
  const until = Date.now() + sec * 1000, f = () => { const n = Math.ceil((until - Date.now()) / 1000); $('send').disabled = n > 0; $('send').textContent = n > 0 ? n + '초' : '띄우기'; if (n > 0) setTimeout(f, 200) }; f();
}
$('form').onsubmit = async e => {
  e.preventDefault();
  const text = $('wish').value.trim();
  if (!text) return put('msg', '소망을 적어 주세요');
  $('send').disabled = true; let wait = 0;
  try {
    const r = await fetch(API + '/api/wishes', { method: 'POST', body: JSON.stringify({ text, me: ME }) });
    const d = await r.json(); wait = d.wait || 0; delete d.wait;
    if (!r.ok) throw new Error(d.error);
    queue.unshift(...add([d])); showList();
    $('wish').value = ''; put('msg', '소망을 띄웠습니다');
  } catch (x) {
    put('msg', x instanceof TypeError || x instanceof SyntaxError ? '연결이 끊겨 띄우지 못했습니다. 다시 눌러 주세요.' : x.message);
  }
  cool(wait);
};
$('open').onclick = () => { $('panel').showModal(); showList() };
$('close').onclick = () => $('panel').close();

let ac;
$('sound').onclick = async () => {
  if (!ac) {
    ac = new AudioContext();
    const n = ac.sampleRate * 4, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain();
    const lfo = ac.createOscillator(), depth = ac.createGain();
    src.buffer = buf; src.loop = true; f.type = 'lowpass'; f.frequency.value = 520;
    v.gain.value = .16; lfo.frequency.value = .12; depth.gain.value = .11;
    lfo.connect(depth).connect(v.gain);
    src.connect(f).connect(v).connect(ac.destination);
    src.start(); lfo.start();
    await ac.resume();
  } else if (ac.state === 'running') await ac.suspend();
  else await ac.resume();
  $('sound').setAttribute('aria-pressed', ac.state === 'running');
};

requestAnimationFrame(frame);
}
