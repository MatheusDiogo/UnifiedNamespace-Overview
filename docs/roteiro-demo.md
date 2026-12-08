# Roteiro da parte prática (~15 min)

Tudo acontece na página do simulador; as outras ferramentas estão nas abas.

**Antes de entrar na sala:** abra a página, digite a senha de controle uma vez (clique em qualquer
botão), faça login no Node-RED dentro da aba e clique **Zerar contadores** + **Limpar falhas**.

| # | Aba | O que fazer | O que dizer |
|---|-----|-------------|-------------|
| 1 | Slides | Mostrar o desenho da arquitetura (README) | Chão de fábrica → OPC UA → ETL → UNS → consumidores. Sem integração ponto a ponto. |
| 2 | Simulação | **Ligar linha**; mostrar os 6 equipamentos | Uma linha de sorvete da planta PE. Cada equipamento é uma pasta no "CLP". |
| 3 | Simulação | Rolar até a tabela de tags | O CLP fala `ENV01.CNT_OK`. Ninguém fora da automação sabe o que é isso. |
| 4 | UNS Explorer | Clicar em `nodered/unilever/.../LINHA_1/Envasadora_1` | Um equipamento = um tópico, com as variáveis nomeadas, unidades, qualidade e timestamp, na hierarquia ISA-95. Esse é o UNS. |
| 5 | Node-RED | Abrir o flow 1 | Quatro nós: assinar, mapear, contextualizar, publicar. O nó *Modelo UNS* monta o JSON de cada equipamento e o da linha (`…/LINHA_1`): OEE, desvios e alertas são calculados *a partir do UNS* e publicados de volta nele. |
| 6 | Simulação | Cenário **Falha no freezer** | A linha inteira para (AGUARDANDO). |
| 7 | UNS Explorer / Grafana | Ver `Freezer_1` com `"Estado_Texto": "FALHA"`, o alerta CRÍTICO no JSON da `LINHA_1`, a faixa vermelha no timeline e o OEE caindo | Qualquer consumidor (MES, manutenção, BI) recebeu o evento ao mesmo tempo. |
| 8 | Simulação | Cenário **Perda de comunicação** | A qualidade OPC UA vira BAD, e o UNS carrega essa informação (`"quality":"BAD"`) em vez de mentir. |
| 9 | Simulação / Grafana | Cenário **Drift no overrun** (veja o desvio em “Processo × setpoint”) | O sensor "mente" +18 %: o refugo sobe e o OEE (qualidade) cai. Dado contextualizado ajuda a achar a causa. |
| 10 | HighByte (outra aba do navegador) | Mostrar modelo + instância + pipeline | A mesma origem, com outra abordagem: modelagem primeiro, um objeto por equipamento. |
| 11 | UNS Explorer | Clicar num equipamento `nodered/...`: o painel mostra o equivalente em `highbyte/...` | Mesmo formato, construído de dois jeitos: código (Node-RED) × modelagem declarativa (HighByte). |
| 12 | Grafana | Linha “Node-RED × HighByte” | Mesma variável pelas duas ferramentas, latência e volume de mensagens. |

## Node-RED × HighByte (para o slide de comparação)

| | Node-RED | HighByte Intelligence Hub |
|---|---|---|
| Licença | Open source (Apache 2.0) | Comercial (trial disponível) |
| Abordagem | Fluxos e código (JavaScript) | Modelagem (models/instances) sem código |
| Modelagem de ativos | Manual, por convenção | Nativa, com reuso de modelos |
| Curva de aprendizado | Baixa para quem programa | Baixa para quem é de OT/dados |
| Governança / escala | Depende de disciplina e do versionamento dos flows | Centralizada, pensada para muitos sites |
| Flexibilidade | Altíssima (qualquer lógica) | Alta dentro do paradigma de DataOps |
| Suporte | Comunidade / FlowFuse | Fabricante |

## Ideias para perguntas da plateia

- *Por que retain?* Quem assina agora recebe o último estado na hora, sem esperar a próxima mudança.
- *E se o broker cair?* O Node-RED republica o JSON de cada equipamento a cada 10 s (heartbeat).
- *Um tópico por tag ou por equipamento?* Os dois são usados. Por equipamento dá uma fotografia consistente do ativo (um timestamp só); por tag permite assinar uma variável isolada.
- *Precisa ser MQTT?* É o padrão de fato para UNS (leve, pub/sub, hierárquico). Sparkplug B é uma variação com payload padronizado.
