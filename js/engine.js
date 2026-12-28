// Движок игры. Работает и в браузере (на странице ведущего), и в Node (для тестов).
// Ничего не хранит на сервере: всё состояние живёт в памяти страницы ведущего.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SvoyaEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
function createEngine(game, env = {}) {
  const pics = (list) => (list && list.length ? list.map((n) => (n === '+' ? { t: '+' } : { src: n })) : null);
  const modPics = {};
  Object.entries(game.modifiers).forEach(([k, m]) => (modPics[k] = { ...m, pics: null }));
// ---------- состояние ----------
function newState() {
  return { phase: 'lobby', intro: false, players: {}, tour: 0, used: {}, cur: null, chooser: null, final: null };
}
let state = newState();
  const emit = () => env.onChange && env.onChange();
const slotKey = (t, th, s) => `${t}-${th}-${s}`;
const playerList = () => Object.values(state.players);
const online = () => playerList().filter((p) => p.online);

function tourSlots(t) {
  const out = [];
  game.tours[t].themes.forEach((th, ti) => th.slots.forEach((_, si) => out.push(slotKey(t, ti, si))));
  return out;
}
const tourDone = () => tourSlots(state.tour).every((k) => state.used[k]);

// ---------- очки ----------
// Возвращает фактическое изменение очков с учётом «двойного риска» и «щита»
function applyScore(p, base) {
  let delta = base;
  const notes = [];
  if (p.double) {
    delta *= 2;
    p.double = false;
    notes.push('двойной риск');
  }
  if (delta < 0 && p.shield) {
    delta = 0;
    p.shield = false;
    notes.push('щит сработал');
  }
  p.score += delta;
  return { delta, notes };
}

// ---------- представление состояния ----------
function curView(role, pid) {
  const c = state.cur;
  if (!c) return null;
  const s = c.slot;
  const host = role === 'host';
  const hideQ = s.kind === 'mod' || (s.kind === 'cat' && c.status === 'cat_pick');
  const showQ = host || !hideQ;
  const showA = host || c.status === 'revealed';
  const betsVisible = host || c.status === 'bet_reveal' || c.status === 'revealed';
  const bets = {};
  Object.entries(c.bets || {}).forEach(([id, b]) => {
    if (betsVisible || id === pid) bets[id] = b;
  });
  return {
    key: c.key, th: c.th, s: c.s, theme: c.themeName, pts: s.pts, kind: s.kind, mod: s.mod,
    modInfo: s.mod ? modPics[s.mod] : null,
    invert: !!s.invert, status: c.status, who: c.who, chooser: c.chooser, locked: c.locked,
    result: c.result, hostJudged: !!s.hostJudged, wrong: c.wrong || [],
    q: showQ ? s.q || null : null,
    img: showQ ? s.img || null : null,
    pics: showQ ? pics(s.pics) : null,
    a: showA ? s.a || null : null,
    note: host ? s.note || null : null,
    bets, betsIn: Object.keys(c.bets || {}), verdicts: c.verdicts || {},
  };
}

function finalView(role, pid) {
  const f = state.final;
  if (!f) return null;
  const host = role === 'host';
  const reveal = f.phase === 'result';
  const bets = {};
  Object.entries(f.bets).forEach(([id, b]) => {
    if (host || reveal || id === pid) bets[id] = b;
  });
  return {
    phase: f.phase, rule: game.final.rule, title: game.final.title, unit: game.final.unit || '',
    options: game.final.options.map((o, i) => ({ name: o.name, struck: f.struck.includes(i), value: host || reveal ? o.value : null })),
    order: f.order, striker: f.order[f.struck.length % f.order.length] || null,
    chosen: f.chosen, bets, betsIn: Object.keys(f.bets), result: f.result,
  };
}

function viewFor(role, pid) {
  const t = game.tours[state.tour];
  const board = t
    ? t.themes.map((th, ti) => ({
        name: th.name,
        slots: th.slots.map((s, si) => ({
          pts: s.pts,
          used: !!state.used[slotKey(state.tour, ti, si)],
          open: state.cur ? state.cur.key === slotKey(state.tour, ti, si) : false,
          kind: role === 'host' ? s.kind : undefined,
          mod: role === 'host' ? s.mod : undefined,
        })),
      }))
    : [];
  return {
    title: game.title, phase: state.phase, intro: !!state.intro && state.phase === 'board', themeNames: t ? t.themes.map((x) => x.name) : [], tour: state.tour, tourName: t ? t.name : '', tourCount: game.tours.length,
    tourDone: state.phase === 'board' ? tourDone() : false,
    board, players: playerList().map(({ id, name, score, shield, double, online: on }) => ({ id, name, score, shield, double, online: on })),
    chooser: state.chooser, cur: curView(role, pid), final: finalView(role, pid),
    route: game.route || [], joinUrl: env.joinUrl || '', code: env.code || '', qr: role === 'tv' || role === 'host' ? env.qr || null : null,
  };
}

// ---------- действия ----------
function reveal(c, result) {
  c.status = 'revealed';
  if (result !== undefined) c.result = result;
}

function verdict(ok) {
  const c = state.cur;
  if (!c || c.status !== 'answering' || !c.who) return;
  const p = state.players[c.who];
  const s = c.slot;
  let base = ok ? s.pts : -s.pts;
  if (s.invert) base = -base;
  const { delta, notes } = applyScore(p, base);
  c.result = { who: p.name, ok, delta, notes };
  if (ok && s.kind === 'q') state.chooser = p.id;
  if (ok || s.kind === 'cat' || s.invert) return reveal(c);
  c.wrong.push({ who: p.name, delta, notes });
  c.locked.push(p.id);
  c.who = null;
  c.status = 'buzz';
  if (c.locked.length >= online().length) reveal(c);
}

function doMod(params = {}) {
  const c = state.cur;
  if (!c || c.slot.kind !== 'mod' || c.status !== 'mod') return;
  const m = c.slot.mod;
  const target = state.players[params.target || state.chooser];
  let text = '';
  if (m === 'double' || m === 'shield') {
    if (!target) return;
    target[m] = true;
    text = `${target.name}: ${game.modifiers[m].title}`;
  } else if (m === 'steal') {
    const from = state.players[params.from];
    const to = state.players[params.target || state.chooser];
    if (!from || !to || from.id === to.id) return;
    const amt = game.modifiers.steal.amount || 300;
    from.score -= amt;
    to.score += amt;
    text = `${to.name} забирает ${amt} очков у ${from.name}`;
  } else if (m === 'swap') {
    const a = state.players[params.target || state.chooser];
    const b = state.players[params.from];
    if (!a || !b || a.id === b.id) return;
    [a.score, b.score] = [b.score, a.score];
    text = `${a.name} и ${b.name} меняются очками`;
  }
  reveal(c, { text });
}

function handleHost(m) {
  const c = state.cur;
  switch (m.type) {
    case 'start':
      if (playerList().length === 0) return;
      state.phase = 'board';
      state.intro = true;
      if (!state.chooser) state.chooser = playerList()[0].id;
      break;
    case 'introDone':
      state.intro = false;
      break;
    case 'setChooser':
      if (state.players[m.pid]) state.chooser = m.pid;
      break;
    case 'pick': {
      if (state.phase !== 'board' || c || state.intro) return;
      const th = game.tours[state.tour].themes[m.th];
      const slot = th && th.slots[m.s];
      const key = slotKey(state.tour, m.th, m.s);
      if (!slot || state.used[key]) return;
      state.cur = {
        key, th: m.th, s: m.s, slot, themeName: th.name, chooser: state.chooser, who: null,
        locked: [], wrong: [], result: null, bets: {}, verdicts: {},
        status: slot.kind === 'cat' ? 'cat_pick' : slot.kind === 'mod' ? 'mod' : slot.kind === 'bet' ? 'betting' : 'buzz',
      };
      break;
    }
    case 'rename': {
      const nm = String(m.name || '').trim().slice(0, 24);
      if (state.players[m.pid] && nm) state.players[m.pid].name = nm;
      break;
    }
    case 'catTo':
      if (c && c.status === 'cat_pick' && state.players[m.pid]) {
        c.who = m.pid;
        c.status = 'answering';
      }
      break;
    case 'verdict':
      verdict(!!m.ok);
      break;
    case 'applyMod':
      doMod(m);
      break;
    case 'betReveal':
      if (c && c.status === 'betting') c.status = 'bet_reveal';
      break;
    case 'betVerdict':
      if (c && c.status === 'bet_reveal' && c.bets[m.pid] && c.verdicts[m.pid] === undefined) {
        const p = state.players[m.pid];
        const bet = c.bets[m.pid].bet;
        p.score += m.ok ? bet : -bet;
        c.verdicts[m.pid] = !!m.ok;
        if (Object.keys(c.bets).every((id) => c.verdicts[id] !== undefined)) reveal(c);
      }
      break;
    case 'skip':
      if (c && ['buzz', 'answering', 'cat_pick', 'betting', 'bet_reveal', 'casino_pick'].includes(c.status)) reveal(c);
      break;
    case 'close':
      if (c && c.status === 'revealed') {
        state.used[c.key] = true;
        state.cur = null;
      }
      break;
    case 'nextTour':
      if (state.phase === 'board' && !c) {
        if (state.tour + 1 < game.tours.length) { state.tour += 1; state.intro = true; }
        else state.phase = 'final_ready';
      }
      break;
    case 'startFinal': {
      if (state.phase !== 'final_ready' && state.phase !== 'board') return;
      state.phase = 'final';
      const order = playerList().slice().sort((a, b) => a.score - b.score).map((p) => p.id);
      state.final = { phase: 'strike', struck: [], order, chosen: null, bets: {}, result: null };
      break;
    }
    case 'finalReveal':
      finalReveal();
      break;
    case 'adjust':
      if (state.players[m.pid]) state.players[m.pid].score += Number(m.delta) || 0;
      break;
    case 'removePlayer':
      delete state.players[m.pid];
      if (state.chooser === m.pid) state.chooser = null;
      break;
    case 'reset': {
      const keep = playerList().map((p) => ({ ...p, score: 0, shield: false, double: false }));
      state = newState();
      keep.forEach((p) => (state.players[p.id] = p));
      break;
    }
    default:
      return;
  }
  emit();
}

function finalReveal() {
  const f = state.final;
  if (!f || f.phase !== 'bet') return;
  const real = game.final.options[f.chosen].value;
  const entries = Object.entries(f.bets).map(([id, b]) => ({ id, ...b, diff: Math.abs(b.value - real) }));
  if (!entries.length) return;
  const best = Math.min(...entries.map((e) => e.diff));
  const winners = entries.filter((e) => e.diff === best).map((e) => e.id);
  entries.forEach((e) => {
    const p = state.players[e.id];
    if (!p) return;
    p.score += winners.includes(e.id) ? e.bet : -e.bet;
  });
  f.result = { value: real, unit: game.final.unit || '', name: game.final.options[f.chosen].name, winners, entries };
  f.phase = 'result';
}

function handlePlayer(pid, m) {
  const p = state.players[pid];
  if (m.type === 'join') {
    if (state.players[pid]) return;
    const name = String(m.name || '').trim().slice(0, 24) || `Игрок ${playerList().length + 1}`;
    state.players[pid] = { id: pid, name, score: 0, shield: false, double: false, online: true };
    if (!state.chooser) state.chooser = pid;
    return emit();
  }
  if (!p) return;
  const c = state.cur;
  if (m.type === 'buzz') {
    if (c && c.status === 'buzz' && !c.locked.includes(pid)) {
      c.who = pid;
      c.status = c.slot.kind === 'casino' ? 'casino_pick' : 'answering';
      emit();
    }
  } else if (m.type === 'casinoPick') {
    if (c && c.status === 'casino_pick' && c.who === pid && ['red', 'black', 'zero'].includes(m.color)) {
      const r = Math.floor(Math.random() * 37); // как в европейской рулетке: 0 и по 18 красных и чёрных
      const roll = r === 0 ? 'zero' : r % 2 ? 'red' : 'black';
      const ok = roll === m.color;
      const win = m.color === 'zero' ? c.slot.pts * (game.casinoZeroMult || 10) : c.slot.pts;
      const { delta, notes } = applyScore(p, ok ? win : -c.slot.pts);
      reveal(c, { who: p.name, ok, delta, notes, roll, color: m.color });
      emit();
    }
  } else if (m.type === 'bet') {
    if (c && c.status === 'betting') {
      const max = Math.max(0, p.score);
      const bet = Math.min(max, Math.max(0, Math.floor(Number(m.bet) || 0)));
      c.bets[pid] = { bet, answer: String(m.answer || '').slice(0, 200), name: p.name };
      emit();
    }
  } else if (m.type === 'strike') {
    const f = state.final;
    if (f && f.phase === 'strike' && f.order[f.struck.length % f.order.length] === pid) {
      const i = Number(m.idx);
      if (Number.isInteger(i) && i >= 0 && i < game.final.options.length && !f.struck.includes(i)) {
        f.struck.push(i);
        if (f.struck.length === game.final.options.length - 1) {
          f.chosen = game.final.options.findIndex((_, k) => !f.struck.includes(k));
          f.phase = 'bet';
        }
        emit();
      }
    }
  } else if (m.type === 'finalBet') {
    const f = state.final;
    if (f && f.phase === 'bet') {
      const max = Math.max(0, p.score);
      const bet = Math.min(max, Math.max(0, Math.floor(Number(m.bet) || 0)));
      const value = Number(String(m.value).replace(',', '.'));
      if (!Number.isFinite(value)) return;
      f.bets[pid] = { bet, value, name: p.name };
      emit();
    }
  }
}


  return {
    handleHost,
    handlePlayer,
    view: viewFor,
    getState: () => state,
    setOnline(pid, on) {
      const p = state.players[pid];
      if (p && p.online !== on) { p.online = on; emit(); }
    },
    hello(pid) {
      const p = pid && state.players[pid];
      if (p && !p.online) { p.online = true; emit(); }
    },
  };
}

return { createEngine };
});
