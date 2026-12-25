#!/usr/bin/env bash
# Prepara o banco para o aviso "Seu treino esta pronto". Rodar no Google Cloud Shell. Pode rodar de novo; nao mexe em nenhum dado.
# O gcloud nao cria este tipo de indice (grupo de colecoes), por isso vai direto na API do Firestore.
set -euo pipefail
PROJ=rex-fit-10f0d; API="https://firestore.googleapis.com/v1/projects/$PROJ/databases/(default)/collectionGroups/treinos/fields"
ERRO() { echo "Nao deu certo e nada mais mudou. Os outros avisos continuam funcionando. Mande esta tela para o Claude:"; head -c 700 <<<"$1"; echo; exit 1; }
TK="$(gcloud auth print-access-token </dev/null)" || ERRO "login do Google"
H=(-sS --fail-with-body -m 60 -H "Authorization: Bearer $TK" -H "x-goog-user-project: $PROJ" -H "Content-Type: application/json")
PRONTO='any(.indexConfig.indexes[]?; .queryScope=="COLLECTION_GROUP" and .state=="READY")'
echo "Preparando o aviso de treino pronto (pode levar alguns minutos, nao feche)..."
for C in liberaEm libEm; do
  A="$(curl "${H[@]}" "$API/$C" </dev/null)" || ERRO "$A"
  if jq -e 'any(.indexConfig.indexes[]?; .queryScope=="COLLECTION_GROUP")' <<<"$A" >/dev/null; then continue; fi
  # os tres primeiros sao os que todo campo ja tem; o ultimo e o novo
  N="$(jq -n --arg c "$C" '{indexConfig:{indexes:[
    {queryScope:"COLLECTION",fields:[{fieldPath:$c,order:"ASCENDING"}]},{queryScope:"COLLECTION",fields:[{fieldPath:$c,order:"DESCENDING"}]},
    {queryScope:"COLLECTION",fields:[{fieldPath:$c,arrayConfig:"CONTAINS"}]},{queryScope:"COLLECTION_GROUP",fields:[{fieldPath:$c,order:"ASCENDING"}]}]}}' \
    | curl "${H[@]}" -X PATCH -d @- "$API/$C?updateMask=indexConfig")" || ERRO "$N"
done
for _ in $(seq 60); do
  T=0; for C in liberaEm libEm; do A="$(curl "${H[@]}" "$API/$C" </dev/null)" || ERRO "$A"; if jq -e "$PRONTO" <<<"$A" >/dev/null; then T=$((T+1)); fi; done
  if [[ $T == 2 ]]; then echo; echo "PRONTO: o aviso de treino pronto esta ligado."; exit 0; fi
  sleep "${PAUSA:-10}"
done
echo "O Google ainda esta preparando. Rode esta mesma linha de novo daqui a 10 minutos."; exit 1
