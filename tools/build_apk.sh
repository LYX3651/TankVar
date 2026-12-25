#!/usr/bin/env bash
# 不依赖 Gradle 编译安卓安装包: bash tools/build_apk.sh
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=0.1.0
BT=.tools/sdk/build-tools/35.0.0
PLATFORM=.tools/sdk/platforms/android-35/android.jar
JBIN="$(ls -d .tools/jdk/*/)bin"
OUT=build/android

rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex" dist
python tools/make_icon.py 192 android/res/drawable/icon.png

"$BT/aapt2" compile --dir android/res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$PLATFORM" --manifest android/AndroidManifest.xml -A web "$OUT/res.zip"
"$JBIN/javac" -encoding utf-8 -source 11 -target 11 -Xlint:-options -classpath "$PLATFORM" -d "$OUT/classes" android/src/com/tankvar/game/*.java
"$JBIN/java" -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 31 --lib "$PLATFORM" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && "../../../$JBIN/jar" uf ../base.apk classes.dex)
"$BT/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"

# 签名密钥只保存在本机，升级安装必须用同一个密钥
KS=.tools/release.keystore
PASSFILE=.tools/keystore.pass
if [ ! -f "$KS" ]; then
  head -c 24 /dev/urandom | base64 | tr -d '/+=\n' > "$PASSFILE"
  "$JBIN/keytool" -genkeypair -keystore "$KS" -storepass:file "$PASSFILE" -alias tankvar \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=TankVar"
fi
APK="dist/TankVar-v$VERSION.apk"
"$JBIN/java" -jar "$BT/lib/apksigner.jar" sign --ks "$KS" --ks-pass "file:$PASSFILE" --out "$APK" "$OUT/aligned.apk"
"$JBIN/java" -jar "$BT/lib/apksigner.jar" verify "$APK"
rm -f "$APK.idsig"
ls -la "$APK"
