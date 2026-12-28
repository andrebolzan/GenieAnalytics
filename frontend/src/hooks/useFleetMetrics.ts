import { useMemo, useState } from 'react'
import { summarize, type Device } from '../fleet'

export function useFleetMetrics(rows: Device[]) {
  const [manufacturer, setManufacturer] = useState('')
  const [tag, setTag] = useState('')
  const [status, setStatus] = useState('')

  const { scope, selected, groups } = useMemo(
    () => summarize(rows, manufacturer, tag, status),
    [rows, manufacturer, tag, status],
  )
  const brands = useMemo(
    () => [...new Set(rows.map(row => row.manufacturer).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [rows],
  )
  const tags = useMemo(
    () => [...new Set(rows.flatMap(row => row.tags).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [rows],
  )
  const rma = useMemo(() => rows.filter(row => row.tags.includes('RMA')).length, [rows])

  return {
    manufacturer, setManufacturer,
    tag, setTag,
    status, setStatus,
    scope, selected, groups, brands, tags, rma,
  }
}
