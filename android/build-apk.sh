#!/usr/bin/env bash
# Сборка boss-rush.apk без Gradle: javac + d8 + aapt2 + zipalign + apksigner.
# Нужны: JDK 17, Android SDK (platforms;android-34, build-tools;34.0.0).
set -euo pipefail
cd "$(dirname "$0")"

export JAVA_HOME="${JAVA_HOME:-/workspace/android-build/jdk}"
export PATH="$JAVA_HOME/bin:$PATH"
SDK="${ANDROID_SDK_ROOT:-/workspace/android-build/android-sdk}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"

rm -rf build
mkdir -p build/classes build/dex

javac -source 8 -target 8 -nowarn -cp "$PLATFORM" \
  -d build/classes src/com/example/bossrush/MainActivity.java

"$BT/d8" --lib "$PLATFORM" --release --output build/dex \
  build/classes/com/example/bossrush/MainActivity.class

"$BT/aapt2" link -o build/boss-rush-unsigned.apk \
  --manifest AndroidManifest.xml \
  -I "$PLATFORM" \
  --min-sdk-version 23 --target-sdk-version 34 \
  --version-code 1 --version-name "1.0" \
  -A assets

(cd build/dex && zip -q ../boss-rush-unsigned.apk classes.dex)

"$BT/zipalign" -f -p 4 build/boss-rush-unsigned.apk build/boss-rush.apk

if [ ! -f build/debug.keystore ]; then
  keytool -genkeypair -keystore build/debug.keystore -alias bossrush \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass android -keypass android \
    -dname "CN=Boss Rush, OU=Dev, O=Dev, L=City, ST=State, C=US"
fi

"$BT/apksigner" sign --ks build/debug.keystore \
  --ks-pass pass:android --key-pass pass:android \
  --out build/boss-rush-signed.apk build/boss-rush.apk

"$BT/apksigner" verify build/boss-rush-signed.apk
echo "OK: $(pwd)/build/boss-rush-signed.apk"
