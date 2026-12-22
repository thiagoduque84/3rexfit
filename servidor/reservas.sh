#!/usr/bin/env bash
# Liga as reservas da TotalPass (Booking) no servidor do 3REX FIT. Rodar no Google Cloud Shell.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/totalpass"
echo "== 3REX FIT: reservas da TotalPass =="
K="$(gcloud functions describe totalpass --gen2 --project "$PROJ" --region "$REG" --format='value(serviceConfig.environmentVariables.WEBHOOK_KEY)' </dev/null)" || K=""
[[ -n "$K" ]] || { echo "Nao achei o servidor instalado. Mande esta tela para o Claude."; exit 1; }
V() { gcloud functions describe totalpass --gen2 --project "$PROJ" --region "$REG" --format="value(serviceConfig.environmentVariables.$1)" </dev/null 2>/dev/null || true; }
P=""; U=""; if [[ "${1:-}" != "--trocar" && "${1:-}" != "--producao" ]]; then P="$(V TP_PARCEIRO)"; U="$(V TP_UNIDADE)"; fi
if [[ -n "$P" && -n "$U" ]]; then echo "Usando as chaves de teste que ja estao guardadas no servidor."; else
read -rsp "Cole a Partner_api_key de TESTE e aperte Enter (nao aparece na tela): " P </dev/tty; echo
read -rsp "Cole a Place_api_key de TESTE e aperte Enter (nao aparece na tela): " U </dev/tty; echo
fi
P="$(tr -d '[:space:]' <<<"$P")"; U="$(tr -d '[:space:]' <<<"$U")"
[[ -n "$P" && -n "$U" ]] || { echo "Faltou uma das chaves. Rode de novo."; exit 1; }
if [[ "$U" != tp_sbx_* && "${1:-}" != "--producao" ]]; then
  echo "Esta nao e a chave de TESTE (que comeca com tp_sbx_). Parei para nao mexer na integracao atual do Next Fit."; exit 1
fi
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
echo "1/3 Atualizando o servidor (uns 3 minutos, nao feche)..."
gcloud services enable cloudscheduler.googleapis.com --project "$PROJ" --quiet </dev/null
gcloud functions deploy totalpass --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point totalpass \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 120s --min-instances 0 --max-instances 6 \
  --update-env-vars "^@@^TP_PARCEIRO=$P@@TP_UNIDADE=$U" --quiet >/dev/null </dev/null
echo "2/3 Ligando na TotalPass e enviando as aulas (ate 2 minutos)..."
R="$(curl -s -m 150 -X POST -H "x-chave: $K" -H 'Content-Type: application/json' -d '{}' "$URL?a=ligar")" || R="sem resposta"
echo; echo "RESULTADO (mande para o Claude, nao tem senha aqui):"; echo "${R:-sem resposta}"; echo
if [[ "$R" != *'"ok":true'* ]]; then echo "Ainda nao ligou. Mande a linha acima para o Claude."; exit 1; fi
echo "3/3 Programando a atualizacao a cada 5 minutos..."
A=create; H=--headers
if gcloud scheduler jobs describe totalpass-reservas --project "$PROJ" --location "$REG" >/dev/null 2>&1 </dev/null; then A=update; H=--update-headers; fi
gcloud scheduler jobs $A http totalpass-reservas --project "$PROJ" --location "$REG" --schedule '*/5 * * * *' --time-zone America/Sao_Paulo \
  --uri "$URL?a=sync" --http-method POST "$H" "x-chave=$K,Content-Type=application/json" --message-body '{}' --attempt-deadline 120s --quiet >/dev/null </dev/null
echo; echo "PRONTO! Agora faca uma reserva de teste no portal de desenvolvedores da TotalPass."
