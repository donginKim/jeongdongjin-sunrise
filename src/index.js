// 3D를 그릴 수 있으면 1:1 정동진을, 아니면 예전 2D 화면을 연다
if (document.createElement('canvas').getContext('webgl2')) import('./main.js');
else { for (const id of ['load', 'hint', 'joy', 'way', 'face', 'edge']) document.getElementById(id).remove(); const s = document.createElement('script'); s.src = 'app.js'; document.body.append(s) }

// 작은 화면에서는 제목을 누르면 배경, 소리 같은 나머지 기능이 펴진다
const at = id => document.getElementById(id), foot = document.querySelector('footer'), small = matchMedia('(max-width:600px),(max-height:500px)');
const menu = v => foot.classList.toggle('open', v);
document.querySelector('h1').onclick = () => { if (small.matches) menu(!foot.classList.contains('open')) };
for (const id of ['live', 'play', 'bg', 'open', 'full']) at(id).addEventListener('click', () => menu(false));
at('sky').addEventListener('pointerdown', () => menu(false)); addEventListener('keydown', e => { if (e.key === 'Escape') menu(false) });
const words = () => { at('wish').placeholder = small.matches ? '새해 소망 (모두에게 공개)' : '새해 소망이나 인사말'; menu(false) }; small.addEventListener('change', words); words();

// 문의 주소. 자동 수집을 줄이려고 화면에서 조합한다
const mail = ['steve99890', 'gmail.com'].join(String.fromCharCode(64));
for (const a of document.querySelectorAll('.mail')) { a.href = 'mailto:' + mail; a.textContent = mail }
