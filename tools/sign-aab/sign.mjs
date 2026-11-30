/**
 * Подпись Android App Bundle (JAR v1, SHA-256) без JDK.
 *
 * AAB — это JAR, поэтому для загрузки в RuStore достаточно v1-подписи.
 * Используется тот же PKCS12-keystore, что и для CI.
 *
 *   node sign.mjs --in app-release.aab --out RunicNavigator-1.0.0.aab \
 *     --keystore ../../android/keystore/release.p12 \
 *     --password-file ../../android/keystore/store-password.txt
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SigningKey } from 'apk_sign_ts';

const require = createRequire(import.meta.url);
const pkgEntry = require.resolve('apk_sign_ts');
const { V1Signer } = await import(pathToFileURL(resolve(dirname(pkgEntry), 'V1Signer.js')).href);

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i].replace(/^--/, '');
  args.set(key, process.argv[i + 1]);
}

const input = args.get('in');
const output = args.get('out');
const keystore = args.get('keystore');
const passwordFile = args.get('password-file');
const password = args.get('password') || process.env.KEYSTORE_PASSWORD ||
  (passwordFile ? readFileSync(passwordFile, 'utf8').trim() : '');

if (!input || !output || !keystore || !password) {
  console.error('usage: node sign.mjs --in <aab> --out <aab> --keystore <p12> --password-file <file>');
  process.exit(1);
}

// openssl понимает любые PKCS12 (включая AES-256/PBKDF2 от OpenSSL 3),
// а jks-js иногда разбирает такой файл на отдельные cert/key entries.
const openssl = (args) => execFileSync('openssl', args, { encoding: 'utf8' });

const pickPem = (text, label) => {
  const match = text.match(new RegExp(`-----BEGIN ${label}-----[\\s\\S]+?-----END ${label}-----`));
  if (!match) throw new Error(`Не найден ${label} в keystore`);
  return match[0] + '\n';
};

const privateKeyPem = pickPem(
  openssl(['pkcs12', '-in', keystore, '-passin', `pass:${password}`, '-nocerts', '-nodes']),
  'PRIVATE KEY',
);
const certificatePem = pickPem(
  openssl(['pkcs12', '-in', keystore, '-passin', `pass:${password}`, '-clcerts', '-nokeys']),
  'CERTIFICATE',
);

const signingKey = SigningKey.fromPEM(privateKeyPem, certificatePem);
const signer = new V1Signer({ signingKey, schemes: [], keyName: 'CERT' });
const signed = await signer.sign(new Uint8Array(readFileSync(input)));

writeFileSync(output, signed);
const sha256 = createHash('sha256').update(signed).digest('hex');
console.log(`signed: ${output}`);
console.log(`bytes: ${signed.length}`);
console.log(`sha256: ${sha256}`);
