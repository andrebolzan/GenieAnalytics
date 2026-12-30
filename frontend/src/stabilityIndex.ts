export type StabilityGroup = { manufacturer: string; total: number; tracked: number; stable: number }

export function stabilityIndex(groups: StabilityGroup[] = [], selected = '') {
  const options = groups.map(group => group.manufacturer)
  const manufacturer = options.includes(selected) ? selected : ''
  let total = 0, tracked = 0, stable = 0
  for (const group of groups) {
    if (manufacturer && manufacturer !== group.manufacturer) continue
    total += group.total
    tracked += group.tracked
    stable += group.stable
  }
  return { options, manufacturer, total, tracked, stable, percent: tracked && total ? 100 * stable / tracked : null }
}
