// Общий код трёх страниц
// Страница получает код комнаты из адреса (#abcde)
function roomCode() { return (location.hash || '').replace('#', '').trim().toLowerCase(); }
function connect(role, onMsg) {
  const banner = document.createElement('div');
  banner.id = 'netbanner';
  banner.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99;background:#cf3d42;color:#fff;text-align:center;padding:6px;font:14px sans-serif;display:none';
  document.body.appendChild(banner);
  const code = roomCode();
  if (!code) { document.body.innerHTML = '<p style="font:20px sans-serif;padding:24px;color:#fff">Нет кода комнаты в адресе. Откройте ссылку или отсканируйте QR-код с экрана ведущего.</p>'; return { pid: null, send() {} }; }
  return SvoyaNet.startClient(role, code, (m) => { banner.style.display = 'none'; onMsg(m); }, (s, e) => {
    banner.style.display = s === 'ok' ? 'none' : 'block';
    banner.textContent = s === 'connecting' ? 'Подключаюсь к ведущему…' : 'Нет связи с ведущим' + (e ? ' (' + e + ')' : '') + ', пробую снова';
  });
}

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = (st, id) => (st.players.find((p) => p.id === id) || {}).name || '';
const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);

function chips(p) {
  return (p.shield ? '<i class="chip shield">щит</i>' : '') + (p.double ? '<i class="chip dbl">×2</i>' : '');
}

function scoreboard(st, withChooser = true) {
  return `<div class="score">${st.players
    .map((p) => {
      const cls = [p.score < 0 ? 'neg' : '', !p.online ? 'off' : '', st.cur && st.cur.who === p.id ? 'now' : ''].join(' ');
      const pick = withChooser && st.chooser === p.id && !st.cur ? '<span class="picker">выбирает</span>' : '';
      return `<div class="pl ${cls}"><div class="pn">${esc(p.name)}${chips(p)}</div><div class="ps">${p.score}</div>${pick}</div>`;
    })
    .join('')}</div>`;
}

function routeBar() { return ''; }

function picsHtml(pics) {
  if (!pics || !pics.length) return '';
  return `<div class="pics">${pics.map((x) => (x.src ? `<img class="art" src="${esc(x.src)}" alt="" onerror="this.style.display='none'">` : `<span class="plus">${esc(x.t)}</span>`)).join('')}</div>`;
}

function picHtml(cur) {
  let h = '';
  if (cur.img) h += `<img class="photo" src="${esc(cur.img)}" alt="">`;
  return h + picsHtml(cur.pics);
}

function wrongHtml(cur) {
  return (cur.wrong || []).map((w) => `<div class="wrong"><b>Ошибка</b> ${esc(w.who)}: ${sign(w.delta)}${w.notes && w.notes.length ? ' (' + w.notes.join(', ') + ')' : ''}</div>`).join('');
}

// карточка вопроса: сверху тема и цена, ниже текст
function pass(label, dest, fare, body) {
  return `<div class="pass"><div class="pass-top"><span>${esc(dest)}</span><span class="fare">${fare == null ? '' : fare}</span></div><div class="pass-main">${body}</div></div>`;
}

function questionBlock(cur, st) {
  if (cur.kind === 'mod') {
    const m = cur.modInfo || {};
    return pass('Особое условие', 'Модификатор', null, `${picsHtml(m.pics)}<h1 class="q">${esc(m.title)}</h1><p class="lead">${esc(m.text)}</p>`);
  }
  let tags = '';
  if (cur.invert) tags += `<div class="tag warn">Плюс на минус: за верный ответ очки снимаются</div>`;
  if (cur.kind === 'cat') tags += `<div class="tag">Кот в мешке</div>`;
  if (cur.kind === 'casino') tags += `<div class="tag">Казино</div>`;
  if (cur.kind === 'bet') tags += `<div class="tag">Ва-банк: ставь сколько хочешь</div>`;
  if (cur.kind === 'cat' && cur.status === 'cat_pick') {
    return pass('Направление', cur.theme, cur.pts, `<h1 class="q">Кот в мешке</h1><p class="lead">${esc(nameOf(st, cur.chooser))} выбирает, кому отдать вопрос</p>`);
  }
  return pass('Направление', cur.theme, cur.pts, tags + picHtml(cur) + (cur.q ? `<h1 class="q">${esc(cur.q)}</h1>` : ''));
}

function roulette() {
  return `<div class="roulette"><span class="disc red">красное</span><span class="disc zero">зеро</span><span class="disc black">чёрное</span></div>`;
}
