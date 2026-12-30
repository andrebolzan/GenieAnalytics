import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import dns from "node:dns";
import Fastify from "fastify";
import { registerClientsRoute } from "../src/clients-route.mjs";

test("Clientes combina LAN e Wi-Fi sem consulta externa de fabricante", async t => {
  const app = Fastify();
  t.after(() => app.close());
  const blocked = [[net.Socket.prototype, "connect"], [dns, "lookup"], [dns.promises, "lookup"], [globalThis, "fetch"]]
    .map(([obj, key]) => t.mock.method(obj, key, () => assert.fail(key)));
  const mac = "00:ab:cd:ef:12:34";
  registerClientsRoute(app, {
    requireUniqueSerial: async () => {},
    cpuSampleIntervalMs: () => 3000000,
    getCpeNeighbors: async () => [{ mac, vendor: " Fabricante DEV " }, { mac: "00abcdef0001" }],
    getCpeWifiClients: async () => [{ mac: mac.toUpperCase(), vendor: " " }, { mac: "02abcdef0002" }],
  });
  const response = await app.inject("/analytics/api/cpes/DEV/clients");
  for (const fn of blocked) assert.equal(fn.mock.callCount(), 0);
  assert.equal(response.statusCode, 200);
  const { items } = response.json();
  assert.equal(items.length, 3);
  assert.equal(items.find(item => item.mac === mac.toUpperCase() && item.wifi).vendor, "Fabricante DEV");
  assert.equal(items.find(item => !item.wifi).vendor, "Desconhecido");
  assert.equal(items.find(item => item.mac === "02abcdef0002").vendor, "MAC local/privado");
});

test("une formatos duplicados sem perder fabricante e ignora ausência de MAC", async t => {
  const app = Fastify();
  t.after(() => app.close());
  registerClientsRoute(app, {
    requireUniqueSerial: async () => {},
    cpuSampleIntervalMs: () => 3000000,
    getCpeNeighbors: async () => [null, {}, { mac: "00abcdef1234", vendor: "DEV" }, { mac: "00ab.cdef.1234" }],
    getCpeWifiClients: async () => [{ mac: " " }, { mac: "00-AB-CD-EF-12-34", vendor: 42 }, { mac: "00:ab:cd:ef:12:34", rssi: -55 }],
  });
  const response = await app.inject("/analytics/api/cpes/DEV/clients");
  assert.equal(response.statusCode, 200);
  const { items } = response.json();
  assert.equal(items.length, 1);
  assert.equal(items[0].vendor, "DEV");
  assert.equal(items[0].wifi, true);
  assert.equal(items[0].rssi, -55);
});

test("rede local separa histórico, preserva concessão e vincula SSID pelo AP", async t => {
  const app=Fastify();
  t.after(()=>app.close());
  const mac="02:00:00:00:00:01";
  registerClientsRoute(app,{
    requireUniqueSerial:async()=>{},cpuSampleIntervalMs:()=>60000,
    getCpeNeighbors:async()=>[{mac:"02:00:00:00:00:02",hostname:"antigo"}],
    getCpeWifiClients:async()=>[{mac,rssi:-90}],
    current:async()=>({lan:{dhcp:true},activeHosts:1,wifiClientCount:1,
      neighbors:[{mac,hostname:"TV",leaseRemaining:400,wireless:true,active:true}],
      wifiClients:[{mac,accessPoint:"5",rssi:-55,active:true}],
      wifiChannels:[{radioIndex:105,channel:36,band:"5g",networks:[{accessPoint:"5",ssid:"Teste"}]}]})
  });
  const data=(await app.inject("/analytics/api/cpes/QA/clients")).json();
  assert.equal(data.items.length,2);
  const tv=data.items.find(x=>x.mac===mac);
  assert.deepEqual([tv.wifiBand,tv.ssid,tv.rssi,tv.leaseRemaining],["5g","Teste",-55,400]);
  assert.equal(data.items.find(x=>x.hostname==="antigo").historical,true);
  assert.equal(data.lan.dhcp,true);
});
