/**
 * Скриншоты для карточки RuStore: 1080×1920 (9:16), светлая тема, реальные экраны.
 *
 * Запуск в CI: playwright install chromium, локальный http-сервер на 8080.
 * Дата заморожена на 30.11.2026 (Отал), чтобы кадры не зависели от дня сборки.
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const outDir = resolve(repo, 'store/screenshots');
const base = process.env.BASE_URL || 'http://127.0.0.1:8080';
const fixedNow = new Date('2026-11-30T12:00:00+03:00').getTime();

const shots = [
  ['01-today', '#today'],
  ['02-diagnostics', '#diagnostics'],
  ['03-result', '#result/7'],
  ['04-runes', '#runes'],
  // «Мир × Ты» — отличительная механика: состояние года и этап человека рядом.
  ['05-mirror', '#today', '.mirror'],
  // «О системе» вместо полки книг: в карточке не показываем внешний магазин.
  ['06-about', '#about'],
];

mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  args: [
    '--force-color-profile=srgb',
    '--font-render-hinting=none',
    '--hide-scrollbars',
  ],
});

try {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });

  await context.addInitScript(({ now }) => {
    const RealDate = Date;
    class FixedDate extends RealDate {
      constructor(...args) {
        if (args.length === 0) super(now);
        else super(...args);
      }
      static now() { return now; }
    }
    window.Date = FixedDate;
    try {
      localStorage.setItem('rn.v1', JSON.stringify({
        stage: { num: 7, at: '2026-11-30T09:00:00.000Z' },
        theme: 'light',
        onboarded: true,
      }));
    } catch (error) {
      // localStorage может быть недоступен — скриншот всё равно снимется.
    }
  }, { now: fixedNow });

  const page = await context.newPage();

  for (const [name, hash, scrollTo] of shots) {
    await page.goto(`${base}/index.html${hash}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => {
      const view = document.querySelector('#view');
      return view && view.children.length > 0;
    });
    await page.evaluate(() => document.fonts.ready);
    if (scrollTo) {
      await page.evaluate((selector) => {
        const node = document.querySelector(selector);
        if (!node) return;
        const header = document.querySelector('.topbar');
        const offset = (header ? header.getBoundingClientRect().height : 0) + 12;
        window.scrollTo({
          top: node.getBoundingClientRect().top + window.scrollY - offset,
          behavior: 'auto',
        });
      }, scrollTo);
    }
    await page.waitForTimeout(400);
    await page.screenshot({ path: resolve(outDir, `${name}.png`), type: 'png' });
    const size = await page.evaluate(() => [window.innerWidth, window.innerHeight, window.devicePixelRatio]);
    console.log(`${name}: CSS ${size[0]}×${size[1]} @${size[2]}x → ${size[0] * size[2]}×${size[1] * size[2]}`);
  }
} finally {
  await browser.close();
}
