// node test/engine.test.js — прогон движка и проверки файла игры без сети
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { normalize } = require('../js/schema.js');
const { createEngine } = require('../js/engine.js');

const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', 'sample.json'), 'utf8'));
const r = normalize(sample);
assert.deepEqual(r.errors, [], 'пример проходит проверку');

// ошибки файла объясняются по-русски
const bad = normalize({ tours: [{ themes: [{ name: 'A', slots: [{ pts: 0, q: 'x' }, { pts: 100, kind: 'zzz' }, { pts: 100, q: 'без ответа' }] }] }] });
assert.ok(bad.errors.length >= 4, 'найдены ошибки: ' + bad.errors.join(' | '));
assert.equal(normalize('{не json').game, null);
// км как старое имя value
const old = normalize({ ...sample, final: { ...sample.final, options: [{ name: 'a', km: 5 }, { name: 'b', km: 7 }] } });
assert.equal(old.game.final.options[0].value, 5);

const game = r.game;
let changes = 0;
const eng = createEngine(game, { onChange: () => changes++, code: 'test', joinUrl: 'x', qr: 'data:' });
const H = (m) => eng.handleHost(m);
const P = (pid, m) => eng.handlePlayer(pid, m);
const st = () => eng.view('host');
const score = (n) => st().players.find((p) => p.name === n).score;
const id = (n) => st().players.find((p) => p.name === n).id;
const find = (theme, pts) => { const t = st().board.findIndex((x) => x.name === theme); return [t, st().board[t].slots.findIndex((s) => s.pts === pts)]; };

['a', 'b', 'c'].forEach((p, i) => { eng.hello(p); P(p, { type: 'join', name: ['Аня', 'Боря', ''][i] }); });
assert.equal(st().players[2].name, 'Игрок 3');
H({ type: 'start' }); assert.equal(st().intro, true);
let [t, s] = find('Космос', 100);
H({ type: 'pick', th: t, s }); assert.equal(st().cur, null, 'во время заставки нельзя выбрать');
H({ type: 'introDone' });
H({ type: 'pick', th: t, s }); assert.equal(st().cur.status, 'buzz');
assert.equal(eng.view('player', 'a').cur.a, null, 'ответ скрыт от игроков');
P('a', { type: 'buzz' }); H({ type: 'verdict', ok: false });
assert.equal(score('Аня'), -100); assert.equal(st().cur.status, 'buzz', 'кнопка снова открыта');
P('a', { type: 'buzz' }); assert.equal(st().cur.who, null, 'заблокированный не может');
P('b', { type: 'buzz' }); H({ type: 'verdict', ok: true });
assert.equal(score('Боря'), 100); H({ type: 'close' });
// щит
[t, s] = find('Еда', 200); H({ type: 'pick', th: t, s }); H({ type: 'applyMod', target: id('Аня') }); H({ type: 'close' });
[t, s] = find('Космос', 200); H({ type: 'pick', th: t, s }); P('a', { type: 'buzz' }); H({ type: 'verdict', ok: false });
assert.equal(score('Аня'), -100, 'щит сработал'); H({ type: 'skip' }); H({ type: 'close' });
// минус можно
[t, s] = find('Слова', 100); H({ type: 'pick', th: t, s }); P('c', { type: 'buzz' }); H({ type: 'verdict', ok: false });
assert.equal(score('Игрок 3'), -100); H({ type: 'skip' }); H({ type: 'close' });
// казино
[t, s] = find('Слова', 300); H({ type: 'pick', th: t, s }); P('b', { type: 'buzz' }); P('b', { type: 'casinoPick', color: 'red' });
assert.equal(st().cur.status, 'revealed'); H({ type: 'close' });
// кот в мешке
[t, s] = find('Космос', 300); H({ type: 'pick', th: t, s }); H({ type: 'catTo', pid: id('Аня') }); H({ type: 'verdict', ok: true }); H({ type: 'close' });
H({ type: 'nextTour' }); assert.equal(st().tour, 1); assert.equal(st().intro, true); H({ type: 'introDone' });
// кража
[t, s] = find('География', 400); H({ type: 'pick', th: t, s }); const before = score('Аня'); H({ type: 'applyMod', target: id('Аня'), from: id('Боря') });
assert.equal(score('Аня'), before + 300); H({ type: 'close' });
// ва-банк
[t, s] = find('Кино', 600); H({ type: 'pick', th: t, s });
P('a', { type: 'bet', bet: 100000, answer: '2001' }); P('b', { type: 'bet', bet: 50, answer: '2000' });
assert.equal(st().cur.bets[id('Аня')].bet, Math.max(0, score('Аня')), 'ставка ограничена очками');
H({ type: 'betReveal' }); H({ type: 'betVerdict', pid: id('Аня'), ok: true }); H({ type: 'betVerdict', pid: id('Боря'), ok: false });
assert.equal(st().cur.status, 'revealed'); H({ type: 'close' });
// финал
H({ type: 'nextTour' }); assert.equal(st().phase, 'final_ready'); H({ type: 'startFinal' });
for (let i = 0; i < 2; i++) { const f = st().final; P(f.striker, { type: 'strike', idx: f.options.findIndex((o) => !o.struck) }); }
assert.equal(st().final.phase, 'bet');
P('a', { type: 'finalBet', bet: 10, value: '8000' }); P('b', { type: 'finalBet', bet: 10, value: '1' });
H({ type: 'finalReveal' }); assert.equal(st().final.phase, 'result');
assert.ok(changes > 20, 'движок уведомляет об изменениях');
console.log('ВСЕ ПРОВЕРКИ ПРОШЛИ');
