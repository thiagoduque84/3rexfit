#!/usr/bin/env bash
# Liga o endereco de divulgacao da 3REX (3rexfit.web.app) e atualiza os pagamentos. Rodar no Google Cloud Shell. Pode rodar de novo.
# Os enderecos antigos continuam funcionando do mesmo jeito.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; API=https://firebasehosting.googleapis.com/v1beta1; R=""
PARA() { echo; echo "Parei aqui e nada do que ja funcionava mudou. Mande esta tela para o Claude."; echo "$R" | head -c 700; echo; exit 1; }
echo "== 3REX FIT: endereco de divulgacao =="
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
echo "1/4 Instalando no servidor (uns 3 minutos, nao feche)..."
gcloud functions deploy site --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point site \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 30s --min-instances 0 --max-instances 5 --quiet >/dev/null </dev/null || PARA
gcloud services enable firebasehosting.googleapis.com --project "$PROJ" --quiet </dev/null || PARA
TK="$(gcloud auth print-access-token </dev/null)"
H=(-sS --fail-with-body -H "Authorization: Bearer $TK" -H "x-goog-user-project: $PROJ" -H "Content-Type: application/json")
echo "2/4 Reservando o endereco..."
for _ in 1 2 3 4 5 6; do R="$(curl "${H[@]}" "$API/projects/$PROJ/sites?pageSize=50" </dev/null)" && break; sleep 10; done
jq -e . >/dev/null 2>&1 <<<"$R" || PARA
SITES="$(jq -r '.sites[]?.name | split("/") | last' <<<"$R")"
if [[ -z "$SITES" ]]; then R="$(curl "${H[@]}" -X POST -d '{}' "$API/projects/$PROJ/sites?siteId=$PROJ" </dev/null)" || PARA; fi
NOME=""
for n in 3rexfit 3rex-fit 3rextraining; do if grep -qx "$n" <<<"$SITES"; then NOME="$n"; break; fi; done
if [[ -z "$NOME" ]]; then for n in 3rexfit 3rex-fit 3rextraining; do if R="$(curl "${H[@]}" -X POST -d '{}' "$API/projects/$PROJ/sites?siteId=$n" </dev/null)"; then NOME="$n"; break; fi; done; fi
[[ -n "$NOME" ]] || PARA
echo "3/4 Colocando a pagina no ar..."
V="$(jq -n --arg r "$REG" '{config:{rewrites:([["/srv/acesso","acesso"],["/srv/avisos","avisos"],["/srv/pagamento","pagamento"],["**","site"]]|map({glob:.[0],run:{serviceId:.[1],region:$r}}))}}')"
R="$(curl "${H[@]}" -X POST -d "$V" "$API/sites/$NOME/versions" </dev/null)" || PARA
VER="$(jq -r .name <<<"$R")"
R="$(curl "${H[@]}" -X PATCH -d '{"status":"FINALIZED"}' "$API/$VER?updateMask=status" </dev/null)" || PARA
R="$(curl "${H[@]}" -X POST -d '{}' "$API/sites/$NOME/releases?versionName=$VER" </dev/null)" || PARA
URL="https://$NOME.web.app"; OK=""
for _ in 1 2 3 4 5 6 7 8; do
  R="$(curl -s -m 40 "$URL/" </dev/null | grep -o '<title>[^<]*' || true) $(curl -s -m 40 "$URL/srv/pagamento" </dev/null | head -c 200 || true)"
  if [[ "$R" == *"3REX Training Club"*'"ligado"'* ]]; then OK=1; break; fi; sleep 15
done
[[ -n "$OK" ]] || PARA
echo "4/4 Atualizando os pagamentos..."
bash "$D/servidor/pagamento.sh" || { echo "O endereco $URL ja esta no ar. So a atualizacao dos pagamentos falhou."; exit 1; }
echo; echo "PRONTO! O link da 3REX e: $URL"
