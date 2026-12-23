# Boss Rush 3D — Android APK

APK-обёртка над игрой: нативное Android-приложение (WebView), которое открывает офлайн-версию `boss-rush.html` — Three.js и игровой код лежат в `assets/www/`, интернет не нужен.

- `boss-rush.apk` — готовый подписанный APK (Android 6.0+, package `com.example.bossrush`).
- `src/com/example/bossrush/MainActivity.java` — активность с WebView.
- `AndroidManifest.xml` — манифест (fullscreen theme, minSdk 23 / target 34).
- `assets/www/` — игра офлайн: `index.html`, `game.js`, `three.min.js` (r128, classic script, без ES-модулей и CDN).
- `build-apk.sh` — сборка без Gradle: `javac` + `d8` + `aapt2` + `zipalign` + `apksigner`.

## Сборка своими силами

Нужны JDK 17 и Android SDK (`platforms;android-34`, `build-tools;34.0.0`):

```bash
export JAVA_HOME=/path/to/jdk
export ANDROID_SDK_ROOT=/path/to/android-sdk
./build-apk.sh
# результат: build/boss-rush-signed.apk
```

APK подписан отладочным ключом (`build/debug.keystore`, пароль `android`) — для установки на телефон достаточно разрешить неизвестные источники.
