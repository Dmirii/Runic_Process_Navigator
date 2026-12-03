#!/usr/bin/env node
/**
 * PEPK-совместимый экспорт ключа для RuStore (AAB).
 *
 * Делает то же, что pepk.jar: достаёт приватный ключ из PKCS#12, шифрует его
 * гибридной схемой Keymaster (P-256 + HKDF-SHA256 + AES-256-GCM) и складывает
 * в ZIP вместе с сертификатом.
 *
 *   node tools/rustore-pepk.mjs \
 *     --token <encryption-token из консоли RuStore> \
 *     --keystore android/keystore/release.p12 \
 *     --password-file android/keystore/store-password.txt \
 *     --cert android/keystore/upload_cert.pem \
 *     --out android/keystore/pepk_out.zip
 *
 * Токен — 68 байт в hex (4 байта key id + 64 байта точки P-256).
 * Для .jks скрипт сначала конвертирует его во временный PKCS#12 через keytool.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const KEY_ID_LENGTH = 4;
const FIELD_LENGTH = 32;
const POINT_LENGTH = FIELD_LENGTH * 2;
const TOKEN_LENGTH = KEY_ID_LENGTH + POINT_LENGTH;
const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;
const VERSION = 0;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Error(`Лишний аргумент: ${arg}`);
    const key = arg.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Нет значения у --${key}`);
    out[key] = value;
    i += 1;
  }
  return out;
}

function b64urlToBuf(value) {
  return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function tokenToPublicKey(token) {
  const trimmed = token.trim();
  let raw = null;
  if (/^[0-9a-fA-F]+$/.test(trimmed) && trimmed.length === TOKEN_LENGTH * 2) {
    raw = Buffer.from(trimmed, 'hex');
  } else {
    const decoded = Buffer.from(trimmed, 'base64');
    if (decoded.length === TOKEN_LENGTH) raw = decoded;
  }
  if (!raw || raw.length !== TOKEN_LENGTH) {
    throw new Error(`Токен должен быть ${TOKEN_LENGTH} байт (hex или base64), получено ${raw ? raw.length : '?'}`);
  }
  const keyId = raw.subarray(0, KEY_ID_LENGTH);
  const point = raw.subarray(KEY_ID_LENGTH);
  const publicKey = crypto.createPublicKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: point.subarray(0, FIELD_LENGTH).toString('base64url'),
      y: point.subarray(FIELD_LENGTH).toString('base64url'),
    },
    format: 'jwk',
  });
  return { keyId, publicKey };
}

function readPrivateKeyPem(keystorePath, passwordFile) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rn-pepk-'));
  let p12 = keystorePath;
  try {
    if (keystorePath.endsWith('.jks') || keystorePath.endsWith('.keystore')) {
      p12 = path.join(tmp, 'converted.p12');
      const password = fs.readFileSync(passwordFile, 'utf8').trim();
      execFileSync('keytool', [
        '-importkeystore',
        '-srckeystore', keystorePath,
        '-srcstorepass', password,
        '-destkeystore', p12,
        '-deststoretype', 'PKCS12',
        '-deststorepass', password,
        '-noprompt',
      ], { stdio: 'pipe' });
    }
    const pem = execFileSync('openssl', [
      'pkcs12', '-in', p12, '-nocerts', '-nodes',
      '-passin', `file:${passwordFile}`,
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const match = pem.match(/-----BEGIN (?:ENCRYPTED )?PRIVATE KEY-----[\s\S]+?-----END (?:ENCRYPTED )?PRIVATE KEY-----/);
    if (!match) throw new Error('В PKCS#12 не найден приватный ключ');
    return match[0] + '\n';
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function encryptPrivateKey(token, privateKeyPem) {
  const { keyId, publicKey } = tokenToPublicKey(token);
  const eph = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = eph.publicKey.export({ format: 'jwk' });
  const kemToken = Buffer.concat([b64urlToBuf(jwk.x), b64urlToBuf(jwk.y)]);
  const shared = crypto.diffieHellman({ privateKey: eph.privateKey, publicKey });
  const aesKey = Buffer.from(crypto.hkdfSync(
    'sha256',
    Buffer.concat([kemToken, shared]),
    Buffer.alloc(32),
    Buffer.from('GOOGLE_KEYMASTER', 'utf8'),
    16,
  ));
  const nonce = crypto.randomBytes(NONCE_LENGTH);
  const cipher = crypto.createCipheriv('aes-128-gcm', aesKey, nonce);
  const ciphertext = Buffer.concat([cipher.update(privateKeyPem), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([
    Buffer.from([VERSION]),
    keyId,
    kemToken,
    nonce,
    ciphertext,
    tag,
  ]);
}

function makeZip(outPath, encryptedPrivateKey, certPem) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rn-pepk-zip-'));
  try {
    fs.writeFileSync(path.join(tmp, 'encryptedPrivateKey'), encryptedPrivateKey, { mode: 0o600 });
    fs.writeFileSync(path.join(tmp, 'certificate.pem'), certPem, { mode: 0o600 });
    fs.rmSync(outPath, { force: true });
    execFileSync('zip', ['-j', '-X', '-q', outPath, 'encryptedPrivateKey', 'certificate.pem'], {
      cwd: tmp,
      stdio: 'pipe',
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  for (const required of ['token', 'keystore', 'password-file', 'cert', 'out']) {
    if (!args[required]) throw new Error(`Не хватает --${required}`);
  }
  const privateKeyPem = readPrivateKeyPem(args.keystore, args['password-file']);
  const normalizedPem = crypto.createPrivateKey(privateKeyPem)
    .export({ type: 'pkcs8', format: 'pem' });
  const certPem = fs.readFileSync(args.cert, 'utf8');
  if (!certPem.includes('BEGIN CERTIFICATE')) throw new Error('В сертификате нет BEGIN CERTIFICATE');
  const encrypted = encryptPrivateKey(args.token, normalizedPem);
  makeZip(args.out, encrypted, certPem);
  console.log(`Готово: ${args.out} (${fs.statSync(args.out).size} байт)`);
}

try {
  main();
} catch (error) {
  console.error(`Ошибка: ${error.message}`);
  process.exit(1);
}
