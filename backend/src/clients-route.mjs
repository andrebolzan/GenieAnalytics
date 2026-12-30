import { lookupVendor, normalizeMac } from "./oui.mjs";

function clientKey(mac) {
  return normalizeMac(mac) || (typeof mac === "string" ? mac.trim().toLowerCase() : "");
}

function vendorName(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function registerClientsRoute(app, { current, requireUniqueSerial, getCpeNeighbors, getCpeWifiClients, getCpeWifiChannelHistory, cpuSampleIntervalMs }) {
  app.get("/analytics/api/cpes/:id/clients", { preHandler: requireUniqueSerial }, async (request, reply) => {
    const sn = String(request.params.id || "").trim().slice(0, 160);
    try {
      const live = current ? await current(sn) : null;
      const [known, previousWifi, channelHistory] = await Promise.all([
        getCpeNeighbors(sn),
        getCpeWifiClients(sn),
        live ? live.wifiChannels : typeof getCpeWifiChannelHistory === "function" ? getCpeWifiChannelHistory(sn) : Promise.resolve([])
      ]);
      const hosts=live?.neighbors ?? known;
      const wifi=live?.wifiClients ?? previousWifi;
      const bandsByAccessPoint = new Map();
      const recentWindowMs = Math.max(1, Number(cpuSampleIntervalMs()) || 0) * 2;
      const now = Date.now();
      for (const radio of channelHistory) {
        const radioIndex = Number(radio?.radioIndex);
        const channel = Number(radio?.channel);
        const observedAt = Date.parse(radio?.observedAt || radio?.lastSeen || radio?.changedAt || "");
        if (!Number.isInteger(radioIndex) || !Number.isInteger(channel) || !Number.isFinite(observedAt) || now - observedAt > recentWindowMs) continue;
        const band = channel >= 1 && channel <= 14 ? "2g" : channel >= 32 && channel <= 177 ? "5g" : null;
        if (!band) continue;
        const accessPoint = radioIndex > 100 ? radioIndex - 100 : radioIndex;
        if (!bandsByAccessPoint.has(accessPoint)) bandsByAccessPoint.set(accessPoint, new Set());
        bandsByAccessPoint.get(accessPoint).add(band);
      }
      const bandForAccessPoint = accessPoint => {
        const bands = bandsByAccessPoint.get(Number(accessPoint));
        return bands?.size === 1 ? [...bands][0] : null;
      };
      const byMac = new Map();
      for (const host of hosts) {
        const key = clientKey(host?.mac);
        if (!key) continue;
        const wireless=host.wireless || /wifi|wireless|802\.11/i.test(String(host.interfaceType||""));
        byMac.set(key, { ...host, wifiBand:wireless?bandForAccessPoint(host.accessPoint):null, vendor: vendorName(host.vendor) || byMac.get(key)?.vendor, connectionType: /wifi|wireless|802\.11/i.test(String(host.interfaceType || "")) ? "Wi-Fi" : host.interfaceType || "Não informado", wifi: wireless, rssi: null });
      }
      for (const client of wifi) {
        const key = clientKey(client?.mac);
        if (!key) continue;
        const wifiBand = bandForAccessPoint(client.accessPoint);
        byMac.set(key, { ...(byMac.get(key) || {}), ...client, wifiBand, ip:client.ip || byMac.get(key)?.ip || null,
          vendor: vendorName(client.vendor) || byMac.get(key)?.vendor,
          connectionType: wifiBand === "2g" ? "Wi-Fi 2,4 GHz" : wifiBand === "5g" ? "Wi-Fi 5 GHz" : "Wi-Fi", wifi: true });
      }
      if (live) {
        // Previous observations are never evidence of a current association.
        for (const row of [...known,...previousWifi]) {
          const key=clientKey(row.mac);
          if (!key) continue;
          const current=byMac.get(key);
          if (current) {
            if (!current.hostname && row.hostname) {
              current.hostname=row.hostname;
              current.historicalHostname=true;
            }
            continue;
          }
          const wireless=!!row.accessPoint || /wi-?fi|wireless|802\.11/i.test(row.interfaceType || "");
          byMac.set(key,{...row,historical:true,active:null,wifi:wireless,recentlyObserved:false,rssi:null});
        }
      }
      for (const item of byMac.values()) {
        item.vendor ||= lookupVendor(item.mac);
        if (current && !live) {
          item.historical=true;
          item.active=null;
          item.recentlyObserved=false;
        }
        if (item.historical || item.recentlyObserved===false || item.signalRecent===false || item.active===false)
          item.rssi=null;
        if (live && item.wifi && !item.historical) {
          const radios=channelHistory.filter(r=>r.networks?.some(n=>n.accessPoint===String(item.accessPoint)));
          const radio=radios.length===1 ? radios[0] : null;
          item.wifiBand=radio?.band ?? null;
          item.ssid=radio?.networks.find(n=>n.accessPoint===String(item.accessPoint))?.ssid ?? null;
        }
      }
      return { sn, lan:live?.lan, activeHosts:live?.activeHosts, wifiClientCount:live?.wifiClientCount, wiredHosts:live?.wiredHosts, observationWindowMinutes: Math.ceil((cpuSampleIntervalMs() * 2) / 60000), items: [...byMac.values()].sort((a, b) => String(a.hostname || a.mac).localeCompare(String(b.hostname || b.mac), "pt-BR")) };
    } catch (error) { request.log.error(error); return reply.code(503).send({ error: "Erro ao carregar clientes observados pela CPE." }); }
  });
}
