const $ = id => document.getElementById(id);
const call = async (url, method = 'GET') => {
  const r = await fetch(url, { method, headers: { authorization: 'Bearer ' + $('t').value } });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
};
$('f').onsubmit = async e => {
  e.preventDefault();
  try {
    const list = await call('/api/admin/wishes');
    $('m').textContent = `최근 소망 ${list.length}개`;
    $('l').replaceChildren(...list.reverse().map(w => {
      const li = document.createElement('li'), s = document.createElement('span'), b = document.createElement('button');
      s.textContent = (w.name ? w.name + ': ' : '') + w.text;
      b.textContent = '지우기';
      b.onclick = async () => {
        try { await call('/api/admin/wishes/' + w.id, 'DELETE'); li.remove() } catch (x) { $('m').textContent = x.message }
      };
      li.append(s, b);
      return li;
    }));
  } catch (x) { $('m').textContent = x.message }
};
