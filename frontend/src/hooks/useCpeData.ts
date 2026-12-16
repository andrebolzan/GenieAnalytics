import { useCallback, useEffect, useState } from 'react'

type CpeRow = { id: string; name: string; title: string; subtitle: string; meta: string; manufacturer: string; model: string; serial: string; firmware: string; hardware: string; mac: string; login: string; wanIp: string; lastInform: string }
type CpeList = { page: number; pages: number; total: number; items: CpeRow[] }

export function useCpeData(view: 'cpes' | 'map', selectedCpeId: string, page: number,
  limit: number, submittedSearch: string, selectedManufacturer: string, selectedModel: string) {
  const [list, setList] = useState<CpeList | null>(null)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')

  const loadList = useCallback(async (nextPage: number, query: string, manufacturer: string, model: string, signal: AbortSignal) => {
    setListLoading(true); setListError('')
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: String(limit), search: query })
      if (manufacturer) params.set('manufacturer', manufacturer)
      if (model) params.set('model', model)
      const response = await fetch(`/analytics/api/inventory/devices?${params}`, { signal, credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Falha ao carregar as CPEs.')
      if (!signal.aborted) setList(data)
    } catch (error) { if (signal.aborted) return; setList(null); setListError(error instanceof Error ? error.message : 'Falha ao carregar as CPEs.') }
    finally { if (!signal.aborted) setListLoading(false) }
  }, [limit])

  useEffect(() => {
    if (view !== 'cpes' || selectedCpeId) return
    const controller = new AbortController()
    void loadList(page, submittedSearch, selectedManufacturer, selectedModel, controller.signal)
    return () => controller.abort()
  }, [view, page, submittedSearch, selectedManufacturer, selectedModel, selectedCpeId, loadList])

  return { list, listLoading, listError }
}
