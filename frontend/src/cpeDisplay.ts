const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

export function compareFields(a: string, b: string, date: boolean) {
  if (date) return (Date.parse(a) || 0) - (Date.parse(b) || 0)
  return collator.compare(a || '', b || '')
}

export function telemetryWindow<T extends { timestamp: string }>(samples: T[], hours: number) {
  const ordered = samples.filter(s => Number.isFinite(Date.parse(s.timestamp)))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
  if (!ordered.length) return []
  const start = Date.parse(ordered[ordered.length - 1].timestamp) - hours * 3600000
  return ordered.filter(s => Date.parse(s.timestamp) >= start)
}

export function validSignal(value: unknown): value is number {
  return typeof value === 'number' && value >= -100 && value <= -1
}

export function frequency(input: number | string) {
  const channel = Number(input)
  if (!Number.isInteger(channel)) return null
  if (channel === 14) return 2484
  if (channel >= 1 && channel <= 13) return 2407 + channel * 5
  if (channel >= 32 && channel <= 177) return 5000 + channel * 5
  return null
}

export function spectrum(channel: number, bandwidth: number, signal: number | null) {
  const center = frequency(channel)
  if (center == null) return []
  const width = [20, 40, 80, 160].includes(bandwidth) ? bandwidth : 20
  return Array.from({ length: 41 }, (_, i) => {
    const offset = (i - 20) / 20
    return [center + offset * width / 2, signal == null ? 1 - offset ** 2 : signal - (100 + signal) * offset ** 2]
  })
}

const scoreLabels = { good: 'Bom', attention: 'Atenção', critical: 'Crítico', unavailable: 'Indisponível' }

export function scoreText(value?: number | null, status?: keyof typeof scoreLabels) {
  if (!Number.isFinite(value) || status === 'unavailable') return 'Indisponível'
  return status ? `${value}/100 · ${scoreLabels[status]}` : `${value}/100`
}

type Reading = { value: number; path: string; timestamp?: string | null }
export type ReportedChannel = {
  channelsInUse?:number[]; bandwidth?:number|null; inferredWidth?:boolean; primary?:number|null
  centerChannel?:number; frequencyMHz?:number; centerMHz?:number; networks?:{ssid:string|null;accessPoint:string}[]
  radioIndex: number; channel: number; observedAt: string | null; isAuto?: boolean | null }
export type ReportedTelemetry = {
  opticalEnabled?: boolean
  uptimeAt?: string | null
  cpu?: Reading | null
  ram?: Reading | null
  sensors?: (Reading & { name: string })[]
  activeHosts?: number | null
  wifiChannels?: ReportedChannel[]
}

export function reportedValue(reading: Reading | null | undefined, unit: string) {
  if (!reading) return 'Sem leitura'
  return `${reading.value.toLocaleString('pt-BR')}${unit} · ${reportedAt(reading.timestamp)}`
}

export function reportedAt(timestamp?: string | null) {
  return timestamp ? new Date(timestamp).toLocaleString('pt-BR') : 'sem horário de origem'
}

export function channelLabels(rows: ReportedChannel[] = []) {
  const labels = rows.map(row => {
    const mode = row.isAuto == null ? '' : row.isAuto ? ' automático' : ' manual'
    return `${row.primary===null ? "Em uso" : "Canal"} ${row.channel}${mode} · ${reportedAt(row.observedAt)}`
  })
  return [...new Set(labels)]
}
