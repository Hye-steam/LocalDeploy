#!/bin/bash
set -euo pipefail
cd /root/workspace/novel_studio
TC=/root/workspace/magpie-apk/toolchain
AJ=$TC/android-34.jar
R8=$TC/r8.jar

mkdir -p classes dex out
rm -rf classes dex out/*.apk 2>/dev/null || true
mkdir -p classes dex

echo "[1/6] javac"
javac -source 8 -target 8 -encoding UTF-8 -bootclasspath "$AJ" -d classes src/app/novelstudio/*.java

echo "[2/6] jar + d8"
jar cf classes.jar -C classes .
java -cp "$R8" com.android.tools.r8.D8 --lib "$AJ" --min-api 26 --output dex classes.jar

echo "[3/6] aapt package"
aapt package -f -M AndroidManifest.xml -S res -A assets -I "$AJ" -F out/base.apk

echo "[4/6] add dex + native lib"
python3 - <<'PY'
import zipfile
with zipfile.ZipFile('out/base.apk', 'a') as z:
    z.write('dex/classes.dex', 'classes.dex', compress_type=zipfile.ZIP_DEFLATED)
    import glob
    for so in sorted(glob.glob('lib/arm64-v8a/*.so')):
        z.write(so, so, compress_type=zipfile.ZIP_DEFLATED)
PY

echo "[5/6] zipalign"
zipalign -f 4 out/base.apk out/aligned.apk

echo "[6/6] sign"
if [ ! -f signing.jks ]; then
  keytool -genkeypair -keystore signing.jks -storepass novelstudio -keypass novelstudio -alias novelstudio -dname 'CN=NovelStudio Local Build' -keyalg RSA -keysize 2048 -validity 10000
  chmod 600 signing.jks
fi
apksigner sign --ks signing.jks --ks-pass pass:novelstudio --key-pass pass:novelstudio --out out/NovelStudio-arm64.apk out/aligned.apk
apksigner verify --verbose out/NovelStudio-arm64.apk | head -5
ls -la out/NovelStudio-arm64.apk
