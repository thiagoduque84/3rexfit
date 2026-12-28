#!/usr/bin/env bash
# Liga o Wellhub no 3REX FIT: check-ins e, se quiser, as reservas de Cross e HYROX. Rodar no Google Cloud Shell. Pode rodar de novo.
#   bash wellhub.sh teste     usa as chaves de TESTE do Wellhub
#   bash wellhub.sh ligar     usa as chaves de verdade
#   bash wellhub.sh desligar  esconde as aulas do app do Wellhub; os check-ins continuam
# So muda alguma coisa depois de mostrar como esta hoje e receber um SIM. As chaves nao aparecem na tela.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/wellhub"; MODO="${1:-}"
echo "== 3REX FIT: Wellhub =="
case "$MODO" in teste) T=1 ;; ligar) T=0 ;; desligar) T="" ;; *) echo "Escreva no fim: teste, ligar ou desligar. Nada foi alterado."; exit 1 ;; esac
V() { gcloud functions describe wellhub --gen2 --project "$PROJ" --region "$REG" --format="value(serviceConfig.environmentVariables.$1)" </dev/null 2>/dev/null || true; }
JOB=(wellhub-conferencia --project "$PROJ" --location "$REG")
CHAMA() { curl -s -m 150 -X POST -H "x-chave: $K" -H 'Content-Type: application/json' -d '{}' "$URL?a=$1" || true; }
PEDE() { local x; read -rsp "$1 e aperte Enter (nao aparece na tela): " x </dev/tty; echo >/dev/tty; tr -d '[:space:]' <<<"$x"; }
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
INSTALA() { gcloud functions deploy wellhub --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point wellhub \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 120s --min-instances 0 --max-instances 6 --update-env-vars "$1" --quiet >/dev/null </dev/null; }
K="$(V WH_CHAVE)"; ANTES="$(V WH_TESTE)"
if [[ "$MODO" == desligar ]]; then
  [[ -n "$K" ]] || { echo "O Wellhub nao esta instalado. Nada foi alterado."; exit 1; }
  read -rp "Digite SIM para esconder as aulas do app do Wellhub: " S </dev/tty; [[ "${S^^}" == SIM ]] || { echo "Nada foi alterado."; exit 0; }
  echo "Atualizando (uns 3 minutos, nao feche)..."; INSTALA "WH_AULAS=0"; R="$(CHAMA desligar)"; echo "RESULTADO: ${R:-sem resposta}"
  [[ "$R" == *'"ok":true'* ]] && echo "PRONTO: as aulas sairam do app do Wellhub. Os check-ins continuam." || { echo "Mande esta tela para o Claude."; exit 1; }
  exit 0
fi
TK=""; G=""; SG=""; SU=""
if [[ "$ANTES" == "$T" ]]; then TK="$(V WH_TOKEN)"; G="$(V WH_UNIDADE)"; SG="$(V WH_SEGREDO)"; SU="$(V WH_SETUP)"; fi
if [[ -n "$TK" && -n "$G" && -n "$SG" ]]; then echo "Usando as chaves que ja estao guardadas no servidor."; else
  TK="$(PEDE "Cole a chave (API Key ou Auth Token) que o Wellhub mandou")"
  read -rp "Escreva o numero da unidade no Wellhub (Gym ID) e aperte Enter: " G </dev/tty; G="$(tr -d '[:space:]' <<<"$G")"
  SG="$(PEDE "Se o Wellhub mandou um segredo dos avisos (webhook secret), cole. Se nao mandou, deixe vazio")"; [[ -n "$SG" ]] || SG="$(openssl rand -hex 32)"
  if [[ $T == 1 ]]; then read -rp "Se o Wellhub mandou um endereco de teste da Integration Setup API, cole. Se nao, so Enter: " SU </dev/tty; SU="$(tr -d '[:space:]' <<<"$SU")"; fi
