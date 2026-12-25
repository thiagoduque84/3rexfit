#!/usr/bin/env bash
# Instala ou atualiza o atendimento por IA do WhatsApp num servidor pequeno e sempre ligado (Google, Sao Paulo). Rodar no Google Cloud Shell. Pode rodar de novo.
#   atendimento.sh          instala ou atualiza (o WhatsApp conectado continua conectado)
#   atendimento.sh parar    desliga o servidor sem apagar nada
#   atendimento.sh chave    troca a chave da Anthropic
set -euo pipefail
PROJ=rex-fit-10f0d; ZONA=southamerica-east1-b; REG=southamerica-east1; VM=atendimento; SA="atendimento@$PROJ.iam.gserviceaccount.com"
G() { gcloud "$@" --project "$PROJ" --quiet </dev/null; }
PARA() { echo; echo "Parei aqui. O sistema da academia nao mudou. Mande esta tela para o Claude."; exit 1; }
if [[ "${1:-}" == parar ]]; then G compute instances stop "$VM" --zone "$ZONA" || PARA; echo "Atendimento desligado. Para ligar de novo, rode a instalacao."; exit 0; fi
echo "== 3REX FIT: atendimento por IA no WhatsApp =="
echo "1/5 Preparando o Google..."
G services enable compute.googleapis.com firestore.googleapis.com >/dev/null || PARA
G iam service-accounts describe "$SA" >/dev/null 2>&1 || { G iam service-accounts create atendimento --display-name "Atendimento WhatsApp" >/dev/null || PARA; sleep 10; }
G projects add-iam-policy-binding "$PROJ" --member "serviceAccount:$SA" --role roles/datastore.user --condition=None >/dev/null || PARA
echo "2/5 Criando o servidor..."
if ! G compute instances describe "$VM" --zone "$ZONA" >/dev/null 2>&1; then
  G compute instances create "$VM" --zone "$ZONA" --machine-type e2-small --image-family debian-12 --image-project debian-cloud --boot-disk-size 20GB --boot-disk-type pd-standard \
    --service-account "$SA" --scopes cloud-platform >/dev/null || PARA
else G compute instances start "$VM" --zone "$ZONA" >/dev/null || PARA; fi
SSH() { gcloud compute ssh "$VM" --zone "$ZONA" --project "$PROJ" --quiet --command "$1"; }
for i in $(seq 12); do SSH true </dev/null >/dev/null 2>&1 && break; [[ $i == 12 ]] && PARA; sleep 10; done
if [[ "${1:-}" == chave ]] || ! SSH "sudo test -s /opt/3rex/.env" </dev/null 2>/dev/null; then
  read -rsp "Cole a chave da Anthropic (comeca com sk-ant, nao aparece na tela) e aperte Enter: " K </dev/tty; echo; K="$(tr -d '[:space:]' <<<"$K")"
  [[ "$K" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]] || { echo "Essa chave nao parece certa. Rode de novo."; exit 1; }
  # as chaves vao direto para o servidor, pela conexao segura: nao ficam no codigo nem no historico
  # na troca, as chaves internas ficam como estao: sem elas o WhatsApp conectado pararia de avisar
  SSH "sudo mkdir -p /opt/3rex && sudo sh -c 'umask 077; cd /opt/3rex; read -r K; { echo ANTHROPIC_API_KEY=\$K; grep -E \"^(WAHA_API_KEY|ZAP_SEGREDO)=.\" .env 2>/dev/null || { echo WAHA_API_KEY=\$(openssl rand -hex 24); echo ZAP_SEGREDO=\$(openssl rand -hex 24); }; } > .novo && mv .novo .env'" <<<"$K" || PARA
fi
echo "3/5 Ligando a matricula ao pagamento online..."
TAG="$(G functions describe pagamento --gen2 --region "$REG" --format='value(serviceConfig.environmentVariables.INFINITE_TAG)' 2>/dev/null)" || TAG=""
if [[ "$TAG" =~ ^[A-Za-z0-9._-]{2,60}$ ]]; then
  D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
  G functions deploy pagamento --gen2 --region "$REG" --runtime nodejs22 --source "$D/servidor" --entry-point pagamento --trigger-http --allow-unauthenticated --memory 256Mi --timeout 60s --min-instances 0 --max-instances 3 --update-env-vars "INFINITE_TAG=$TAG" >/dev/null || PARA
