/**
 * Логика диагностики: 6 блоков → 24 этапа, детерминированно, без случайности.
 * Чистые функции без DOM — используются приложением и тестами.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RNDiagnostics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function create(data) {
    if (!data || !Array.isArray(data.runes) || data.runes.length !== 24) {
      throw new Error('diagnostics: нужен массив из 24 этапов');
    }
    var runes = data.runes.slice().sort(function (a, b) { return a.num - b.num; });
    var blocks = (data.blocks || []).slice().sort(function (a, b) { return a.id - b.id; });
    var byNum = {};
    runes.forEach(function (r) { byNum[r.num] = r; });

    /** Все этапы блока (4 штуки). */
    function blockRunes(blockId) {
      return runes.filter(function (r) { return r.block === Number(blockId); });
    }

    /** Соседние этапы того же блока — для уточнения «не совсем про меня». */
    function alternatives(num) {
      var rune = byNum[num];
      if (!rune) return [];
      return blockRunes(rune.block).filter(function (r) { return r.num !== rune.num; });
    }

    function resolve(blockId, num) {
      var rune = byNum[num];
      if (!rune || rune.block !== Number(blockId)) return null;
      return rune;
    }

    function get(num) {
      return byNum[num] || null;
    }

    /**
     * Карточка «Мир × Ты»: состояние года против выбранного этапа.
     * Никаких предсказаний — только две координаты и вопрос окна.
     */
    function compare(yearState, stage) {
      if (!yearState || !stage) return null;
      var same = yearState.num === stage.num;
      return {
        same: same,
        year: yearState,
        stage: stage,
        note: same
          ? 'Год и ты — в одном состоянии. Смотри, что этот этап требует именно сейчас: ' +
            'вопрос окна «' + yearState.question + '».'
          : 'Это разные часы: состояние года не отменяет твой этап. Вопрос дней окна: «' +
            yearState.question + '».'
      };
    }

    /** Проверка покрытия: все 24 этапа достижимы из блоков. */
    function coverage() {
      var reachable = {};
      blocks.forEach(function (block) {
        blockRunes(block.id).forEach(function (rune) { reachable[rune.num] = true; });
      });
      var missing = runes.filter(function (r) { return !reachable[r.num]; }).map(function (r) { return r.num; });
      return { total: runes.length, reached: Object.keys(reachable).length, missing: missing };
    }

    return {
      runes: runes,
      blocks: blocks,
      blockRunes: blockRunes,
      alternatives: alternatives,
      resolve: resolve,
      get: get,
      compare: compare,
      coverage: coverage
    };
  }

  return { create: create };
});
