#!/usr/bin/env bash
# Liga os pagamentos online do 3REX FIT pela InfinitePay: diaria do HYROX e mensalidades. Rodar no Google Cloud Shell.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/pagamento"
echo "== 3REX FIT: pagamentos online pela InfinitePay =="
read -rp "Escreva a sua InfiniteTag, sem o cifrao, e aperte Enter: " T </dev/tty
T="$(tr -d '[:space:]$@' <<<"$T")"
[[ "$T" =~ ^[A-Za-z0-9._-]{2,60}$ ]] || { echo "Essa InfiniteTag nao parece certa. Rode de novo."; exit 1; }
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
echo "1/2 Instalando (uns 3 minutos, nao feche)..."
gcloud functions deploy pagamento --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point pagamento \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 60s --min-instances 0 --max-instances 3 --set-env-vars "INFINITE_TAG=$T" --quiet >/dev/null </dev/null
echo "2/2 Testando a criacao de um link (nao cobra nada)..."
R="$(curl -s -m 60 -X POST -H 'Content-Type: application/json' -d '{"nome":"Teste Instalacao","tel":"27999990000","ok":true}' "$URL?a=novo")" || R="sem resposta"
if [[ "$R" == *infinitepay* ]]; then echo; echo "PRONTO! Os pagamentos online estao ligados: diaria do HYROX e mensalidades."; else
  echo; echo "A InfinitePay ainda nao aceitou. Confira a InfiniteTag e se 'Habilitar checkout integrado' esta ligado no app. Mande esta tela para o Claude:"; echo "$R"
  gcloud logging read "resource.labels.service_name=\"pagamento\" AND textPayload:\"pagamento erro\"" --project "$PROJ" --limit 3 --freshness 10m --format='value(textPayload)' </dev/null 2>/dev/null | cut -c1-300 || true; exit 1; fi
