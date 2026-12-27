#!/usr/bin/env bash
# Instala o servidor de integracoes do 3REX FIT. Rodar no Google Cloud Shell.
set -euo pipefail
cd "$(dirname "$0")"
PROJ=rex-fit-10f0d; REG=southamerica-east1
echo "== 3REX FIT: servidor da TotalPass =="
read -rsp "Cole a Partner_api_key e aperte Enter (nao aparece na tela): " PARTNER_KEY; echo
read -rsp "Cole a Place_api_key e aperte Enter (nao aparece na tela): " PLACE_KEY; echo
PARTNER_KEY="$(tr -d '[:space:]' <<<"$PARTNER_KEY")"; PLACE_KEY="$(tr -d '[:space:]' <<<"$PLACE_KEY")"
[[ -n "$PARTNER_KEY" && -n "$PLACE_KEY" ]] || { echo "Faltou uma das chaves."; exit 1; }
if [[ "$PLACE_KEY" != tp_sbx_* ]]; then
  echo "Esta nao e a chave de TESTE (que comeca com tp_sbx_). Nada foi alterado. Para os check-ins de verdade, use o producao.sh."; exit 1
fi
KEY="$(openssl rand -hex 24)"
echo "1/3 Ligando os servicos do Google (pode levar 1 ou 2 minutos)..."
gcloud services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project "$PROJ" --quiet
echo "2/3 Instalando o servidor (uns 3 minutos)..."
gcloud functions deploy totalpass --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source . --entry-point totalpass \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 120s --min-instances 0 --max-instances 6 --update-env-vars "WEBHOOK_KEY=$KEY" --quiet >/dev/null
URL="https://$REG-$PROJ.cloudfunctions.net/totalpass"
echo "- resposta do servidor: $(curl -s -m 30 "$URL")"
# o cadastro de teste e feito a mao no portal
echo "3/3 Falta colar o endereco no portal da TotalPass."; bash endereco.sh