else TAG=""; echo "- o pagamento online nao esta ligado: a IA vai passar as matriculas para a equipe."; fi
echo "4/5 Instalando os programas (uns 5 minutos, nao feche)..."
SSH "sudo TAG='$TAG' bash -s" <<'VM' || PARA
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
command -v docker >/dev/null && command -v git >/dev/null || { apt-get update -qq; apt-get install -y -qq docker.io git iptables >/dev/null </dev/null; }
[[ -f /swap ]] || { fallocate -l 2G /swap; chmod 600 /swap; mkswap /swap >/dev/null; swapon /swap; echo '/swap none swap sw 0 0' >>/etc/fstab; }
cd /opt/3rex; mkdir -p sessao; [[ -d app ]] && git -C app pull -q --ff-only || git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git app
sed -i '/^INFINITE_TAG=/d' .env; [[ -z "$TAG" ]] || echo "INFINITE_TAG=$TAG" >>.env
W="$(grep ^WAHA_API_KEY= .env | cut -d= -f2)"; docker network inspect rex >/dev/null 2>&1 || docker network create --subnet 172.30.7.0/24 rex >/dev/null
# o programa do WhatsApp e de terceiros: ele nao pode pedir ao Google a credencial que le o banco da academia
cat >/etc/systemd/system/rex-trava.service <<'U'
[Unit]
Before=docker.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'iptables -t raw -C PREROUTING -s 172.30.7.10 -d 169.254.169.254 -j DROP 2>/dev/null || iptables -t raw -I PREROUTING -s 172.30.7.10 -d 169.254.169.254 -j DROP'
[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload; systemctl enable --now rex-trava >/dev/null 2>&1
IMG=devlikeapro/waha:gows@sha256:21fe3a3be3f500764ab7705609ad045e147845726423e896a90f7ba4ca179b76
docker run --rm -v /opt/3rex/app/servidor:/s -w /s node:22-slim npm install --omit=dev --no-audit --no-fund --silent --no-package-lock
# a versao fica fixa: atualizar o WhatsApp do servidor e uma decisao, nao um acaso
if [[ "$(docker inspect -f '{{.Config.Image}} {{.State.Running}}' waha 2>/dev/null)" != "$IMG true" ]]; then docker rm -f waha >/dev/null 2>&1 || true
  docker run -d --name waha --network rex --ip 172.30.7.10 --dns 8.8.8.8 --restart always --log-opt max-size=10m -v /opt/3rex/sessao:/app/.sessions -e WAHA_API_KEY="$W" -e WHATSAPP_DEFAULT_ENGINE=GOWS -e WAHA_DASHBOARD_ENABLED=false -e WHATSAPP_SWAGGER_ENABLED=false \
    -e WAHA_EVENTS_DOWNLOAD_MEDIA=false -e WAHA_API_DOWNLOAD_MEDIA=false -e WHATSAPP_RESTART_ALL_SESSIONS=True -e WAHA_LOG_LEVEL=warn "$IMG" >/dev/null; fi
docker rm -f atendimento >/dev/null 2>&1 || true
docker run -d --name atendimento --network rex --restart always --log-opt max-size=10m --env-file .env -e WAHA_URL=http://waha:3000 -e ZAP_AVISO=http://atendimento:8080/ -e TZ=America/Sao_Paulo \
  -v /opt/3rex/app/servidor:/s:ro -w /s node:22-slim node zap.js >/dev/null
VM
echo "5/5 Conferindo..."
for i in $(seq 12); do SSH "sudo docker logs atendimento 2>&1 | grep -q 'atendimento no ar' && [ \$(sudo docker inspect -f '{{.RestartCount}}' atendimento) = 0 ]" </dev/null >/dev/null 2>&1 && break
  [[ $i == 12 ]] && { SSH "sudo docker logs --tail 5 atendimento 2>&1 | cut -c1-200" </dev/null || true; PARA; }; sleep 5; done
echo; echo "PRONTO! Abra o sistema em Atendimento WhatsApp: primeiro teste a IA, depois toque em Conectar."
