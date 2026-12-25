#!/usr/bin/env bash
# Liga os avisos no celular do aluno. Rodar no Google Cloud Shell. Pode rodar de novo: as chaves guardadas continuam as mesmas.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/avisos"
PARA() { echo; echo "Parei aqui e o app continua como estava. Mande esta tela para o Claude."; exit 1; }
echo "== 3REX FIT: avisos no celular do aluno =="
TK="$(gcloud auth print-access-token </dev/null)" || PARA
A="$(curl -sS --fail-with-body -H "Authorization: Bearer $TK" -H "x-goog-user-project: $PROJ" "https://firestore.googleapis.com/v1/projects/$PROJ/databases/(default)/documents/acessos?pageSize=1" </dev/null)" || { echo "$A" | head -c 400; PARA; }
[[ "$A" == *'"documents"'* ]] || { echo "Falta um passo antes: rode primeiro o acesso.sh (primeiro acesso do aluno) e depois este de novo. Nada foi alterado."; exit 1; }
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
V() { gcloud functions describe avisos --gen2 --project "$PROJ" --region "$REG" --format="value(serviceConfig.environmentVariables.$1)" </dev/null; }
PUB=""; PRI=""; CH=""
TEM="$(gcloud functions list --project "$PROJ" --regions "$REG" --format='value(name)' </dev/null)" || PARA
if grep -qE '(^|/)avisos$' <<<"$TEM"; then PUB="$(V AVISOS_PUBLICA)" || PARA; PRI="$(V AVISOS_PRIVADA)" || PARA; CH="$(V AVISOS_CHAVE)" || PARA; fi
if [[ -z "$PUB" || -z "$PRI" || -z "$CH" ]]; then
  read -r PUB PRI CH < <(node -e 'const c=require("crypto"),j=c.generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey.export({format:"jwk"}),b=s=>Buffer.from(s,"base64url");console.log(Buffer.concat([Buffer.from([4]),b(j.x),b(j.y)]).toString("base64url"),j.d,c.randomBytes(24).toString("hex"))') || PARA
fi
echo "1/3 Instalando no servidor (uns 3 minutos, nao feche)..."
gcloud services enable cloudscheduler.googleapis.com --project "$PROJ" --quiet </dev/null || PARA
gcloud functions deploy avisos --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point avisos \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 120s --min-instances 0 --max-instances 3 \
  --set-env-vars "AVISOS_PUBLICA=$PUB,AVISOS_PRIVADA=$PRI,AVISOS_CHAVE=$CH" --quiet >/dev/null </dev/null || PARA
echo "2/3 Preparando o aviso de treino pronto..."
for C in liberaEm libEm; do
  gcloud firestore indexes fields update "$C" --collection-group=treinos --project "$PROJ" --async --quiet \
    --index=order=ascending --index=order=descending --index=array-config=contains --index=query-scope=collection-group,order=ascending >/dev/null </dev/null || echo "- o aviso de treino pronto fica para depois (os outros funcionam). Mande esta tela para o Claude."
done
echo "3/3 Programando a conferencia a cada 5 minutos..."
R="$(curl -s -m 100 -X POST -H "x-chave: $CH" -H 'Content-Type: application/json' -d '{}' "$URL?a=rodar" </dev/null)" || R="sem resposta"
[[ "$R" == *'"ok":true'* ]] || { echo "${R:0:400}"; PARA; }
A=create; H=--headers
if gcloud scheduler jobs describe avisos-aluno --project "$PROJ" --location "$REG" >/dev/null 2>&1 </dev/null; then A=update; H=--update-headers; fi
gcloud scheduler jobs $A http avisos-aluno --project "$PROJ" --location "$REG" --schedule '*/5 * * * *' --time-zone America/Sao_Paulo \
  --uri "$URL?a=rodar" --http-method POST "$H" "x-chave=$CH,Content-Type=application/json" --message-body '{}' --attempt-deadline 120s --quiet >/dev/null </dev/null || PARA
echo; echo "PRONTO! Agora abra o app do aluno no celular e toque em Ligar avisos."
