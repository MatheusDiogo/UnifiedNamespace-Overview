# UnifiedNamespace-Overview

Demo prática de **Unified Namespace (UNS)**: uma linha de sorvete simulada
(`unilever/UFS/LATAM/BRAZIL/PE/ICE/LINHA_1`) exposta via OPC UA, levada ao UNS (MQTT) por
**Node-RED** e por **HighByte Intelligence Hub**, e consumida por TimescaleDB + Grafana.
Tudo roda no Railway.

```
┌─────────────────────────────┐
│ simulator  (Node.js)        │  página web: liga/desliga a linha, setpoints,
│  ├─ UI + API + WebSocket    │  falhas, ruído, sensor travado, qualidade BAD
│  ├─ motor de simulação      │
│  └─ servidor OPC UA :4840   │  tags "de CLP": ENV01.VEL_ATUAL, FRZ01.TT_SAIDA…
└──────────────┬──────────────┘
               │ opc.tcp
      ┌────────┴────────┐
      ▼                 ▼
┌───────────┐     ┌────────────┐
│ Node-RED  │     │  HighByte  │   mesmo ETL, duas ferramentas
└─────┬─────┘     └─────┬──────┘
      │ nodered/…       │ highbyte/…
      ▼                 ▼
┌─────────────────────────────┐        ┌─────────────┐    ┌─────────┐
│  Mosquitto (UNS)            │──────▶ │ Node-RED    │──▶ │Timescale│──▶ Grafana
└─────────────────────────────┘        │ historiador │    └─────────┘
               │                       └─────────────┘
               └──▶ UNS Explorer (aba da página)
```

## Serviços

| Pasta | O que é |
|---|---|
| [`simulator/`](simulator/) | Página web + simulação + servidor OPC UA + visualizador do UNS. Node-RED e Grafana aparecem embutidos em abas. |
| [`mosquitto/`](mosquitto/) | Broker MQTT: o UNS. |
| [`nodered/`](nodered/) | ETL OPC UA → UNS (com OEE) e historiador UNS → TimescaleDB. Os flows vêm prontos. |
| [`timescaledb/`](timescaledb/) | Banco do histórico (`uns_history`, retenção de 7 dias). |
| [`grafana/`](grafana/) | Datasource e dashboard provisionados, embutíveis e com acesso anônimo de leitura. |
| [`highbyte/`](highbyte/) | Imagem oficial `highbyte/intelligence-hub` com trial (configuração pela UI). |

## Hierarquia do UNS

```
nodered/unilever/UFS/LATAM/BRAZIL/PE/ICE/LINHA_1/
├── Pasteurizador_1/        Temperatura (+_SP) · Vazao · Pressao · Estado
├── Freezer_1/              Temperatura_Saida (+_SP) · Overrun (+_SP) · Velocidade_Dasher · Corrente_Motor · Estado
├── Envasadora_1/           Velocidade (+_SP) · Contador_Produzido · Contador_Rejeitado · Peso_Medio (+_SP) · Produto · Estado
├── Tunel_Endurecimento_1/  Temperatura (+_SP) · Velocidade_Esteira · Estado
├── Embaladora_1/           Velocidade · Contador_Caixas · Nivel_Filme · Estado
├── Robo_1/                 Ciclos · Tempo_Ciclo · Paletes_Completos · Torque_J1 · Estado
├── KPI/                    OEE · Disponibilidade · Performance · Qualidade · Estado_Linha · Potes_Min
└── Alertas/                Ativos   (lista de alertas com severidade e "desde")

Além disso, cada variável com setpoint ganha um tópico `<Tag>_Desvio`
(ex.: `Freezer_1/Overrun_Desvio`) com PV, SP, desvio %, tolerância e status.
KPIs, desvios e alertas são calculados no Node-RED **a partir do UNS** e publicados de volta nele:
o Grafana (ou qualquer outro consumidor) só lê.
```

Payload de cada tag (publicado com *retain*):

```json
{ "value": 120.4, "unit": "potes/min", "quality": "GOOD",
  "timestamp": "2026-12-08T14:52:18.225Z",
  "source": { "protocol": "OPC UA", "nodeId": "ns=1;s=ENV01.VEL_ATUAL" } }
```

`_SP` são os setpoints (ex.: `Temperatura_SP`), ajustados na página do simulador.

O prefixo `nodered/` (e `highbyte/`) existe para comparar as duas ferramentas lado a lado. Num UNS de
produção, a raiz seria direto `unilever/...` (no Node-RED, basta definir `UNS_PREFIX` vazio).

## Documentação

- [Deploy no Railway](docs/railway.md): serviços, volumes e variáveis
- [Configurando o HighByte](docs/highbyte.md)
- [Roteiro da apresentação](docs/roteiro-demo.md), com a tabela Node-RED × HighByte

## Rodar localmente (opcional)

Com Docker: `docker compose up --build` (o HighByte entra com `--profile highbyte`).
Página em <http://localhost:8080>.

Só o simulador, sem Docker (Node 22+):

```bash
cd simulator && npm install && npm start   # http://localhost:8080, OPC UA em :4840
```

### Variáveis do simulador

| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | `8080` | Página web |
| `OPCUA_PORT` | `4840` | Servidor OPC UA |
| `OPCUA_HOSTNAME` | `RAILWAY_PRIVATE_DOMAIN` | Hostname anunciado no endpoint OPC UA |
| `MQTT_URL` | `mqtt://localhost:1883` | Broker do UNS (para o UNS Explorer) |
| `UNS_SUBSCRIPTIONS` | `nodered/#,highbyte/#` | O que o UNS Explorer assina |
| `NODERED_URL` / `GRAFANA_URL` | – | URLs embutidas nas abas |
| `CONTROL_PASSWORD` | – | Exige senha para alterar a simulação |
| `SIM_AUTOSTART` | `true` | Liga a linha ao iniciar |
