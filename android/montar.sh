#!/usr/bin/env bash
# Monta o aplicativo da Duda para celular ou tablet Android (duda-3rex.apk). Nenhuma chave entra aqui: elas chegam depois, pelo arquivo gerado no Google.
# Uso: android/montar.sh <pasta de trabalho> <arquivo da assinatura .jks> [aparelhos]    (aarch64: celulares de hoje; arm: tablets antigos; x86_64: simulador; senha da assinatura em DUDA_SENHA)
# A assinatura fica fora do repositorio. Com outra assinatura, o Android nao aceita atualizar por cima.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; W="$(mkdir -p "$1" && cd "$1" && pwd)"; JKS="$(realpath "$2")"; ABIS="${3:-aarch64}"; export DUDA_SENHA
VERSAO=5; SHERPA=2.0.4; SOMAVOZ=f173fd0253aba5a2258816a72dc2789e34f9a7ac27d29994e347adb9bdfe7305; NDK=27.3.13750724; BAILEYS=7.3.0; API=35; BT=35.0.0; T=https://packages.termux.dev/apt/termux-main
export ANDROID_HOME="$W/sdk"; F="$ANDROID_HOME/build-tools/$BT"; J="$ANDROID_HOME/platforms/android-$API/android.jar"
if [ ! -f "$J" ] || [ ! -x "$F/d8" ] || [ ! -d "$ANDROID_HOME/ndk/$NDK" ]; then
  curl -fsSL https://dl.google.com/android/repository/commandlinetools-linux-9862592_latest.zip -o "$W/ferr.zip"; rm -rf "$W/ferr"; unzip -q "$W/ferr.zip" -d "$W/ferr"
  (yes || true) | "$W/ferr/cmdline-tools/bin/sdkmanager" --sdk_root="$ANDROID_HOME" "platforms;android-$API" "build-tools;$BT" "ndk;$NDK" >/dev/null
fi
# Programa base (Node) feito para Android pelo projeto Termux, com as bibliotecas que ele pede. Cada arquivo e conferido pelo codigo da lista.
rm -rf "$W/apk"; mkdir -p "$W/apk/lib" "$W/apk/assets" "$W/deb"
for a in $ABIS; do
  case $a in aarch64) abi=arm64-v8a;; arm) abi=armeabi-v7a;; x86_64) abi=x86_64;; *) exit 1;; esac
  curl -fsSL "$T/dists/stable/main/binary-$a/Packages" -o "$W/lista-$a"; r="$W/raiz-$a"; rm -rf "$r"; mkdir -p "$r" "$W/apk/lib/$abi"
  for p in nodejs-lts libc++ openssl c-ares libicu libsqlite zlib; do
    read -r arq soma < <(awk -v p="$p" '/^Package: /{o=($2==p)} o&&/^Filename: /{f=$2} o&&/^SHA256: /{print f,$2; exit}' "$W/lista-$a"); d="$W/deb/$(basename "$arq")"
    [ -f "$d" ] || curl -fsSL "$T/$arq" -o "$d"; echo "$soma  $d" | sha256sum -c --quiet; dpkg-deb -x "$d" "$r"
  done
  # Voz para texto: a biblioteca pronta do sherpa-onnx e o programa escuta.c, que usa ela
  mkdir -p "$W/voz"; [ -f "$W/voz/a.tbz" ] || curl -fsSL "https://github.com/k2-fsa/sherpa-onnx/releases/download/v$SHERPA/sherpa-onnx-v$SHERPA-android.tar.bz2" -o "$W/voz/a.tbz"
  [ -f "$W/voz/c-api.h" ] || curl -fsSL "https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/v$SHERPA/sherpa-onnx/c-api/c-api.h" -o "$W/voz/c-api.h"
  (cd "$W/voz" && echo "$SOMAVOZ  a.tbz" | sha256sum -c --quiet && tar xjf a.tbz "./jniLibs/$abi"); cp "$W/voz/jniLibs/$abi"/{libonnxruntime,libsherpa-onnx-c-api}.so "$W/apk/lib/$abi/"
  case $a in arm) alvo=armv7a-linux-androideabi26;; *) alvo=$a-linux-android26;; esac
  "$ANDROID_HOME/ndk/$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/$alvo-clang" -O2 -Wall -I"$W/voz" "$AQUI/escuta.c" -o "$W/apk/lib/$abi/libduda_escuta.so" -L"$W/apk/lib/$abi" -lsherpa-onnx-c-api -Wl,-z,max-page-size=16384
  python3 -I "$AQUI/bibliotecas.py" "$r/data/data/com.termux/files/usr" "$W/apk/lib/$abi"
done
# Programa da Duda, o mesmo do computador, sem a parte de audio.
P="$W/programa"; rm -rf "$P"; mkdir "$P"; cp "$AQUI"/../servidor/*.js "$AQUI/../servidor/package.json" "$P"; rm "$P"/*.test.js
(cd "$P" && npm install --omit=dev --ignore-scripts --no-save --no-package-lock --no-audit --no-fund --loglevel=error "@whiskeysockets/baileys@$BAILEYS"
 find node_modules -type f \( -name '*.d.ts' -o -name '*.d.cts' -o -name '*.d.mts' -o -name '*.map' -o -name '*.md' \) -delete; find node_modules -type l -delete; find . -type d -empty -delete
 zip -qr "$W/apk/assets/duda.zip" .)
# Aplicativo
B="$W/obra"; rm -rf "$B"; mkdir -p "$B/classes" "$B/dex"
"$F/aapt2" compile --dir "$AQUI/res" -o "$B/res.zip"
"$F/aapt2" link -o "$B/base.apk" -I "$J" --manifest "$AQUI/AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 34 --version-code $VERSAO --version-name $VERSAO --java "$B/gen" "$B/res.zip"
javac -nowarn -source 11 -target 11 -classpath "$J" -d "$B/classes" "$AQUI"/java/br/com/trexfit/duda/*.java "$B"/gen/br/com/trexfit/duda/R.java 2> >(grep -v 'warning\|Picked up' >&2)
"$F/d8" --release --min-api 26 --lib "$J" --output "$B/dex" $(find "$B/classes" -name '*.class')
(cd "$B/dex" && zip -q ../base.apk classes.dex); (cd "$W/apk" && zip -qr "$B/base.apk" lib assets)
"$F/zipalign" -f 4 "$B/base.apk" "$B/alinhado.apk"
"$F/apksigner" sign --ks "$JKS" --ks-pass env:DUDA_SENHA --out "$W/duda-3rex.apk" "$B/alinhado.apk"
"$F/apksigner" verify "$W/duda-3rex.apk"; ls -la "$W/duda-3rex.apk"
