function devices() {
  return Array.from({ length: 100 }, (_, i) => {
    const serial = "cpe-demo-" + String(i + 1).padStart(3, "0");
    const minutes = i === 99 ? 8 * 1440 : i >= 80 ? 240 : i;
    const inform = new Date(Date.now() - minutes * 60000);
    const param = _value => ({ _value, _timestamp: inform });
    return {
      _id: "020000-Router-" + serial,
      _deviceId: { _SerialNumber: serial, _Manufacturer: i < 80 ? "QA" : "Lab", _ProductClass: "Router", _OUI: "020000" },
      _lastInform: inform,
      Device: {
        DeviceInfo: { SerialNumber: param(serial), SoftwareVersion: param("1.0"), ProcessStatus: { CPUUsage: param(37) } },
        WiFi: {
          Radio: { 1: { Channel: param(6), OperatingChannelBandwidth: param("20MHz") } },
          NeighboringWiFiDiagnostic: { Result: { 1: {
            SSID: param("Lab"), BSSID: param("02:00:00:00:00:11"), Channel: param(11),
            SignalStrength: param(-53), OperatingChannelBandwidth: param("20MHz")
          } } }
        }
      }
    };
  });
}

if (typeof db === "undefined") {
  module.exports = { devices };
} else {
  const qa = db.getSiblingDB("genieacs_qa");
  qa.createUser({ user: "analytics_ro", pwd: "local-reader", roles: ["read"] });
  qa.devices.insertMany(devices());
  const salt = "qa-only";
  const password = require("crypto").pbkdf2Sync("Genie-QA-123", salt, 10000, 128, "sha512").toString("hex");
  qa.users.insertOne({ _id: "operador", roles: ["user"], salt, password });
}
