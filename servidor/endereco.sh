#!/usr/bin/env bash
# Mostra o endereco do servidor para colar no portal da TotalPass (Validacao e testes). Nao altera nada.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1
K="$(gcloud functions describe totalpass --gen2 --project "$PROJ" --region "$REG" --format='value(serviceConfig.environmentVariables.WEBHOOK_KEY)' </dev/null)" || K=""
[[ -n "$K" ]] || { echo "Nao achei o servidor instalado. Mande esta tela para o Claude."; exit 1; }
echo; echo "Copie a linha inteira abaixo e cole em Webhook de check-ins ou de booking:"; echo
echo "https://$REG-$PROJ.cloudfunctions.net/totalpass?k=$K"; echo
echo "Esse endereco e secreto: nao mande foto dele para ninguem."
