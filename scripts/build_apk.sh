#!/usr/bin/env bash
# ساخت APK جهان چهارم (پوستهٔ WebView) بدون Android Studio — فقط با build-tools + ECJ
# استفاده: ANDROID_TOOLS=/tmp/jc_apk KEYSTORE=/path/jahan-release.jks KS_PASS=... scripts/build_apk.sh [خروجی]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TOOLS="${ANDROID_TOOLS:-/tmp/jc_apk}"
BT="$TOOLS/bt/android-14"
AJ="$TOOLS/plat/android-35/android.jar"
ECJ="$TOOLS/ecj.jar"
KEYSTORE="${KEYSTORE:-$ROOT/../keys/jahan-release.jks}"
KS_PASS="${KS_PASS:?رمز keystore را با KS_PASS بدهید}"
OUT="$(readlink -f "${1:-$ROOT/dist/jahan-chaharom.apk}")"
VER="$(grep -o 'versionName="[^"]*"' "$ROOT/android/AndroidManifest.xml" | cut -d'"' -f2)"
VMIN="${VER#*.}"; VMIN="${VMIN%%.*}"  # شمارهٔ جزئی (4.1.0 → 1)
[ -f "$BT/aapt2" ] && [ -f "$AJ" ] && [ -f "$ECJ" ] || { echo "ابزارها در $TOOLS پیدا نشد؛ ابتدا build-tools_r34-linux.zip، platform-35_r02.zip و ecj.jar را آن‌جا باز کنید"; exit 1; }
[ -f "$KEYSTORE" ] || { echo "keystore پیدا نشد: $KEYSTORE (مثلاً: keytool -genkeypair -v -keystore $KEYSTORE -alias jahan -keyalg RSA -keysize 2048 -validity 10000)"; exit 1; }
WORK="$(mktemp -d /tmp/jc_apk_build.XXXXXX)"; trap 'rm -rf "$WORK"' EXIT
cd "$WORK"
echo "• منابع"
"$BT/aapt2" compile --dir "$ROOT/android/res" -o res.zip
"$BT/aapt2" link -o base.apk -I "$AJ" --manifest "$ROOT/android/AndroidManifest.xml" --java gen res.zip --min-sdk-version 23 --target-sdk-version 34 --version-code "$((100 + ${VER%%.*} * 10 + VMIN))"  # 4.1.0 → 141 (بیشتر از 104 نسخهٔ قبل) --version-name "$VER"
echo "• کامپایل جاوا"
# android.jar به java.lang.invoke.LambdaMetafactory ارجاع غیرمستقیم دارد؛ یک stub فقط برای زمان کامپایل ساخته می‌شود
mkdir -p stubsrc/java/lang/invoke stubcls && printf 'package java.lang.invoke;\npublic final class LambdaMetafactory { private LambdaMetafactory() { } }\n' > stubsrc/java/lang/invoke/LambdaMetafactory.java
java -jar "$ECJ" -source 1.8 -target 1.8 -nowarn -d stubcls stubsrc/java/lang/invoke/LambdaMetafactory.java
(cd stubcls && zip -q ../lambda-stub.jar java/lang/invoke/LambdaMetafactory.class)
java -jar "$ECJ" -source 1.8 -target 1.8 -nowarn -bootclasspath "$AJ:lambda-stub.jar" -cp "$AJ:gen" -d classes $(find "$ROOT/android/src" -name '*.java') 2>&1 | grep -v "^0 problems\|^$" || true
[ -d classes/ir/jahanchaharom/app ] || { echo "کامپایل شکست خورد"; exit 1; }
echo "• dex"
mkdir -p dexout && "$BT/d8" --lib "$AJ" --min-api 23 --output dexout $(find classes -name '*.class') >/dev/null
(cd dexout && zip -q -r ../base.apk classes.dex)
echo "• امضا و تراز"
"$BT/zipalign" -f 4 base.apk aligned.apk
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" --out signed.apk aligned.apk
"$BT/apksigner" verify signed.apk && echo "✓ امضا معتبر است"
mkdir -p "$(dirname "$OUT")"; cp signed.apk "$OUT"
echo "✓ $OUT ($(du -h "$OUT" | cut -f1))"
