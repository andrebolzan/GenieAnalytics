// One technical identity per eligible serial. Never use commercial fields for firmware.
const clean = input => {
  const s = String(input ?? "").trim();
  return /^(?:unknown|n\/a|null|undefined|não informado|-)$/i.test(s) ? "" : s;
};
export const identityProjection = {
  _id: 1, _lastInform: 1, "_deviceId._Manufacturer": 1, "_deviceId._ProductClass": 1,
  "_deviceId._SerialNumber": 1, "_deviceId._OUI": 1
};
for (const root of ["Device", "InternetGatewayDevice"])
  for (const field of ["Manufacturer","ProductClass","ModelName","HardwareVersion","SoftwareVersion","ManufacturerOUI"])
    identityProjection[`${root}.DeviceInfo.${field}._value`] = 1;

export function identity(doc) {
  const id = doc._deviceId;
  const get = name => clean(doc.InternetGatewayDevice?.DeviceInfo?.[name]?._value) || clean(doc.Device?.DeviceInfo?.[name]?._value);
  const productClass = clean(id._ProductClass) || get("ProductClass");
  const modelName = get("ModelName");
  const time = doc._lastInform && new Date(doc._lastInform).getTime();
  return { sn:id._SerialNumber, deviceId:String(doc._id), manufacturer:clean(id._Manufacturer) || get("Manufacturer"),
    oui:clean(id._OUI) || get("ManufacturerOUI"), productClass, modelName, model:productClass || modelName,
    hardware:get("HardwareVersion"), firmware:get("SoftwareVersion"),
    inform: time > 0 && time <= Date.now() ? time : null };
}

export async function readFleet(collection, active) {
  const docs = await collection.find({ $and:[active,{"_deviceId._SerialNumber":{$type:"string",$regex:/\S/}}] },
    {projection:identityProjection, maxTimeMS:30000}).toArray();
  const unique = new Map();
  for (const doc of docs) {
    const row = identity(doc);
    unique.set(row.sn, unique.has(row.sn) ? null : row);
  }
  return [...unique.values()].filter(Boolean);
}

const firmwareKey = row => JSON.stringify([row.manufacturer, row.model, row.hardware || ""]);
export function firmwareMatrix(rows, recommendations) {
  const models = new Map();
  const rec = new Map(recommendations.map(r => [firmwareKey(r), r.version]));
  // Keep unseen/legacy recommendations editable. Missing revision cannot prove compatibility.
  for (const row of [...rows, ...recommendations]) {
    const key = firmwareKey(row);
    if (!models.has(key)) models.set(key, {manufacturer:row.manufacturer,model:row.model,hardware:row.hardware || "",
      devices:0,evaluated:0,compliantDevices:0,versions:[],recommendedFirmware:rec.get(key) || ""});
    const model = models.get(key);
    if (!row.sn) continue;
    model.devices++;
    let version = model.versions.find(v => v.firmware === row.firmware);
    if (!version) model.versions.push(version = {firmware:row.firmware,devices:0});
    version.devices++;
    row.compliant = null;
    if (row.manufacturer && row.model && row.hardware && row.firmware && model.recommendedFirmware) {
      model.evaluated++;
      row.compliant = row.firmware === model.recommendedFirmware;
      if (row.compliant) model.compliantDevices++;
    }
  }
  const items = [...models.values()].sort((a,b)=>b.devices-a.devices);
  const evaluated = items.reduce((n,m)=>n+m.evaluated,0);
  const compliant = items.reduce((n,m)=>n+m.compliantDevices,0);
  return { models:items, totalDevices:rows.length, totalModels:items.filter(m=>m.devices).length,
    configuredModels:items.filter(m=>m.devices && m.recommendedFirmware && m.hardware).length,
    configuredDevices:evaluated, compliantDevices:evaluated ? compliant : null,
    nonCompliantDevices:evaluated ? evaluated-compliant : null, compliancePercent:percent(compliant,evaluated) };
}

export async function readSamples(sql, interval, geo) {
  const [samples, locations, archives] = await Promise.all([
    sql`SELECT c.sn,c.genieacs_id AS "deviceId",u.uptime_seconds::float AS uptime,r.events,
        w.clients,w.valid,w.signal,w.weak
      FROM cpe_current_state c
      LEFT JOIN cpe_uptime_state u ON u.sn=c.sn AND u.sampled_at BETWEEN NOW()- (${3*interval} * interval '1 millisecond') AND NOW()
      LEFT JOIN (SELECT sn,count(*)::int events FROM cpe_reboot_events
        WHERE detected_at BETWEEN NOW()-interval '7 days' AND NOW() GROUP BY sn) r ON r.sn=c.sn
      LEFT JOIN (SELECT sn,count(*)::int clients,count(*) FILTER (WHERE rssi BETWEEN -100 AND -1)::int AS valid,
        sum(rssi) FILTER (WHERE rssi BETWEEN -100 AND -1)::int signal,
        count(*) FILTER (WHERE rssi BETWEEN -100 AND -71)::int weak FROM cpe_wifi_clients
        WHERE last_seen BETWEEN NOW()-(${2*interval} * interval '1 millisecond') AND NOW() GROUP BY sn) w ON w.sn=c.sn
      WHERE c.in_inventory`,
    geo ? sql`SELECT device_id,city,state FROM cpe_locations` : [],
    sql`SELECT count(*)::int AS count FROM cpe_archives`
  ]);
  return { samples:new Map(samples.map(x=>[x.sn,x])), locations:new Map(locations.map(x=>[x.device_id,[x.city,x.state].filter(Boolean).join(" / ")])), archived:archives[0].count };
}

