/**
 * Иконки приложения из одного источника: store/icon-512.png.
 *
 * Мастер-файл — 512×512 PNG без прозрачности: именно он загружается в RuStore.
 * Из него генерируются:
 *   - legacy mipmap-<density>/ic_launcher.png (Android 8–11);
 *   - mipmap-<density>/ic_launcher_foreground.png для adaptive icon (Android 8+);
 *   - assets/icon-512.png для favicon и веб-версии.
 *
 * Требуется ImageMagick (`convert`). Store/icon-512.png не перезаписывается.
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const master = resolve(repo, 'store/icon-512.png');

function runConvert(size, target) {
  mkdirSync(dirname(target), { recursive: true });
  execFileSync('convert', [
    master,
    '-resize', `${size}x${size}`,
    '-background', '#1E3A2F',
    '-alpha', 'remove',
    '-alpha', 'off',
    target,
  ]);
  console.log(`${size}×${size} → ${target.replace(repo + '/', '')}`);
}

// Adaptive foreground: 96% от canvas, чтобы маска лаунчера не обрезала орнамент.
function makeForeground(size, target) {
  const inner = Math.round(size * 0.96);
  mkdirSync(dirname(target), { recursive: true });
  execFileSync('convert', [
    master,
    '-resize', `${inner}x${inner}`,
    '-background', '#1E3A2F',
    '-gravity', 'center',
    '-extent', `${size}x${size}`,
    '-alpha', 'remove',
    '-alpha', 'off',
    target,
  ]);
  console.log(`${size}×${size} → ${target.replace(repo + '/', '')}`);
}

const densities = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
];

for (const [density, legacySize, foregroundSize] of densities) {
  runConvert(legacySize, resolve(repo, `android/app/src/main/res/mipmap-${density}/ic_launcher.png`));
  makeForeground(foregroundSize, resolve(repo, `android/app/src/main/res/mipmap-${density}/ic_launcher_foreground.png`));
}

copyFileSync(master, resolve(repo, 'assets/icon-512.png'));
console.log('512×512 → assets/icon-512.png');
