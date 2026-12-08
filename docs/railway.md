# Deploy no Railway

São 6 serviços num único projeto Railway, todos a partir deste repositório (monorepo).
Cada serviço aponta para uma pasta (**Settings → Source → Root Directory**) e o Railway
detecta o `Dockerfile` dela.

| Serviço       | Root Directory | Porta pública | Volume                              | Observação |
|---------------|----------------|---------------|-------------------------------------|------------|
| `mosquitto`   | `/mosquitto`   | nenhuma       | –                                   | Só rede privada |
| `simulator`   | `/simulator`   | **8080**      | –                                   | Página + OPC UA (4840 na rede privada) |
| `timescaledb` | `/timescaledb` | nenhuma       | `/var/lib/postgresql/data`          | |
| `nodered`     | `/nodered`     | **1880**      | `/data`                             | |
| `grafana`     | `/grafana`     | **3000**      | – (tudo é provisionado)             | |
| `highbyte`    | `/highbyte`    | **45245**     | `/usr/local/highbyte/appData`       | ≥ 2 GB de RAM |

> **Use exatamente esses nomes de serviço.** As variáveis abaixo usam referências como
> `${{mosquitto.RAILWAY_PRIVATE_DOMAIN}}`, que dependem do nome. Se mudar um nome, ajuste as referências.

## 1. Criar o projeto

1. Suba este repositório no GitHub.
2. No Railway: **New Project → Deploy from GitHub repo** e escolha o repositório. Isso cria o primeiro serviço.
   Renomeie-o para `mosquitto` e defina **Root Directory** `/mosquitto`.
3. Para os demais: **+ Create → GitHub Repo** (o mesmo repositório), renomeie e defina o Root Directory de cada um.
4. Para cada serviço com porta pública: **Settings → Networking → Generate Domain** e informe a porta da tabela.
5. Para cada serviço com volume: clique com o botão direito no serviço → **Attach volume** e informe o caminho de montagem.

A ordem de subida não importa: todos os clientes (Node-RED, simulador, HighByte) reconectam sozinhos.

## 2. Variáveis de cada serviço

Cole em **Variables → Raw Editor** de cada serviço.

### `mosquitto`
Nenhuma variável.

### `simulator`
```env
MQTT_URL=mqtt://${{mosquitto.RAILWAY_PRIVATE_DOMAIN}}:1883
NODERED_URL=https://${{nodered.RAILWAY_PUBLIC_DOMAIN}}
GRAFANA_URL=https://${{grafana.RAILWAY_PUBLIC_DOMAIN}}
# Senha para alterar a simulação. Sem ela, qualquer pessoa com o link pode mexer na linha.
CONTROL_PASSWORD=troque-esta-senha
```
O servidor OPC UA usa automaticamente `RAILWAY_PRIVATE_DOMAIN` como hostname do endpoint
(`opc.tcp://simulator.railway.internal:4840/UA/LINHA_1`).

### `timescaledb`
```env
POSTGRES_USER=postgres
POSTGRES_PASSWORD=${{secret(32)}}
```

### `nodered`
```env
# O Railway injeta PORT=8080; fixamos 1880 para bater com a porta do domínio público
PORT=1880
NODE_RED_USERNAME=admin
NODE_RED_PASSWORD=troque-esta-senha
NODE_RED_CREDENTIAL_SECRET=${{secret(32)}}
OPCUA_ENDPOINT=opc.tcp://${{simulator.RAILWAY_PRIVATE_DOMAIN}}:4840/UA/LINHA_1
MQTT_HOST=${{mosquitto.RAILWAY_PRIVATE_DOMAIN}}
PGHOST=${{timescaledb.RAILWAY_PRIVATE_DOMAIN}}
PGUSER=${{timescaledb.POSTGRES_USER}}
PGPASSWORD=${{timescaledb.POSTGRES_PASSWORD}}
```
Opcionais: `UNS_PREFIX` (padrão `nodered`; vazio publica direto em `unilever/...`), `UNS_BASE`,
`UNS_LINE`, `OEE_TAXA_IDEAL` (padrão 150 potes/min), `NODE_RED_ANONYMOUS_READ=false`
(desliga a visualização sem login) e `FLOWS_RESET=true` (veja abaixo).

### `grafana`
```env
GF_SECURITY_ADMIN_PASSWORD=troque-esta-senha
GF_SERVER_ROOT_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
PGHOST=${{timescaledb.RAILWAY_PRIVATE_DOMAIN}}
PGUSER=${{timescaledb.POSTGRES_USER}}
PGPASSWORD=${{timescaledb.POSTGRES_PASSWORD}}
```

### `highbyte`
Nenhuma variável obrigatória (`ACCEPT_EULA=Y` já está no Dockerfile). Em **Settings → Resources**,
deixe pelo menos 2 GB de memória. A configuração do HighByte é feita pela UI: veja [highbyte.md](highbyte.md).

## 3. Conferir

1. Abra o domínio do `simulator`. As pílulas **WS**, **OPC UA** e **MQTT** no topo devem ficar verdes.
   O contador do OPC UA mostra quantos clientes estão conectados (Node-RED = 1, HighByte = +1).
2. Aba **UNS Explorer**: a árvore `nodered/unilever/UFS/LATAM/BRAZIL/PE/ICE/LINHA_1/...` aparece em segundos.
3. Aba **Node-RED**: os flows aparecem em modo leitura. Para editar, faça login (canto superior direito).
4. Aba **Grafana**: o dashboard *LINHA_1 · Sorvete (UNS)* começa a encher (janela de 30 min).

## Detalhes e problemas comuns

- **Flows do Node-RED não atualizam depois de um push.** Os flows ficam no volume `/data`, que é copiado
  da imagem só na primeira partida, para não apagar o que você editou no editor. Para forçar os flows do
  repositório, defina `FLOWS_RESET=true`, faça redeploy e depois **remova** a variável.
- **Node-RED com erro de conexão OPC UA.** O nó tenta de novo a cada 30 s (inject "assinar tags").
  Confirme `OPCUA_ENDPOINT` e se o `simulator` está no ar.
- **Grafana vazio.** Na aba Node-RED, flow *2 · UNS → Historiador*, o nó `CREATE uns_history` deve mostrar
  um contador; se o debug `erro SQL` mostrar algo, confira `PG*` e a senha do `timescaledb`.
- **502 / “Application failed to respond”.** A porta do domínio (Settings → Networking) precisa ser a
  mesma em que o serviço escuta. Confira no log: o Node-RED mostra `Server now running at http://…:PORTA/`.
  Sem `PORT=1880` nas variáveis, o Railway injeta `PORT=8080` e o Node-RED sobe na 8080.
- **Rede privada.** Os serviços se falam por `*.railway.internal` (IPv6). Todos os servidores deste
  repositório escutam em todas as interfaces. Nada além da página, do Node-RED, do Grafana e do HighByte
  fica exposto na internet.
- **Custo.** O HighByte (Java) é o serviço mais pesado. Fora dos ensaios e da apresentação, dá para remover
  o deployment ativo dele (a configuração continua no volume) e fazer redeploy antes de usar.
