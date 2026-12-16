import { useState } from 'react'
import { summarize, type Device } from '../fleet'

export function useFleetMetrics(rows: Device[]) {
  const [manufacturer, setManufacturer] = useState('')
  const [tag, setTag] = useState('')
  const [status, setStatus] = useState('')
  const { scope, selected, groups } = summarize(rows, manufacturer, tag, status)
  const brands = [...new Set(rows.map(row => row.manufacturer))].sort()
  const tags = [...new Set(rows.flatMap(row => row.tags))].sort()
  const rma = rows.filter(row => row.tags.includes('RMA')).length

  return { manufacturer, setManufacturer, tag, setTag, status, setStatus,
    scope, selected, groups, brands, tags, rma }
}
