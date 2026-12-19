export const states = {
  online: 'Online', offline: 'Offline', abandonada: 'Abandonadas', arquivada: 'Arquivadas',
}
export type Device = {
  serial: string
  status: keyof typeof states
  manufacturer: string
  model: string
  tags: string[]
}

export function completeFleet({ items, total }: { items: Device[], total: number }) {
  if (!total || !Array.isArray(items) || items.length !== total ||
      !items.every(row => row.serial && row.manufacturer && row.model &&
        Object.hasOwn(states, row.status) && Array.isArray(row.tags)) ||
      new Set(items.map(row => row.serial)).size !== total) return null
  return items
}

export function summarize(rows: Device[], manufacturer: string, tag: string, status: string) {
  const scope = rows.filter(row => (!manufacturer || row.manufacturer === manufacturer)
    && (!tag || row.tags.includes(tag)))
  const selected = scope.filter(row => !status || row.status === status)
  const groups = [...new Set(selected.map(row => row.manufacturer))].sort().map(name => {
    const devices = selected.filter(row => row.manufacturer === name)
    const models = [...new Set(devices.map(row => row.model))].sort().map(model => ({
      model, count: devices.filter(row => row.model === model).length,
    })).sort((a,b) => b.count - a.count)
    return { name, count: devices.length, models }
  }).sort((a,b) => b.count - a.count)
  return { scope, selected, groups }
}
