const path = require("path");
const http = require("http");
const crypto = require("crypto");
const express = require("express");
const { WebSocketServer } = require("ws");
const { Simulation } = require("./simulation");
const { startOpcUaServer } = require("./opcua-server");
const { UnsBridge } = require("./uns-bridge");
const { ASSETS, ESTADOS, PRODUTOS } = require("./model");

const env = (k, d) => (process.env[k] !== undefined && process.env[k] !== "" ? process.env[k] : d);

const HTTP_PORT = Number(env("PORT", 8080));
const OPCUA_PORT = Number(env("OPCUA_PORT", 4840));
const OPCUA_HOSTNAME = env("OPCUA_HOSTNAME", env("RAILWAY_PRIVATE_DOMAIN", ""));
const MQTT_URL = env("MQTT_URL", "mqtt://localhost:1883");
const UNS_SUBSCRIPTIONS = env("UNS_SUBSCRIPTIONS", "nodered/#,highbyte/#").split(",").map((s) => s.trim()).filter(Boolean);
const UNS_BASE = env("UNS_BASE", "unilever/UFS/LATAM/BRAZIL/PE/ICE/LINHA_1");
const CONTROL_PASSWORD = env("CONTROL_PASSWORD", "");
const AUTOSTART = env("SIM_AUTOSTART", "true") === "true";

const withHttps = (u) => (u && !/^https?:\/\//.test(u) ? `https://${u}` : u);
const LINKS = {
  nodered: withHttps(env("NODERED_URL", "")),
  grafana: withHttps(env("GRAFANA_URL", "")),
  highbyte: withHttps(env("HIGHBYTE_URL", "")),
  grafanaDashboard: env("GRAFANA_DASHBOARD_PATH", "/d/uns-linha-1/linha-1?orgId=1&kiosk&refresh=5s"),
};

async function main() {
  const sim = new Simulation();
  sim.begin();
  if (AUTOSTART) sim.start();

  let opc = { endpoint: null, sessions: () => 0 };
  try {
    opc = await startOpcUaServer(sim, { port: OPCUA_PORT, hostname: OPCUA_HOSTNAME });
    console.log(`[opcua] servidor ativo em ${opc.endpoint}`);
  } catch (err) {
    console.error("[opcua] falha ao iniciar:", err);
  }

  const uns = new UnsBridge({ url: MQTT_URL, subscriptions: UNS_SUBSCRIPTIONS });
  uns.start();

  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, "..", "public")));

  app.get("/healthz", (_req, res) => res.json({ ok: true }));

  const status = () => ({
    opcua: { endpoint: opc.endpoint, sessions: opc.sessions() },
    mqtt: { url: MQTT_URL.replace(/\/\/[^@]*@/, "//***@"), connected: uns.connected, messages: uns.msgCount, topics: uns.topics.size },
  });

  app.get("/api/config", (_req, res) => {
    res.json({
      links: LINKS,
      unsBase: UNS_BASE,
      subscriptions: UNS_SUBSCRIPTIONS,
      controlProtected: !!CONTROL_PASSWORD,
      estados: ESTADOS,
      produtos: PRODUTOS,
      assets: ASSETS.map((a) => ({ id: a.id, plc: a.plc, label: a.label, icon: a.icon })),
    });
  });

  app.get("/api/state", (_req, res) => res.json({ sim: sim.snapshot(), status: status() }));

  const checkPassword = (req, res, next) => {
    if (!CONTROL_PASSWORD) return next();
    const given = Buffer.from(String(req.get("x-control-password") || ""));
    const expected = Buffer.from(CONTROL_PASSWORD);
    if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) return next();
    res.status(401).json({ error: "Senha de controle inválida" });
  };

  app.post("/api/control", checkPassword, (req, res) => {
    const { action, ...args } = req.body || {};
    try {
      switch (action) {
        case "start": sim.start(); break;
        case "stop": sim.stop(); break;
        case "settings": sim.setSettings(args.settings || {}); break;
        case "assetMode": sim.setAssetMode(args.asset, args.mode); break;
        case "tag": sim.setTag(args.key, args.patch || {}); break;
        case "resetCounters": sim.resetCounters(); break;
        case "resetFaults": sim.resetFaults(); break;
        case "scenario": sim.scenario(args.name); break;
        case "clearUns": uns.clear(); broadcast({ type: "unsReset", data: {} }); break;
        case "auth": break; // só valida a senha
        default: throw new Error(`Ação desconhecida: ${action}`);
      }
      const snap = sim.snapshot();
      broadcast({ type: "sim", data: snap });
      res.json({ ok: true, sim: snap });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });

  function broadcast(obj) {
    const msg = JSON.stringify(obj);
    for (const c of wss.clients) if (c.readyState === 1) c.send(msg);
  }

  wss.on("connection", (ws) => {
    ws.send(JSON.stringify({ type: "sim", data: sim.snapshot() }));
    ws.send(JSON.stringify({ type: "status", data: status() }));
    ws.send(JSON.stringify({ type: "unsReset", data: uns.snapshot() }));
  });

  sim.on("tick", () => broadcast({ type: "sim", data: sim.snapshot() }));
  uns.on("diff", (diff) => broadcast({ type: "uns", data: diff }));
  setInterval(() => broadcast({ type: "status", data: status() }), 2000);

  server.listen(HTTP_PORT, () => console.log(`[http] página em http://localhost:${HTTP_PORT}`));

  const shutdown = async () => {
    console.log("encerrando...");
    try { await opc.server?.shutdown(500); } catch {}
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
