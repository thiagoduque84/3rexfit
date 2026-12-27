#!/usr/bin/env bash
# Prepara o atendimento por IA do WhatsApp para o computador Windows da academia. Rodar no Google Cloud Shell, aberto nesse computador.
# No fim baixa o arquivo instalar-atendimento.cmd, que leva as chaves e instala tudo. Pode rodar de novo: o arquivo anterior deixa de valer.
set -euo pipefail
PROJ=rex-fit-10f0d; REG=southamerica-east1; SA="atendimento@$PROJ.iam.gserviceaccount.com"
G() { gcloud "$@" --project "$PROJ" --quiet </dev/null; }
PARA() { echo; echo "Parei aqui. O sistema da academia nao mudou. Mande esta tela para o Claude."; exit 1; }
echo "== 3REX FIT: atendimento por IA no WhatsApp =="
read -rsp "Cole a chave do Gemini (nao aparece na tela) e aperte Enter: " K </dev/tty; echo; K="$(tr -d '[:space:]' <<<"$K")"
if [[ "$K" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]]; then NK=ANTHROPIC_API_KEY # quem preferir pagar pelo Claude
elif [[ "$K" =~ ^[A-Za-z0-9._-]{30,}$ ]]; then NK=GEMINI_API_KEY
  C="$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H @- https://generativelanguage.googleapis.com/v1beta/models <<<"x-goog-api-key: $K")" || C=0
  [[ "$C" == 200 ]] || { echo "O Google nao aceitou essa chave (codigo $C). Confira e rode de novo."; exit 1; }
else echo "Essa chave nao parece certa. Rode de novo."; exit 1; fi
echo "1/3 Criando o acesso do computador ao sistema..."
G services enable iam.googleapis.com >/dev/null || PARA
G iam service-accounts describe "$SA" >/dev/null 2>&1 || { G iam service-accounts create atendimento --display-name "Atendimento WhatsApp" >/dev/null || PARA; sleep 10; }
G projects add-iam-policy-binding "$PROJ" --member "serviceAccount:$SA" --role roles/datastore.user --condition=None >/dev/null || PARA
D="$(mktemp -d)"; trap 'rm -rf "$D"' EXIT; umask 077
VELHAS="$(G iam service-accounts keys list --iam-account "$SA" --managed-by user --format='value(name.basename())')" || PARA
G iam service-accounts keys create "$D/conta.json" --iam-account "$SA" >/dev/null 2>&1 || PARA
echo "2/3 Ligando a matricula ao pagamento online (uns 3 minutos, nao feche)..."
TAG="$(G functions describe pagamento --gen2 --region "$REG" --format='value(serviceConfig.environmentVariables.INFINITE_TAG)' 2>/dev/null)" || TAG=""
if [[ "$TAG" =~ ^[A-Za-z0-9._-]{2,60}$ ]]; then
  git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D/r" </dev/null || PARA
  G functions deploy pagamento --gen2 --region "$REG" --runtime nodejs22 --source "$D/r/servidor" --entry-point pagamento --trigger-http --allow-unauthenticated --memory 256Mi --timeout 60s --min-instances 0 --max-instances 3 --update-env-vars "INFINITE_TAG=$TAG" >/dev/null || PARA
else TAG=""; echo "- o pagamento online nao esta ligado: a IA vai passar as matriculas para a equipe."; fi
echo "3/3 Montando o arquivo..."
A="$HOME/instalar-atendimento.cmd"; rm -f "$A"
{ cat <<'CMD'
@echo off
title 3REX FIT - Atendimento WhatsApp
set "ARQ=%~f0"
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath $env:ARQ" & exit /b)
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';[Net.ServicePointManager]::SecurityProtocol='Tls12';$p=Join-Path $env:TEMP '3rex-atendimento.ps1';Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/thiagoduque84/3rexfit/main/servidor/atendimento.ps1' -OutFile $p;& $p" & pause & exit
:DADOS
CMD
  NK="$NK" K="$K" TAG="$TAG" node -e 'const e=process.env,l=[e.NK+"="+e.K];if(e.TAG)l.push("INFINITE_TAG="+e.TAG);console.log(Buffer.from(JSON.stringify({env:l,conta:require("fs").readFileSync(process.argv[1],"utf8")})).toString("base64").replace(/.{76}/g,"$&\n"))' "$D/conta.json"
} | sed 's/$/\r/' >"$A" || PARA
cloudshell download "$A" || { echo "Nao consegui baixar sozinho."; PARA; }
for V in $VELHAS; do G iam service-accounts keys delete "$V" --iam-account "$SA" >/dev/null 2>&1 || true; done
echo; echo "PRONTO! Aceite o download e abra o arquivo instalar-atendimento.cmd neste computador."
echo "Se o Windows avisar que protegeu o computador, toque em Mais informacoes e depois em Executar assim mesmo."
echo "O arquivo leva as chaves da academia: nao mande para ninguem. Ele se apaga sozinho depois de instalar."
read -rp "Depois que o arquivo baixar, aperte Enter para apagar a copia daqui: " _ </dev/tty; rm -f "$A"
