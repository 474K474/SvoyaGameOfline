// Проверка и нормализация файла игры. Возвращает { game, errors, warnings }.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SvoyaSchema = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const KINDS = ['q', 'cat', 'mod', 'casino', 'bet'];
  const MODS = ['swap', 'shield', 'steal', 'double'];
  const DEFAULT_MODS = {
    swap: { title: 'Поменяйся баллами', text: 'Обменяйся очками с любым игроком' },
    shield: { title: 'Щит', text: 'Следующее списание очков не сработает' },
    steal: { title: 'Кража', text: 'Забери 300 очков у любого игрока', amount: 300 },
    double: { title: 'Двойной риск', text: 'Следующий твой вопрос: очки в два раза больше, и плюс, и минус' },
  };
  const str = (v) => (v === undefined || v === null ? '' : String(v));

  function normalize(input) {
    const errors = [];
    const warnings = [];
    let g = input;
    if (typeof g === 'string') {
      try { g = JSON.parse(g); } catch (e) { return { game: null, errors: ['Файл не похож на JSON: ' + e.message], warnings }; }
    }
    if (!g || typeof g !== 'object' || Array.isArray(g)) return { game: null, errors: ['Ожидался JSON-объект с полями title, tours, final'], warnings };

    const game = {
      title: str(g.title).trim() || 'Своя игра',
      casinoZeroMult: Number(g.casinoZeroMult) > 0 ? Number(g.casinoZeroMult) : 10,
      modifiers: {},
      tours: [],
      final: null,
    };
    MODS.forEach((k) => {
      const m = (g.modifiers && g.modifiers[k]) || {};
      game.modifiers[k] = { ...DEFAULT_MODS[k], ...m };
    });
    game.modifiers.steal.amount = Number(game.modifiers.steal.amount) || 300;

    if (!Array.isArray(g.tours) || !g.tours.length) errors.push('Нужен хотя бы один тур (поле tours)');
    (g.tours || []).forEach((t, ti) => {
      const where = `Тур ${ti + 1}`;
      const tour = { name: str(t && t.name).trim() || where, themes: [] };
      if (!t || !Array.isArray(t.themes) || !t.themes.length) { errors.push(`${where}: нужна хотя бы одна тема (themes)`); return; }
      t.themes.forEach((th, hi) => {
        const tw = `${where}, тема ${hi + 1}`;
        const theme = { name: str(th && th.name).trim() || `Тема ${hi + 1}`, slots: [] };
        if (!th || !Array.isArray(th.slots) || !th.slots.length) { errors.push(`${tw}: нужен хотя бы один вопрос (slots)`); return; }
        th.slots.forEach((s, si) => {
          const sw = `${tw} «${theme.name}», вопрос ${si + 1}`;
          if (!s || typeof s !== 'object') { errors.push(`${sw}: не объект`); return; }
          const kind = s.kind || 'q';
          if (!KINDS.includes(kind)) { errors.push(`${sw}: неизвестный kind «${kind}» (допустимо: ${KINDS.join(', ')})`); return; }
          const pts = Number(s.pts);
          if (!(pts > 0)) { errors.push(`${sw}: pts (цена) должна быть числом больше 0`); return; }
          const slot = { pts, kind };
          if (kind === 'mod') {
            if (!MODS.includes(s.mod)) { errors.push(`${sw}: для kind "mod" нужно поле mod: ${MODS.join(', ')}`); return; }
            slot.mod = s.mod;
          } else if (kind === 'casino') {
            slot.q = str(s.q) || 'Красное, чёрное или зеро?';
            slot.a = str(s.a) || 'Решает рулетка';
          } else {
            slot.q = str(s.q).trim();
            slot.a = str(s.a).trim();
            if (!slot.q && !(s.pics && s.pics.length) && !s.img) errors.push(`${sw}: пустой вопрос (q)`);
            if (s.hostJudged) { slot.hostJudged = true; slot.a = slot.a || 'Решает ведущий'; }
            else if (!slot.a) errors.push(`${sw}: нет ответа (a)`);
            if (s.invert) slot.invert = true;
            if (s.hostJudged && s.invert) slot.invert = true;
          }
          if (s.note) slot.note = str(s.note);
          if (Array.isArray(s.pics) && s.pics.length) slot.pics = s.pics.map(str);
          if (s.img) slot.img = str(s.img);
          theme.slots.push(slot);
        });
        tour.themes.push(theme);
      });
      game.tours.push(tour);
    });
    game.tours.forEach((t, i) => {
      const counts = t.themes.map((th) => th.slots.length);
      if (new Set(counts).size > 1) warnings.push(`${t.name}: в темах разное число вопросов, на табло будут пустые места`);
    });

    const f = g.final;
    if (!f || typeof f !== 'object') errors.push('Нужен финальный вопрос (поле final)');
    else {
      const options = (Array.isArray(f.options) ? f.options : []).map((o) => ({
        name: str(o && o.name).trim(), value: Number(o && (o.value !== undefined ? o.value : o.km)),
      }));
      if (options.length < 2) errors.push('В финале нужно минимум 2 варианта (final.options)');
      options.forEach((o, i) => {
        if (!o.name) errors.push(`Финал, вариант ${i + 1}: нет name`);
        if (!Number.isFinite(o.value)) errors.push(`Финал, вариант ${i + 1}: value должно быть числом`);
      });
      game.final = {
        title: str(f.title).trim() || 'Финальный вопрос',
        rule: str(f.rule).trim() || 'Игроки по очереди вычёркивают варианты, остаётся один. Ставь очки и пиши число. Кто ближе, тот забирает ставку.',
        unit: str(f.unit).trim(),
        options,
      };
    }
    return { game: errors.length ? null : game, errors, warnings };
  }

  return { normalize, KINDS, MODS };
});
