#!/usr/bin/env bash
# Atualiza as permissoes do banco do 3REX FIT com o arquivo firestore.rules. Guarda a versao anterior e nao mexe em nenhum dado.
# Para desfazer a ultima atualizacao: bash regras.sh voltar
set -euo pipefail
PROJ=rex-fit-10f0d; API=https://firebaserules.googleapis.com/v1
D="$(mktemp -d)"; git clone -q --depth 1 https://github.com/thiagoduque84/3rexfit.git "$D" </dev/null
F="$D/firestore.rules"; GUARDA="$HOME/regras-anteriores.txt"
if [[ "${1:-}" == voltar ]]; then
  [[ -s "$GUARDA" ]] || { echo "Nao ha versao anterior guardada. Nada foi alterado."; exit 1; }
  cp "$GUARDA" "$D/voltar.rules"; F="$D/voltar.rules"; GUARDA="$HOME/regras-desfeitas.txt"
fi
TK="$(gcloud auth print-access-token </dev/null)"
H=(-sS --fail-with-body -H "Authorization: Bearer $TK" -H "x-goog-user-project: $PROJ" -H "Content-Type: application/json")
ERRO() { echo "Nao deu certo e nada foi alterado. Mande esta tela para o Claude:"; echo "$1" | head -c 900; echo; exit 1; }
A="$(curl "${H[@]}" "$API/projects/$PROJ/releases/cloud.firestore" </dev/null)" || ERRO "$A"
ANT="$(jq -r .rulesetName <<<"$A")"
C="$(curl "${H[@]}" "$API/$ANT" </dev/null | jq -r '.source.files[0].content')" || ERRO "leitura da versao atual"
if [[ "$C" == "$(cat "$F")" ]]; then echo "PRONTO: as permissoes ja estavam atualizadas."; exit 0; fi
# sem o acesso.sh antes, nenhum aluno conferido existiria e todos sairiam do app
if grep -q 'documents/acessos/' "$F" && [[ "$C" != *documents/acessos/* && -z "${ACESSO_OK:-}" ]]; then echo "Nada foi alterado: rode primeiro o acesso.sh, que ja atualiza as permissoes no fim."; exit 1; fi
printf '%s\n' "$C" > "$GUARDA"
N="$(jq -n --rawfile c "$F" '{source:{files:[{name:"firestore.rules",content:$c}]}}' | curl "${H[@]}" -X POST -d @- "$API/projects/$PROJ/rulesets")" || ERRO "$N"
NOVA="$(jq -r .name <<<"$N")"
P="$(jq -n --arg n "projects/$PROJ/releases/cloud.firestore" --arg r "$NOVA" '{release:{name:$n,rulesetName:$r}}' | curl "${H[@]}" -X PATCH -d @- "$API/projects/$PROJ/releases/cloud.firestore")" || ERRO "$P"
echo "Mudancas nas permissoes:"; diff <(printf '%s\n' "$C") "$F" | cut -c1-150 || true
echo; echo "PRONTO: permissoes atualizadas. Pode fechar."
