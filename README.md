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

Um tópico por equipamento e um tópico para a linha, cada um com um JSON (publicado com *retain*):

```
nodered/unilever/UFS/LATAM/BRAZIL/PE/ICE/
└── LINHA_1                    ← Estado, Potes_Min, OEE, Disponibilidade, Performance, Qualidade, Alertas
    ├── Pasteurizador_1        ← Estado, Temperatura (+SP/desvio), Vazao, Pressao
    ├── Freezer_1              ← Estado, Temperatura_Saida (+SP/desvio), Overrun (+SP/desvio), Velocidade_Dasher, Corrente_Motor
    ├── Envasadora_1           ← Estado, Velocidade (+SP/desvio), Contadores, Peso_Medio (+SP/desvio), Produto
    ├── Tunel_Endurecimento_1  ← Estado, Temperatura (+SP/desvio), Velocidade_Esteira
    ├── Embaladora_1           ← Estado, Velocidade, Contador_Caixas, Nivel_Filme
    └── Robo_1                 ← Estado, Ciclos, Tempo_Ciclo, Paletes_Completos, Torque_J1
```

```json
// …/LINHA_1/Freezer_1
{
  "Estado": 1, "Estado_Texto": "PRODUZINDO",
  "Temperatura_Saida": -5.51, "Temperatura_Saida_SP": -5.5,
  "Temperatura_Saida_Desvio": -0.01, "Temperatura_Saida_Desvio_Pct": 0.18,
  "Overrun": 99.33, "Overrun_SP": 100, "Overrun_Desvio": -0.67, "Overrun_Desvio_Pct": -0.67,
  "Velocidade_Dasher": 421.2, "Corrente_Motor": 44.79,
  "_qualidade": "GOOD",
  "_unidades": { "Temperatura_Saida": "°C", "Overrun": "%", "Velocidade_Dasher": "rpm", "…": "…" },
  "_timestamp": "2026-12-08T18:41:11.350Z"
}

// …/LINHA_1
{
  "Estado": 1, "Estado_Texto": "PRODUZINDO",
  "Potes_Min": 119.1, "OEE": 71, "Disponibilidade": 100, "Performance": 76.3, "Qualidade": 93.1,
  "Alertas_Ativos": 1, "Alertas_Criticos": 0,
  "Alertas": [ { "severidade": "ALERTA", "equipamento": "Freezer_1",
                 "alerta": "Temperatura_Saida fora do setpoint",
                 "detalhe": "PV -4.96 · SP -5.5 · tolerância ±0.5", "desde": "2026-12-08T18:40:39Z" } ],
  "_unidades": { "Potes_Min": "potes/min", "OEE": "%", "…": "…" },
  "_timestamp": "2026-12-08T18:41:11.350Z"
}
```

- `_SP` são os setpoints, ajustados na página do simulador. `_Desvio` / `_Desvio_Pct` ficam `null` com o
  equipamento fora de produção ou com leitura de qualidade ruim.
- Campos com `_` são metadados (unidades, qualidade, timestamp).
- KPIs, desvios e alertas são calculados no Node-RED **a partir do UNS** e publicados de volta nele.
  O Grafana, ou qualquer outro consumidor, só lê.
- O tópico é republicado quando o conteúdo muda, ou a cada 10 s (heartbeat).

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
