/* UNS Demo – front-end (vanilla JS) */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v, d = 1) => (typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: 0 }) : v ?? "—");

let CONFIG = null;
let SIM = null;
const UNS = new Map(); // topic -> {payload, retained, ts, count}
let selectedTopic = null;
const collapsed = new Set();
let unsFilter = "";

const ESTADO_TXT = { 0: "PARADO", 1: "PRODUZINDO", 2: "FALHA", 3: "SETUP", 4: "AGUARDANDO" };
const MODES = [
  ["auto", "Auto"],
  ["falha", "Falha"],
  ["setup", "Setup"],
  ["parado", "Parar"],
];
// [chave, rótulo, min, max, passo, unidade, grupo]
const SETTINGS = [
  ["tempPasteurizacao", "Temperatura", 70, 90, 0.5, "°C", "🔥 Pasteurizador_1"],
  ["tempFreezer", "Temp. de saída", -8, -3, 0.1, "°C", "❄️ Freezer_1"],
  ["overrun", "Overrun", 60, 130, 1, "%", "❄️ Freezer_1"],
  ["velocidade", "Velocidade", 0, 200, 5, "potes/min", "🥫 Envasadora_1"],
  ["pesoAlvo", "Peso alvo", 500, 1000, 10, "g", "🥫 Envasadora_1"],
  ["refugo", "Refugo base", 0, 20, 0.5, "%", "🥫 Envasadora_1"],
  ["tempTunel", "Temperatura", -45, -20, 1, "°C", "🧊 Tunel_Endurecimento_1"],
  ["intervaloMs", "Scan do CLP", 250, 5000, 250, "ms", "⚙️ Simulação"],
];

// ---------------- util ----------------
function toast(msg, err = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = `toast show${err ? " err" : ""}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = "toast"), 2500);
}

async function control(action, args = {}) {
  const headers = { "Content-Type": "application/json" };
  if (CONFIG?.controlProtected) {
    let pw = sessionStorage.getItem("ctrlpw");
    if (!pw) {
      pw = prompt("Senha de controle do simulador:");
      if (!pw) return;
      sessionStorage.setItem("ctrlpw", pw);
    }
    headers["x-control-password"] = pw;
  }
  const res = await fetch("/api/control", { method: "POST", headers, body: JSON.stringify({ action, ...args }) });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    sessionStorage.removeItem("ctrlpw");
    toast("Senha incorreta", true);
    return;
  }
  if (!res.ok) return toast(body.error || "Erro", true);
  if (body.sim) renderSim(body.sim);
}

// ---------------- tabs ----------------
function activateTab(name) {
  $$("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${name}`));
  const panel = $(`#tab-${name}`);
  if (panel?.dataset.embed && !panel.dataset.loaded) buildEmbed(panel);
  history.replaceState(null, "", `#${name}`);
}
$$("#tabs button").forEach((b) => b.addEventListener("click", () => activateTab(b.dataset.tab)));

function buildEmbed(panel) {
  const kind = panel.dataset.embed;
  const meta = {
    nodered: { title: "Node-RED: ETL OPC UA → UNS", env: "NODERED_URL", path: "" },
    grafana: { title: "Grafana: histórico do UNS (TimescaleDB)", env: "GRAFANA_URL", path: CONFIG.links.grafanaDashboard || "" },
  }[kind];
  const base = CONFIG.links[kind];
  panel.dataset.loaded = "1";
  if (!base) {
    panel.innerHTML = `<div class="card embed-missing"><h3>${esc(meta.title)}</h3>
      <p>URL não configurada. Defina a variável <code>${meta.env}</code> no serviço <b>simulator</b> (ex.: <code>https://\${{${kind}.RAILWAY_PUBLIC_DOMAIN}}</code>) e faça redeploy.</p></div>`;
    return;
  }
  const url = base.replace(/\/$/, "") + meta.path;
  panel.innerHTML = `<div class="embed-bar"><h3 style="margin:0">${esc(meta.title)}</h3>
      <div class="row">${meta.note ? `<span class="muted">${esc(meta.note)}</span>` : ""}
      <button class="btn ghost small" data-reload>recarregar</button>
      <a class="btn small" href="${esc(url)}" target="_blank" rel="noopener">abrir em nova aba ↗</a></div></div>
    <iframe class="embed-frame" src="${esc(url)}" allow="clipboard-read; clipboard-write; fullscreen"></iframe>`;
  $("[data-reload]", panel).addEventListener("click", () => ($("iframe", panel).src = url));
}

