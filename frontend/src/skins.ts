export const skinRegistry = {
  standard: { label: 'Padrão', order: ['inventory', 'telemetry'] },
  noc: { label: 'NOC', order: ['telemetry', 'inventory'] },
} as const

export type Skin = keyof typeof skinRegistry
const key = 'genieanalytics.skin'

export function readSkin(): Skin {
  try {
    const value = localStorage.getItem(key)
    if (value && Object.hasOwn(skinRegistry, value)) return value as Skin
  } catch { /* Storage may be disabled by browser policy. */ }
  return 'standard'
}

export function selectSkin(value: string): Skin {
  const skin = Object.hasOwn(skinRegistry, value) ? value as Skin : 'standard'
  try { localStorage.setItem(key, skin) } catch { /* Keep the in-memory selection. */ }
  return skin
}
