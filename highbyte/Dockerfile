# HighByte Intelligence Hub (licença trial)
# Docs: https://guide.highbyte.com/release/setup/docker/
FROM highbyte/intelligence-hub:latest

# Obrigatório: aceitar o EULA (sem isso o container encerra imediatamente)
ENV ACCEPT_EULA=Y

# O Railway monta volumes como root; rodamos como root para gravar em appData
USER root

# 45245: UI/REST de configuração · 1885: broker MQTT interno · 8885: REST data server/MCP
EXPOSE 45245 1885 8885
