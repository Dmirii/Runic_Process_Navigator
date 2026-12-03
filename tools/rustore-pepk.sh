#!/usr/bin/env bash
# Экспорт ключа для первой загрузки AAB в RuStore (PEPK).
#
# 1. В консоли RuStore при загрузке AAB скачайте pepk.jar и скопируйте encryption token.
# 2. Положите pepk.jar в android/keystore/.
# 3. Запустите:
#      tools/rustore-pepk.sh <encryption-token>
#    Скрипт спросит пароль хранилища — он лежит в android/keystore/store-password.txt.
# 4. Загрузите в консоль pepk_out.zip и upload_cert.pem.

set -euo pipefail

TOKEN="${1:-}"
PEPK_JAR="${2:-android/keystore/pepk.jar}"
KEYSTORE="${KEYSTORE:-android/keystore/release.jks}"
ALIAS="${ALIAS:-runicnavigator}"
OUT="${OUT:-android/keystore/pepk_out.zip}"
CERT="${CERT:-android/keystore/upload_cert.pem}"

if [ -z "$TOKEN" ]; then
  echo "usage: $0 <encryption-token> [pepk.jar]" >&2
  exit 1
fi
if [ ! -f "$PEPK_JAR" ]; then
  echo "Нет $PEPK_JAR — скачайте pepk.jar в консоли RuStore и положите рядом." >&2
  exit 1
fi
if [ ! -f "$KEYSTORE" ]; then
  echo "Нет $KEYSTORE" >&2
  exit 1
fi

java -jar "$PEPK_JAR" \
  --keystore "$KEYSTORE" \
  --alias "$ALIAS" \
  --output "$OUT" \
  --encryptionkey="$TOKEN" \
  --include-cert

keytool -export -rfc \
  -alias "$ALIAS" \
  -file "$CERT" \
  -keystore "$KEYSTORE"

echo
echo "Готово:"
echo "  $OUT"
echo "  $CERT"
