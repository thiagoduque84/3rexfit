#!/usr/bin/env bash
# Liga a cobranca automatica da mensalidade no cartao, pelo Asaas. Rodar no Google Cloud Shell. Pode rodar de novo.
#   bash asaas.sh testar     so um aluno ve e ativa (o CPF que voce escrever)
#   bash asaas.sh ligar      libera para todos os alunos
#   bash asaas.sh desligar   ninguem novo ativa; quem ja ativou continua sendo cobrado e renovando
# A chave do Asaas nao aparece na tela. Nada e cobrado por este programa.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; URL="https://$REG-$PROJ.cloudfunctions.net/cobranca"; MODO="${1:-}"
echo "== 3REX FIT: cobranca automatica no cartao (Asaas) =="
case "$MODO" in testar|ligar|desligar) ;; *) echo "Escreva no fim: testar, ligar ou desligar. Nada foi alterado."; exit 1 ;; esac
V() { gcloud functions describe cobranca --gen2 --project "$PROJ" --region "$REG" --format="value(serviceConfig.environmentVariables.$1)" </dev/null 2>/dev/null || true; }
CH="$(V ASAAS_CHAVE)"; SG="$(V ASAAS_SEGREDO)"; EM="$(V ASAAS_EMAIL)"; SO="$(V ASAAS_SO)"
if [[ "$MODO" == desligar && -z "$CH" ]]; then echo "Ainda nao esta instalada. Nada foi alterado."; exit 1; fi
if [[ -n "$CH" && -n "$SG" && "${2:-}" != trocar ]]; then echo "Usando a chave que ja esta guardada no servidor."; else
  read -rsp "Cole a chave de API do Asaas e aperte Enter (nao aparece na tela): " CH </dev/tty; echo; CH="$(tr -d "[:space:]'\"" <<<"$CH")"
  [[ "$CH" =~ ^\$aact_(prod|hmlg)_[A-Za-z0-9+/=:_-]{20,400}$ ]] || { echo "Essa chave nao parece certa: ela comeca com \$aact_prod_. Nada foi alterado."; exit 1; }
  [[ -n "$SG" ]] || SG="$(openssl rand -hex 32)"
fi
if [[ -z "$EM" ]]; then read -rp "Escreva o e-mail que recebe os alertas de falha do Asaas e aperte Enter: " EM </dev/tty; EM="$(tr -d '[:space:]' <<<"$EM")"; fi
[[ "$EM" =~ ^[^@\'\"]+@[^@\'\"]+\.[^@\'\"]+$ ]] || { echo "Esse e-mail nao parece certo. Nada foi alterado."; exit 1; }
case "$MODO" in
  ligar) SO=""; [[ "$CH" == \$aact_prod_* ]] || { echo "Esta chave e de teste. Para liberar para todos, rode: bash asaas.sh ligar trocar"; exit 1; } ;;
  desligar) SO=ninguem ;;
  testar) AN="$SO"; [[ "$AN" =~ ^[0-9]{11}$ ]] || AN=""; read -rp "Escreva o CPF do aluno que vai testar${AN:+ (ou so aperte Enter para manter o mesmo)}: " SO </dev/tty; SO="$(tr -cd 0-9 <<<"$SO")"; SO="${SO:-$AN}"; [[ ${#SO} == 11 ]] || { echo "O CPF precisa ter 11 numeros. Nada foi alterado."; exit 1; } ;;
esac
D="$(mktemp -d)"; trap 'rm -rf "$D"' EXIT; git clone -q --depth 1 --branch "${RAMO:-main}" https://github.com/thiagoduque84/3rexfit.git "$D/r" </dev/null; S="$D/r/servidor"
echo "1/3 Conferindo a chave no Asaas..."
(cd "$S" && npm install --omit=dev --silent --no-audit --no-fund </dev/null >/dev/null 2>&1) || { echo "Nao consegui preparar os arquivos. Nada foi alterado. Tente de novo."; exit 1; }
R="$(ASAAS_CHAVE="$CH" node "$S/assinatura.js" conferir </dev/null)" || { echo "O Asaas nao aceitou a chave. Nada foi alterado. Mande esta linha para o Claude:"; echo "$R"; exit 1; }
if [[ "$MODO" != desligar ]]; then R="$(ASAAS_CHAVE="$CH" node "$S/assinatura.js" provar </dev/null)" || { echo "O Asaas nao aceitou abrir a pagina do cartao. Nada foi alterado. Mande esta tela para o Claude:"; echo "$R"; exit 1; }; echo "$R"; fi
rm -rf "$S/node_modules" "$S/package-lock.json"
echo "2/3 Instalando no servidor (uns 3 minutos, nao feche)..."
( umask 077; printf "ASAAS_CHAVE: '%s'\nASAAS_SEGREDO: '%s'\nASAAS_EMAIL: '%s'\nASAAS_SO: '%s'\n" "$CH" "$SG" "$EM" "$SO" > "$D/env.yaml" )
gcloud functions deploy cobranca --gen2 --project "$PROJ" --region "$REG" --runtime nodejs22 --source "$S" --entry-point cobranca \
  --trigger-http --allow-unauthenticated --memory 256Mi --timeout 60s --min-instances 0 --max-instances 3 --env-vars-file "$D/env.yaml" --quiet >/dev/null </dev/null || { echo "A instalacao falhou. Mande esta tela para o Claude."; exit 1; }
echo "3/3 Ligando os avisos do Asaas..."
(cd "$S" && npm install --omit=dev --silent --no-audit --no-fund </dev/null >/dev/null 2>&1) || true
R="$(ASAAS_CHAVE="$CH" ASAAS_SEGREDO="$SG" ASAAS_EMAIL="$EM" ASAAS_URL="$URL" node "$S/assinatura.js" avisos </dev/null)" || { echo "O servidor esta instalado, mas o Asaas nao aceitou os avisos. Mande esta linha para o Claude:"; echo "$R"; exit 1; }
R="$(curl -s -m 60 "$URL" </dev/null)" || R=""
[[ "$R" == *'"ligado":true'* ]] || { echo "O servidor nao respondeu como eu esperava. Mande esta tela para o Claude: $R"; exit 1; }
echo; case "$MODO" in
  ligar) echo "PRONTO! A cobranca automatica apareceu no Perfil do app de todos os alunos." ;;
  desligar) echo "PRONTO! Ninguem novo consegue ativar. Quem ja ativou continua como estava." ;;
  testar) echo "PRONTO! So o aluno desse CPF ve a cobranca automatica, no Perfil do app dele." ;; esac