// ---------------- simulação ----------------
function buildLine() {
  $("#line").innerHTML = CONFIG.assets
    .map(
      (a) => `<div class="asset st-0" id="as-${a.id}">
        <div class="asset-head"><div><div class="asset-name">${a.icon} ${esc(a.label)}</div><div class="asset-id mono">${a.id} · ${a.plc}</div></div>
        <span class="badge" data-badge>—</span></div>
        <div class="asset-vals" data-vals></div>
        <div class="modes">${MODES.map(([m, l]) => `<button data-asset="${a.id}" data-mode="${m}">${l}</button>`).join("")}</div>
      </div>`
    )
    .join("");
  $$("#line .modes button").forEach((b) => b.addEventListener("click", () => control("assetMode", { asset: b.dataset.asset, mode: b.dataset.mode })));
}

function buildSettings() {
  const f = $("#settingsForm");
  const groups = [];
  for (const s of SETTINGS) {
    let g = groups.find((x) => x.name === s[6]);
    if (!g) groups.push((g = { name: s[6], items: [] }));
    g.items.push(s);
  }
  f.innerHTML = groups
    .map(
      (g) => `<div class="set-group"><h4>${esc(g.name)}</h4>${g.items
        .map(
          ([k, l, min, max, step]) => `<div class="set-row"><label for="set-${k}">${l}</label>
          <input type="range" id="set-${k}" name="${k}" min="${min}" max="${max}" step="${step}" />
          <output id="out-${k}"></output></div>`
        )
        .join("")}${
        g.name.includes("Envasadora")
          ? `<div class="set-row"><label for="set-produto">Produto (SKU)</label>
          <select id="set-produto" name="produto">${CONFIG.produtos.map((p) => `<option>${esc(p)}</option>`).join("")}</select></div>`
          : ""
      }</div>`
    )
    .join("");
  for (const [k, , , , , u] of SETTINGS) {
    const inp = $(`#set-${k}`);
    inp.addEventListener("input", () => ($(`#out-${k}`).textContent = `${fmt(Number(inp.value))} ${u}`));
    inp.addEventListener("change", () => control("settings", { settings: { [k]: Number(inp.value) } }));
  }
  $("#set-produto").addEventListener("change", (e) => control("settings", { settings: { produto: e.target.value } }));
}

function buildTagTable(sim) {
  const tbody = $("#tagTable tbody");
  let html = "";
  let lastAsset = null;
  for (const t of sim.tags) {
    if (t.asset !== lastAsset) {
      lastAsset = t.asset;
      html += `<tr class="group"><td colspan="8">${esc(t.asset)}</td></tr>`;
    }
    const isNum = t.type !== "String" && !t.sp; // setpoints: só leitura (mude pelos sliders)
    html += `<tr data-key="${t.key}">
      <td class="mono">${esc(t.nodeId)}</td>
      <td>${esc(t.name)} <span class="muted">${esc(t.unit)}</span></td>
      <td class="num mono" data-v></td>
      <td><span class="q" data-q></span></td>
      <td>${t.type === "Double" && !t.sp ? `<input type="range" min="0" max="10" step="0.5" data-ctl="noiseFactor" /><span class="nf" data-nf></span>` : ""}</td>
      <td>${isNum ? `<input type="number" step="any" data-ctl="offset" />` : ""}</td>
      <td><input type="checkbox" data-ctl="frozen" /></td>
      <td><input type="checkbox" data-ctl="bad" /></td>
    </tr>`;
  }
  tbody.innerHTML = html;
  $$("[data-ctl]", tbody).forEach((el) => {
    const key = el.closest("tr").dataset.key;
    const ctl = el.dataset.ctl;
    if (ctl === "noiseFactor") el.addEventListener("input", () => (el.nextElementSibling.textContent = `${el.value}×`));
    el.addEventListener("change", () => {
      const value = el.type === "checkbox" ? el.checked : Number(el.value);
      control("tag", { key, patch: { [ctl]: value } });
    });
  });
}