fi
[[ -n "$TK" && "$G" =~ ^[0-9]+$ ]] || { echo "Faltou a chave, ou o numero da unidade nao parece certo. Nada foi alterado."; exit 1; }
[[ ${#SG} -le 100 && "$TK$SG$SU" != *@@* ]] || { echo "Uma das chaves tem um formato que eu nao esperava. Nada foi alterado. Avise o Claude, sem mandar a chave."; exit 1; }
[[ -z "$SU" || "$SU" =~ ^https://[a-z0-9.-]+\.(gympass|wellhub)\.com$ ]] || { echo "Esse endereco nao parece ser do Wellhub. Nada foi alterado."; exit 1; }
[[ -n "$K" ]] || K="$(openssl rand -hex 24)"
echo; echo "Como esta hoje no Wellhub:"
C=0; VE="$(WH_TOKEN="$TK" WH_UNIDADE="$G" WH_TESTE="$T" WH_SETUP="$SU" WH_URL="$URL" node "$D/servidor/wellhub.js" </dev/null)" || C=$?
[[ $C == 0 ]] || { echo "O Wellhub nao aceitou a chave ou a unidade. Nada foi alterado. Mande esta tela para o Claude:"; echo "$VE"; exit 1; }
jq -r '"Produtos: " + ([.produtos[] | "\(.id) = \(.nome)" + (if .online then " (online)" else "" end)] | join("; ")), "Turmas publicadas por outro sistema: \(.turmasDeOutroSistema)", "Avisos: " + (if (.avisos|type) == "array" then (if (.avisos|length) == 0 then "nenhum" else ([.avisos[] | "\(.tipo) vai para \(.para)"] | join("; ")) end) else .avisos end)' <<<"$VE"
OUTRAS="$(jq -r .turmasDeOutroSistema <<<"$VE")"; echo
[[ $T == 1 ]] || echo "Se continuar, os check-ins do Wellhub passam a ser validados SO pelo 3REX FIT."
read -rp "Digite SIM para continuar, ou so Enter para sair sem mudar nada: " S </dev/tty; [[ "${S^^}" == SIM ]] || { echo "Nada foi alterado."; exit 0; }
A=0; P=0
if [[ "$OUTRAS" == 0 ]]; then
  read -rp "Digite SIM para ligar tambem as reservas de Cross e HYROX, ou so Enter para ficar so com os check-ins: " S </dev/tty
  if [[ "${S^^}" == SIM ]]; then
    A=1; IDS="$(jq -r '.produtos[] | select(.online|not) | .id' <<<"$VE")"
    if [[ "$(grep -c . <<<"$IDS")" == 1 ]]; then P="$IDS"; else read -rp "Escreva o numero do produto das aulas (veja a lista acima): " P </dev/tty; fi
    P="$(tr -d '[:space:]' <<<"$P")"; grep -qx -- "$P" <<<"$IDS" || { echo "Esse produto nao esta na lista. Nada foi alterado."; exit 1; }
  fi
else echo "RESERVAS: nao vou ligar agora, porque outro sistema publica aulas la, ou nao consegui conferir. Sigo so com os check-ins."; fi
echo "1/3 Instalando (uns 3 minutos, nao feche)..."
gcloud services enable cloudscheduler.googleapis.com --project "$PROJ" --quiet </dev/null
INSTALA "^@@^WH_TOKEN=$TK@@WH_UNIDADE=$G@@WH_SEGREDO=$SG@@WH_SETUP=$SU@@WH_CHAVE=$K@@WH_TESTE=$T@@WH_AULAS=$A@@WH_PRODUTO=$P"
[[ "$(curl -s -m 60 "$URL")" == *'no ar'* ]] || { echo "O servidor nao respondeu como devia. No Wellhub nada mudou. Mande esta tela para o Claude."; exit 1; }
echo "2/3 Ligando no Wellhub (ate 2 minutos)..."
R="$(CHAMA ligar)"; echo "RESULTADO (nao tem senha aqui): ${R:-sem resposta}"
[[ "$R" == *'"avisos":'* ]] || { echo "Nao ligou. Mande esta tela para o Claude."; exit 1; }
echo "3/3 Programando a conferencia a cada 5 minutos..."
J=create; H=--headers
if gcloud scheduler jobs describe "${JOB[@]}" >/dev/null 2>&1 </dev/null; then J=update; H=--update-headers; fi
gcloud scheduler jobs $J http "${JOB[@]}" --schedule '*/5 * * * *' --time-zone America/Sao_Paulo \
  --uri "$URL?a=sync" --http-method POST "$H" "x-chave=$K,Content-Type=application/json" --message-body '{}' --attempt-deadline 120s --quiet >/dev/null </dev/null
if [[ "$R" == *'"avisos":"combinar'* ]]; then echo; echo "Falta o Wellhub cadastrar o endereco dos avisos. Passe para eles: $URL"; echo "O segredo dos avisos fica guardado no servidor. Fale com o Claude antes de mandar."; fi
echo; if [[ "$R" == *'"ok":true'* ]]; then echo "PRONTO! Mande esta tela para o Claude."; else echo "Ligado, mas alguma parte falhou. O sistema tenta de novo a cada 5 minutos. Mande esta tela para o Claude."; fi
