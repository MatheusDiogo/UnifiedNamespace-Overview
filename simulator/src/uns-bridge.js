// Assina o broker MQTT (o UNS) e mantém o último valor de cada tópico,
// para a página mostrar a árvore do UNS em tempo real.

const mqtt = require("mqtt");
const { EventEmitter } = require("events");

const MAX_TOPICS = 3000;
const MAX_PAYLOAD = 4000;

class UnsBridge extends EventEmitter {
  constructor({ url, subscriptions }) {
    super();
    this.url = url;
    this.subscriptions = subscriptions;
    this.topics = new Map(); // topic -> { payload, retained, ts, count }
    this.pending = new Map();
    this.connected = false;
    this.msgCount = 0;
  }

  start() {
    if (!this.url) return;
    this.client = mqtt.connect(this.url, {
      clientId: `uns-explorer-${Math.random().toString(16).slice(2, 8)}`,
      reconnectPeriod: 3000,
      connectTimeout: 10000,
    });
    this.client.on("connect", () => {
      this.connected = true;
      this.client.subscribe(this.subscriptions, { qos: 0 });
      this.emit("status");
    });
    this.client.on("close", () => {
      if (this.connected) {
        this.connected = false;
        this.emit("status");
      }
    });
    this.client.on("error", (err) => console.warn("[mqtt]", err.message));
    this.client.on("message", (topic, buf, packet) => {
      this.msgCount++;
      if (!this.topics.has(topic) && this.topics.size >= MAX_TOPICS) return;
      let payload = buf.toString("utf8");
      if (payload.length > MAX_PAYLOAD) payload = payload.slice(0, MAX_PAYLOAD) + "…";
      const prev = this.topics.get(topic);
      const entry = { payload, retained: !!packet.retain, ts: Date.now(), count: (prev?.count || 0) + 1 };
      this.topics.set(topic, entry);
      this.pending.set(topic, entry);
    });
    // envia as mudanças em lote para a página
    setInterval(() => {
      if (this.pending.size === 0) return;
      const diff = Object.fromEntries(this.pending);
      this.pending.clear();
      this.emit("diff", diff);
    }, 500);
  }

  snapshot() {
    return Object.fromEntries(this.topics);
  }

  clear() {
    this.topics.clear();
    this.pending.clear();
  }
}

module.exports = { UnsBridge };