function renderSim(sim) {
  SIM = sim;
  const tags = Object.fromEntries(sim.tags.map((t) => [t.key, t]));
  const v = (k) => tags[k]?.value;

  // botão e KPIs
  const btn = $("#btnRun");
  btn.textContent = sim.running ? "⏹ Desligar linha" : "▶ Ligar linha";
  btn.className = `btn big ${sim.running ? "stop" : "run"}`;
  $("#kVel").textContent = fmt(v("Envasadora_1.Velocidade"), 0);
  $("#kOk").textContent = fmt(v("Envasadora_1.Contador_Produzido"), 0);
  $("#kRej").textContent = fmt(v("Envasadora_1.Contador_Rejeitado"), 0);
  $("#kCx").textContent = fmt(v("Embaladora_1.Contador_Caixas"), 0);
  $("#kPal").textContent = fmt(v("Robo_1.Paletes_Completos"), 0);
  $("#kProd").textContent = v("Envasadora_1.Produto") || "—";

  // cards da linha
  if (!$("#line").children.length) buildLine();
  for (const a of CONFIG.assets) {
    const card = $(`#as-${a.id}`);
    const st = sim.assets[a.id];
    card.className = `asset st-${st.estado}`;
    const badge = $("[data-badge]", card);
    badge.textContent = ESTADO_TXT[st.estado] || st.estado;
    $$(".modes button", card).forEach((b) => b.classList.toggle("sel", b.dataset.mode === st.mode));
    $("[data-vals]", card).innerHTML = sim.tags
      .filter((t) => t.asset === a.id && t.name !== "Estado" && t.name !== "Produto" && !t.sp)
      .map((t) => {
        const sp = tags[`${t.key}_SP`];
        return `<div><span title="${esc(t.name)}">${esc(t.name.replace(/_/g, " "))}</span><b class="${t.quality !== "GOOD" ? "q-bad" : ""}">${fmt(t.value)} ${esc(t.unit)}${sp ? `<span class="sp">SP ${fmt(sp.value)}</span>` : ""}</b></div>`;
      })
      .join("");
  }

  // setpoints (não sobrescreve o que o usuário está mexendo)
  for (const [k, , , , , u] of SETTINGS) {
    const inp = $(`#set-${k}`);
    if (inp && document.activeElement !== inp) {
      inp.value = sim.settings[k];
      $(`#out-${k}`).textContent = `${fmt(sim.settings[k])} ${u}`;
    }
  }
  const sel = $("#set-produto");
  if (sel && document.activeElement !== sel) {
    if (![...sel.options].some((o) => o.value === sim.settings.produto)) sel.add(new Option(sim.settings.produto));
    sel.value = sim.settings.produto;
  }

  // tabela de tags
  const tbody = $("#tagTable tbody");
  if (!tbody.children.length) buildTagTable(sim);
  for (const t of sim.tags) {
    const tr = tbody.querySelector(`tr[data-key="${CSS.escape(t.key)}"]`);
    if (!tr) continue;
    $("[data-v]", tr).textContent = typeof t.value === "number" ? fmt(t.value, 3) : t.value;
    const q = $("[data-q]", tr);
    q.textContent = t.quality;
    q.className = `q ${t.quality}`;
    for (const el of $$("[data-ctl]", tr)) {
      if (document.activeElement === el) continue;
      const val = t[el.dataset.ctl];
      if (el.type === "checkbox") el.checked = !!val;
      else el.value = val;
      if (el.dataset.ctl === "noiseFactor") el.nextElementSibling.textContent = `${val}×`;
    }
  }

}

function renderStatus(st) {
  const set = (el, on, title) => {
    el.classList.toggle("on", on);
    el.classList.toggle("off", !on);
    if (title) el.title = title;
  };
  set($("#pillOpc"), !!st.opcua.endpoint, `${st.opcua.endpoint || "OPC UA indisponível"} · ${st.opcua.sessions} sessão(ões)`);
  $("#pillOpc").textContent = `OPC UA · ${st.opcua.sessions}`;
  set($("#pillMqtt"), st.mqtt.connected, `${st.mqtt.url} · ${st.mqtt.messages} msgs`);
  $("#opcEndpoint").textContent = st.opcua.endpoint ? `· ${st.opcua.endpoint} · ${st.opcua.sessions} cliente(s)` : "";
}

