import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const svg = readFileSync(resolve(repo, 'assets/icon.svg'), 'utf8');

const render = (source, size, target) => {
  const png = new Resvg(source, {
    fitTo: { mode: 'width', value: size },
    background: 'rgba(0,0,0,0)',
  }).render().asPng();
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, png);
  console.log(`${size}×${size} → ${target.replace(repo + '/', '')}`);
};

// Иконка магазина: квадрат 512×512 без скруглений (RuStore накладывает маску сам).
render(svg.replace('rx="14"', 'rx="0"'), 512, resolve(repo, 'store/icon-512.png'));

// Launcher-иконки для Android 8–11.
const legacy = [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
];
for (const [density, size] of legacy) {
  render(svg, size, resolve(repo, `android/app/src/main/res/mipmap-${density}/ic_launcher.png`));
}
