#!/usr/bin/env bash
# Liga a conferencia do primeiro acesso do aluno no servidor. Rodar no Google Cloud Shell. Pode rodar de novo.
# Ordem: servidor, depois quem ja usa o app, e so no fim as permissoes. Se algo falhar antes, o app continua como estava.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/acesso"
PARA() { echo; echo "Parei aqui e o app continua como estava. Mande esta tela para o Claude."; exit 1; }
echo "== 3REX FIT: conferencia do primeiro acesso =="
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
echo "1/3 Instalando no servidor (uns 3 minutos, nao feche)..."
gcloud functions deploy acesso --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point acesso \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 60s --min-instances 0 --max-instances 3 --quiet >/dev/null </dev/null || PARA
VIVO() { [[ "$(curl -s -m 40 "$URL" </dev/null)" == '{"ok":true}' ]]; }
if ! VIVO; then
  echo "- dando ao servidor a permissao de cuidar dos logins..."
  SA="$(gcloud functions describe acesso --gen2 --project "$PROJ" --region "$REG" --format='value(serviceConfig.serviceAccountEmail)' </dev/null)" || PARA
  gcloud projects add-iam-policy-binding "$PROJ" --member "serviceAccount:$SA" --role roles/firebaseauth.admin --condition=None --quiet >/dev/null </dev/null || PARA
  for _ in 1 2 3 4 5 6 7 8; do sleep 15; VIVO && break; done
  VIVO || PARA
fi
echo "2/3 Liberando quem ja usa o app..."
CHAVE="$(grep -o 'apiKey:"[^"]*"' "$D/aluno/index.html" | head -1 | cut -d'"' -f2)" || PARA
TOKEN="$(gcloud auth print-access-token </dev/null)" API_KEY="$CHAVE" node "$D/servidor/acesso-migrar.js" </dev/null || PARA
echo "3/3 Atualizando as permissoes..."
ACESSO_OK=1 bash "$D/servidor/regras.sh" </dev/null
