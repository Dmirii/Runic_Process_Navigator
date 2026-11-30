# Android-обёртка «Рунного навигатора»

Одна Activity c WebView, которая отдаёт локальные файлы из `assets/www` через
`WebViewAssetLoader` (origin `https://appassets.androidplatform.net`).

- **Нет разрешения `INTERNET`** — приложение полностью офлайн.
- `minSdk 26` (Android 8.0), `targetSdk 35`.
- `applicationId = ru.dimaa.runicnavigator`, `versionName = 1.0.0`, `versionCode = 1`.
- Внешние ссылки (Литрес, dimaa.ru, почта) открываются системным браузером.
- Системная «Назад»: история WebView → возврат на «Сегодня» → выход.
- Тёмная тема и safe-area: контент под системными панелями с отступами.

## Сборка

Веб-часть не дублируется в репозитории: Gradle-задача `syncWebAssets` копирует
`index.html`, `privacy.html`, `css/`, `js/`, `data/`, `assets/` из корня в
`app/src/main/assets/www` перед каждой сборкой.

Локально (Android Studio или CLI с Android SDK):

```bash
cd android
gradle :app:bundleRelease :app:assembleRelease
```

Артефакты:

- `app/build/outputs/bundle/release/app-release.aab`
- `app/build/outputs/apk/release/app-release-unsigned.apk` (без keystore)

## Подпись

Keystore в репозиторий не попадает (`.gitignore`). Рабочая копия лежит в
`android/keystore/` (файл `release.p12`, пароль — `store-password.txt`, alias —
`runicnavigator`). **Потеря keystore = невозможность обновлять приложение в RuStore.**

Для CI нужны четыре секрета репозитория:

| Секрет | Значение |
|---|---|
| `RUSTORE_KEYSTORE_BASE64` | `base64 -w0 release.p12` |
| `RUSTORE_KEYSTORE_PASSWORD` | пароль хранилища |
| `RUSTORE_KEY_ALIAS` | `runicnavigator` |
| `RUSTORE_KEY_PASSWORD` | пароль ключа (совпадает с паролем хранилища) |

Если секреты не заданы, workflow собирает **unsigned AAB**, который подписывается
локально утилитой `tools/sign-aab` (JAR v1, SHA-256, сертификат из `release.p12`).
Ручная подпись не нужна, когда секреты добавлены.

## GitHub Actions

`.github/workflows/android-release.yml`, запуск вручную:

```bash
gh workflow run android-release.yml \
  --ref arena/3668533d-runic-process-navigator \
  -f version_code=1 -f version_name=1.0.0
```

Workflow собирает AAB + APK, проверяет подпись/манифест и отдельным job снимает
скриншоты 1080×1920 (`store/screenshots`). Артефакты: `runic-navigator-aab`,
`runic-navigator-apk`, `runic-navigator-screenshots`.

## Релиз

Подписанный AAB прикладывается к GitHub Release вручную (файл в git не хранится):

```bash
node tools/sign-aab/sign.mjs \
  --in dist/app-release.aab \
  --out dist/RunicNavigator-1.0.0.aab \
  --keystore android/keystore/release.p12 \
  --password-file android/keystore/store-password.txt

gh release upload v1.0.0 dist/RunicNavigator-1.0.0.aab \
  store/icon-512.png store/screenshots/*.png store/LISTING.md --clobber
```

Текущий релиз: https://github.com/Dmirii/Runic_Process_Navigator/releases/tag/v1.0.0
(SHA-256 AAB: `600f01f81a4b1b61830a4b0d07eec201fb316245bfc86af730bb67840c8f6376`).

## GitHub Actions secrets

Чтобы CI собирал сразу подписанные AAB/APK, добавьте в
**Settings → Secrets and variables → Actions** четыре секрета:

| Секрет | Значение |
|---|---|
| `RUSTORE_KEYSTORE_BASE64` | содержимое `android/keystore/release.p12.b64` одной строкой |
| `RUSTORE_KEYSTORE_PASSWORD` | пароль из `android/keystore/store-password.txt` |
| `RUSTORE_KEY_ALIAS` | `runicnavigator` |
| `RUSTORE_KEY_PASSWORD` | тот же пароль |

Секреты не выводятся в логи. Если `RUSTORE_KEYSTORE_BASE64` не задан, workflow
собирает unsigned AAB для локальной подписи.

## Публикация в RuStore

Пошаговый проход по консоли и готовые тексты — `store/RUSTORE_UPLOAD.md`.

При первой загрузке **AAB** RuStore попросит экспорт ключа через PEPK:

```bash
java -jar android/keystore/pepk.jar \
  --keystore android/keystore/release.jks \
  --alias runicnavigator \
  --output android/keystore/pepk_out.zip \
  --encryptionkey=ТОКЕН_ИЗ_КОНСОЛИ \
  --include-cert

keytool -export -rfc -alias runicnavigator \
  -file android/keystore/upload_cert.pem \
  -keystore android/keystore/release.jks
```

`release.jks` — тот же ключ, что `release.p12`, в формате JKS (alias `runicnavigator`,
пароль в `store-password.txt`). Обёртка для официального PEPK: `tools/rustore-pepk.sh <токен>`.

Без Java тот же формат собирает `tools/rustore-pepk.mjs`:

```bash
node tools/rustore-pepk.mjs \
  --token ТОКЕН_ИЗ_КОНСОЛИ \
  --keystore android/keystore/release.p12 \
  --password-file android/keystore/store-password.txt \
  --cert android/keystore/upload_cert.pem \
  --out android/keystore/pepk_out.zip
```

Загрузить в консоль нужно `pepk_out.zip` и `upload_cert.pem`, затем сам AAB.
Сертификат также лежит в `store/rustore-upload-cert.pem`.

## Проверка перед загрузкой

```bash
# AAB — JAR-подпись
jarsigner -verify -verbose -certs app-release.aab | tail -5

# APK — минимум и target SDK, отсутствие INTERNET
aapt2 dump badging app-release.apk | grep -E "package:|sdkVersion|targetSdkVersion"
aapt2 dump permissions app-release.apk
```

В `aapt2 dump permissions` не должно быть `android.permission.INTERNET`.

