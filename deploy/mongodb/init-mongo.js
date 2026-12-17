const mainDb = db.getSiblingDB("genieacs_dev");
mainDb.createUser({
  user: "analytics_ro",
  pwd: "local_read_only",
  roles: [{ role: "read", db: "genieacs_dev" }]
});
mainDb.devices.insertMany([
  { _id: "cpe-demo-001", _deviceId: { _Manufacturer: "Huawei", _ProductClass: "EG8145V5", _SerialNumber: "DEMO-HW-0001" }, InternetGatewayDevice: { DeviceInfo: { Manufacturer: { _value: "Huawei" }, ProductClass: { _value: "EG8145V5" }, SoftwareVersion: { _value: "V5R020C10S100" } } }, Device: { DeviceInfo: { Manufacturer: { _value: "Huawei" }, ProductClass: { _value: "EG8145V5" }, SerialNumber: { _value: "DEMO-HW-0001" }, SoftwareVersion: { _value: "V5R020C10S100" }, HardwareVersion: { _value: "DEMO-HW" }, MACAddress: { _value: "02:00:00:00:00:01" }, UpTime: { _value: 86400 }, ProcessStatus: { CPUUsage: { _value: 18, _timestamp: new Date(Date.now() - 30000) } }, Location: { Latitude: { _value: -23.5505 }, Longitude: { _value: -46.6333 } } } }, _lastInform: new Date() },
  { _id: "cpe-demo-002", _deviceId: { _Manufacturer: "FiberHome", _ProductClass: "AN5506-04-F", _SerialNumber: "DEMO-FH-0002" }, InternetGatewayDevice: { DeviceInfo: { Manufacturer: { _value: "FiberHome" }, ProductClass: { _value: "AN5506-04-F" }, SoftwareVersion: { _value: "RP2800" } } }, _lastInform: new Date() },
  { _id: "cpe-demo-003", _deviceId: { _Manufacturer: "ZTE", _ProductClass: "F670L", _SerialNumber: "DEMO-ZTE-0003" }, InternetGatewayDevice: { DeviceInfo: { Manufacturer: { _value: "ZTE" }, ProductClass: { _value: "F670L" }, SoftwareVersion: { _value: "V9.0.10P1N20" } } }, _lastInform: new Date() },
  { _id: "cpe-demo-004", _deviceId: { _Manufacturer: "Intelbras", _ProductClass: "CPE-DEMO-INTELBRAS", _SerialNumber: "DEMO-IB-0004" }, InternetGatewayDevice: { DeviceInfo: { Manufacturer: { _value: "Intelbras" }, ProductClass: { _value: "CPE-DEMO-INTELBRAS" }, SoftwareVersion: { _value: "DEMO-1.0" } } }, _lastInform: new Date() },
  { _id: "cpe-demo-005", _deviceId: { _Manufacturer: "Nokia", _ProductClass: "CPE-DEMO-NOKIA", _SerialNumber: "DEMO-NK-0005" }, InternetGatewayDevice: { DeviceInfo: { Manufacturer: { _value: "Nokia" }, ProductClass: { _value: "CPE-DEMO-NOKIA" }, SoftwareVersion: { _value: "DEMO-1.0" } } }, _lastInform: new Date() }
]);
mainDb.tasks.insertOne({ _id: "task-demo-001", name: "refreshObject", device: "cpe-demo-001", objectName: "DeviceInfo", timestamp: new Date(), expiry: new Date(Date.now() + 3600000) });
mainDb.faults.insertOne({ _id: "cpe-demo-001:default", device: "cpe-demo-001", channel: "default", timestamp: new Date(), code: "DEMO-FAULT", message: "Falha fictícia para teste do dashboard", retries: 1 });
mainDb.virtualParameters.insertOne({ _id: "DemoParameter", script: "return { value: 'demo' };" });
mainDb.devices.updateOne({ _id: "cpe-demo-001" }, { $set: {
  "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username._value": "demo-pppoe@example.test",
  "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ExternalIPAddress._value": "198.51.100.42",
  "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.DNSServer1._value": "192.0.2.53",
  "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.DNSServer2._value": "192.0.2.54",
  "Device.WiFi.AccessPoint.1.AssociatedDevice.1.MACAddress._value": "02:00:00:00:10:01",
  "Device.WiFi.AccessPoint.1.AssociatedDevice.1.IPAddress._value": "192.0.2.101",
  "Device.WiFi.AccessPoint.1.AssociatedDevice.1.SignalStrength._value": -57,
  "Device.WiFi.AccessPoint.1.AssociatedDevice.1.LastDataDownlinkRate._value": 300000000,
  "Device.WiFi.AccessPoint.1.AssociatedDevice.1.LastDataUplinkRate._value": 86600000,
  "Device.WiFi.Radio.1.Channel._value": 6,
  "Device.WiFi.Radio.1.OperatingChannelBandwidth._value": "20MHz",
  "Device.WiFi.Radio.1.AutoChannelEnable._value": false,
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.1.SSID._value": "Demo-Net-2G",
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.1.BSSID._value": "02:00:00:00:20:01",
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.1.Channel._value": 6,
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.1.SignalStrength._value": -58,
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.1.OperatingChannelBandwidth._value": "20MHz",
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.2.SSID._value": "Demo-Net-5G",
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.2.BSSID._value": "02:00:00:00:20:02",
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.2.Channel._value": 44,
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.2.SignalStrength._value": -72,
  "Device.WiFi.NeighboringWiFiDiagnostic.Result.2.OperatingChannelBandwidth._value": "80MHz"
} });

const secondaryDb = db.getSiblingDB("genieacs_secondary_dev");
secondaryDb.createUser({
  user: "analytics_ro",
  pwd: "local_read_only",
  roles: [{ role: "read", db: "genieacs_secondary_dev" }]
});
secondaryDb.devices.insertOne({ _id: "secondary-demo-001", _deviceId: { _Manufacturer: "Demo" } });

const controlDb = db.getSiblingDB("genieAnalytics_dev");
controlDb.createUser({
  user: "analytics_control",
  pwd: "local_control_only",
  roles: [{ role: "readWrite", db: "genieAnalytics_dev" }]
});
