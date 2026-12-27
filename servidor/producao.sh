#!/usr/bin/env bash
# Passa os check-ins e as reservas de Cross e HYROX da TotalPass para o 3REX FIT. Rodar no Google Cloud Shell. Pode rodar de novo.
# So troca depois de mostrar como esta hoje e receber um SIM. Para desfazer: bash producao.sh voltar
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/totalpass"; MODO="${1:-ligar}"
echo "== 3REX FIT: TotalPass =="
V() { gcloud functions describe totalpass --gen2 --project "$PROJ" --region "$REG" --format="value(serviceConfig.environmentVariables.$1)" </dev/null 2>/dev/null || true; }
JOB=(totalpass-reservas --project "$PROJ" --location "$REG"); PAUSA() { gcloud scheduler jobs pause "${JOB[@]}" --quiet >/dev/null 2>&1 </dev/null || true; }
CHAMA() { curl -s -m 150 -X POST -H "x-chave: $K" -H 'Content-Type: application/json' -d "$2" "$URL$1" || true; }
K="$(V WEBHOOK_KEY)"; P="$(V TP_PARCEIRO)"
[[ -n "$K" ]] || { echo "Nao achei o servidor instalado. Mande esta tela para o Claude."; exit 1; }
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
PEDE() { local x; read -rsp "$1 e aperte Enter (nao aparece na tela): " x </dev/tty; echo >/dev/tty; tr -d '[:space:]' <<<"$x"; }
U="$(PEDE "Cole o codigo da unidade, gerado no portal da TotalPass em Integracoes,")"
[[ -n "$U" ]] || { echo "Faltou o codigo. Nada foi alterado."; exit 1; }
[[ "$U" != tp_sbx_* ]] || { echo "Este e o codigo de TESTE (comeca com tp_sbx_). Nada foi alterado."; exit 1; }
REGISTRA() { PARTNER_KEY="$P" PLACE_KEY="$U" WEBHOOK_URL="$URL?k=$K" GUARDA="$HOME/totalpass-antes.json" node "$D/servidor/registrar.js" "$1" </dev/null; }
echo; echo "Como esta hoje na TotalPass:"
C=2; if [[ -n "$P" ]]; then C=0; REGISTRA ver || C=$?; fi
if [[ $C == 2 ]]; then
  echo "A chave de parceiro guardada nao serviu."; P="$(PEDE "Cole a Partner_api_key do portal de desenvolvedores")"
  [[ -n "$P" ]] || { echo "Faltou a chave. Nada foi alterado."; exit 1; }
  C=0; REGISTRA ver || C=$?
fi
[[ $C == 0 ]] || { echo; echo "Nada foi alterado. Mande esta tela para o Claude."; exit 1; }
echo
if [[ "$MODO" == voltar ]]; then
  read -rp "Digite SIM para voltar os check-ins para como estavam antes e desligar as reservas: " S </dev/tty
  [[ "${S^^}" == SIM ]] || { echo "Nada foi alterado."; exit 0; }
  A="$(V TP_UNIDADE)"; RUIM=""
  if [[ -n "$A" && "$A" != tp_sbx_* ]]; then
    PAUSA; R="$(CHAMA '?a=desligar' '{}')"; echo "- reservas: ${R:-sem resposta}"; [[ "$R" == *'"ok":true'* ]] || RUIM=1
  fi
  REGISTRA voltar || RUIM=1
  [[ -z "$RUIM" ]] || { echo "Uma parte nao deu certo. Mande esta tela para o Claude."; exit 1; }
  echo "PRONTO: voltou como estava. As reservas de aulas pela TotalPass ficam desligadas."; exit 0
fi
L=0; REGISTRA reservas || L=$?
echo
echo "Se continuar, os check-ins da TotalPass passam a ser validados SO pelo 3REX FIT."
read -rp "Digite SIM para continuar, ou so Enter para sair sem mudar nada: " S </dev/tty
[[ "${S^^}" == SIM ]] || { echo "Nada foi alterado. Mande esta tela para o Claude."; exit 0; }
AULAS=""; ENVS="^@@^WEBHOOK_KEY=$K"; echo
case $L in
  0) echo "As aulas de Cross e HYROX podem aparecer no app da TotalPass, com as vagas da sua Agenda."
     read -rp "Digite SIM para ligar tambem as reservas, ou so Enter para ficar so com os check-ins: " S </dev/tty
     [[ "${S^^}" != SIM ]] || AULAS=1 ;;
  3) AULAS=1 ;;
  4) echo "RESERVAS: nao vou ligar agora, porque outro sistema ja publica aulas la e elas ficariam repetidas. Sigo so com os check-ins." ;;
  *) echo "RESERVAS: nao consegui conferir, entao nao vou ligar agora. Sigo so com os check-ins." ;;
esac
if [[ -n "$AULAS" ]]; then ENVS+="@@TP_PARCEIRO=$P@@TP_UNIDADE=$U"; PAUSA; fi
echo "1/3 Atualizando o servidor (uns 3 minutos, nao feche)..."
gcloud functions deploy totalpass --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point totalpass \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 120s --min-instances 0 --max-instances 6 --update-env-vars "$ENVS" --quiet >/dev/null </dev/null
R="$(CHAMA '' '{"type":"TESTE"}')"
[[ "$R" == *ignorado* ]] || { echo "O servidor nao respondeu como devia. Os check-ins continuam como estavam. Mande esta tela para o Claude."; exit 1; }
echo "2/3 Passando os check-ins para o 3REX FIT..."
REGISTRA ligar || { echo; echo "Nao deu certo. Mande esta tela para o Claude."; exit 1; }
if [[ -z "$AULAS" ]]; then echo; echo "PRONTO! Check-ins no 3REX FIT. Reservas de aulas: NAO ligadas. Mande esta tela para o Claude."; exit 0; fi
echo "3/3 Ligando as reservas e enviando as aulas (ate 2 minutos)..."
R="$(CHAMA '?a=ligar' '{}')"; echo "RESULTADO (nao tem senha aqui): ${R:-sem resposta}"
if [[ "$R" != *'"aviso":"ligado"'* ]]; then echo; echo "Os check-ins ja estao no 3REX FIT, mas as reservas nao ligaram. Mande esta tela para o Claude."; exit 1; fi
# a cada 5 minutos: envia aulas e vagas novas e recupera reserva perdida
gcloud services enable cloudscheduler.googleapis.com --project "$PROJ" --quiet </dev/null
A=create; H=--headers
if gcloud scheduler jobs describe "${JOB[@]}" >/dev/null 2>&1 </dev/null; then A=update; H=--update-headers; fi
gcloud scheduler jobs $A http "${JOB[@]}" --schedule '*/5 * * * *' --time-zone America/Sao_Paulo \
  --uri "$URL?a=sync" --http-method POST "$H" "x-chave=$K,Content-Type=application/json" --message-body '{}' --attempt-deadline 120s --quiet >/dev/null </dev/null
[[ $A == create ]] || gcloud scheduler jobs resume "${JOB[@]}" --quiet >/dev/null </dev/null
echo; if [[ "$R" == *'"ok":true'* ]]; then echo "PRONTO! Check-ins e reservas da TotalPass no 3REX FIT. Mande esta tela para o Claude."
else echo "Check-ins e reservas ligados, mas alguma aula falhou. O sistema tenta de novo a cada 5 minutos. Mande esta tela para o Claude."; fi