const percent = (a,b) => {
  if (!b) return null;
  const scale = a*100<b || (b-a)*100<b ? 100 : 10;
  return Math.round(100*scale*a/b)/scale;
};
const count = (rows,fn) => rows.filter(fn).length;
const sum = (rows,key) => rows.reduce((n,r)=>n+(r[key] ?? 0),0);
export function buckets(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const names = Array.isArray(row[key]) ? row[key] : [row[key]];
    for (const name of new Set(names.length ? names : [null])) {
      const label = name==null || name==="" ? "Sem identificação" : String(name);
      if (!groups.has(label)) groups.set(label,[]);
      groups.get(label).push(row);
    }
  }
  return [...groups].sort((a,b)=>b[1].length-a[1].length || a[0].localeCompare(b[0],"pt-BR"));
}
const breakdown = (rows,key) => buckets(rows,key).map(([name,items])=>({name,total:items.length}));
function measure(rows, field, fn) {
  const valid = rows.filter(r=>r[field]!=null);
  const result = count(valid,fn);
  return { result:valid.length ? result : null, evaluated:valid.length, percent:percent(result,valid.length), coverage:percent(valid.length,rows.length) };
}
function indicators(rows) {
  return { total:rows.length, stability:measure(rows,"uptime",x=>x.uptime>86400),
    compliance:measure(rows,"compliant",x=>x.compliant), recurring:measure(rows,"events",x=>x.events>=2),
    events:sum(rows,"events") || (rows.some(r=>r.uptime!=null) ? 0 : null) };
}
export const dimensions = ["manufacturer","model","brand","commercialModel","platform","groups","labels"];
export function summarize(fleet, metrics, { dimension="manufacturer", selection="", geo=false, onlineMinutes, interval, now=Date.now() }) {
  const all = fleet.map(row=>{
    const sample = metrics.samples.get(row.sn);
    const reading = sample?.deviceId===row.deviceId ? sample : {};
    const age = row.inform ? now-row.inform : Infinity;
    const fresh = age >= 0 && age <= 2*interval && age <= onlineMinutes*60000;
    return {...row, ...reading, online:row.inform ? age<=onlineMinutes*60000 : null,
      clients:fresh ? reading.clients : null,valid:fresh ? reading.valid : null,
      signal:fresh ? reading.signal : null,weak:fresh ? reading.weak : null,
      city:geo ? metrics.locations.get(row.sn) : null };
  });
  const groups = buckets(all,dimension);
  const rows = selection ? groups.find(([key])=>key===selection)?.[1] || [] : all;
  const total = rows.length;
  const tracked = rows.filter(x=>x.uptime!=null);
  const valid = sum(rows,"valid");
  const quality = Object.fromEntries(["manufacturer","model","firmware","hardware","inform","brand","city"].map(key=>[key,count(rows,x=>x[key])]));
  return { ...indicators(rows), inventory:all.length, dimension, selection, quality,
    options:groups.map(([key])=>key), overlap:all.some(x=>Array.isArray(x[dimension]) && x[dimension].length>1),
    distribution:groups.map(([name,items])=>({name,...indicators(items)})),
    online:measure(rows,"online",x=>x.online), abandoned:count(rows,x=>x.inform && now-x.inform>7*86400000),
    archived:metrics.archived, lifecycle:breakdown(rows,"life"), approvals:breakdown(rows,"approval"),
    groupCounts:breakdown(rows,"groups"), multipleGroups:rows.some(x=>x.groups?.length>1),
    averageUptime:tracked.length ? Math.round(sum(tracked,"uptime")/tracked.length/3600) : null,
    rebooted:count(rows,x=>x.events>0), versions:breakdown(rows.filter(x=>x.firmware),"firmware"),
    wifi:{clients:sum(rows,"clients"),valid,weak:valid ? sum(rows,"weak") : null,
      average:valid ? Math.round(sum(rows,"signal")/valid) : null,cpes:count(rows,x=>x.valid>0)},
    geography:geo ? breakdown(rows.filter(x=>x.city),"city") : null, intervalMinutes:interval/60000,onlineMinutes };
}
