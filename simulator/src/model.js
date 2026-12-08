// Modelo da LINHA_1 (sorvete) — Unilever UFS · LATAM · BRAZIL · PE · ICE
//
// Cada ativo é exposto no servidor OPC UA com nomes "de CLP" (ex.: ENV01.VEL_ATUAL),
// propositalmente diferentes dos nomes do UNS. O trabalho de mapear
// "tag de CLP" -> "tópico contextualizado no UNS" é do ETL (Node-RED / HighByte).

const ESTADOS = {
  0: "PARADO",
  1: "PRODUZINDO",
  2: "FALHA",
  3: "SETUP",
  4: "AGUARDANDO",
};

const PRODUTOS = [
  "Sorvete Creme 1,5L",
  "Sorvete Napolitano 1,5L",
  "Sorvete Chocolate 1,5L",
  "Sorvete Flocos 1,5L",
];

// type: tipo OPC UA (Double | Int32 | String)
// noise: desvio padrão do ruído base (unidades da tag), multiplicado pelo fator de ruído da UI
const ASSETS = [
  {
    id: "Pasteurizador_1",
    plc: "PAST01",
    label: "Pasteurizador",
    icon: "🔥",
    tags: [
      { plc: "TT_PAST", name: "Temperatura", unit: "°C", type: "Double", noise: 0.15, decimals: 1, desc: "Temperatura de pasteurização da calda" },
      { plc: "FT_VAZAO", name: "Vazao", unit: "L/h", type: "Double", noise: 25, decimals: 0, desc: "Vazão de calda" },
      { plc: "PT_PRESSAO", name: "Pressao", unit: "bar", type: "Double", noise: 0.03, decimals: 2, desc: "Pressão de homogeneização" },
      { plc: "SP_TT_PAST", name: "Temperatura_SP", unit: "°C", type: "Double", decimals: 1, sp: true, desc: "Setpoint da temperatura de pasteurização" },
      { plc: "ESTADO", name: "Estado", unit: "", type: "Int32", desc: "Estado do equipamento (0..4)" },
    ],
  },
  {
    id: "Freezer_1",
    plc: "FRZ01",
    label: "Freezer contínuo",
    icon: "❄️",
    tags: [
      { plc: "TT_SAIDA", name: "Temperatura_Saida", unit: "°C", type: "Double", noise: 0.08, decimals: 2, desc: "Temperatura de extrusão do sorvete" },
      { plc: "OVERRUN", name: "Overrun", unit: "%", type: "Double", noise: 0.6, decimals: 1, desc: "Incorporação de ar" },
      { plc: "SPD_DASHER", name: "Velocidade_Dasher", unit: "rpm", type: "Double", noise: 2, decimals: 0, desc: "Rotação do batedor (dasher)" },
      { plc: "IT_MOTOR", name: "Corrente_Motor", unit: "A", type: "Double", noise: 0.4, decimals: 1, desc: "Corrente do motor principal" },
      { plc: "SP_TT_SAIDA", name: "Temperatura_Saida_SP", unit: "°C", type: "Double", decimals: 1, sp: true, desc: "Setpoint da temperatura de extrusão" },
      { plc: "SP_OVERRUN", name: "Overrun_SP", unit: "%", type: "Double", decimals: 0, sp: true, desc: "Setpoint de overrun" },
      { plc: "ESTADO", name: "Estado", unit: "", type: "Int32", desc: "Estado do equipamento (0..4)" },
    ],
  },
  {
    id: "Envasadora_1",
    plc: "ENV01",
    label: "Envasadora",
    icon: "🥫",
    tags: [
      { plc: "VEL_ATUAL", name: "Velocidade", unit: "potes/min", type: "Double", noise: 0.8, decimals: 1, desc: "Velocidade de envase" },
      { plc: "CNT_OK", name: "Contador_Produzido", unit: "potes", type: "Int32", desc: "Potes bons produzidos" },
      { plc: "CNT_REJ", name: "Contador_Rejeitado", unit: "potes", type: "Int32", desc: "Potes rejeitados" },
      { plc: "WT_MEDIO", name: "Peso_Medio", unit: "g", type: "Double", noise: 2.5, decimals: 1, desc: "Peso médio dos potes" },
      { plc: "PRODUTO", name: "Produto", unit: "", type: "String", desc: "SKU em produção" },
      { plc: "SP_VEL", name: "Velocidade_SP", unit: "potes/min", type: "Double", decimals: 0, sp: true, desc: "Setpoint de velocidade da linha" },
      { plc: "SP_PESO", name: "Peso_Medio_SP", unit: "g", type: "Double", decimals: 0, sp: true, desc: "Peso alvo do pote" },
      { plc: "ESTADO", name: "Estado", unit: "", type: "Int32", desc: "Estado do equipamento (0..4)" },
    ],
  },
  {
    id: "Tunel_Endurecimento_1",
    plc: "TUN01",
    label: "Túnel de endurecimento",
    icon: "🧊",
    tags: [
      { plc: "TT_AMB", name: "Temperatura", unit: "°C", type: "Double", noise: 0.2, decimals: 1, desc: "Temperatura do ar no túnel" },
      { plc: "VEL_ESTEIRA", name: "Velocidade_Esteira", unit: "m/min", type: "Double", noise: 0.02, decimals: 2, desc: "Velocidade da esteira" },
      { plc: "SP_TT_AMB", name: "Temperatura_SP", unit: "°C", type: "Double", decimals: 0, sp: true, desc: "Setpoint da temperatura do túnel" },
      { plc: "ESTADO", name: "Estado", unit: "", type: "Int32", desc: "Estado do equipamento (0..4)" },
    ],
  },
  {
    id: "Embaladora_1",
    plc: "EMB01",
    label: "Embaladora",
    icon: "📦",
    tags: [
      { plc: "VEL_ATUAL", name: "Velocidade", unit: "caixas/min", type: "Double", noise: 0.15, decimals: 1, desc: "Caixas fechadas por minuto" },
      { plc: "CNT_CX", name: "Contador_Caixas", unit: "caixas", type: "Int32", desc: "Caixas produzidas (6 potes)" },
      { plc: "NIVEL_FILME", name: "Nivel_Filme", unit: "%", type: "Double", noise: 0, decimals: 1, desc: "Nível da bobina de filme" },
      { plc: "ESTADO", name: "Estado", unit: "", type: "Int32", desc: "Estado do equipamento (0..4)" },
    ],
  },
  {
    id: "Robo_1",
    plc: "ROB01",
    label: "Robô paletizador",
    icon: "🦾",
    tags: [
      { plc: "CNT_CICLOS", name: "Ciclos", unit: "ciclos", type: "Int32", desc: "Ciclos de pick & place" },
      { plc: "T_CICLO", name: "Tempo_Ciclo", unit: "s", type: "Double", noise: 0.05, decimals: 2, desc: "Tempo do último ciclo" },
      { plc: "CNT_PALETES", name: "Paletes_Completos", unit: "paletes", type: "Int32", desc: "Paletes fechados (48 caixas)" },
      { plc: "TQ_J1", name: "Torque_J1", unit: "%", type: "Double", noise: 1.2, decimals: 1, desc: "Torque da junta 1" },
      { plc: "ESTADO", name: "Estado", unit: "", type: "Int32", desc: "Estado do equipamento (0..4)" },
    ],
  },
];

const PLC_NAME = "PLC_LINHA_1";

function nodeIdOf(asset, tag) {
  return `ns=1;s=${asset.plc}.${tag.plc}`;
}

module.exports = { ASSETS, ESTADOS, PRODUTOS, PLC_NAME, nodeIdOf };
