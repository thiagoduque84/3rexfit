#!/usr/bin/env bash
# Monta o aplicativo do widget do 3REX FIT (3rex-fit-widget.apk). Nenhuma senha entra aqui: o login e feito no celular.
# Uso: DUDA_SENHA=... android-widget/montar.sh <pasta de trabalho> <arquivo da assinatura .jks>    (a mesma assinatura do aplicativo da Duda, guardada fora do repositorio)
# A cada versao entregue, aumente VERSAO. Com outra assinatura, o Android nao aceita atualizar por cima.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; W="$(mkdir -p "$1" && cd "$1" && pwd)"; JKS="$(realpath "$2")"; export DUDA_SENHA
VERSAO=1; API=35; BT=35.0.0; export ANDROID_HOME="$W/sdk"; F="$ANDROID_HOME/build-tools/$BT"; J="$ANDROID_HOME/platforms/android-$API/android.jar"
if [ ! -f "$J" ] || [ ! -x "$F/d8" ]; then
  curl -fsSL https://dl.google.com/android/repository/commandlinetools-linux-9862592_latest.zip -o "$W/ferr.zip"; rm -rf "$W/ferr"; unzip -q "$W/ferr.zip" -d "$W/ferr"
  (yes || true) | "$W/ferr/cmdline-tools/bin/sdkmanager" --sdk_root="$ANDROID_HOME" "platforms;android-$API" "build-tools;$BT" >/dev/null
fi
B="$W/obra"; rm -rf "$B"; mkdir -p "$B/classes" "$B/dex"
"$F/aapt2" compile --dir "$AQUI/res" -o "$B/res.zip"
"$F/aapt2" link -o "$B/base.apk" -I "$J" --manifest "$AQUI/AndroidManifest.xml" --min-sdk-version 31 --target-sdk-version 35 --version-code $VERSAO --version-name $VERSAO --java "$B/gen" "$B/res.zip"
javac -encoding UTF-8 -nowarn -source 11 -target 11 -classpath "$J" -d "$B/classes" "$AQUI"/java/br/com/trexfit/sistema/*.java "$B"/gen/br/com/trexfit/sistema/R.java 2> >(grep -v 'warning\|Picked up' >&2)
"$F/d8" --release --min-api 31 --lib "$J" --output "$B/dex" $(find "$B/classes" -name '*.class')
(cd "$B/dex" && zip -q ../base.apk classes.dex)
"$F/zipalign" -f 4 "$B/base.apk" "$B/alinhado.apk"
"$F/apksigner" sign --ks "$JKS" --ks-pass env:DUDA_SENHA --out "$W/3rex-fit-widget.apk" "$B/alinhado.apk"
"$F/apksigner" verify "$W/3rex-fit-widget.apk"; ls -la "$W/3rex-fit-widget.apk"
