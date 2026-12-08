# Configurando o HighByte Intelligence Hub

O objetivo é refazer no HighByte o mesmo ETL do Node-RED: ler o CLP simulado via OPC UA,
modelar os equipamentos e publicar no UNS, sob a raiz `highbyte/`. Assim as duas ferramentas
ficam lado a lado no UNS Explorer e no Grafana.

> Os nomes de menus abaixo seguem a documentação do HighByte e podem variar um pouco entre versões.
> Os **valores** (endpoint, tópicos, NodeIds) são os que importam.

## 0. Primeiro acesso e licença

1. Abra `https://<domínio-do-highbyte>` (ou a aba **HighByte** da página do simulador → “abrir em nova aba”).
2. Crie o usuário administrador no primeiro acesso.
3. Aplique a licença trial (obtida em <https://www.highbyte.com/download-software>) em **Settings → License**.
   Ela fica salva no volume `/usr/local/highbyte/appData` e sobrevive a redeploys.

## 1. Conexão OPC UA (origem)

**Connections → New → OPC UA TCP**

| Campo | Valor |
|---|---|
| Name | `PLC_LINHA_1` |
| Endpoint URL | `opc.tcp://simulator.railway.internal:4840/UA/LINHA_1` |
| Security | `None` / anonymous |

O endereço do CLP simulado:

```
Objects
└── PLC_LINHA_1            ns=1;s=PLC_LINHA_1
    ├── PAST01             ns=1;s=PAST01        (Pasteurizador_1)
    │   ├── TT_PAST        ns=1;s=PAST01.TT_PAST
    │   └── ...
    ├── FRZ01              ns=1;s=FRZ01         (Freezer_1)
    ├── ENV01              ns=1;s=ENV01         (Envasadora_1)
    ├── TUN01              ns=1;s=TUN01         (Tunel_Endurecimento_1)
    ├── EMB01              ns=1;s=EMB01         (Embaladora_1)
    └── ROB01              ns=1;s=ROB01         (Robo_1)
```

**Inputs.** Crie um input por equipamento apontando para a pasta (ex.: `ns=1;s=ENV01`), com leitura
de *branch*/objeto, para trazer todas as tags de uma vez. Use **Browse** para conferir. A tabela
completa de tags está na aba *Simulação* da página.

## 2. Modelos (o ponto forte do HighByte)

**Modeling → Models**: um modelo por tipo de equipamento. Exemplo para a envasadora:

| Model `Envasadora` | Tipo |
|---|---|
| `Velocidade` | Real (potes/min) |
| `Contador_Produzido` | Integer |
| `Contador_Rejeitado` | Integer |
| `Peso_Medio` | Real (g) |
| `Produto` | String |
| `Estado` | Integer |
| `Estado_Texto` | String |

Repita para `Pasteurizador`, `Freezer`, `Tunel`, `Embaladora` e `Robo` (mesmos nomes do UNS do Node-RED,
veja a árvore no UNS Explorer).

**Instances**: crie `Envasadora_1` a partir do modelo e ligue cada atributo ao input
(`ENV01.VEL_ATUAL → Velocidade`, `ENV01.CNT_OK → Contador_Produzido`, …). Para `Estado_Texto`, use
uma expressão que converta o código: `0 PARADO · 1 PRODUZINDO · 2 FALHA · 3 SETUP · 4 AGUARDANDO`.

## 3. Conexão MQTT (destino = UNS)

**Connections → New → MQTT**

| Campo | Valor |
|---|---|
| Name | `UNS_Mosquitto` |
| Host | `mosquitto.railway.internal` |
| Port | `1883` |
| TLS / autenticação | desligados |

**Output**: tópico `highbyte/unilever/UFS/LATAM/BRAZIL/PE/ICE/LINHA_1/Envasadora_1`, payload JSON, *retain* ligado.

## 4. Pipeline / Flow

**Pipelines** (ou **Flows**, em versões mais antigas): origem = as instâncias, destino = output MQTT,
gatilho = polling de 1 s (ou *on change*). Ative.

O HighByte publica **um objeto por equipamento**:

```json
// highbyte/unilever/UFS/LATAM/BRAZIL/PE/ICE/LINHA_1/Envasadora_1
{ "Velocidade": 120.4, "Contador_Produzido": 1532, "Contador_Rejeitado": 21,
  "Peso_Medio": 751.2, "Produto": "Sorvete Creme 1,5L", "Estado": 1, "Estado_Texto": "PRODUZINDO" }
```

O Node-RED publica **uma tag por tópico**:

```json
// nodered/unilever/UFS/LATAM/BRAZIL/PE/ICE/LINHA_1/Envasadora_1/Velocidade
{ "value": 120.4, "unit": "potes/min", "quality": "GOOD", "timestamp": "...", "source": { ... } }
```

Os dois formatos são válidos em um UNS, e essa diferença é um bom ponto de discussão na apresentação.
O historiador do Node-RED (flow *2 · UNS → Historiador*) entende os dois e grava tudo no TimescaleDB:
no Grafana, mude a variável **Fonte (ETL)** para `highbyte`.

> Se publicar o objeto num subtópico como `.../Envasadora_1/tags`, o historiador também entende
> (`tags`, `data` e `valores` são tratados como sufixos).
