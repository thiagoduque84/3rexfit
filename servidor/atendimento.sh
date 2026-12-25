#!/usr/bin/env bash
# Instala o atendimento por IA do WhatsApp no servidor da 3REX. Rodar no Google Cloud Shell.
#   atendimento.sh            instala a IA (ja da para testar pela tela do sistema, sem WhatsApp)
#   atendimento.sh whatsapp   conecta o WhatsApp oficial da Meta
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/atendimento"
le() { local v; read -rsp "$1: " v </dev/tty; echo >&2; tr -d '[:space:]' <<<"$v"; }
VARS="$(mktemp)"; trap 'rm -f "$VARS"' EXIT
if [[ "${1:-}" == whatsapp ]]; then
  echo "== 3REX FIT: conectar o WhatsApp =="
  gcloud functions describe atendimento --gen2 --project "$PROJ" --region "$REG" >/dev/null 2>&1 </dev/null || { echo "Instale a IA primeiro."; exit 1; }
  read -rp "Identificacao do numero de telefone (so numeros): " F </dev/tty; F="$(tr -dc 0-9 <<<"$F")"
  [[ ${#F} -ge 8 ]] || { echo "Esse numero de identificacao nao parece certo. Rode de novo."; exit 1; }
  T="$(le 'Token de acesso permanente (nao aparece na tela)')"; S="$(le 'Chave secreta do aplicativo (nao aparece na tela)')"
  [[ ${#T} -ge 50 && ${#S} -ge 20 ]] || { echo "O token ou a chave parecem incompletos. Rode de novo."; exit 1; }
  V="$(openssl rand -hex 16)"
  printf 'ZAP_FONE: "%s"\nZAP_TOKEN: "%s"\nZAP_SEGREDO: "%s"\nZAP_VERIFICA: "%s"\n' "$F" "$T" "$S" "$V" >"$VARS"
else
  echo "== 3REX FIT: instalar a IA do atendimento =="
  K="$(le 'Chave da API da Anthropic, comeca com sk-ant (nao aparece na tela)')"
  [[ "$K" == sk-ant-* ]] || { echo "Essa chave nao parece certa. Rode de novo."; exit 1; }
  printf 'ANTHROPIC_API_KEY: "%s"\n' "$K" >"$VARS"
fi
# junta com o que ja estava instalado, para uma etapa nao apagar a outra
gcloud functions describe atendimento --gen2 --project "$PROJ" --region "$REG" --format=json </dev/null 2>/dev/null | python3 -c '
import json,sys
novas=open(sys.argv[1]).read(); tem={l.split(":")[0] for l in novas.splitlines()}
try: v=json.load(sys.stdin)["serviceConfig"].get("environmentVariables",{})
except Exception: v={}
open(sys.argv[1],"a").write("".join(k+": "+json.dumps(x)+"\n" for k,x in v.items() if k not in tem and (k.startswith("ZAP_") or k in("ANTHROPIC_API_KEY","IA_MODELO"))))' "$VARS" || true
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
echo "Instalando (uns 3 minutos, nao feche)..."
gcloud functions deploy atendimento --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point atendimento \
  --trigger-http --allow-unauthenticated --memory 512Mi --timeout 120s --min-instances 0 --max-instances 10 --env-vars-file "$VARS" --quiet >/dev/null </dev/null
R="$(curl -s -m 30 "$URL?a=teste")" || R="sem resposta"
if [[ "$R" != *'"ligado":true'* ]]; then echo "Algo nao ficou certo. Mande esta tela para o Claude: $R"; exit 1; fi
echo; echo "PRONTO!"
if [[ "${1:-}" == whatsapp ]]; then
  echo "Cole estes dois dados na pagina de Webhooks da Meta e marque os campos messages e smb_message_echoes:"
  echo "  URL de retorno: $URL"; echo "  Token de verificacao: $V"
else echo "Abra o sistema em Atendimento WhatsApp e use a area Testar."; fi
