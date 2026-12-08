# Configurando o HighByte Intelligence Hub

O objetivo é refazer no HighByte o mesmo ETL do Node-RED: ler o CLP simulado via OPC UA,
modelar os equipamentos e publicar no UNS, sob a raiz `highbyte/`. Assim as duas ferramentas
ficam lado a lado no UNS Explorer e no Grafana.

> Os nomes de menus abaixo seguem a documentação do HighByte e podem variar um pouco entre versões.
> Os **valores** (endpoint, tópicos, NodeIds) são os que importam.

## 0. Primeiro acesso e licença

1. Abra `https://<domínio-do-highbyte>` numa aba do navegador.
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

As duas ferramentas publicam **um objeto por equipamento** no mesmo caminho, mudando só a raiz:

```
nodered/unilever/UFS/LATAM/BRAZIL/PE/ICE/LINHA_1/Envasadora_1
highbyte/unilever/UFS/LATAM/BRAZIL/PE/ICE/LINHA_1/Envasadora_1
```

```json
// highbyte/…/Envasadora_1 (exemplo)
{ "Velocidade": 120.4, "Contador_Produzido": 1532, "Contador_Rejeitado": 21,
  "Peso_Medio": 751.2, "Produto": "Sorvete Creme 1,5L", "Estado": 1, "Estado_Texto": "PRODUZINDO" }
```

Use os **mesmos nomes de campo** do Node-RED (veja o JSON no UNS Explorer). Assim o historiador
(flow *2 · UNS → Historiador*) grava tudo na mesma estrutura, e os painéis do Grafana funcionam com a
variável **Fonte (ETL)** em `highbyte`. Campos que começam com `_` são tratados como metadados:
`_unidades` (mapa campo → unidade), `_qualidade` e `_timestamp`.

Para comparar o trabalho de cada ferramenta: no Node-RED, o modelo do equipamento é montado em código
(nó *Modelo UNS*). No HighByte, é declarado (Model + Instance). KPIs e alertas da linha (`…/LINHA_1`)
são publicados pelo Node-RED; no HighByte, eles podem ser feitos com um modelo `Linha` e expressões.

> Se publicar o objeto num subtópico como `.../Envasadora_1/tags`, o historiador também entende
> (`tags`, `data` e `valores` são tratados como sufixos).
