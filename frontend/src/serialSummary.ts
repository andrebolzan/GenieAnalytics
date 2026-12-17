export type SerialSummary = { missing: number; groups: number; affected: number }

export function serialWarningText(summary: SerialSummary | null) {
  if (!summary || (!summary.missing && !summary.groups)) return null
  return `Inventário completo · CPEs sem SN válido: ${summary.missing} · SNs duplicados: ${summary.groups} (${summary.affected} CPEs)`
}