$("#btnRun").addEventListener("click", () => control(SIM?.running ? "stop" : "start"));
$("#btnResetCounters").addEventListener("click", () => control("resetCounters"));
$("#btnResetFaults").addEventListener("click", () => control("resetFaults"));
$$("[data-sc]").forEach((b) => b.addEventListener("click", () => control("scenario", { name: b.dataset.sc }).then(() => toast(`Cenário: ${b.textContent.trim().split("\n")[0]}`))));

// ---------------- UNS explorer ----------------
function parsePayload(p) {
  try {
    return JSON.parse(p);
  } catch {
    return p;
  }
}

function leafSummary(entry) {
  const p = parsePayload(entry.payload);
  if (p && typeof p === "object" && !Array.isArray(p)) {
    if ("value" in p) {
      const bad = p.quality && String(p.quality).toUpperCase() !== "GOOD";
      const v = typeof p.value === "object" ? JSON.stringify(p.value) : p.value;
      return { text: `${v}${p.unit ? " " + p.unit : ""}${p.text ? ` · ${p.text}` : ""}${bad ? ` (${p.quality})` : ""}`, bad };
    }
    // objeto de equipamento/linha: {Estado_Texto, _qualidade, Alertas_Ativos…}
    const campos = Object.keys(p).filter((k) => !k.startsWith("_")).length;
    const extra = [p.Estado_Texto, p.Alertas_Ativos ? `${p.Alertas_Ativos} alerta(s)` : null].filter(Boolean).join(" · ");
    const bad = p._qualidade && p._qualidade !== "GOOD";
    return { text: `{${campos} campos}${extra ? " · " + extra : ""}${bad ? " (BAD)" : ""}`, bad };
  }
  return { text: String(p), bad: false };
}

function buildTree() {
  const root = { children: new Map(), count: 0 };
  for (const [topic, entry] of UNS) {
    if (unsFilter && !topic.toLowerCase().includes(unsFilter)) continue;
    let node = root;
    const segs = topic.split("/");
    let path = "";
    for (const seg of segs) {
      path = path ? `${path}/${seg}` : seg;
      if (!node.children.has(seg)) node.children.set(seg, { children: new Map(), count: 0, path });
      node = node.children.get(seg);
      node.count++;
    }
    node.entry = entry;
    node.topic = topic;
  }
  return root;
}

let flashTopics = new Set();
function renderTree() {
  const tree = buildTree();
  $("#unsCount").textContent = `· ${UNS.size} tópicos`;
  if (!tree.children.size) {
    $("#unsTree").innerHTML = `<div class="empty">${UNS.size ? "Nenhum tópico corresponde ao filtro." : `Aguardando mensagens no broker… (assinando ${esc(CONFIG.subscriptions.join(", "))})`}</div>`;
    return;
  }
  const renderNode = (name, node, depth) => {
    const hasKids = node.children.size > 0;
    const isCollapsed = collapsed.has(node.path);
    const leaf = node.entry ? leafSummary(node.entry) : null;
    const cls = [depth === 0 ? `root-${name}` : "", isCollapsed ? "collapsed" : ""].join(" ");
    const flash = node.topic && flashTopics.has(node.topic) ? " flash" : "";
    let html = `<li class="${cls}"><div class="node${selectedTopic === node.path ? " sel" : ""}${flash}" data-path="${esc(node.path)}" data-topic="${node.topic ? esc(node.topic) : ""}">
      <span class="tw">${hasKids ? (isCollapsed ? "▸" : "▾") : ""}</span><span class="seg">${esc(name)}</span>
      ${leaf ? `<span class="val${leaf.bad ? " bad" : ""}">= ${esc(leaf.text)}</span>` : ""}
      ${hasKids ? `<span class="cnt">(${node.count})</span>` : ""}</div>`;
    if (hasKids) {
      html += "<ul>";
      for (const [k, child] of [...node.children.entries()].sort((a, b) => a[0].localeCompare(b[0]))) html += renderNode(k, child, depth + 1);
      html += "</ul>";
    }
    return html + "</li>";
  };
  let html = "<ul>";
  for (const [k, child] of [...tree.children.entries()].sort()) html += renderNode(k, child, 0);
  $("#unsTree").innerHTML = html + "</ul>";
  flashTopics = new Set();
}

