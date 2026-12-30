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

export function qaFleet({ items, total }: { items: Device[], total: number }) {
  if (total !== 100 || items?.length !== total ||
      new Set(items.map(row => row.serial)).size !== total ||
      !items.every(row => /^QA(?:00[0-9]{2}|0100)$/.test(row.serial) && row.serial !== 'QA0000'
        && Object.hasOwn(states, row.status) && Array.isArray(row.tags))) return null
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
