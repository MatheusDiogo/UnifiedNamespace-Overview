FROM nodered/node-red:latest

# Nós extras: cliente OPC UA e PostgreSQL/TimescaleDB
RUN npm install --no-audit --no-fund --no-update-notifier \
      node-red-contrib-opcua@0.2 \
      node-red-contrib-postgresql@0.16

USER root
COPY settings.js flows.json /opt/uns/
COPY entrypoint-uns.sh /opt/uns/entrypoint-uns.sh
RUN chmod +x /opt/uns/entrypoint-uns.sh

# Valores padrão (sobrescreva nas variáveis do serviço no Railway)
ENV PORT=1880 \
    MQTT_HOST=mosquitto \
    MQTT_PORT=1883 \
    OPCUA_ENDPOINT=opc.tcp://simulator:4840/UA/LINHA_1 \
    UNS_PREFIX=nodered \
    UNS_BASE=unilever/UFS/LATAM/BRAZIL/PE/ICE \
    UNS_LINE=LINHA_1 \
    PGHOST=timescaledb \
    PGPORT=5432 \
    PGDATABASE=uns \
    PGUSER=postgres \
    PGPASSWORD=postgres

# Railway monta o volume como root: rodamos como root para conseguir gravar em /data
ENTRYPOINT ["/opt/uns/entrypoint-uns.sh"]