$("#unsTree").addEventListener("click", (e) => {
  const n = e.target.closest(".node");
  if (!n) return;
  const path = n.dataset.path;
  if (e.target.classList.contains("tw") || !n.dataset.topic) {
    collapsed.has(path) ? collapsed.delete(path) : collapsed.add(path);
  }
  if (n.dataset.topic) {
    selectedTopic = n.dataset.topic;
    renderDetail();
  }
  renderTree();
});

function counterpartTopics(topic) {
  const [prefix, ...rest] = topic.split("/");
  const other = prefix === "nodered" ? "highbyte" : prefix === "highbyte" ? "nodered" : null;
  if (!other) return [];
  const out = [];
  const same = [other, ...rest].join("/");
  if (UNS.has(same)) out.push(same);
  const parent = [other, ...rest.slice(0, -1)].join("/");
  if (UNS.has(parent)) out.push(parent);
  // HighByte pode publicar o ativo inteiro num subtópico (ex.: .../Envasadora_1/tags)
  for (const t of UNS.keys()) if (t.startsWith(parent + "/") && t !== same && t.split("/").length === rest.length + 1 && out.length < 3) out.push(t);
  return [...new Set(out)];
}

function renderDetail() {
  const box = $("#unsDetail");
  const entry = selectedTopic && UNS.get(selectedTopic);
  if (!entry) {
    box.innerHTML = `<div class="empty">Selecione um tópico na árvore.</div>`;
    return;
  }
  const pretty = (p) => {
    const v = parsePayload(p);
    return esc(typeof v === "object" ? JSON.stringify(v, null, 2) : String(v));
  };
  const age = ((Date.now() - entry.ts) / 1000).toFixed(1);
  let html = `<div class="topic">${esc(selectedTopic)}</div>
    <div class="meta"><span>retained: <b>${entry.retained ? "sim" : "não"}</b></span><span>mensagens: <b>${entry.count}</b></span><span>última: <b>${age}s atrás</b></span><span>${entry.payload.length} bytes</span></div>
    <pre>${pretty(entry.payload)}</pre>`;
  for (const t of counterpartTopics(selectedTopic)) {
    html += `<div class="compare"><div class="muted">Equivalente na outra ferramenta:</div><div class="topic">${esc(t)}</div><pre>${pretty(UNS.get(t).payload)}</pre></div>`;
  }
  box.innerHTML = html;
}

let treeDirty = false;
function applyUns(diff, reset = false) {
  if (reset) UNS.clear();
  for (const [topic, entry] of Object.entries(diff)) {
    UNS.set(topic, entry);
    flashTopics.add(topic);
  }
  treeDirty = true;
}
setInterval(() => {
  if (!$("#tab-uns").classList.contains("active")) return;
  if (treeDirty) renderTree();
  treeDirty = false;
  renderDetail();
}, 700);

$("#unsFilter").addEventListener("input", (e) => {
  unsFilter = e.target.value.trim().toLowerCase();
  renderTree();
});
$("#btnExpand").addEventListener("click", () => {
  collapsed.clear();
  renderTree();
});
$("#btnCollapse").addEventListener("click", () => {
  for (const t of UNS.keys()) {
    const segs = t.split("/");
    for (let i = 1; i < segs.length; i++) collapsed.add(segs.slice(0, i).join("/"));
  }
  renderTree();
});
$("#btnClearUns").addEventListener("click", () => control("clearUns"));

// ---------------- websocket ----------------
function connect() {
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  ws.onopen = () => {
    $("#pillWs").classList.add("on");
    $("#pillWs").classList.remove("off");
  };
  ws.onclose = () => {
    $("#pillWs").classList.remove("on");
    $("#pillWs").classList.add("off");
    setTimeout(connect, 2000);
  };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "sim") renderSim(msg.data);
    else if (msg.type === "status") renderStatus(msg.data);
    else if (msg.type === "uns") applyUns(msg.data);
    else if (msg.type === "unsReset") applyUns(msg.data, true);
  };
}

// ---------------- boot ----------------
(async () => {
  CONFIG = await (await fetch("/api/config")).json();
  $("#unsBase").textContent = CONFIG.unsBase;
  $("#unsSubs").textContent = CONFIG.subscriptions.join(", ");
  buildSettings();
  buildLine();
  connect();
  const initial = location.hash.slice(1);
  if (initial && $(`#tab-${initial}`)) activateTab(initial);
})();
