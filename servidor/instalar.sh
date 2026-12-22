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
if [[ "$PLACE_KEY" != tp_sbx_* && "${1:-}" != "--producao" ]]; then
  echo "Esta nao e a chave de TESTE (que comeca com tp_sbx_). Parei para nao mexer na integracao atual do Next Fit."; exit 1
fi
KEY="$(openssl rand -hex 24)"
echo "1/3 Ligando os servicos do Google (pode levar 1 ou 2 minutos)..."
gcloud services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project "$PROJ" --quiet
echo "2/3 Instalando o servidor (uns 3 minutos)..."
gcloud functions deploy totalpass --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source . --entry-point totalpass \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 120s --min-instances 0 --max-instances 3 --update-env-vars "WEBHOOK_KEY=$KEY" --quiet >/dev/null
URL="https://$REG-$PROJ.cloudfunctions.net/totalpass"
echo "- resposta do servidor: $(curl -s -m 30 "$URL")"
if [[ "$PLACE_KEY" == tp_sbx_* ]]; then
  # chave de teste: o cadastro e feito a mao no portal, o login da API so aceita chave de producao
  echo "3/3 Chave de teste: falta colar o endereco no portal da TotalPass."; bash endereco.sh; exit 0
fi
echo "3/3 Cadastrando o endereco na TotalPass..."
if PARTNER_KEY="$PARTNER_KEY" PLACE_KEY="$PLACE_KEY" WEBHOOK_URL="$URL?k=$KEY" node registrar.js; then echo; echo "PRONTO! Servidor no ar e ligado na TotalPass."
else echo; echo "O servidor foi instalado, mas a TotalPass nao aceitou o cadastro. Mande estas ultimas linhas para o Claude."; fi
