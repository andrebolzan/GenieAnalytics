import { useEffect, useState } from 'react'

export type CpeListItem = {
  id: string
  name: string
  title: string
  manufacturer: string
  model: string
  firmware: string
  hardware: string
  mac: string
  login: string
  wanIp: string
  tags: string[]
  locality?: string
  serial: string
  lastInform: string
}

type CpeList = {
  items: CpeListItem[]
  total: number
  page: number
  pages: number
}

export function useCpeData(
  view: 'cpes' | 'map',
  selectedCpeId: string,
  page: number,
  limit: number,
  search: string,
  manufacturer: string,
  model: string,
  archived=false,
) {
  const [list, setList] = useState<CpeList | null>(null)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')

  useEffect(() => {
    if (view !== 'cpes' || selectedCpeId) {
      setList(null)
      setListLoading(false)
      setListError('')
      return
    }

    const controller = new AbortController()
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    })
    if (archived) params.set('archived','1')
    setList(null)
    if (search.trim()) params.set('search', search.trim())
    if (manufacturer) params.set('manufacturer', manufacturer)
    if (model) params.set('model', model)

    setListLoading(true)
    setListError('')
    fetch(`/analytics/api/inventory/devices?${params}`, {
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Não foi possível carregar as CPEs.')
        if (!Array.isArray(data.items) || !Number.isFinite(data.total)) {
          throw new Error('A resposta do inventário de CPEs está inválida.')
        }
        return data as CpeList
      })
      .then(data => setList(data))
      .catch(error => {
        if (!controller.signal.aborted) {
          setListError(error instanceof Error ? error.message : 'Não foi possível carregar as CPEs.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setListLoading(false)
      })

    return () => controller.abort()
  }, [view, selectedCpeId, page, limit, search, manufacturer, model, archived])

  return { list, listLoading, listError }
}
