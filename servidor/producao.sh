#!/usr/bin/env bash
# Passa os check-ins de verdade da TotalPass para o 3REX FIT. Rodar no Google Cloud Shell.
# So troca depois de mostrar como esta hoje e receber um SIM. Para desfazer: bash producao.sh voltar
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/totalpass"; MODO="${1:-ligar}"
echo "== 3REX FIT: check-ins da TotalPass =="
V() { gcloud functions describe totalpass --gen2 --project "$PROJ" --region "$REG" --format="value(serviceConfig.environmentVariables.$1)" </dev/null 2>/dev/null || true; }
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
  read -rp "Digite SIM para voltar os check-ins para como estavam antes: " S </dev/tty
  [[ "${S^^}" == SIM ]] || { echo "Nada foi alterado."; exit 0; }
  REGISTRA voltar && echo "PRONTO: voltou como estava." || { echo "Nao deu certo. Mande esta tela para o Claude."; exit 1; }
  exit 0
fi
echo "Se continuar, os check-ins da TotalPass passam a ser validados SO pelo 3REX FIT."
read -rp "Digite SIM para trocar agora, ou so Enter para sair sem mudar nada: " S </dev/tty
[[ "${S^^}" == SIM ]] || { echo "Nada foi alterado. Mande esta tela para o Claude."; exit 0; }
echo "1/3 Atualizando o servidor (uns 3 minutos, nao feche)..."
gcloud functions deploy totalpass --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point totalpass \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 120s --min-instances 0 --max-instances 6 --update-env-vars "WEBHOOK_KEY=$K" --quiet >/dev/null </dev/null
echo "2/3 Conferindo o servidor..."
R="$(curl -s -m 60 -X POST -H "x-chave: $K" -H 'Content-Type: application/json' -d '{"type":"TESTE"}' "$URL")" || R=""
[[ "$R" == *ignorado* ]] || { echo "O servidor nao respondeu como devia. Os check-ins continuam como estavam. Mande esta tela para o Claude."; exit 1; }
echo "3/3 Passando os check-ins para o 3REX FIT..."
REGISTRA ligar || { echo; echo "Nao deu certo. Mande esta tela para o Claude."; exit 1; }
echo; echo "PRONTO! O proximo check-in da TotalPass ja entra no 3REX FIT."
