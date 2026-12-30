import { calculateWifiScore } from "./wifi-score.mjs";

export function opticalRx(input) {
  const match = String(input ?? "").trim().match(/^([+-]?\d+(?:[.,]\d+)?)\s*(?:dBm)?$/i);
  if (!match) return null;
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

// Only load radio measurements for the requested page, never for the entire fleet.
export function radioProjection(paths) {
  const projection = { _id: 1, "_deviceId._SerialNumber": 1 };
  for (const path of paths) {
    if (/\.AssociatedDevice\.\d+\.(Active|MACAddress|AssociatedDeviceMACAddress|SignalStrength|X_RSSI|X_HW_RSSI)$/.test(path) ||
        /\.(TotalAssociations|AssociatedDeviceNumberOfEntries)$/.test(path) ||
        /\.Hosts\.Host\.\d+\.(Active|MACAddress|PhysAddress|InterfaceType|Layer2Interface|X_HW_RSSI)$/.test(path) ||
        /\.(Radio|WLANConfiguration)\.\d+\.Channel$/.test(path) ||
        /\.NeighboringWiFiDiagnostic\.Result\.\d+\.(BSSID|Channel)$/.test(path)) {
      projection[path + "._value"] = 1;
    }
  }
  return projection;
}

export async function inventoryMetrics(collection, documents, projection, details, onlineMinutes, now = Date.now()) {
  if (!documents.length) return [];
  const radios = await collection.find({ _id: { $in: documents.map(doc => doc._id) } },
    { projection, maxTimeMS: 15000 }).toArray();
  const scores = new Map(radios.map(doc => [String(doc._id), {
    serial: doc._deviceId?._SerialNumber, score: calculateWifiScore(details(doc)).total
  }]));
  return documents.map(doc => {
    const radio = scores.get(String(doc._id));
    const time = doc._lastInform ? new Date(doc._lastInform).getTime() : NaN;
    return {
      online: Number.isFinite(time) ? now - time <= onlineMinutes * 60000 : null,
      rxDbm: opticalRx(doc.VirtualParameters?.vSinal_RX?._value),
      wifiScore: radio && radio.serial === doc._deviceId?._SerialNumber ? radio.score : null
    };
  });
}

// Filter only after checking uniqueness across the full inventory.
export function devicePagePipeline(projection, filter, page, limit) {
  return [
    { $match: { "_deviceId._SerialNumber": { $type: "string", $regex: /\S/ } } },
    { $project: projection },
    { $group: { _id: "$_deviceId._SerialNumber", count: { $sum: 1 }, device: { $first: "$$ROOT" } } },
    { $match: { count: 1 } },
    { $replaceRoot: { newRoot: "$device" } },
    { $match: filter },
    { $facet: {
      documents: [{ $sort: { _lastInform: -1, "_deviceId._SerialNumber": 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
      countRows: [{ $count: "total" }]
    } }
  ];
}
