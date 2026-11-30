/* Юнит-тесты диагностики. Запуск: node tests/diagnostics.test.js */
'use strict';

const path = require('path');
const assert = require('assert');
const Diagnostics = require(path.join(__dirname, '..', 'js', 'diagnostics.js'));
const runesData = require(path.join(__dirname, '..', 'data', 'runes.json'));
const Calendar = require(path.join(__dirname, '..', 'js', 'calendar.js'));
const calendarData = require(path.join(__dirname, '..', 'data', 'calendar.json'));

const diag = Diagnostics.create(runesData);
const cal = Calendar.init(calendarData);
let passed = 0;

function check(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (err) {
    console.error('  ✗ ' + name);
    console.error('    ' + err.message);
    process.exitCode = 1;
  }
}

console.log('diagnostics.js');

check('6 блоков по 4 этапа', () => {
  assert.strictEqual(diag.blocks.length, 6);
  diag.blocks.forEach((b) => assert.strictEqual(diag.blockRunes(b.id).length, 4));
});

check('покрытие 24/24 — все этапы достижимы', () => {
  const c = diag.coverage();
  assert.strictEqual(c.total, 24);
  assert.strictEqual(c.reached, 24);
  assert.deepStrictEqual(c.missing, []);
});

check('resolve отдаёт этап только из своего блока', () => {
  assert.strictEqual(diag.resolve(1, 1).name, 'Феху');
  assert.strictEqual(diag.resolve(1, 5), null);
  assert.strictEqual(diag.resolve(6, 24).name, 'Дагаз');
});

check('результат детерминирован (одинаковый ввод → одинаковый вывод)', () => {
  const a = diag.resolve(3, 10);
  const b = diag.resolve(3, 10);
  assert.deepStrictEqual(a, b);
});

check('альтернативы — три других этапа того же блока', () => {
  const alt = diag.alternatives(10);
  assert.strictEqual(alt.length, 3);
  alt.forEach((r) => assert.strictEqual(r.block, 3));
});

check('карточка «Мир × Ты» собирается для года и этапа', () => {
  const year = Calendar.stateOf(new Date('2026-11-30T00:00:00Z'), cal);
  const card = diag.compare(year, diag.get(10));
  assert.ok(card);
  assert.strictEqual(card.same, false);
  assert.ok(card.note.indexOf('разные часы') > -1);
  const same = diag.compare(year, diag.get(23));
  assert.strictEqual(same.same, true);
});

check('у каждого этапа есть обязательные поля карточки', () => {
  ['symbol', 'name', 'title', 'where', 'what', 'feel', 'error', 'steps', 'next'].forEach((field) => {
    diag.runes.forEach((rune) => {
      assert.ok(rune[field], 'этап ' + rune.num + ': нет поля ' + field);
      if (field === 'steps') assert.strictEqual(rune.steps.length, 3);
    });
  });
});

console.log('\n' + passed + ' проверок пройдено' + (process.exitCode ? ', есть ошибки' : ''));
