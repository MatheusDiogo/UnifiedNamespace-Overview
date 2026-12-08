#!/bin/sh
# Copia os flows da imagem para o volume /data na primeira partida.
# Para sobrescrever os flows do volume com os do repositório, defina FLOWS_RESET=true
# (e remova depois, para não perder edições feitas no editor).
set -e
mkdir -p /data
if [ ! -f /data/flows.json ] || [ "$FLOWS_RESET" = "true" ]; then
  echo "[uns] copiando flows.json padrão para /data"
  cp /opt/uns/flows.json /data/flows.json
fi
exec ./entrypoint.sh --settings /opt/uns/settings.js "$@"
