/**
 * Ядро календаря состояний года.
 * Чистые функции без DOM — используются приложением и тестами.
 *
 * Формула перенесена с dimaa.ru (state-widget.js) 1:1, чтобы приложение
 * и сайт никогда не расходились:
 *   DELTA = 365.2422 / 24 ≈ 15.2184 сут
 *   нуль цикла — момент зимнего солнцестояния (UTC), таблица T0
 *   состояние = floor((now - T0) / DELTA) + 1
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RNCalendar = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MS_DAY = 86400000;

  function toDate(value) {
    return value instanceof Date ? value : new Date(value);
  }

  function init(data) {
    if (!data || !Array.isArray(data.states) || data.states.length !== 24) {
      throw new Error('calendar: нужен массив из 24 состояний');
    }
    if (!data.t0 || typeof data.t0 !== 'object') {
      throw new Error('calendar: нужна таблица t0 (солнцестояния)');
    }
    var delta = Number(data.delta) || 365.2422 / 24;
    return { delta: delta, t0: data.t0, states: data.states.slice() };
  }

  /** Начало текущего цикла (последнее солнцестояние не позже now), UTC ms. */
  function cycleStart(now, cal) {
    var date = toDate(now);
    var t = date.getTime();
    var year = date.getUTCFullYear();
    var start = cal.t0[String(year)] ? Date.parse(cal.t0[String(year)]) : NaN;
    if (!isFinite(start) || t < start) {
      start = cal.t0[String(year - 1)] ? Date.parse(cal.t0[String(year - 1)]) : NaN;
    }
    return isFinite(start) ? start : null;
  }

  /**
   * Состояние года на момент now.
   * Возвращает null, если год вне таблицы T0 (fail-silent: лучше промолчать,
   * чем показать выдуманное состояние).
   */
  function stateOf(now, cal) {
    var date = toDate(now);
    var start = cycleStart(date, cal);
    if (start === null) return null;

    var days = (date.getTime() - start) / MS_DAY;
    if (days < 0 || days >= 24 * cal.delta) return null;

    var k = Math.min(23, Math.floor(days / cal.delta));
    var nodeAt = start + (k + 1) * cal.delta * MS_DAY;
    var daysToNode = Math.max(0, (nodeAt - date.getTime()) / MS_DAY);
    var state = cal.states[k];

    return {
      num: state.num,
      name: state.name,
      glyph: state.glyph,
      formula: state.formula,
      question: state.question,
      dayInState: Math.floor(days - k * cal.delta) + 1,
      daysToNode: daysToNode,
      nodeAt: new Date(nodeAt),
      nextName: k === 23 ? 'Пустая' : cal.states[k + 1].name,
      isNode: daysToNode < 0.5,
      cycleStart: new Date(start),
      index: k
    };
  }

  /** 24 окна текущего цикла; границы — в локальном времени устройства. */
  function windows(now, cal) {
    var start = cycleStart(now, cal);
    if (start === null) return [];
    var out = [];
    for (var k = 0; k < 24; k++) {
      var state = cal.states[k];
      out.push({
        num: state.num,
        name: state.name,
        glyph: state.glyph,
        formula: state.formula,
        question: state.question,
        start: new Date(start + k * cal.delta * MS_DAY),
        end: new Date(start + (k + 1) * cal.delta * MS_DAY)
      });
    }
    return out;
  }

  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /** 21.12 — в часовом поясе устройства (для личных дат). */
  function fmtDayMonth(date) {
    var d = toDate(date);
    return pad(d.getDate()) + '.' + pad(d.getMonth() + 1);
  }

  /** 21.12.2025 */
  function fmtDate(date) {
    var d = toDate(date);
    return fmtDayMonth(d) + '.' + d.getFullYear();
  }

  /**
   * Окна года показываем по московскому времени (UTC+3) — так же, как таблица
   * на dimaa.ru и в книгах. Состояние при этом считается по UTC: момент один
   * для всех, а дата окна — его московская подпись.
   */
  var MSK_OFFSET = 3 * 3600000;

  function fmtDayMonthMsk(date) {
    var d = new Date(toDate(date).getTime() + MSK_OFFSET);
    return pad(d.getUTCDate()) + '.' + pad(d.getUTCMonth() + 1);
  }

  /** 21.12–05.01 (МСК) */
  function fmtWindow(win) {
    return fmtDayMonthMsk(win.start) + '–' + fmtDayMonthMsk(win.end);
  }

  function plural(n, one, few, many) {
    var abs = Math.abs(n) % 100;
    var last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  /** «6 сут» / «1 сут» — короткая подпись до узла. */
  function daysLabel(days) {
    var n = Math.max(0, Math.round(days));
    return n + ' ' + plural(n, 'сут', 'сут', 'сут');
  }

  /** «сегодня узел → Дагаз» или «до узла Дагаз ≈ 6 сут» */
  function nodeLabel(state) {
    if (!state) return '';
    if (state.isNode) return 'сегодня узел — год переключается в ' + state.nextName;
    return 'до узла ' + state.nextName + ' ≈ ' + daysLabel(state.daysToNode);
  }

  return {
    init: init,
    stateOf: stateOf,
    windows: windows,
    cycleStart: cycleStart,
    fmtDayMonth: fmtDayMonth,
    fmtDayMonthMsk: fmtDayMonthMsk,
    fmtDate: fmtDate,
    fmtWindow: fmtWindow,
    daysLabel: daysLabel,
    nodeLabel: nodeLabel,
    plural: plural
  };
});
