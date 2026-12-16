// Ordered by layer. Never infer a TR-181 port's role from its index.
const sources = []
export const trafficProjection = {}
function add(layer, path, side, prefix = "Bytes") {
  const fields = [prefix + "Received", prefix + "Sent"]
  for (const field of fields) {
    trafficProjection[path + "." + field + "._value"] = 1
    trafficProjection[path + "." + field + "._timestamp"] = 1
  }
  sources.push({ layer, path, side, fields })
}

// Only project IP interfaces explicitly mapped for a known model.
const profiles = JSON.parse(process.env.ANALYTICS_TRAFFIC_IP_PROFILES || "[]")
function addIpProfile({ manufacturer, model, wan, lan }) {
  if (!manufacturer || !model || (wan != null && wan === lan)) throw new Error("Perfil de tráfego inválido")
  for (const [side, index] of [["WAN", wan], ["LAN", lan]]) {
    if (index == null) continue
    if (!Number.isSafeInteger(index) || index < 1) throw new Error("Índice IP inválido")
    add("ip", "Device.IP.Interface." + index + ".Stats", side)
    sources.at(-1).profile = { manufacturer, model }
  }
}
for (const profile of profiles) addIpProfile(profile)

const igd = "InternetGatewayDevice"
add("common", igd + ".WANDevice.1.WANCommonInterfaceConfig", "WAN", "TotalBytes")
for (let i = 1; i <= 8; i++) {
  const eth = "Device.Ethernet.Interface." + i
  trafficProjection[eth + ".Upstream._value"] = 1
  add("ethernet", eth + ".Stats", null)
}
for (let i = 1; i <= 8; i++) {
  add("lan", igd + ".LANDevice.1.LANEthernetInterfaceConfig." + i + ".Stats", "LAN")
  for (const type of ["WANIPConnection", "WANPPPConnection"]) {
    add(type, igd + ".WANDevice.1.WANConnectionDevice.1." + type + "." + i + ".Stats", "WAN", "EthernetBytes")
  }
}

export function trafficSamples(document, now, maxAge) {
  const selected = {}
  const rows = []
  for (const { layer, path, side, fields, profile } of sources) {
    if (profile && (document._deviceId?._Manufacturer !== profile.manufacturer ||
      document._deviceId?._ProductClass !== profile.model)) continue
    const parts = path.split(".")
    const parent = parts.slice(0, -1).reduce((node, key) => node?.[key], document)
    const stats = parent?.[parts.at(-1)]
    if (!stats) continue
    const upstream = parent.Upstream?._value
    const network = side ?? ([true, 1, "1", "true"].includes(upstream) ? "WAN"
      : [false, 0, "0", "false"].includes(upstream) ? "LAN" : null)
    if (!network || (selected[network] && selected[network] !== layer)) continue
    for (const field of fields) {
      const { _value: value, _timestamp: timestamp } = stats[field] ?? {}
      if (typeof value !== "string" && !Number.isSafeInteger(value) && typeof value !== "bigint") continue
      if (!/^\d{1,20}$/.test(String(value)) || BigInt(value) >= 2n ** 64n) continue
      const sampled_at = new Date(timestamp)
      const age = now - sampled_at.getTime()
      if (!timestamp || !Number.isFinite(age) || age < 0 || age > maxAge) continue
      selected[network] = layer
      rows.push({ network, source: path, direction: field.endsWith("Sent") ? "TX" : "RX", sampled_at, bytes: String(value) })
    }
  }
  return rows
}

// Input newest first. A wrap cannot reliably be distinguished from a reboot.
export function trafficRates(rows) {
  const previous = new Map()
  return [...rows].reverse().map(row => {
    const key = [row.network, row.source, row.direction].join("/")
    const base = previous.get(key)
    previous.set(key, row)
    const elapsed = base && row.sampled_at - base.sampled_at
    const delta = base && BigInt(row.bytes) - BigInt(base.bytes)
    const reset = Boolean(base && (delta < 0n || (row.uptime != null && base.uptime != null && row.uptime < base.uptime)))
    const valid = elapsed > 0 && !reset
    return { ...row, reset, delta: valid ? String(delta) : null, bps: valid ? Number(delta) * 8000 / elapsed : null }
  }).reverse()
}
