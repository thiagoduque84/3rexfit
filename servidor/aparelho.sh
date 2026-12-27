#!/usr/bin/env bash
# Gera o arquivo de chaves para o teste da Duda num celular ou aparelho Android. Rodar no Google Cloud Shell, aberto no proprio aparelho.
# O aparelho tem um acesso so dele: o computador que ja atende continua funcionando, e da para cortar o aparelho sem mexer no resto. Pode rodar de novo: o arquivo anterior do aparelho deixa de valer.
set -euo pipefail
PROJ=rex-fit-10f0d; SA="atendimento-android@$PROJ.iam.gserviceaccount.com"
G() { gcloud "$@" --project "$PROJ" --quiet </dev/null; }
PARA() { echo; echo "Parei aqui. O sistema da academia e a Duda do notebook nao mudaram. Mande esta tela para o Claude."; exit 1; }
if [[ "${1:-}" == cortar ]]; then
  G iam service-accounts delete "$SA" >/dev/null || PARA; echo "PRONTO! O aparelho nao entra mais no sistema."; exit 0
fi
# valer: depois do teste, deixa o aparelho gravar (reservas, matriculas, conversas) e conta a ele qual e a conta da InfinitePay. As chaves continuam as mesmas.
if [[ "${1:-}" == valer ]]; then
  echo "== 3REX FIT: liberar a Duda do celular para atender de verdade =="
  G iam service-accounts describe "$SA" >/dev/null 2>&1 || { echo "O celular ainda nao tem acesso. Rode primeiro o comando do teste."; exit 1; }
  G projects add-iam-policy-binding "$PROJ" --member "serviceAccount:$SA" --role roles/datastore.user --condition=None >/dev/null || PARA
  TAG="$(G functions describe pagamento --gen2 --region southamerica-east1 --format='value(serviceConfig.environmentVariables.INFINITE_TAG)' 2>/dev/null)" || TAG=""
  if [[ "$TAG" =~ ^[A-Za-z0-9._-]{2,60}$ ]]; then
    C="$(curl -s -m 30 -o /dev/null -w '%{http_code}' -X PATCH -H @- -H 'Content-Type: application/json' -d "{\"fields\":{\"tag\":{\"stringValue\":\"$TAG\"}}}" "https://firestore.googleapis.com/v1/projects/$PROJ/databases/(default)/documents/atendimento/aparelho" <<<"Authorization: Bearer $(gcloud auth print-access-token)")" || C=0
    [[ "$C" == 200 ]] || PARA
  else echo "- o pagamento online nao esta ligado: a Duda vai passar as matriculas para a equipe."; fi
  echo "PRONTO! Espere uns 2 minutos e toque em Comecar a atender no aplicativo."; exit 0
fi
echo "== 3REX FIT: chaves da Duda para o celular =="
read -rsp "Cole a chave do Gemini (nao aparece na tela) e aperte Enter: " K </dev/tty; echo; K="$(tr -d '[:space:]' <<<"$K")"
if [[ "$K" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]]; then NK=ANTHROPIC_API_KEY
elif [[ "$K" =~ ^[A-Za-z0-9._-]{30,}$ ]]; then NK=GEMINI_API_KEY
  C="$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H @- https://generativelanguage.googleapis.com/v1beta/models <<<"x-goog-api-key: $K")" || C=0
  [[ "$C" == 200 ]] || { echo "O Google nao aceitou essa chave (codigo $C). Confira e rode de novo."; exit 1; }
else echo "Essa chave nao parece certa. Rode de novo."; exit 1; fi
echo "1/2 Criando o acesso do aparelho ao sistema..."
G services enable iam.googleapis.com >/dev/null || PARA
G iam service-accounts describe "$SA" >/dev/null 2>&1 || { G iam service-accounts create atendimento-android --display-name "Atendimento WhatsApp no Android" >/dev/null || PARA; sleep 10; }
# So leitura: neste teste o aparelho nao grava nada no sistema.
G projects add-iam-policy-binding "$PROJ" --member "serviceAccount:$SA" --role roles/datastore.viewer --condition=None >/dev/null || PARA
D="$(mktemp -d)"; trap 'rm -rf "$D"' EXIT; umask 077
VELHAS="$(G iam service-accounts keys list --iam-account "$SA" --managed-by user --format='value(name.basename())')" || PARA
G iam service-accounts keys create "$D/conta.json" --iam-account "$SA" >/dev/null 2>&1 || PARA
echo "2/2 Montando o arquivo..."
A="$HOME/chaves-duda.txt"; rm -f "$A"
NK="$NK" K="$K" node -e 'const e=process.env;console.log(Buffer.from(JSON.stringify({env:[e.NK+"="+e.K],conta:require("fs").readFileSync(process.argv[1],"utf8")})).toString("base64"))' "$D/conta.json" >"$A" || PARA
cloudshell download "$A" || { echo "Nao consegui baixar sozinho."; PARA; }
for V in $VELHAS; do G iam service-accounts keys delete "$V" --iam-account "$SA" >/dev/null 2>&1 || true; done
echo; echo "PRONTO! Aceite o download do chaves-duda.txt. Depois abra o aplicativo Duda 3REX e toque no botao 1."
echo "O arquivo leva as chaves da academia: nao mande para ninguem."
read -rp "Depois que o arquivo baixar, aperte Enter para apagar a copia daqui: " _ </dev/tty; rm -f "$A"
