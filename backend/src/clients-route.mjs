import { lookupVendor, normalizeMac } from "./oui.mjs";

function clientKey(mac) {
  return normalizeMac(mac) || (typeof mac === "string" ? mac.trim().toLowerCase() : "");
}

function vendorName(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function registerClientsRoute(app, { requireUniqueSerial, getCpeNeighbors, getCpeWifiClients, cpuSampleIntervalMs }) {
  app.get("/analytics/api/cpes/:id/clients", { preHandler: requireUniqueSerial }, async (request, reply) => {
    const sn = String(request.params.id || "").trim().slice(0, 160);
    try {
      const [hosts, wifi] = await Promise.all([getCpeNeighbors(sn), getCpeWifiClients(sn)]);
      const byMac = new Map();
      for (const host of hosts) {
        const key = clientKey(host?.mac);
        if (!key) continue;
        byMac.set(key, { ...host, vendor: vendorName(host.vendor) || byMac.get(key)?.vendor, connectionType: /wifi|wireless|802\.11/i.test(String(host.interfaceType || "")) ? "Wi-Fi" : host.interfaceType || "LAN", wifi: false, rssi: null });
      }
      for (const client of wifi) {
        const key = clientKey(client?.mac);
        if (!key) continue;
        byMac.set(key, { ...(byMac.get(key) || {}), ...client, vendor: vendorName(client.vendor) || byMac.get(key)?.vendor, connectionType: "Wi-Fi", wifi: true });
      }
      for (const item of byMac.values()) item.vendor = item.vendor || lookupVendor(item.mac);
      return { sn, observationWindowMinutes: Math.ceil((cpuSampleIntervalMs() * 2) / 60000), items: [...byMac.values()].sort((a, b) => String(a.hostname || a.mac).localeCompare(String(b.hostname || b.mac), "pt-BR")) };
    } catch (error) { request.log.error(error); return reply.code(503).send({ error: "Erro ao carregar clientes observados pela CPE." }); }
  });
}
