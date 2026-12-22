#!/usr/bin/env bash
# Atualiza o servidor da TotalPass sem trocar o endereco e mostra o resultado do teste do portal.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1
K="$(gcloud functions describe totalpass --gen2 --project "$PROJ" --region "$REG" --format='value(serviceConfig.environmentVariables.WEBHOOK_KEY)' </dev/null)" || K=""
[[ -n "$K" ]] || { echo "Nao achei o servidor instalado. Mande esta tela para o Claude."; exit 1; }
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
echo "1/2 Atualizando o servidor (uns 3 minutos, nao feche)..."
gcloud functions deploy totalpass --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point totalpass \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 120s --min-instances 0 --max-instances 6 --update-env-vars "WEBHOOK_KEY=$K" --quiet >/dev/null </dev/null
echo "Ultimos registros antes da atualizacao:"; REG_() { gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"totalpass\" AND textPayload:\"totalpass\" AND NOT textPayload:\"sincronizado\" AND NOT textPayload:\"ocupado\" AND timestamp>=\"$1\"" --project "$PROJ" --limit "$2" --format='value(textPayload)' </dev/null 2>/dev/null | grep . | tac | cut -c1-600 || true; }
REG_ "$(date -u -d '2 hours ago' +%Y-%m-%dT%H:%M:%SZ)" 12
T="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo; echo "2/2 AGORA clique em Testar agora no portal da TotalPass. Estou esperando (ate 10 minutos)..."
for _ in $(seq 60); do
  L="$(gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"totalpass\" AND (textPayload:\"totalpass:\" OR textPayload:\"totalpass reserva:\") AND timestamp>=\"$T\"" --project "$PROJ" --limit 5 --format='value(textPayload)' </dev/null 2>/dev/null)" || L=""
  if [[ -n "$L" ]]; then echo; echo "RESULTADO (mande para o Claude, nao tem senha aqui):"; sleep 12; REG_ "$T" 15; exit 0; fi
  sleep 10
done
echo "Nenhum aviso chegou. Mande esta tela para o Claude."
