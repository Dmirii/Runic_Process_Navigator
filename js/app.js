/**
 * Рунный навигатор — интерфейс приложения.
 * Без фреймворков: данные из data/*.json, экраны собираются строками,
 * события — делегированием. Всё состояние — в localStorage.
 */
(function () {
  'use strict';

  var KEY = 'rn.v1';
  var DATA = { runes: null, calendar: null, books: null };
  var cal = null;
  var diag = null;
  var bookById = {};
  var store = loadStore();
  var diagSession = { block: null, rune: null, step: 1, alternatives: false };
  var els = {};
  var onboardIndex = 0;

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    els.view = document.getElementById('view');
    els.sheetRoot = document.getElementById('sheetRoot');
    els.onboarding = document.getElementById('onboarding');
    els.themeBtn = document.getElementById('themeBtn');

    applyTheme();
    bindEvents();
    window.addEventListener('hashchange', route);

    Promise.all([
      getJSON('data/runes.json'),
      getJSON('data/calendar.json'),
      getJSON('data/books.json')
    ]).then(function (res) {
      DATA.runes = res[0];
      DATA.calendar = res[1];
      DATA.books = res[2];
      cal = window.RNCalendar.init(DATA.calendar);
      diag = window.RNDiagnostics.create(DATA.runes);
      DATA.books.books.forEach(function (b) { bookById[b.id] = b; });
      route();
      maybeOnboarding();
    }).catch(function (err) {
      els.view.innerHTML = '<section class="card empty"><h2>Не удалось загрузить данные</h2>' +
        '<p>Проверьте, что папка <code>data/</code> лежит рядом с приложением.</p>' +
        '<p class="micro">' + esc(err && err.message) + '</p></section>';
    });
  }

  /* ---------- данные и состояние ---------- */

  function getJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' · ' + url);
      return r.json();
    });
  }

  function loadStore() {
    var base = { stage: null, theme: 'auto', onboarded: false };
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      return Object.assign(base, raw);
    } catch (e) { return base; }
  }

  function saveStore() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* приватный режим */ }
  }

  function applyTheme() {
    var mode = store.theme;
    if (mode === 'auto') {
      mode = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', mode);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mode === 'dark' ? '#10171a' : '#f7f4ef');
    if (els.themeBtn) {
      els.themeBtn.textContent = mode === 'dark' ? '☀' : '☾';
      els.themeBtn.setAttribute('aria-label', mode === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
    }
  }

  function toggleTheme() {
    var current = document.documentElement.getAttribute('data-theme');
    store.theme = current === 'dark' ? 'light' : 'dark';
    saveStore();
    applyTheme();
  }

  /* ---------- утилиты ---------- */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function blockOf(id) {
    return diag.blocks.filter(function (b) { return b.id === Number(id); })[0] || null;
  }

  function stageDateLabel(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getDate() + ' ' + ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'][d.getMonth()];
  }

  function litresUrl(book) {
    try {
      var url = new URL(book.litres);
      url.searchParams.set('utm_source', 'runic_navigator');
      url.searchParams.set('utm_medium', 'app');
      url.searchParams.set('utm_campaign', book.id);
      return url.toString();
    } catch (e) { return book.litres; }
  }

  function toast(message) {
    var node = document.createElement('div');
    node.className = 'toast';
    node.setAttribute('role', 'status');
    node.textContent = message;
    document.body.appendChild(node);
    setTimeout(function () { node.classList.add('is-out'); }, 2200);
    setTimeout(function () { node.remove(); }, 2600);
  }

  function scrollTop() {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ---------- маршрутизация ---------- */

  function route() {
    var hash = (location.hash || '').replace(/^#\/?/, '');
    var parts = hash.split('/');
    var screen = parts[0] || 'today';
    var arg = parts[1];
    closeSheet(false);
    scrollTop();

    if (screen === 'result') {
      var num = Number(arg) || (diagSession.rune && diagSession.rune.num);
      if (!diag || !diag.get(num)) return go('diagnostics');
      view(renderResult(num));
    } else if (screen === 'rune') {
      if (!diag || !diag.get(Number(arg))) return go('runes');
      view(renderRunePage(Number(arg)));
    } else if (screen === 'runes') {
      view(renderRunes(arg));
    } else if (screen === 'diagnostics') {
      view(renderDiagnostics());
    } else if (screen === 'books') {
      view(renderBooks());
    } else if (screen === 'about') {
      view(renderAbout());
    } else {
      view(renderToday());
    }
    setActiveTab(screen);
  }

  function view(html) {
    els.view.innerHTML = html;
    els.view.setAttribute('tabindex', '-1');
    els.view.focus({ preventScroll: true });
  }

  function go(screen, arg) {
    var target = '#' + screen + (arg ? '/' + arg : '');
    if (location.hash === target) route();
    else location.hash = target;
  }

  function setActiveTab(screen) {
    var map = { today: 'today', result: 'diagnostics', rune: 'runes', runes: 'runes', diagnostics: 'diagnostics', books: 'books', about: '' };
    var active = map[screen] || '';
    document.querySelectorAll('.tabbar a').forEach(function (a) {
      var on = a.getAttribute('data-tab') === active;
      a.classList.toggle('is-on', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  /* ---------- экран «Сегодня» ---------- */

  function renderToday() {
    var now = new Date();
    var state = cal ? window.RNCalendar.stateOf(now, cal) : null;

    if (!state) {
      return pageHead('Сегодня', 'Второй циферблат') +
        '<section class="card empty"><h2>Календарь обновляется</h2>' +
        '<p>Таблица солнцестояний закончилась. Обновите приложение — расчёт продолжится с нового цикла.</p>' +
        '<p class="micro">Нуль физичен, шаг условен. Модель полезна, пока полезна.</p></section>';
    }

    var rune = diag.get(state.num);
    var wins = window.RNCalendar.windows(now, cal);
    var nodeLabel = window.RNCalendar.nodeLabel(state);
    var saved = store.stage ? diag.get(store.stage.num) : null;

    var html = '';
    html += '<section class="hero card">';
    html += '<div class="hero-top"><span class="eyebrow">Календарь состояний года</span><span class="pill">' + (state.isNode ? 'узел' : 'сейчас') + '</span></div>';
    html += '<div class="dial-wrap">' + dialSVG(state) +
      '<div class="dial-center">' +
      '<span class="dial-glyph" aria-hidden="true">' + state.glyph + '</span>' +
      '<span class="dial-name">' + esc(state.name) + '</span>' +
      '<span class="dial-formula">' + esc(state.formula) + '</span>' +
      '<span class="dial-day">день ' + state.dayInState + ' из ~15</span>' +
      '</div></div>';
    html += '<p class="node-line">' + esc(nodeLabel) + '</p>';
    html += '<div class="question">' +
      '<span class="label">Вопрос окна</span>' +
      '<p class="question-text">«' + esc(state.question) + '»</p>' +
      (rune ? '<p class="question-do"><b>Что делать:</b> ' + esc(rune.what) + '</p>' : '') +
      '</div>';
    html += '<button class="btn btn-primary btn-wide" data-action="diag-start">Пройти диагностику <span aria-hidden="true">→</span></button>';
    html += '</section>';

    html += '<section class="card mirror">';
    html += '<div class="card-top"><h2>Мир × Ты</h2><span class="hint">два циферблата</span></div>';
    html += '<div class="mirror-grid">';
    html += '<div class="mirror-cell"><span class="label">Мир · год</span><span class="mirror-glyph">' + state.glyph + '</span><b>' + esc(state.name) + '</b><i>' + state.num + ' из 24</i></div>';
    html += '<div class="mirror-cell">' + (saved
      ? '<span class="label">Ты · этап</span><span class="mirror-glyph">' + saved.symbol + '</span><b>' + esc(saved.name) + '</b><i>' + saved.num + ' из 24</i>'
      : '<span class="label">Ты · этап</span><span class="mirror-glyph is-empty">—</span><b class="muted">не определён</b><i>3 шага</i>') + '</div>';
    html += '</div>';

    if (saved) {
      var card = diag.compare(state, saved);
      html += '<p class="mirror-note">' + esc(card.note) + '</p>';
      html += '<div class="btn-row">';
      html += '<button class="btn" data-action="open-stage">Открыть этап</button>';
      html += '<button class="btn btn-ghost" data-action="clear-stage">Сбросить</button>';
      html += '</div>';
      html += '<p class="micro">Сохранено ' + esc(stageDateLabel(store.stage.at)) + ' · хранится только на этом устройстве</p>';
    } else {
      html += '<p class="mirror-note">Пройди диагностику — и здесь появится твой этап рядом с состоянием года. Это разные часы: их не нужно синхронизировать.</p>';
      html += '<button class="btn btn-wide" data-action="diag-start">Определить свой этап</button>';
    }
    html += '</section>';

    html += '<details class="card windows">';
    html += '<summary><span>Все 24 окна</span><i>' + window.RNCalendar.fmtWindow(wins[0]) + ' — ' + window.RNCalendar.fmtWindow(wins[23]) + '</i></summary>';
    html += '<ul class="win-list">';
    wins.forEach(function (w) {
      html += '<li' + (w.num === state.num ? ' class="is-now"' : '') + '>' +
        '<button class="win" data-action="state" data-num="' + w.num + '">' +
        '<span class="win-glyph" aria-hidden="true">' + w.glyph + '</span>' +
        '<span class="win-main"><b>' + esc(w.name) + '</b><i>' + esc(w.formula) + '</i></span>' +
        '<span class="win-dates">' + window.RNCalendar.fmtWindow(w) + '</span>' +
        '</button></li>';
    });
    html += '</ul>';
    html += '<p class="micro">Даты окон — по московскому времени (UTC+3), как на dimaa.ru. Состояние считается по UTC, от зимнего солнцестояния. Шаг условен, нуль физичен.</p>';
    html += '</details>';

    html += '<p class="foot-note">Руны — это этапы процесса. Приложение показывает этап, а решение остаётся за тобой.</p>';

    return html;
  }

  function dialSVG(state) {
    var rOut = 152;
    var rIn = 112;
    var rGlyph = 133;
    var gap = 1.2;
    var segs = '';
    DATA.calendar.states.forEach(function (st, i) {
      var a0 = i * 15 + gap / 2;
      var a1 = (i + 1) * 15 - gap / 2;
      var pos = polar(160, 160, rGlyph, i * 15 + 7.5);
      var isNow = st.num === state.num;
      segs += '<g class="dseg' + (isNow ? ' is-now' : '') + '" data-action="state" data-num="' + st.num + '">' +
        '<path class="seg" d="' + segmentPath(160, 160, rOut, rIn, a0, a1) + '"></path>' +
        '<text class="seg-glyph" x="' + pos[0].toFixed(1) + '" y="' + pos[1].toFixed(1) + '" ' +
        'text-anchor="middle" dy="0.35em">' + st.glyph + '</text>' +
        '</g>';
    });
    return '<svg class="dial" viewBox="0 0 320 320" aria-hidden="true" focusable="false">' +
      '<circle class="dial-track" cx="160" cy="160" r="' + (rOut + 5) + '"></circle>' + segs + '</svg>';
  }

  function polar(cx, cy, r, deg) {
    var rad = (deg - 90) * Math.PI / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  }

  function segmentPath(cx, cy, rOut, rIn, startDeg, endDeg) {
    var p1 = polar(cx, cy, rOut, startDeg);
    var p2 = polar(cx, cy, rOut, endDeg);
    var p3 = polar(cx, cy, rIn, endDeg);
    var p4 = polar(cx, cy, rIn, startDeg);
    var large = (endDeg - startDeg) > 180 ? 1 : 0;
    function n(v) { return v.toFixed(2); }
    return 'M' + n(p1[0]) + ' ' + n(p1[1]) +
      ' A' + rOut + ' ' + rOut + ' 0 ' + large + ' 1 ' + n(p2[0]) + ' ' + n(p2[1]) +
      ' L' + n(p3[0]) + ' ' + n(p3[1]) +
      ' A' + rIn + ' ' + rIn + ' 0 ' + large + ' 0 ' + n(p4[0]) + ' ' + n(p4[1]) + ' Z';
  }

  /* ---------- карточка состояния (шторка) ---------- */

  function openStateSheet(num) {
    var state = DATA.calendar.states[num - 1];
    var rune = diag.get(num);
    var now = new Date();
    var live = window.RNCalendar.stateOf(now, cal);
    var win = window.RNCalendar.windows(now, cal)[num - 1];
    var isNow = live && live.num === num;

    var html = '';
    html += '<div class="sheet-head">' +
      '<span class="sheet-glyph" aria-hidden="true">' + state.glyph + '</span>' +
      '<div class="sheet-title"><h2>' + esc(state.name) + '</h2><p>' + esc(state.formula) + '</p></div>' +
      '<button class="icon-btn" data-action="close-sheet" aria-label="Закрыть">✕</button></div>';
    html += '<div class="sheet-body">';
    html += '<p class="chips-row">' + (isNow ? '<span class="chip chip-accent">сейчас · день ' + live.dayInState + '</span>' : '') +
      '<span class="chip">' + state.num + ' из 24</span>' +
      (win ? '<span class="chip">' + window.RNCalendar.fmtWindow(win) + '</span>' : '') + '</p>';
    html += '<div class="block-quote"><span class="label">Вопрос окна</span><p>«' + esc(state.question) + '»</p></div>';
    if (rune) {
      html += '<div class="kv"><span class="label">Где ты</span><p>' + esc(rune.where) + '</p></div>';
      html += '<div class="kv"><span class="label">Что делать</span><p>' + esc(rune.what) + '</p></div>';
      html += '<p class="micro">Дальше: ' + esc(rune.next) + '</p>';
    }
    html += '<div class="btn-row">' +
      '<a class="btn" href="#rune/' + state.num + '" data-action="close-sheet">Карточка этапа</a>' +
      (isNow ? '<button class="btn btn-ghost" data-action="diag-start">Определить свой этап</button>' : '') +
      '</div>';
    html += '</div>';
    openSheet(html);
  }

  /* ---------- диагностика ---------- */

  function renderDiagnostics() {
    if (diagSession.step === 2 && !diagSession.block) diagSession.step = 1;
    if (diagSession.step === 3 && !diagSession.rune) diagSession.step = 2;

    if (diagSession.step === 3) return renderConfirm();

    var html = pageHead('Диагностика', 'Три шага · без гаданий и без случайности');

    if (diagSession.step === 1) {
      html += '<div class="progress"><span class="is-on"></span><span></span><span></span><i>Шаг 1 из 3</i></div>';
      html += '<h2 class="ask">Что из этого сейчас ближе всего к тебе?</h2>';
      html += '<p class="ask-sub">Выбери сценарий, который сегодня звучит как твоя жизнь.</p>';
      html += '<div class="pick-list">';
      diag.blocks.forEach(function (block, i) {
        var letter = 'ABCDEF'[i];
        html += '<button class="pick" data-action="diag-block" data-block="' + block.id + '">' +
          '<span class="pick-letter" aria-hidden="true">' + letter + '</span>' +
          '<span class="pick-main"><b>' + esc(block.name) + '</b><i>' + esc(block.range + ' · ' + block.motto) + '</i>' +
          '<span class="pick-quote">«' + esc(block.quote) + '»</span></span>' +
          '</button>';
      });
      html += '</div>';
      html += '<p class="micro">Диагностика — это анкета-навигатор. Одинаковые ответы всегда дают один и тот же этап.</p>';
      return html;
    }

    var block = blockOf(diagSession.block);
    var runes = diag.blockRunes(diagSession.block);
    html += '<div class="progress"><span class="is-on"></span><span class="is-on"></span><span></span><i>Шаг 2 из 3</i></div>';
    html += '<button class="back-link" data-action="diag-back">← К блокам</button>';
    html += '<p class="block-tag">' + esc(block.name) + ' · ' + esc(block.range) + '</p>';
    html += '<h2 class="ask">Что происходит внутри?</h2>';
    html += '<p class="ask-sub">Выбери фразу, которая точнее описывает состояние.</p>';
    html += '<div class="pick-list">';
    runes.forEach(function (rune) {
      html += '<button class="pick pick-rune" data-action="diag-rune" data-num="' + rune.num + '">' +
        '<span class="pick-glyph" aria-hidden="true">' + rune.symbol + '</span>' +
        '<span class="pick-main"><b>' + esc(rune.name) + ' · ' + esc(rune.title) + '</b>' +
        '<i>' + esc(rune.feel) + '</i></span>' +
        '</button>';
    });
    html += '</div>';
    return html;
  }

  function renderConfirm() {
    var rune = diagSession.rune;
    var html = pageHead('Диагностика', 'Проверка перед результатом');
    html += '<div class="progress"><span class="is-on"></span><span class="is-on"></span><span class="is-on"></span><i>Шаг 3 из 3</i></div>';
    html += '<button class="back-link" data-action="diag-back">← Другие этапы блока</button>';
    html += '<section class="card confirm">';
    html += '<div class="confirm-hero"><span class="confirm-glyph" aria-hidden="true">' + rune.symbol + '</span>' +
      '<div><span class="eyebrow">' + esc(blockOf(rune.block).name) + ' · ' + rune.num + ' из 24</span>' +
      '<h2>' + esc(rune.name) + '</h2><p>' + esc(rune.title) + '</p></div></div>';
    html += '<div class="kv"><span class="label">Где ты</span><p>' + esc(rune.where) + '</p></div>';
    html += '<div class="kv error"><span class="label">Ошибка этапа</span><p>' + esc(rune.error) + '</p></div>';
    html += '<p class="ask-sub">Бывает ли так у тебя сейчас?</p>';
    html += '<div class="btn-row"><button class="btn btn-primary" data-action="diag-confirm">Да, это мой этап</button>' +
      '<button class="btn btn-ghost" data-action="diag-alt">' + (diagSession.alternatives ? 'Скрыть другие этапы' : 'Показать другие этапы блока') + '</button></div>';

    if (diagSession.alternatives) {
      html += '<div class="alt-list">';
      diag.alternatives(rune.num).forEach(function (alt) {
        html += '<button class="alt" data-action="diag-rune" data-num="' + alt.num + '">' +
          '<span class="alt-glyph" aria-hidden="true">' + alt.symbol + '</span>' +
          '<span><b>' + esc(alt.name) + '</b><i>' + esc(alt.feel) + '</i></span></button>';
      });
      html += '</div>';
    }
    html += '</section>';
    return html;
  }

  function renderResult(num) {
    var rune = diag.get(num);
    var block = blockOf(rune.block);
    var state = window.RNCalendar.stateOf(new Date(), cal);
    var savedNow = store.stage && store.stage.num === rune.num;
    var book = rune.book ? bookById[rune.book] : null;

    var html = '<a class="back-link" href="#diagnostics">← Диагностика</a>';
    html += '<section class="card result">';
    html += '<div class="result-hero"><span class="result-glyph" aria-hidden="true">' + rune.symbol + '</span>' +
      '<div><h1>' + esc(rune.name) + '</h1><p>' + esc(rune.title) + '</p></div></div>';
    html += '<div class="kv"><span class="label">Где ты</span><p>' + esc(rune.where) + '</p></div>';
    html += '<div class="kv"><span class="label">Что делать</span><p>' + esc(rune.what) + '</p></div>';
    html += '<div class="kv"><span class="label">Три шага</span><ol class="steps">' +
      rune.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
    html += '<div class="kv error"><span class="label">Ошибка этапа</span><p>' + esc(rune.error) + '</p></div>';
    html += '<p class="next-line">Дальше: <b>' + esc(rune.next) + '</b></p>';
    html += '</section>';

    if (state) {
      var mirror = diag.compare(state, rune);
      html += '<section class="card mirror">';
      html += '<div class="card-top"><h2>Мир × Ты</h2><span class="hint">два циферблата</span></div>';
      html += '<div class="mirror-grid">' +
        '<div class="mirror-cell"><span class="label">Мир · год</span><span class="mirror-glyph">' + state.glyph + '</span><b>' + esc(state.name) + '</b><i>' + state.num + ' из 24</i></div>' +
        '<div class="mirror-cell"><span class="label">Ты · этап</span><span class="mirror-glyph">' + rune.symbol + '</span><b>' + esc(rune.name) + '</b><i>' + rune.num + ' из 24</i></div>' +
        '</div>';
      html += '<p class="mirror-note">' + esc(mirror.note) + '</p></section>';
    }

    if (book) {
      html += '<a class="book-line" href="' + litresUrl(book) + '" target="_blank" rel="noopener noreferrer">' +
        '<span class="book-line-glyph" aria-hidden="true">📕</span>' +
        '<span><b>Подробнее — «' + esc(book.title) + '»</b><i>' + esc(book.label) + ' · на Литрес ↗</i></span></a>';
    } else {
      html += '<p class="micro">Книга об этом этапе готовится. Пока — карточка этапа и вопрос окна.</p>';
    }

    html += '<div class="btn-row">' +
      (savedNow
        ? '<button class="btn btn-primary" disabled>Сохранено ✓</button>'
        : '<button class="btn btn-primary" data-action="save-stage" data-num="' + rune.num + '">Сохранить этап</button>') +
      '<button class="btn" data-action="share-stage" data-num="' + rune.num + '">Поделиться</button>' +
      '</div>';
    html += '<button class="btn btn-ghost btn-wide" data-action="diag-restart">Пройти заново</button>';
    html += '<p class="micro">Результат хранится только на этом устройстве. Это не предсказание — это координата этапа.</p>';
    return html;
  }

  /* ---------- справочник этапов ---------- */

  function renderRunes(filter) {
    var active = Number(filter) || 0;
    var list = active ? diag.blockRunes(active) : diag.runes;
    var html = pageHead('24 этапа', 'Руны — язык описания этапов процесса');
    html += '<div class="chips-scroll" role="tablist" aria-label="Блоки этапов">' +
      '<a class="chip' + (active === 0 ? ' is-on' : '') + '" href="#runes" role="tab" aria-selected="' + (active === 0) + '">Все 24</a>';
    diag.blocks.forEach(function (b) {
      html += '<a class="chip' + (active === b.id ? ' is-on' : '') + '" href="#runes/' + b.id + '" role="tab" aria-selected="' + (active === b.id) + '">' +
        b.range + ' · ' + esc(b.name) + '</a>';
    });
    html += '</div>';

    if (active) {
      var block = blockOf(active);
      html += '<p class="block-note">' + esc(block.motto) + '</p>';
    }

    html += '<div class="rune-grid">';
    list.forEach(function (r) {
      html += '<a class="rune-tile" href="#rune/' + r.num + '">' +
        '<span class="rune-tile-glyph" aria-hidden="true">' + r.symbol + '</span>' +
        '<span class="rune-tile-num">' + r.num + '</span>' +
        '<b>' + esc(r.name) + '</b><i>' + esc(r.title) + '</i></a>';
    });
    html += '</div>';
    html += '<p class="micro">Нажми на этап — увидишь, как его распознать, что делать и какая ошибка типична.</p>';
    return html;
  }

  function renderRunePage(num) {
    var rune = diag.get(num);
    var block = blockOf(rune.block);
    var book = rune.book ? bookById[rune.book] : null;
    var prev = num > 1 ? num - 1 : 24;
    var next = num < 24 ? num + 1 : 1;

    var html = '<a class="back-link" href="#runes">← Все этапы</a>';
    html += '<section class="card result">';
    html += '<div class="result-hero"><span class="result-glyph" aria-hidden="true">' + rune.symbol + '</span>' +
      '<div><span class="eyebrow">' + esc(block.name) + ' · ' + rune.num + ' из 24</span>' +
      '<h1>' + esc(rune.name) + '</h1><p>' + esc(rune.title) + '</p></div></div>';
    html += '<p class="energy">' + esc(rune.energy) + '</p>';
    html += '<div class="kv"><span class="label">Где ты</span><p>' + esc(rune.where) + '</p></div>';
    html += '<div class="kv"><span class="label">Что делать</span><p>' + esc(rune.what) + '</p></div>';
    html += '<div class="kv"><span class="label">Три шага</span><ol class="steps">' +
      rune.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
    html += '<div class="kv error"><span class="label">Ошибка этапа</span><p>' + esc(rune.error) + '</p></div>';
    html += '<p class="next-line">Дальше: <b>' + esc(rune.next) + '</b></p>';
    html += '</section>';

    if (book) {
      html += '<a class="book-line" href="' + litresUrl(book) + '" target="_blank" rel="noopener noreferrer">' +
        '<span class="book-line-glyph" aria-hidden="true">📕</span>' +
        '<span><b>«' + esc(book.title) + '»</b><i>' + esc(book.label) + ' · на Литрес ↗</i></span></a>';
    }

    html += '<div class="pager"><a class="btn" href="#rune/' + prev + '">← ' + esc(diag.get(prev).name) + '</a>' +
      '<a class="btn" href="#rune/' + next + '">' + esc(diag.get(next).name) + ' →</a></div>';
    return html;
  }

  /* ---------- книги ---------- */

  function renderBooks() {
    var html = pageHead('Книги', 'Первоисточник системы — серия «Руны как этапы процесса»');
    html += '<p class="lead">Приложение работает и без книг. Если захочется глубины — вот полка автора.</p>';
    html += '<div class="shelf">';
    DATA.books.books.forEach(function (book) {
      html += '<article class="book"><div class="cover cover-' + esc(book.id) + '" aria-hidden="true">' +
        '<span class="cover-glyph">' + book.glyph + '</span>' +
        '<span class="cover-label">' + esc(book.label) + '</span>' +
        '<span class="cover-title">' + esc(book.title) + '</span></div>' +
        '<div class="book-body"><span class="eyebrow">' + esc(book.label) + ' · доступна</span>' +
        '<h3>' + esc(book.title) + '</h3><p class="book-sub">' + esc(book.subtitle) + '</p>' +
        '<p class="book-note">' + esc(book.note) + '</p>' +
        '<a class="btn btn-small" href="' + litresUrl(book) + '" target="_blank" rel="noopener noreferrer">Читать на Литрес ↗</a></div></article>';
    });
    html += '</div>';

    html += '<details class="card planned"><summary>Готовятся: книги 7–24<i>' + DATA.books.planned.length + '</i></summary><ul>';
    DATA.books.planned.forEach(function (b) {
      html += '<li><span>' + b.num + '</span>' + esc(b.title) + '</li>';
    });
    html += '</ul><a class="btn btn-small" href="https://dimaa.ru/feedback.html" target="_blank" rel="noopener noreferrer">Сообщить о выходе ↗</a></details>';
    html += '<p class="micro">Ссылки ведут на Литрес и открываются в браузере. Внутри приложения книги не продаются, цены не показываются.</p>';
    return html;
  }

  /* ---------- о системе ---------- */

  function renderAbout() {
    var times = [
      { t: 'То, что есть', d: 'Факт. Точка, в которой ты находишься.' },
      { t: 'То, что происходит', d: 'Процесс. Этап, который идёт прямо сейчас.' },
      { t: 'То, что должно быть', d: 'Замысел. Куда процесс ведёт.' }
    ];
    var terms = [
      { t: 'Состояние', d: 'Режим процесса без исполнителя: год, планета.' },
      { t: 'Этап', d: 'Состояние процесса с исполнителем: ты, проект.' },
      { t: 'Узел', d: 'Мгновение переключения из одного состояния в другое.' }
    ];

    var html = pageHead('О системе', 'Инженерная модель реальности');
    html += '<section class="card about-intro"><p>24 руны описывают 24 этапа любого процесса — от мытья посуды до смены профессии. Это не предсказание и не магия: это язык, на котором можно назвать этап и выбрать следующий шаг.</p>' +
      '<p class="micro">Автор системы — Дмитрий Антонов, инженер-программист и практикующий рунолог.</p></section>';

    html += '<section class="card"><h2>Шесть блоков</h2><div class="blocks">';
    diag.blocks.forEach(function (b) {
      html += '<a class="block-row" href="#runes/' + b.id + '"><span class="block-range">' + b.range + '</span><span><b>' + esc(b.name) + '</b><i>' + esc(b.motto) + '</i></span></a>';
    });
    html += '</div></section>';

    html += '<section class="card"><h2>Три времени</h2><div class="time-grid">';
    times.forEach(function (x) { html += '<div class="time-cell"><b>' + esc(x.t) + '</b><p>' + esc(x.d) + '</p></div>'; });
    html += '</div></section>';

    html += '<section class="card"><h2>Три термина</h2><dl class="terms">';
    terms.forEach(function (x) { html += '<dt>' + esc(x.t) + '</dt><dd>' + esc(x.d) + '</dd>'; });
    html += '</dl><p class="formula">Шаг условен. Нуль физичен. Модель полезна, пока полезна.</p></section>';

    html += '<section class="card"><h2>Честные ответы</h2><div class="faq">';
    html += faq('Это гороскоп?', 'Нет. Календарь ничего не предсказывает и не оценивает дни. Он показывает состояние процесса под названием «год». Решения — твои.');
    html += faq('При чём тут руны?', 'В этой серии руны — не знаки судьбы, а имена этапов процесса. Феху — начало, Хагалаз — жизнь с результатом, Дагаз — завершение.');
    html += faq('Почему отсчёт от солнцестояния?', '1 января — договорённость для удобства. Солнцестояние — измерение: момент, когда свет физически разворачивается. Нуль календаря должен быть измеримым.');
    html += faq('Почему 24 состояния, а не 12 и не 365?', 'Язык модели — 24 этапа, и система говорит на нём во всех масштабах. Шаг при этом — конвенция; физичен только нуль.');
    html += faq('Мой этап не совпадает с состоянием года — я что-то делаю не так?', 'Нет. Это разные часы. Знать оба показания полезно, синхронизировать насильно — не нужно.');
    html += faq('Что приложение делает с моими данными?', 'Ничего не отправляет. Нет сервера, аккаунта, аналитики и рекламы. Ответы диагностики хранятся только на устройстве.');
    html += '</div></section>';

    html += '<section class="card"><h2>Об авторах</h2>' +
      '<p><b>Дмитрий Антонов</b> — автор системы и разработчик<br>' +
      '<a href="mailto:dimaa@dimaa.ru">dimaa@dimaa.ru</a> · <a href="https://dimaa.ru/" target="_blank" rel="noopener noreferrer">dimaa.ru ↗</a></p>' +
      '<p class="micro">Программист: AICoder_Alfa</p>' +
      '<div class="btn-row"><button class="btn btn-ghost" data-action="replay-onboard">Показать вступление</button>' +
      '<a class="btn btn-ghost" href="privacy.html">Политика конфиденциальности</a></div></section>';

    html += '<section class="card disclaimer"><h2>Важно</h2><p>Приложение — инструмент саморефлексии. Оно не является медицинской, психологической или финансовой помощью и не содержит предсказаний. Решения принимает пользователь.</p>' +
      '<p class="micro">Версия 0.1 · офлайн · без сбора данных</p></section>';
    html += '<p class="foot-note">ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ᚷ ᚹ ᚺ ᚾ ᛁ ᛃ ᛈ ᛇ ᛉ ᛋ ᛏ ᛒ ᛖ ᛗ ᛚ ᛜ ᛟ ᛞ</p>';
    return html;
  }

  function faq(q, a) {
    return '<details><summary>' + esc(q) + '</summary><p>' + esc(a) + '</p></details>';
  }

  /* ---------- шапка страницы ---------- */

  function pageHead(title, sub) {
    return '<header class="page-head"><span class="eyebrow">' + esc(sub) + '</span><h1>' + esc(title) + '</h1></header>';
  }

  /* ---------- шторка и онбординг ---------- */

  function openSheet(html) {
    els.sheetRoot.innerHTML = '<div class="sheet-backdrop" data-action="close-sheet"></div>' +
      '<div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
    els.sheetRoot.classList.add('is-open');
    document.body.classList.add('no-scroll');
    var close = els.sheetRoot.querySelector('.icon-btn');
    if (close) close.focus();
  }

  function closeSheet(withDelay) {
    if (!els.sheetRoot) return;
    els.sheetRoot.classList.remove('is-open');
    els.sheetRoot.innerHTML = '';
    document.body.classList.remove('no-scroll');
    void withDelay;
  }

  function maybeOnboarding() {
    if (store.onboarded) return;
    openOnboarding();
  }

  function openOnboarding() {
    onboardIndex = 0;
    var slides = [
      {
        glyph: 'ᚠ',
        title: 'Руны — это не магия.<br>Это этапы.',
        text: '24 руны описывают 24 состояния любого процесса: от мытья посуды до смены профессии. Феху — начало. Хагалаз — жизнь с результатом. Дагаз — завершение.',
        note: 'Инженерная модель реальности. Автор — Дмитрий Антонов.'
      },
      {
        glyph: 'ᛟ',
        title: 'Два циферблата.',
        text: 'У года — состояние. У тебя — этап. Это разные часы, и рассинхрон между ними — норма. Приложение показывает оба, но не требует их синхронизировать.',
        note: 'Календарь считает от зимнего солнцестояния: шаг условен, нуль физичен.'
      },
      {
        glyph: 'ᛞ',
        title: 'Без гаданий.',
        text: 'Мы не предсказываем и не делим дни на хорошие и плохие. Показываем этап, вопрос и следующий шаг. Решение — твоё.',
        note: 'Офлайн. Без регистрации. Без сбора данных.'
      }
    ];

    var html = '<div class="onb" role="dialog" aria-modal="true" aria-label="Знакомство с приложением"><div class="onb-card">';
    html += '<div class="onb-track">';
    slides.forEach(function (s, i) {
      html += '<section class="onb-slide' + (i === 0 ? ' is-on' : '') + '" data-slide="' + i + '">' +
        '<span class="onb-glyph" aria-hidden="true">' + s.glyph + '</span>' +
        '<h2>' + s.title + '</h2><p>' + esc(s.text) + '</p>' +
        '<p class="micro">' + esc(s.note) + '</p></section>';
    });
    html += '</div>';
    html += '<div class="onb-dots" aria-hidden="true">' + slides.map(function (_, i) {
      return '<span' + (i === 0 ? ' class="is-on"' : '') + '></span>';
    }).join('') + '</div>';
    html += '<div class="onb-actions"><button class="btn btn-ghost" data-onb="skip">Пропустить</button>' +
      '<button class="btn btn-primary" data-onb="next">Дальше</button></div>';
    html += '</div></div>';
    els.onboarding.innerHTML = html;
    els.onboarding.classList.add('is-open');
    document.body.classList.add('no-scroll');
  }

  function onboardingStep(dir) {
    var slides = els.onboarding.querySelectorAll('.onb-slide');
    var dots = els.onboarding.querySelectorAll('.onb-dots span');
    if (dir === 'skip') return finishOnboarding();
    if (onboardIndex >= slides.length - 1) return finishOnboarding();
    slides[onboardIndex].classList.remove('is-on');
    dots[onboardIndex].classList.remove('is-on');
    onboardIndex++;
    slides[onboardIndex].classList.add('is-on');
    dots[onboardIndex].classList.add('is-on');
    var btn = els.onboarding.querySelector('[data-onb="next"]');
    if (onboardIndex === slides.length - 1) btn.textContent = 'Начать';
  }

  function finishOnboarding() {
    els.onboarding.classList.remove('is-open');
    els.onboarding.innerHTML = '';
    document.body.classList.remove('no-scroll');
    store.onboarded = true;
    saveStore();
  }

  /* ---------- действия ---------- */

  function bindEvents() {
    document.addEventListener('click', function (event) {
      var actionEl = event.target.closest('[data-action]');
      var onbEl = event.target.closest('[data-onb]');
      if (onbEl) {
        event.preventDefault();
        onboardingStep(onbEl.getAttribute('data-onb'));
        return;
      }
      if (!actionEl) return;
      var action = actionEl.getAttribute('data-action');
      if (action === 'state') {
        event.preventDefault();
        openStateSheet(Number(actionEl.getAttribute('data-num')));
      } else if (action === 'close-sheet') {
        if (actionEl.tagName === 'A') return; // ссылка внутри шторки — сначала уйдёт по href
        event.preventDefault();
        closeSheet();
      } else if (action === 'diag-start') {
        event.preventDefault();
        diagSession = { block: null, rune: null, step: 1, alternatives: false };
        go('diagnostics');
      } else if (action === 'diag-block') {
        diagSession.block = Number(actionEl.getAttribute('data-block'));
        diagSession.step = 2;
        diagSession.rune = null;
        if (location.hash === '#diagnostics') route(); else go('diagnostics');
      } else if (action === 'diag-rune') {
        var rune = diag.resolve(diagSession.block, Number(actionEl.getAttribute('data-num')));
        if (!rune) return;
        diagSession.rune = rune;
        diagSession.step = 3;
        diagSession.alternatives = false;
        if (location.hash === '#diagnostics') route(); else go('diagnostics');
      } else if (action === 'diag-alt') {
        diagSession.alternatives = !diagSession.alternatives;
        route();
      } else if (action === 'diag-back') {
        if (diagSession.step === 3) {
          diagSession.step = 2;
          diagSession.rune = null;
          diagSession.alternatives = false;
        } else {
          diagSession.step = 1;
          diagSession.block = null;
        }
        route();
      } else if (action === 'diag-confirm') {
        go('result', diagSession.rune.num);
      } else if (action === 'diag-restart') {
        diagSession = { block: null, rune: null, step: 1, alternatives: false };
        go('diagnostics');
      } else if (action === 'save-stage') {
        store.stage = { num: Number(actionEl.getAttribute('data-num')), at: new Date().toISOString() };
        saveStore();
        toast('Этап сохранён');
        if (location.hash === '#result/' + store.stage.num) route();
        else go('result', store.stage.num);
      } else if (action === 'open-stage') {
        if (store.stage) go('result', store.stage.num);
      } else if (action === 'clear-stage') {
        store.stage = null;
        saveStore();
        toast('Этап сброшен');
        route();
      } else if (action === 'share-stage') {
        shareStage(Number(actionEl.getAttribute('data-num')));
      } else if (action === 'replay-onboard') {
        event.preventDefault();
        openOnboarding();
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (els.sheetRoot.classList.contains('is-open')) closeSheet();
        else if (els.onboarding.classList.contains('is-open')) finishOnboarding();
      }
    });

    if (typeof window.matchMedia === 'function') {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq.addEventListener) {
        mq.addEventListener('change', function () {
          if (store.theme === 'auto') applyTheme();
        });
      }
    }

    var themeBtn = document.getElementById('themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', function (event) {
      event.preventDefault();
      toggleTheme();
    });
  }

  function shareStage(num) {
    var rune = diag.get(num);
    var state = window.RNCalendar.stateOf(new Date(), cal);
    var text = 'Мой этап по «Инженерной модели реальности»: ' + rune.symbol + ' ' + rune.name + ' — ' +
      rune.title.toLowerCase() + ' (' + rune.num + ' из 24).' +
      (state ? ' Состояние года: ' + state.name + ' (' + state.num + ' из 24).' : '') +
      ' Рунный навигатор · dimaa.ru';
    function copy() {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast('Текст скопирован'); })
          .catch(function () { toast(text); });
      } else {
        toast(text);
      }
    }
    if (navigator.share) {
      navigator.share({ title: 'Рунный навигатор', text: text, url: 'https://dimaa.ru/' })
        .catch(function () { copy(); });
    } else {
      copy();
    }
  }
})();
