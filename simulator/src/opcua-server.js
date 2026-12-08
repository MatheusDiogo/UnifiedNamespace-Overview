// Servidor OPC UA que expõe a LINHA_1 como se fosse um CLP:
//   Objects / PLC_LINHA_1 / ENV01 / VEL_ATUAL   (NodeId: ns=1;s=ENV01.VEL_ATUAL)

const { OPCUAServer, DataType, StatusCodes, Variant, SecurityPolicy, MessageSecurityMode } = require("node-opcua");
const { ASSETS, PLC_NAME } = require("./model");

const DATATYPE = { Double: DataType.Double, Int32: DataType.Int32, String: DataType.String };

async function startOpcUaServer(sim, { port, hostname }) {
  const server = new OPCUAServer({
    port,
    hostname: hostname || undefined,
    resourcePath: "/UA/LINHA_1",
    allowAnonymous: true,
    securityPolicies: [SecurityPolicy.None, SecurityPolicy.Basic256Sha256],
    securityModes: [MessageSecurityMode.None, MessageSecurityMode.SignAndEncrypt],
    buildInfo: {
      productName: "UNS Demo – Simulador LINHA_1",
      buildNumber: "1",
      buildDate: new Date(),
      manufacturerName: "UNS Demo",
    },
    serverInfo: {
      applicationName: { text: "UNS Demo – PLC_LINHA_1", locale: "pt-BR" },
      applicationUri: "urn:uns-demo:plc-linha-1",
      productUri: "urn:uns-demo:simulator",
    },
  });

  await server.initialize();

  const addressSpace = server.engine.addressSpace;
  const ns = addressSpace.getOwnNamespace();

  const plc = ns.addObject({
    organizedBy: addressSpace.rootFolder.objects,
    browseName: PLC_NAME,
    nodeId: `s=${PLC_NAME}`,
    description: "CLP simulado da LINHA_1 (sorvete)",
  });

  const variables = {};
  for (const a of ASSETS) {
    const folder = ns.addObject({ componentOf: plc, browseName: a.plc, nodeId: `s=${a.plc}`, description: a.label });
    for (const t of a.tags) {
      const key = `${a.id}.${t.name}`;
      const st = sim.tags[key];
      const v = ns.addVariable({
        componentOf: folder,
        browseName: t.plc,
        nodeId: `s=${a.plc}.${t.plc}`,
        dataType: t.type,
        description: `${t.desc}${t.unit ? ` [${t.unit}]` : ""}`,
        minimumSamplingInterval: 100,
        value: { dataType: DATATYPE[t.type], value: st.value },
      });
      variables[key] = { v, type: t.type };
    }
  }

  const push = () => {
    for (const [key, { v, type }] of Object.entries(variables)) {
      const st = sim.tags[key];
      v.setValueFromSource(
        new Variant({ dataType: DATATYPE[type], value: st.value }),
        st.quality === "GOOD" ? StatusCodes.Good : StatusCodes.BadSensorFailure,
        st.ts
      );
    }
  };
  push();
  sim.on("tick", push);

  await server.start();
  const endpoint = server.getEndpointUrl();
  return { server, endpoint, sessions: () => server.currentSessionCount };
}

module.exports = { startOpcUaServer };
