// Motor de simulação da LINHA_1.
// Linha em série: Pasteurizador -> Freezer -> Envasadora -> Túnel -> Embaladora -> Robô.
// Se qualquer equipamento não estiver produzindo, a linha inteira deixa de produzir
// (os demais ficam em AGUARDANDO).

const { EventEmitter } = require("events");
const { ASSETS, PRODUTOS, nodeIdOf } = require("./model");

const CAIXA_POTES = 6;
const PALETE_CAIXAS = 48;

function gauss() {
  // Box-Muller
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function lag(current, target, dt, tau) {
  if (tau <= 0) return target;
  return current + (target - current) * (1 - Math.exp(-dt / tau));
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

class Simulation extends EventEmitter {
  constructor() {
    super();
    this.settings = {
      velocidade: 120, // potes/min
      tempPasteurizacao: 82, // °C
      tempFreezer: -5.5, // °C (saída do freezer)
      overrun: 100, // %
      pesoAlvo: 750, // g
      tempTunel: -35, // °C
      refugo: 1.5, // %
      produto: PRODUTOS[0],
      intervaloMs: 1000,
    };
    this.running = false;
    this.timer = null;
    this.events = []; // eventos temporizados (cenários)
    this.log = [];

    // estado dos ativos
    this.assets = {};
    for (const a of ASSETS) {
      this.assets[a.id] = { mode: "auto" }; // auto | falha | setup | parado
    }

    // estado das tags
    this.tags = {};
    for (const a of ASSETS) {
      for (const t of a.tags) {
        const key = `${a.id}.${t.name}`;
        this.tags[key] = {
          key,
          asset: a.id,
          name: t.name,
          plc: `${a.plc}.${t.plc}`,
          nodeId: nodeIdOf(a, t),
          unit: t.unit,
          type: t.type,
          decimals: t.decimals ?? 0,
          baseNoise: t.noise ?? 0,
          sp: !!t.sp,
          noiseFactor: 1, // multiplicador do ruído (UI)
          offset: 0, // desvio/drift aplicado (UI)
          frozen: false, // sensor travado
          bad: false, // qualidade BAD
          process: 0, // valor "verdadeiro" do processo
          value: t.type === "String" ? "" : 0, // valor publicado
          quality: "GOOD",
          ts: new Date(),
        };
      }
    }

    // valores iniciais do processo (linha parada, ambiente)
    this._p("Pasteurizador_1.Temperatura", 25);
    this._p("Freezer_1.Temperatura_Saida", 4);
    this._p("Freezer_1.Overrun", 0);
    this._p("Envasadora_1.Peso_Medio", 0);
    this._p("Envasadora_1.Produto", this.settings.produto);
    this._p("Tunel_Endurecimento_1.Temperatura", -10);
    this._p("Embaladora_1.Nivel_Filme", 100);
    this._p("Robo_1.Tempo_Ciclo", 0);
    this._acc = { potes: 0, rej: 0, caixas: 0, ciclos: 0 };
    this._syncSetpoints();
    this._publishAll();
  }

  // setpoints também são tags do CLP (o ETL leva ao UNS para comparar PV x SP)
  _syncSetpoints() {
    const s = this.settings;
    this._p("Pasteurizador_1.Temperatura_SP", s.tempPasteurizacao);
    this._p("Freezer_1.Temperatura_Saida_SP", s.tempFreezer);
    this._p("Freezer_1.Overrun_SP", s.overrun);
    this._p("Envasadora_1.Velocidade_SP", s.velocidade);
    this._p("Envasadora_1.Peso_Medio_SP", s.pesoAlvo);
    this._p("Tunel_Endurecimento_1.Temperatura_SP", s.tempTunel);
  }

  // ---------- API ----------

  // o relógio da simulação roda sempre; "running" liga/desliga a linha
  begin() {
    if (!this.timer) this._schedule();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._addLog("Linha LIGADA");
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this._addLog("Linha DESLIGADA");
  }

  _schedule() {
    if (this.timer) clearInterval(this.timer);
    this._last = Date.now();
    this.timer = setInterval(() => this.tick(), this.settings.intervaloMs);
  }

  setSettings(patch) {
    const s = this.settings;
    const num = (k, min, max) => {
      if (patch[k] !== undefined && patch[k] !== null && patch[k] !== "") {
        const v = Number(patch[k]);
        if (!Number.isNaN(v)) s[k] = clamp(v, min, max);
      }
    };
    num("velocidade", 0, 250);
    num("tempPasteurizacao", 60, 95);
    num("tempFreezer", -9, -2);
    num("overrun", 0, 150);
    num("pesoAlvo", 300, 2000);
    num("tempTunel", -45, -15);
    num("refugo", 0, 50);
    if (patch.produto && typeof patch.produto === "string") {
      s.produto = patch.produto.slice(0, 60);
      this._p("Envasadora_1.Produto", s.produto);
    }
    const oldInterval = s.intervaloMs;
    num("intervaloMs", 200, 10000);
    if (s.intervaloMs !== oldInterval && this.timer) this._schedule();
    this._syncSetpoints();
    this._addLog(`Configuração alterada: ${Object.keys(patch).join(", ")}`);
  }

  setAssetMode(assetId, mode) {
    if (!this.assets[assetId]) throw new Error(`Ativo desconhecido: ${assetId}`);
    if (!["auto", "falha", "setup", "parado"].includes(mode)) throw new Error(`Modo inválido: ${mode}`);
    this.assets[assetId].mode = mode;
    this._addLog(`${assetId} -> ${mode.toUpperCase()}`);
  }

  setTag(key, patch) {
    const t = this.tags[key];
    if (!t) throw new Error(`Tag desconhecida: ${key}`);
    if (patch.noiseFactor !== undefined) t.noiseFactor = clamp(Number(patch.noiseFactor) || 0, 0, 20);
    if (patch.offset !== undefined) t.offset = Number(patch.offset) || 0;
    if (patch.frozen !== undefined) t.frozen = !!patch.frozen;
    if (patch.bad !== undefined) t.bad = !!patch.bad;
    this._addLog(`Tag ${key}: ${JSON.stringify(patch)}`);
  }

  resetCounters() {
    for (const k of ["Envasadora_1.Contador_Produzido", "Envasadora_1.Contador_Rejeitado", "Embaladora_1.Contador_Caixas", "Robo_1.Ciclos", "Robo_1.Paletes_Completos"]) {
      this._p(k, 0);
    }
    this._acc = { potes: 0, rej: 0, caixas: 0, ciclos: 0 };
    this._addLog("Contadores zerados");
  }

  resetFaults() {
    for (const id of Object.keys(this.assets)) this.assets[id].mode = "auto";
    for (const t of Object.values(this.tags)) {
      t.noiseFactor = 1;
      t.offset = 0;
      t.frozen = false;
      t.bad = false;
    }
    this.events = [];
    this._addLog("Falhas e injeções removidas");
  }

  scenario(name) {
    const now = Date.now();
    switch (name) {
      case "partida":
        this.resetFaults();
        this.start();
        break;
      case "falha_freezer":
        this.setAssetMode("Freezer_1", "falha");
        this.events.push({ at: now + 30000, run: () => this.setAssetMode("Freezer_1", "auto") });
        break;
      case "troca_sabor": {
        for (const id of Object.keys(this.assets)) this.assets[id].mode = "setup";
        const idx = (PRODUTOS.indexOf(this.settings.produto) + 1) % PRODUTOS.length;
        this.events.push({
          at: now + 20000,
          run: () => {
            this.setSettings({ produto: PRODUTOS[idx] });
            for (const id of Object.keys(this.assets)) this.assets[id].mode = "auto";
          },
        });
        this._addLog(`Troca de sabor iniciada -> ${PRODUTOS[idx]}`);
        break;
      }
      case "sensor_travado":
        this.setTag("Envasadora_1.Peso_Medio", { frozen: true });
        break;
      case "perda_comunicacao":
        for (const t of Object.values(this.tags)) if (t.asset === "Tunel_Endurecimento_1") t.bad = true;
        this.events.push({
          at: now + 20000,
          run: () => {
            for (const t of Object.values(this.tags)) if (t.asset === "Tunel_Endurecimento_1") t.bad = false;
            this._addLog("Comunicação do túnel restabelecida");
          },
        });
        this._addLog("Perda de comunicação com o túnel (20 s)");
        break;
      case "drift_overrun":
        this.setTag("Freezer_1.Overrun", { offset: 18 });
        break;
      case "parada":
        this.stop();
        break;
      default:
        throw new Error(`Cenário desconhecido: ${name}`);
    }
  }

  snapshot() {
    return {
      running: this.running,
      settings: this.settings,
      assets: Object.fromEntries(
        ASSETS.map((a) => [a.id, { mode: this.assets[a.id].mode, estado: this.tags[`${a.id}.Estado`].value }])
      ),
      tags: Object.values(this.tags).map((t) => ({
        key: t.key,
        asset: t.asset,
        name: t.name,
        plc: t.plc,
        nodeId: t.nodeId,
        unit: t.unit,
        type: t.type,
        sp: t.sp,
        value: t.value,
        quality: t.quality,
        noiseFactor: t.noiseFactor,
        offset: t.offset,
        frozen: t.frozen,
        bad: t.bad,
        ts: t.ts,
      })),
      log: this.log.slice(-30),
    };
  }

  // ---------- simulação ----------

  _p(key, v) {
    this.tags[key].process = v;
  }
  _g(key) {
    return this.tags[key].process;
  }

  _addLog(msg) {
    this.log.push({ ts: new Date().toISOString(), msg });
    if (this.log.length > 200) this.log.shift();
  }

  tick() {
    const nowMs = Date.now();
    const dt = Math.min(10, (nowMs - this._last) / 1000);
    this._last = nowMs;
    const s = this.settings;

    // eventos temporizados
    const due = this.events.filter((e) => e.at <= nowMs);
    this.events = this.events.filter((e) => e.at > nowMs);
    for (const e of due) e.run();

    // estado de cada ativo
    const own = {};
    for (const a of ASSETS) {
      const m = this.assets[a.id].mode;
      own[a.id] = !this.running ? 0 : m === "falha" ? 2 : m === "setup" ? 3 : m === "parado" ? 0 : 1;
    }
    const allProducing = Object.values(own).every((e) => e === 1);
    const estado = {};
    for (const a of ASSETS) estado[a.id] = own[a.id] === 1 && !allProducing ? 4 : own[a.id];
    for (const a of ASSETS) this._p(`${a.id}.Estado`, estado[a.id]);

    const potesMin = allProducing ? s.velocidade : 0; // vazão da linha
    const on = (id) => estado[id] === 1 || estado[id] === 4; // equipamento energizado
    const flowing = potesMin > 0;

    // Pasteurizador
    const pastT = estado.Pasteurizador_1 === 2 ? 68 : on("Pasteurizador_1") || estado.Pasteurizador_1 === 3 ? s.tempPasteurizacao : 25;
    this._p("Pasteurizador_1.Temperatura", lag(this._g("Pasteurizador_1.Temperatura"), pastT, dt, 25));
    const vazao = flowing ? (potesMin * 60 * 1.5) / (1 + s.overrun / 100) : 0;
    this._p("Pasteurizador_1.Vazao", lag(this._g("Pasteurizador_1.Vazao"), vazao, dt, 4));
    const pressao = flowing ? 3.5 + (vazao / 5400) * 0.5 : on("Pasteurizador_1") ? 1.2 : 0.1;
    this._p("Pasteurizador_1.Pressao", lag(this._g("Pasteurizador_1.Pressao"), pressao, dt, 3));

    // Freezer
    const frzOn = on("Freezer_1");
    const frzT = estado.Freezer_1 === 2 ? 1.5 : flowing ? s.tempFreezer : frzOn ? s.tempFreezer + 2 : 4;
    this._p("Freezer_1.Temperatura_Saida", lag(this._g("Freezer_1.Temperatura_Saida"), frzT, dt, 15));
    if (flowing) this._p("Freezer_1.Overrun", lag(this._g("Freezer_1.Overrun"), s.overrun, dt, 8));
    else if (!frzOn) this._p("Freezer_1.Overrun", lag(this._g("Freezer_1.Overrun"), 0, dt, 20));
    const dasher = frzOn ? 420 : 0;
    this._p("Freezer_1.Velocidade_Dasher", lag(this._g("Freezer_1.Velocidade_Dasher"), dasher, dt, 2));
    const corrente = this._g("Freezer_1.Velocidade_Dasher") > 10 ? 38 + Math.max(0, -this._g("Freezer_1.Temperatura_Saida") - 3) * 4 : 0;
    this._p("Freezer_1.Corrente_Motor", lag(this._g("Freezer_1.Corrente_Motor"), corrente, dt, 2));

    // Envasadora
    this._p("Envasadora_1.Velocidade", lag(this._g("Envasadora_1.Velocidade"), potesMin, dt, 3));
    const potesTick = (this._g("Envasadora_1.Velocidade") * dt) / 60;
    // refugo aumenta quando o overrun foge do alvo (peso fora de especificação)
    const overrunReal = this.tags["Freezer_1.Overrun"].process + this.tags["Freezer_1.Overrun"].offset;
    const desvioOverrun = Math.abs(overrunReal - s.overrun);
    const taxaRefugo = clamp(s.refugo / 100 + Math.max(0, desvioOverrun - 5) * 0.01, 0, 0.9);
    this._acc.potes += potesTick * (1 - taxaRefugo);
    this._acc.rej += potesTick * taxaRefugo;
    const novosOk = Math.floor(this._acc.potes);
    const novosRej = Math.floor(this._acc.rej);
    this._acc.potes -= novosOk;
    this._acc.rej -= novosRej;
    this._p("Envasadora_1.Contador_Produzido", this._g("Envasadora_1.Contador_Produzido") + novosOk);
    this._p("Envasadora_1.Contador_Rejeitado", this._g("Envasadora_1.Contador_Rejeitado") + novosRej);
    // peso varia com o overrun: mais ar = pote mais leve
    const peso = flowing ? s.pesoAlvo * (1 + s.overrun / 100) / (1 + overrunReal / 100) : this._g("Envasadora_1.Peso_Medio");
    this._p("Envasadora_1.Peso_Medio", lag(this._g("Envasadora_1.Peso_Medio"), peso, dt, 4));
    this._p("Envasadora_1.Produto", s.produto);

    // Túnel
    const tunT = estado.Tunel_Endurecimento_1 === 2 ? -18 : on("Tunel_Endurecimento_1") || estado.Tunel_Endurecimento_1 === 3 ? s.tempTunel : -10;
    this._p("Tunel_Endurecimento_1.Temperatura", lag(this._g("Tunel_Endurecimento_1.Temperatura"), tunT, dt, 45));
    this._p("Tunel_Endurecimento_1.Velocidade_Esteira", lag(this._g("Tunel_Endurecimento_1.Velocidade_Esteira"), flowing ? (2.4 * s.velocidade) / 120 : 0, dt, 2));

    // Embaladora (caixas a partir de potes bons)
    this._acc.caixas += novosOk / CAIXA_POTES;
    const novasCx = Math.floor(this._acc.caixas);
    this._acc.caixas -= novasCx;
    this._p("Embaladora_1.Contador_Caixas", this._g("Embaladora_1.Contador_Caixas") + novasCx);
    const cxMin = flowing ? (potesMin * (1 - taxaRefugo)) / CAIXA_POTES : 0;
    this._p("Embaladora_1.Velocidade", lag(this._g("Embaladora_1.Velocidade"), cxMin, dt, 3));
    let filme = this._g("Embaladora_1.Nivel_Filme") - novasCx * 0.08;
    if (filme < 3) {
      filme = 100;
      this._addLog("Embaladora_1: bobina de filme trocada");
    }
    this._p("Embaladora_1.Nivel_Filme", filme);

    // Robô (1 ciclo por caixa, palete a cada 48 caixas)
    if (novasCx > 0) {
      const ciclosAntes = this._g("Robo_1.Ciclos");
      const ciclos = ciclosAntes + novasCx;
      this._p("Robo_1.Ciclos", ciclos);
      const paletes = Math.floor(ciclos / PALETE_CAIXAS) - Math.floor(ciclosAntes / PALETE_CAIXAS);
      if (paletes > 0) this._p("Robo_1.Paletes_Completos", this._g("Robo_1.Paletes_Completos") + paletes);
      this._p("Robo_1.Tempo_Ciclo", 2.6 + Math.random() * 0.4);
    }
    const torque = on("Robo_1") ? (flowing ? 55 + 10 * Math.sin(nowMs / 1500) : 12) : 3;
    this._p("Robo_1.Torque_J1", lag(this._g("Robo_1.Torque_J1"), torque, dt, 1));

    this._syncSetpoints();
    this._publishAll();
    this.emit("tick", this);
  }

  // aplica ruído/offset/travamento/qualidade e gera o valor publicado
  _publishAll() {
    const now = new Date();
    for (const t of Object.values(this.tags)) {
      t.quality = t.bad ? "BAD" : "GOOD";
      if (t.frozen || t.bad) continue; // mantém último valor
      let v = t.process;
      if (t.type === "Double") {
        const noisy = v === 0 ? 0 : t.baseNoise * t.noiseFactor * gauss();
        v = Number((v + t.offset + noisy).toFixed(t.decimals + 1));
      } else if (t.type === "Int32") {
        v = Math.round(v + t.offset);
      }
      if (v !== t.value) t.ts = now;
      t.value = v;
    }
  }
}

module.exports = { Simulation };
