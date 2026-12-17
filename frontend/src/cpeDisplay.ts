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

export function spectrum(channel: number, bandwidth: number, signal: number) {
  const center = channel === 14 ? 2484 : (channel <= 13 ? 2407 : 5000) + channel * 5
  const width = [20, 40, 80, 160].includes(bandwidth) ? bandwidth : 20
  return Array.from({ length: 41 }, (_, i) => {
    const offset = (i - 20) / 20
    return [center + offset * width / 2, signal - (100 + signal) * offset ** 2]
  })
}

const scoreLabels = { good: 'Bom', attention: 'Atenção', critical: 'Crítico', unavailable: 'Indisponível' }

export function scoreText(value?: number | null, status?: keyof typeof scoreLabels) {
  if (!Number.isFinite(value) || status === 'unavailable') return 'Indisponível'
  return status ? `${value}/100 · ${scoreLabels[status]}` : `${value}/100`
}
