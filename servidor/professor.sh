#!/usr/bin/env bash
# Liga o app dos professores de Pilates (/pilates/) e atualiza os pagamentos (horario fixo do Pilates no app do aluno). Rodar no Google Cloud Shell. Pode rodar de novo.
# Para atualizar so o servidor dos professores: bash professor.sh so
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/professor"
PARA() { echo; echo "Parei aqui e nada do que ja funcionava mudou. Mande esta tela para o Claude."; exit 1; }
echo "== 3REX FIT: app dos professores de Pilates =="
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
INSTALA() { gcloud functions deploy "$1" --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point "$1" \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout "$2" --min-instances 0 --max-instances "$3" --quiet >/dev/null </dev/null; }
echo "1/3 Instalando o servidor dos professores (uns 3 minutos, nao feche)..."
INSTALA professor 60s 3 || PARA
SA="$(gcloud functions describe professor --gen2 --project "$PROJ" --region "$REG" --format='value(serviceConfig.serviceAccountEmail)' </dev/null)" || PARA
gcloud projects add-iam-policy-binding "$PROJ" --member "serviceAccount:$SA" --role roles/firebaseauth.admin --condition=None --quiet >/dev/null </dev/null || PARA
OK=""; for _ in 1 2 3 4 5 6; do [[ "$(curl -s -m 40 "$URL" </dev/null)" == '{"ok":true}' ]] && { OK=1; break; }; sleep 10; done
[[ -n "$OK" ]] || PARA
[[ "${1:-}" == so ]] && { echo; echo "PRONTO! O app dos professores esta atualizado: https://3rexfit.web.app/pilates/"; exit 0; }
echo "2/3 Ligando o endereco 3rexfit.web.app/pilates (mais uns 3 minutos)..."
INSTALA site 30s 5 || PARA
echo "3/3 Atualizando os pagamentos..."
bash "$D/servidor/pagamento.sh" || { echo "O app dos professores ja esta ligado. So a atualizacao dos pagamentos falhou. Mande esta tela para o Claude."; exit 1; }
echo; echo "PRONTO! O app dos professores esta em: https://3rexfit.web.app/pilates/"
