// Configuração do Node-RED para a demo de UNS.
// - Editor protegido por usuário/senha (NODE_RED_USERNAME / NODE_RED_PASSWORD)
// - Visitantes anônimos podem VER os flows (somente leitura); por isso o iframe
//   na página do simulador funciona sem login.
const crypto = require("crypto");

const USER = process.env.NODE_RED_USERNAME || "admin";
const PASS = process.env.NODE_RED_PASSWORD || "";
const ANON_READ = process.env.NODE_RED_ANONYMOUS_READ !== "false";

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const adminAuth = PASS
  ? {
      type: "credentials",
      users: (username) => Promise.resolve(username === USER ? { username: USER, permissions: "*" } : null),
      authenticate: (username, password) =>
        Promise.resolve(username === USER && safeEqual(password, PASS) ? { username: USER, permissions: "*" } : null),
      ...(ANON_READ ? { default: { permissions: "read" } } : {}),
    }
  : undefined;

if (!PASS) {
  console.warn("[settings] NODE_RED_PASSWORD não definido: editor SEM autenticação!");
}

module.exports = {
  // O Railway injeta PORT (normalmente 8080): o domínio público precisa apontar para essa porta.
  uiPort: process.env.PORT || 1880,
  uiHost: "::", // todas as interfaces (IPv4 e IPv6), necessário atrás do proxy do Railway
  flowFile: "flows.json",
  flowFilePretty: true,
  credentialSecret: process.env.NODE_RED_CREDENTIAL_SECRET || "uns-demo-credential-secret",

  adminAuth,


  functionExternalModules: false,
  functionTimeout: 0,
  exportGlobalContextKeys: false,
  contextStorage: { default: { module: "memory" } },

  logging: {
    console: { level: "info", metrics: false, audit: false },
  },

  editorTheme: {
    page: { title: "Node-RED · UNS Demo" },
    header: { title: "Node-RED · ETL OPC UA → UNS" },
    projects: { enabled: false },
    tours: false,
    codeEditor: { lib: "monaco" },
  },
};
