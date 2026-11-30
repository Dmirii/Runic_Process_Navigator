/* Юнит-тесты календаря состояний года. Запуск: node tests/calendar.test.js */
'use strict';

const path = require('path');
const assert = require('assert');
const Calendar = require(path.join(__dirname, '..', 'js', 'calendar.js'));
const data = require(path.join(__dirname, '..', 'data', 'calendar.json'));

const cal = Calendar.init(data);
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

console.log('calendar.js');

check('24 состояния и таблица t0 загружаются', () => {
  assert.strictEqual(cal.states.length, 24);
  assert.ok(Object.keys(cal.t0).length >= 7);
});

check('солнцестояние 2025 — Феху, день 1', () => {
  const s = Calendar.stateOf(new Date('2025-12-21T15:03:00Z'), cal);
  assert.strictEqual(s.num, 1);
  assert.strictEqual(s.name, 'Феху');
  assert.strictEqual(s.dayInState, 1);
});

check('30.11.2026 — Отал (23), день 9 (сверка с сайтом)', () => {
  const s = Calendar.stateOf(new Date('2026-11-30T00:00:00Z'), cal);
  assert.strictEqual(s.num, 23);
  assert.strictEqual(s.name, 'Отал');
  assert.strictEqual(s.dayInState, 9);
  assert.strictEqual(s.nextName, 'Дагаз');
  assert.ok(Math.abs(s.daysToNode - 6.7) < 0.1, 'до узла ≈ 6.7 сут, получено ' + s.daysToNode);
});

check('20.12.2026 — Дагаз (24)', () => {
  const s = Calendar.stateOf(new Date('2026-12-20T12:00:00Z'), cal);
  assert.strictEqual(s.num, 24);
  assert.strictEqual(s.nextName, 'Пустая');
});

check('новый цикл: 21.12.2026 20:50 UTC — снова Феху, день 1', () => {
  const s = Calendar.stateOf(new Date('2026-12-21T20:50:00Z'), cal);
  assert.strictEqual(s.num, 1);
  assert.strictEqual(s.dayInState, 1);
  assert.strictEqual(s.cycleStart.toISOString(), '2026-12-21T20:50:00.000Z');
});

check('граница узла: за миг до и после переключение состояния', () => {
  const nodeMs = Date.parse('2026-12-21T20:50:00Z');
  const before = Calendar.stateOf(new Date(nodeMs - 1000), cal);
  const after = Calendar.stateOf(new Date(nodeMs + 1000), cal);
  assert.strictEqual(before.num, 24);
  assert.strictEqual(after.num, 1);
  assert.ok(before.dayInState >= 15, 'последний день Дагаз');
});

check('fail-silent: после последнего цикла T0 → null', () => {
  // 2031-06-01 ещё внутри цикла от солнцестояния 2030 — это корректное состояние.
  assert.strictEqual(Calendar.stateOf(new Date('2031-06-01T00:00:00Z'), cal).num, 11);
  // А 2032-01-15 уже за пределами последнего известного цикла — молчим.
  assert.strictEqual(Calendar.stateOf(new Date('2032-01-15T00:00:00Z'), cal), null);
});

check('24 окна текущего цикла, первое начинается с солнцестояния', () => {
  const list = Calendar.windows(new Date('2026-11-30T00:00:00Z'), cal);
  assert.strictEqual(list.length, 24);
  assert.strictEqual(list[0].start.toISOString(), '2025-12-21T15:03:00.000Z');
  assert.strictEqual(list[22].num, 23);
  assert.strictEqual(Calendar.fmtWindow(list[22]), '21.11–06.12');
});

check('даты окон совпадают с таблицей сайта (МСК, не зависит от пояса)', () => {
  const list = Calendar.windows(new Date('2026-11-30T00:00:00Z'), cal);
  const labels = list.map((w) => Calendar.fmtWindow(w));
  assert.strictEqual(labels[0], '21.12–05.01');
  assert.strictEqual(labels[1], '05.01–21.01');
  assert.strictEqual(labels[2], '21.01–05.02');
  assert.strictEqual(labels[22], '21.11–06.12');
  assert.strictEqual(labels[23], '06.12–21.12');
});

check('длина окна ≈ 15,22 сут', () => {
  const list = Calendar.windows(new Date('2026-11-30T00:00:00Z'), cal);
  const days = (list[1].start - list[0].start) / 86400000;
  assert.ok(Math.abs(days - 15.2184) < 0.001, 'получено ' + days);
});

check('подписи узла', () => {
  const s = Calendar.stateOf(new Date('2026-11-30T00:00:00Z'), cal);
  assert.strictEqual(Calendar.nodeLabel(s), 'до узла Дагаз ≈ 7 сут');
  const node = Calendar.stateOf(new Date('2026-12-21T20:40:00Z'), cal);
  assert.ok(Calendar.nodeLabel(node).indexOf('сегодня узел') === 0);
});

console.log('\n' + passed + ' проверок пройдено' + (process.exitCode ? ', есть ошибки' : ''));
