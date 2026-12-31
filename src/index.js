// 3D를 그릴 수 있으면 1:1 정동진을, 아니면 예전 2D 화면을 연다
if (document.createElement('canvas').getContext('webgl2')) import('./main.js');
else { for (const id of ['load', 'hint', 'joy', 'way', 'face', 'edge']) document.getElementById(id).remove(); const s = document.createElement('script'); s.src = 'app.js'; document.body.append(s) }
