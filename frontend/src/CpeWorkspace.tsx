import SerialWarning from './SerialWarning'
import { useCpeData, type CpeListItem } from './hooks/useCpeData'
import { cpeHash } from './cpeRoute'
import './CpeWorkspace.css'
import { scoreText, compareFields, spectrum, telemetryWindow, validSignal } from './cpeDisplay'
import { useCallback, useEffect, useMemo, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import { Activity, ArrowDown, ArrowLeft, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Cpu, MapPinned, Search, Router, Settings2, RotateCcw, Wifi, Radio, Smartphone } from 'lucide-react'

type InventoryRow = CpeListItem & { online?: boolean | null; rxDbm?: number | null; wifiScore?: number | null }
type CpeColumn = 'online' | 'rxDbm' | 'wifiScore' | 'name' | 'manufacturer' | 'model' | 'firmware' | 'hardware' | 'mac' | 'login' | 'wanIp' | 'lastInform'
type ManufacturerFacet = { name: string; count: number; models: { name: string; count: number }[] }
type CpeDetails = {
  wifiScore?: { total: number | null; signal: number | null; channel: number | null
    status?: 'good' | 'attention' | 'critical' | 'unavailable'
    coverage?: { clients: number; withRssi: number; channels: number; surveyed: number }
  }
  id: string; manufacturer: string | null; model: string | null; serial: string | null
  firmware: string | null; hardware: string | null; mac: string | null
  tags?: string[]; ipv6?: string | null
  uptime: string | number | null; lastInform: string | null
  cpu: { path: string; value: number; timestamp: string | null } | null
  login?: { type: string; value: string; path: string } | null; wanIp?: string | null; fields?: Record<string, unknown>
}
type CpuSample = { ram?: number; temperature?: number | null; timestamp: string; value: number; path?: string; parameterTimestamp?: string | null }
type MapPoint = { id: string; label: string; manufacturer: string | null; model: string | null; latitude: number | null; longitude: number | null; cep: string; street: string; complement: string; neighborhood: string; city: string; state: string }
type LocatedMapPoint = MapPoint & { latitude: number; longitude: number }
type CpeTab = 'overview' | 'cpu' | 'traffic' | 'wifi-analysis' | 'timeline' | 'clients' | 'diagnostic' | 'history' | 'configuration' | 'logins' | 'neighbors' | 'wifi'

type Props = { view: 'cpes' | 'map'; role: string; selectedCpeId: string; selectedCpeTab: string; mapFocusId: string; filters: { manufacturer: string; model: string }; onFilterChange: (manufacturer: string, model: string) => void; onSelectCpe: (id: string) => void; onCpeTabChange: (tab: string) => void; onOpenMap: (id?: string) => void; onOpenCpe: (id: string) => void }

const numberFormat = new Intl.NumberFormat('pt-BR')
const timeFormat = (value: string | null) => value ? new Date(value).toLocaleString('pt-BR') : 'Não informado'
const cpeColumnLabels: Record<CpeColumn, string> = { online: 'Status', rxDbm: 'Rx (dBm)', wifiScore: 'Wi-Fi Score', name: 'Serial', manufacturer: 'Fabricante', model: 'Modelo', firmware: 'Firmware', hardware: 'Hardware', mac: 'MAC reportado', login: 'Login PPPoE', wanIp: 'IP WAN', lastInform: 'Último Inform' }
const defaultCpeColumns: CpeColumn[] = ['online', 'login', 'name', 'manufacturer', 'model', 'firmware', 'rxDbm', 'wifiScore', 'wanIp', 'lastInform']

const states = { offline: 'Offline', weak: 'Sinal fraco', online: 'Online', unknown: 'Sem informação' }
function stateOf(row: InventoryRow) {
  if (row.online == null) return 'unknown'
  if (!row.online) return 'offline'
  return (row.rxDbm != null && row.rxDbm <= -27) || (row.wifiScore != null && row.wifiScore < 50) ? 'weak' : 'online'
}

function inventoryCell(item: InventoryRow, column: CpeColumn, href: string, now: number) {
  const missing = <span className="cpe-field-empty" title="Não informado" aria-label="Não informado">—</span>
  if (column === 'name') return <a className="inventory-serial" href={href}>{item.serial || item.id}</a>
  if (column === 'online') {
    const state = stateOf(item)
    return <span className={`inventory-state ${state}`} title={states[state]} aria-label={states[state]} role="img" />
  }
  if (column === 'rxDbm') return item.rxDbm == null ? missing :
    <span className={item.rxDbm <= -27 ? 'critical' : 'good'}>{item.rxDbm.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}</span>
  if (column === 'wifiScore') {
    const n = item.wifiScore
    if (n == null) return missing
    return <span className={`inventory-score ${n < 50 ? 'critical' : n < 70 ? 'warning' : 'good'}`} title={`${n}/100`}>
      <span><i style={{ width: n + '%' }} /></span>{n}
    </span>
  }
  if (column === 'lastInform') {
    const elapsed = now - Date.parse(item.lastInform)
    if (!Number.isFinite(elapsed)) return missing
    const minutes = Math.floor(elapsed / 60000)
    const text = minutes < 0 ? timeFormat(item.lastInform) : minutes < 1 ? 'agora' : minutes < 60 ? `há ${minutes} min`
      : minutes < 1440 ? `há ${Math.floor(minutes / 60)} h` : `há ${Math.floor(minutes / 1440)} d`
    return <time dateTime={item.lastInform} title={timeFormat(item.lastInform)}>{text}</time>
  }
  return item[column] || missing
}

export default function CpeWorkspace({ view, role, selectedCpeId, selectedCpeTab, mapFocusId, filters, onFilterChange, onSelectCpe, onCpeTabChange, onOpenMap, onOpenCpe }: Props) {
  const [search, setSearch] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [limit, setLimit] = useState(25)
  const [sort, setSort] = useState<CpeColumn | ''>('')
  const [descending, setDescending] = useState(false)
  function orderBy(column: CpeColumn | '') {
    setDescending(column === sort && !descending)
    setSort(column)
  }
  const [page, setPage] = useState(1)
  useEffect(() => {
    if (search === submittedSearch) return
    const timer = window.setTimeout(() => { setPage(1); setSubmittedSearch(search) }, 250)
    return () => window.clearTimeout(timer)
  }, [search, submittedSearch])
  const [facets, setFacets] = useState<ManufacturerFacet[]>([])
  const [facetError, setFacetError] = useState('')
  const { manufacturer: selectedManufacturer, model: selectedModel } = filters
  const { list, listLoading, listError } = useCpeData(
    view, selectedCpeId, page, limit, submittedSearch, selectedManufacturer, selectedModel)
  const [cpeColumns, setCpeColumns] = useState<CpeColumn[]>(defaultCpeColumns)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [columnsSaving, setColumnsSaving] = useState(false)
  const [columnsMessage, setColumnsMessage] = useState('')
  const [detail, setDetail] = useState<CpeDetails | null>(null)
  const [cpuHistory, setCpuHistory] = useState<CpuSample[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [sampleIntervalMinutes, setSampleIntervalMinutes] = useState(50)
  const [retentionDays, setRetentionDays] = useState(30)
  const [detailTab, setDetailTab] = useState<CpeTab>(selectedCpeTab === 'reboots' ? 'history' : (selectedCpeTab as CpeTab) || 'overview')
  const [tabResult, setTabResult] = useState<{ id: string; tab: CpeTab; data: any } | null>(null)
  const tabData = tabResult?.id === selectedCpeId && tabResult.tab === detailTab ? tabResult.data : null
  const [trafficHours, setTrafficHours] = useState(24)
  const [tabLoading, setTabLoading] = useState(false)
  const [mapCanRead, setMapCanRead] = useState(role === 'admin')
  const [mapCanWrite, setMapCanWrite] = useState(role === 'admin')
  const [mapPoints, setMapPoints] = useState<MapPoint[]>([])
  const [mapCpes, setMapCpes] = useState<MapPoint[]>([])
  const [mapCpeId, setMapCpeId] = useState('')
  const [cep, setCep] = useState('')
  const [address, setAddress] = useState({ street: '', complement: '', neighborhood: '', city: '', state: '' })
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')
  const [cepLoading, setCepLoading] = useState(false)
  const [mapSaving, setMapSaving] = useState(false)
  const [mapSaveMessage, setMapSaveMessage] = useState('')
  const [mapLoading, setMapLoading] = useState(false)
  const [mapError, setMapError] = useState('')

  useEffect(() => {
    if (selectedCpeTab === 'reboots') setDetailTab('history')
    else if (selectedCpeId && ['overview', 'cpu', 'traffic', 'wifi-analysis', 'timeline', 'clients', 'diagnostic', 'history', 'configuration', 'logins', 'neighbors', 'wifi'].includes(selectedCpeTab)) setDetailTab(selectedCpeTab as CpeTab)
  }, [selectedCpeId, selectedCpeTab])

  useEffect(() => {
    setPage(1)
  }, [selectedManufacturer, selectedModel])

  const loadDetail = useCallback(async (id: string, signal: AbortSignal, reset = false) => {
    if (reset) { setDetail(null); setCpuHistory([]) }
    setDetailError(''); setDetailLoading(true)
    try {
      const response = await fetch(`/analytics/api/cpes/${encodeURIComponent(id)}`, { signal, credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Falha ao carregar o detalhe da CPE.')
      if (signal.aborted) return
      setDetail(data.cpe); setCpuHistory(data.cpuHistory || []); setSampleIntervalMinutes(data.sampleIntervalMinutes || 50); setRetentionDays(data.retentionDays || 30)
    } catch (error) { if (!signal.aborted) setDetailError(error instanceof Error ? error.message : 'Falha ao carregar o detalhe da CPE.') }
    finally { if (!signal.aborted) setDetailLoading(false) }
  }, [])

  useEffect(() => {
    if (view !== 'cpes' || selectedCpeId) return
    fetch('/analytics/api/inventory/device-facets', { credentials: 'same-origin' })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Falha ao carregar fabricantes.'); setFacets(data.manufacturers || []) })
      .catch(error => setFacetError(error instanceof Error ? error.message : 'Falha ao carregar fabricantes.'))
    fetch('/analytics/api/profile/cpe-list', { credentials: 'same-origin' })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Falha ao carregar o perfil.'); const valid = (data.columns || []).filter((column: string): column is CpeColumn => column in cpeColumnLabels); setCpeColumns(valid.includes('name') ? valid : defaultCpeColumns) })
      .catch(() => setCpeColumns(defaultCpeColumns))
  }, [view, selectedCpeId])

  useEffect(() => {
    if (view !== 'cpes' || !selectedCpeId) return
    const controller = new AbortController()
    void loadDetail(selectedCpeId, controller.signal, true)
    const timer = window.setInterval(() => void loadDetail(selectedCpeId, controller.signal), 30000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [view, selectedCpeId, loadDetail])

  useEffect(() => {
    let active = true
    setMapCanRead(role === 'admin')
    setMapCanWrite(role === 'admin')
    if (role === 'admin') return
    fetch('/analytics/api/auth/session', { credentials: 'same-origin' })
      .then(r => r.ok ? r.json() : null)
      .then(session => {
        if (!active || !session?.authenticated || session.role !== role) return
        setMapCanRead(session.mapCanRead === true)
        setMapCanWrite(session.mapCanWrite === true)
      }).catch(() => {})
    return () => { active = false }
  }, [role])

  useEffect(() => {
    if (view !== 'map' || (!mapCanRead && role !== 'admin')) { if (view === 'map') setMapError('Seu perfil não tem permissão para consultar o mapa.'); return }
    setMapCpeId(mapFocusId)
    setMapLoading(true); setMapError('')
    fetch('/analytics/api/cpes/map/points', { credentials: 'same-origin' })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Falha ao consultar o mapa.'); setMapPoints(data.points || []); setMapCpes(data.cpes || []) })
      .catch(error => setMapError(error instanceof Error ? error.message : 'Falha ao consultar o mapa.'))
      .finally(() => setMapLoading(false))
  }, [view, role, mapCanRead, mapFocusId])

  useEffect(() => {
    const setTabData = (data: unknown) => setTabResult({ id: selectedCpeId, tab: detailTab, data })
    if (view !== 'cpes' || !selectedCpeId || detailTab === 'overview' || detailTab === 'cpu' || detailTab === 'wifi-analysis') { setTabData(null); return }
    const endpoint: Record<string, string> = { traffic: `traffic?hours=${trafficHours}`, timeline: 'timeline', clients: 'clients', diagnostic: 'diagnostic', history: 'history', configuration: 'configuration', logins: 'logins', neighbors: 'wifi-analysis', wifi: 'wifi' }
    let active = true
    setTabData(null)
    setTabLoading(true)
    fetch(`/analytics/api/cpes/${encodeURIComponent(selectedCpeId)}/${endpoint[detailTab]}`, { credentials: 'same-origin' })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Não foi possível carregar esta guia.'); if (active) setTabData(data) })
      .catch(error => active && setTabData({ error: error instanceof Error ? error.message : 'Não foi possível carregar esta guia.' }))
      .finally(() => { if (active) setTabLoading(false) })
    return () => { active = false }
  }, [selectedCpeId, detailTab, view, trafficHours])

  useEffect(() => {
    const selected = mapCpes.find(item => item.id === mapCpeId)
    if (!selected) return
    setCep(selected.cep || '')
    setAddress({ street: selected.street || '', complement: selected.complement || '', neighborhood: selected.neighborhood || '', city: selected.city || '', state: selected.state || '' })
    setLatitude(selected.latitude == null ? '' : String(selected.latitude))
    setLongitude(selected.longitude == null ? '' : String(selected.longitude))
    setMapSaveMessage('')
  }, [mapCpeId, mapCpes])

  async function lookupCep() {
    const digits = cep.replace(/\D/g, '')
    if (!/^\d{8}$/.test(digits)) { setMapError('Informe um CEP com 8 dígitos.'); return }
    setCepLoading(true); setMapError(''); setMapSaveMessage('')
    try {
      const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
      const data = await response.json()
      if (!response.ok || data.erro) throw new Error('CEP não encontrado na consulta ViaCEP.')
      setCep(data.cep || digits)
      setAddress({ street: data.logradouro || '', complement: data.complemento || '', neighborhood: data.bairro || '', city: data.localidade || '', state: data.uf || '' })
      setMapSaveMessage('Endereço preenchido pelo ViaCEP. Informe as coordenadas exatas da instalação da CPE.')
    } catch (error) { setMapError(error instanceof Error ? error.message : 'Não foi possível consultar o CEP.') }
    finally { setCepLoading(false) }
  }

  async function saveLocation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!mapCanRead || !mapCanWrite) return; setMapSaving(true); setMapError(''); setMapSaveMessage('')
    try {
      const response = await fetch(`/analytics/api/cpes/${encodeURIComponent(mapCpeId)}/location`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cep, ...address, latitude: Number(latitude), longitude: Number(longitude) })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Falha ao salvar localização.')
      setMapSaveMessage('Localização da CPE salva.')
      const refreshed = await fetch('/analytics/api/cpes/map/points', { credentials: 'same-origin' }).then(r => r.json())
      setMapPoints(refreshed.points || []); setMapCpes(refreshed.cpes || [])
    } catch (error) { setMapError(error instanceof Error ? error.message : 'Falha ao salvar localização.') }
    finally { setMapSaving(false) }
  }

  function toggleCpeColumn(column: CpeColumn) {
    if (column === 'name') return
    if (sort === column) setSort('')
    setCpeColumns(current => current.includes(column) ? current.filter(item => item !== column) : [...current, column])
    setColumnsMessage('')
  }

  function moveCpeColumn(index: number, direction: -1 | 1) {
    setCpeColumns(current => {
      const target = index + direction
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
    setColumnsMessage('')
  }

  async function saveCpeColumns() {
    setColumnsSaving(true); setColumnsMessage('')
    try {
      const response = await fetch('/analytics/api/profile/cpe-list', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ columns: cpeColumns }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Não foi possível salvar as colunas.')
      setColumnsMessage('Ordem e campos salvos no seu perfil.')
    } catch (error) { setColumnsMessage(error instanceof Error ? error.message : 'Não foi possível salvar as colunas.') }
    finally { setColumnsSaving(false) }
  }

  const rows: InventoryRow[] = [...(list?.items || [])]
  const now = Date.now()
  const counts = { online: 0, weak: 0, offline: 0, unknown: 0 }
  for (const row of rows) counts[stateOf(row)]++
  if (sort) rows.sort((a, b) => {
    const left = a[sort], right = b[sort]
    if (left == null || right == null) return Number(left == null) - Number(right == null)
    const diff = sort === 'online' ? Object.keys(states).indexOf(stateOf(a)) - Object.keys(states).indexOf(stateOf(b))
      : typeof left === 'number' && typeof right === 'number' ? left - right
      : compareFields(String(left), String(right), sort === 'lastInform')
    return diff * (descending ? -1 : 1)
  })
  const [windowHours, setWindowHours] = useState(24)
  const chartSamples = useMemo(() => telemetryWindow<CpuSample>(
    cpuHistory.length ? cpuHistory : detail?.cpu?.timestamp ? [{ timestamp: detail.cpu.timestamp, value: detail.cpu.value }] : [],
    windowHours
  ), [cpuHistory, detail, windowHours])
  const latest = chartSamples.at(-1)
  const hasTelemetry = chartSamples.some(s => s.ram != null)
  const hasTemperature = chartSamples.some(s => s.temperature != null)
  const cpuOption = useMemo(() => ({
    legend: { textStyle: { color: '#bbb' } },
    backgroundColor: 'transparent',
    tooltip: { trigger: 'axis', valueFormatter: (value: unknown) => `${Number(value)}%` },
    grid: { left: 42, right: 20, top: 48, bottom: 42 },
    xAxis: { type: 'time', axisLabel: { color: '#858197' }, axisLine: { lineStyle: { color: '#393446' } } },
    yAxis: { type: 'value', min: 0, max: 100, name: hasTemperature ? '% / °C' : '%', axisLabel: { color: '#858197' }, splitLine: { lineStyle: { color: '#292638' } } },
    series: [{ name: 'CPU', type: 'line', smooth: false, showSymbol: chartSamples.length === 1, connectNulls: false, data: chartSamples.map(sample => [sample.timestamp, sample.value]), color: '#00c853', lineStyle: { width: 2 } },
      ...(hasTelemetry ? [{ name: 'RAM', type: 'line', showSymbol: false, color: '#29b3ad',
        data: chartSamples.map(s => [s.timestamp, s.ram]) }] : []),
      ...(hasTemperature ? [{ name: 'Temperatura (°C)', type: 'line', showSymbol: false, color: '#e99542',
        tooltip: {valueFormatter: (value: unknown) => String(value) + ' °C'},
        data: chartSamples.map(s => [s.timestamp, s.temperature]) }] : [])],
  }), [chartSamples, hasTelemetry, hasTemperature])

  const [tabGroupsOrder, setTabGroupsOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('genieanalytics.tabGroupsOrder')
      if (saved) return JSON.parse(saved)
    } catch {}
    return ['overview', 'telemetria', 'redeLocal', 'diagnostico', 'gestao']
  })
  const [editTabOrder, setEditTabOrder] = useState(false)
  const [customNote, setCustomNote] = useState('')
  const [isEditingNote, setIsEditingNote] = useState(false)

  useEffect(() => {
    if (selectedCpeId) {
      try {
        setCustomNote(localStorage.getItem(`cpe.note.${selectedCpeId}`) || '')
      } catch {}
    }
  }, [selectedCpeId])

  const handleSaveNote = (text: string) => {
    setCustomNote(text)
    setIsEditingNote(false)
    if (selectedCpeId) {
      try {
        localStorage.setItem(`cpe.note.${selectedCpeId}`, text)
      } catch {}
    }
  }

  const moveTabGroup = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= tabGroupsOrder.length) return
    const next = [...tabGroupsOrder]
    ;[next[index], next[target]] = [next[target], next[index]]
    setTabGroupsOrder(next)
    try {
      localStorage.setItem('genieanalytics.tabGroupsOrder', JSON.stringify(next))
    } catch {}
  }

  if (view === 'cpes' && selectedCpeId) return <section className="page-content cpe-workspace">
    <div className="cpe-breadcrumbs cpe-detail-breadcrumbs"><button type="button" onClick={() => { onSelectCpe(''); onCpeTabChange('overview'); setDetail(null); setDetailTab('overview') }}>Dispositivos</button><ChevronRight size={14} /><span>Ficha da CPE</span><ChevronRight size={14} /><strong>{detail?.serial || selectedCpeId}</strong></div>
    {detailLoading && !detail && <div className="panel cpe-empty">Carregando dados atuais da CPE…</div>}
    {detailError && <div className="error-banner">{detailError}</div>}
    {detail && detail.id === selectedCpeId && <>
      <header className="page-heading cpe-identity">
        <div className="cpe-identity-main">
          <div className="eyebrow">FICHA DO EQUIPAMENTO</div>
          <h1>{detail.serial || detail.id}</h1>
          <p>{detail.manufacturer || 'Fabricante não informado'} · {detail.model || 'Modelo não informado'}</p>
          <div className="cpe-identity-facts">
            <span><small>FIRMWARE</small><strong>{detail.firmware || 'Não informado'}</strong></span>
            <span><small>ÚLTIMO CONTATO</small><strong>{timeFormat(detail.lastInform)}</strong></span>
            <span><small>IP WAN</small><strong>{detail.wanIp || 'Não informado'}</strong></span>
            <span><small>LOGIN PPPoE</small><strong>{detail.login?.value || 'Não informado'}</strong></span>
          </div>

          <div className="cpe-custom-note-bar" style={{ marginTop: '12px' }}>
            {isEditingNote ? (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  type="text"
                  placeholder="Anotação / apelido da CPE (ex: Cliente VIP, Roteador nos fundos)..."
                  defaultValue={customNote}
                  style={{ background: '#1c1c1c', border: '1px solid #00c853', borderRadius: '6px', color: '#fff', padding: '6px 12px', fontSize: '13px', width: '360px' }}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleSaveNote(e.currentTarget.value) }}
                  onBlur={(e) => handleSaveNote(e.currentTarget.value)}
                  autoFocus
                />
                <small style={{ color: '#888' }}>Pressione Enter para salvar</small>
              </div>
            ) : (
              <button
                type="button"
                style={{ background: 'transparent', border: '1px dashed #333', borderRadius: '6px', color: '#aaa', padding: '5px 10px', fontSize: '12px', cursor: 'pointer' }}
                onClick={() => setIsEditingNote(true)}
              >
                ✏️ <strong>Anotação da CPE:</strong> {customNote ? customNote : <span style={{ color: '#00c853' }}>+ Adicionar apelido ou nota do assinante</span>}
              </button>
            )}
          </div>
        </div>
        {mapCanRead && <button className="secondary-action" type="button" onClick={() => onOpenMap(detail.id)}><MapPinned size={16} /> {mapCanWrite ? 'Mapa e edição de localização' : 'Ver no mapa'}</button>}
      </header>
      <div className="cpe-detail-layout">
      <nav className="cpe-detail-tabs" role="tablist" aria-label="Guias da CPE">
        <div style={{ padding: '4px 8px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <small style={{ color: '#666', fontSize: '10px', textTransform: 'uppercase' }}>Abas de Detalhe</small>
          <button
            type="button"
            style={{ background: 'transparent', border: 'none', color: '#00c853', fontSize: '11px', cursor: 'pointer', textDecoration: 'underline' }}
            onClick={() => setEditTabOrder(!editTabOrder)}
          >
            {editTabOrder ? 'Concluir' : 'Reordenar'}
          </button>
        </div>

        {tabGroupsOrder.map((groupId, gIdx) => {
          if (groupId === 'overview') return (
            <div key="overview" className="cpe-detail-tab-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>VISÃO GERAL</span>
                {editTabOrder && (
                  <span style={{ display: 'flex', gap: '3px' }}>
                    <button type="button" disabled={gIdx === 0} onClick={() => moveTabGroup(gIdx, -1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↑</button>
                    <button type="button" disabled={gIdx === tabGroupsOrder.length - 1} onClick={() => moveTabGroup(gIdx, 1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↓</button>
                  </span>
                )}
              </div>
              <button role="tab" aria-selected={detailTab === 'overview'} className={detailTab === 'overview' ? 'selected' : ''} onClick={() => { setDetailTab('overview'); onCpeTabChange('overview') }}>Resumo do dispositivo</button>
            </div>
          )

          if (groupId === 'telemetria') return (
            <div key="telemetria" className="cpe-detail-tab-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>TELEMETRIA</span>
                {editTabOrder && (
                  <span style={{ display: 'flex', gap: '3px' }}>
                    <button type="button" disabled={gIdx === 0} onClick={() => moveTabGroup(gIdx, -1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↑</button>
                    <button type="button" disabled={gIdx === tabGroupsOrder.length - 1} onClick={() => moveTabGroup(gIdx, 1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↓</button>
                  </span>
                )}
              </div>
              {([['cpu', 'CPU'], ['traffic', 'Tráfego LAN'], ['wifi-analysis', 'Wi-Fi Analyzer']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={detailTab === id} className={detailTab === id ? 'selected' : ''} onClick={() => { setDetailTab(id); onCpeTabChange(id) }}>{label}</button>)}
            </div>
          )

          if (groupId === 'redeLocal') return (
            <div key="redeLocal" className="cpe-detail-tab-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>REDE LOCAL</span>
                {editTabOrder && (
                  <span style={{ display: 'flex', gap: '3px' }}>
                    <button type="button" disabled={gIdx === 0} onClick={() => moveTabGroup(gIdx, -1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↑</button>
                    <button type="button" disabled={gIdx === tabGroupsOrder.length - 1} onClick={() => moveTabGroup(gIdx, 1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↓</button>
                  </span>
                )}
              </div>
              {([['clients', 'Clientes e DHCP'], ['wifi', 'Wi-Fi'], ['neighbors', 'Vizinhos']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={detailTab === id} className={detailTab === id ? 'selected' : ''} onClick={() => { setDetailTab(id); onCpeTabChange(id) }}>{label}</button>)}
            </div>
          )

          if (groupId === 'diagnostico') return (
            <div key="diagnostico" className="cpe-detail-tab-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>DIAGNÓSTICO</span>
                {editTabOrder && (
                  <span style={{ display: 'flex', gap: '3px' }}>
                    <button type="button" disabled={gIdx === 0} onClick={() => moveTabGroup(gIdx, -1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↑</button>
                    <button type="button" disabled={gIdx === tabGroupsOrder.length - 1} onClick={() => moveTabGroup(gIdx, 1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↓</button>
                  </span>
                )}
              </div>
              <button role="tab" aria-selected={detailTab === 'timeline'} className={detailTab === 'timeline' ? 'selected' : ''} onClick={() => { setDetailTab('timeline'); onCpeTabChange('timeline') }}><Activity size={13} /> Linha do tempo</button>
            </div>
          )

          if (groupId === 'gestao') return (
            <div key="gestao" className="cpe-detail-tab-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>GESTÃO</span>
                {editTabOrder && (
                  <span style={{ display: 'flex', gap: '3px' }}>
                    <button type="button" disabled={gIdx === 0} onClick={() => moveTabGroup(gIdx, -1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↑</button>
                    <button type="button" disabled={gIdx === tabGroupsOrder.length - 1} onClick={() => moveTabGroup(gIdx, 1)} style={{ background: '#222', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', padding: '2px 5px', fontSize: '10px' }}>↓</button>
                  </span>
                )}
              </div>
              {([['diagnostic', 'Diagnóstico'], ['history', 'Histórico'], ['configuration', 'Configuração'], ['logins', 'Logins']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={detailTab === id} className={detailTab === id ? 'selected' : ''} onClick={() => { setDetailTab(id); onCpeTabChange(id) }}>{label}</button>)}
            </div>
          )

          return null
        })}
      </nav>
      <div className="cpe-detail-content" role="tabpanel">
      {detailTab === 'overview' ? <div className="cpe-detail-grid">
        {detail.tags && <><DetailValue label="Tags" value={detail.tags.join(' · ')} /><DetailValue label="IPv6" value={detail.ipv6 ?? null} /></>}
        <DetailValue label="ID GenieACS" value={detail.id} />
        <DetailValue label="Número de série" value={detail.serial} />
        <DetailValue label="Fabricante" value={detail.manufacturer} />
        <DetailValue label="Modelo" value={detail.model} />
        <DetailValue label="Firmware" value={detail.firmware} />
        <DetailValue label="Hardware" value={detail.hardware} />
        <DetailValue label="MAC reportado" value={detail.mac} />
        <DetailValue label="Uptime reportado" value={detail.uptime} />
        <DetailValue label="Último Inform" value={timeFormat(detail.lastInform)} />
        <WifiScorePanel score={detail.wifiScore} />
        <details className="wifi-score-info">
          <summary>Cobertura e cálculo da nota</summary>
          {detail.wifiScore?.coverage && <p>
            Clientes com RSSI válido: {detail.wifiScore.coverage.withRssi} de {detail.wifiScore.coverage.clients} ·
            Canais com Site Survey na mesma banda: {detail.wifiScore.coverage.surveyed} de {detail.wifiScore.coverage.channels}
          </p>}
          <p>Sinal (60%): média dos pontos por cliente associado. De −90 a −50 dBm, a nota sobe de 0 a 100, com limite nos extremos.</p>
          <p>Canal (40%): média dos canais avaliados. Cada BSSID no mesmo canal desconta 20 pontos de 100, até zero. Em 2,4 GHz, redes a 1–4 canais de distância descontam 16, 12, 8 ou 4 pontos. É uma estimativa de concorrência.</p>
          <p>0–49 crítico · 50–79 atenção · 80–100 bom. A nota exige sinal e canal avaliados. Uma busca vazia não confirma canal livre.</p>
        </details>
      </div> : detailTab === 'cpu' ? <section className="panel cpe-cpu-panel">
        <div className="cpe-latest-metrics" aria-label="Última amostra">
          <span>CPU <strong>{latest ? latest.value + '%' : '—'}</strong></span>
          <span>RAM <strong>{latest?.ram == null ? '—' : latest.ram + '%'}</strong></span>
          <span>Temperatura <strong>{latest?.temperature == null ? '—' : latest.temperature + ' °C'}</strong></span>
          {latest && <time dateTime={latest.timestamp}>{timeFormat(latest.timestamp)}</time>}
        </div>
        <label className="cpe-controls">Período até a última amostra <select value={windowHours} onChange={e => setWindowHours(Number(e.target.value))}>
          <option value={24}>24 horas</option><option value={168}>7 dias</option><option value={720}>30 dias</option>
        </select>{chartSamples.length} amostras</label>
        {chartSamples.length ? <>
          <ReactECharts notMerge option={cpuOption} style={{ height: 320, width: '100%' }} />
          <p className="cpe-chart-note">Coleta a cada {sampleIntervalMinutes} min · {`Retenção de ${retentionDays} dias`}</p>
        </> : <div className="cpe-empty">Sem amostras no período.</div>}
      </section> : detailTab === 'traffic' ? <>
          <label className="cpe-controls">Período de tráfego
            <select value={trafficHours} onChange={event => setTrafficHours(Number(event.target.value))}>
              <option value={24}>24 horas</option><option value={168}>7 dias</option><option value={720}>30 dias</option>
            </select>
          </label>
          <TrafficView key={trafficHours} data={tabData} loading={tabLoading} />
        </>
        : detailTab === 'wifi-analysis' ? <WifiAnalysisView key={selectedCpeId} sn={selectedCpeId} />
        : detailTab === 'history' || detailTab === 'timeline' ?
          <TimelineView key={selectedCpeId + detailTab} history={detailTab === 'history'} data={tabData} loading={tabLoading} />
        : detailTab === 'neighbors' ? <NeighborView key={selectedCpeId} data={tabData} loading={tabLoading} />
        : detailTab === 'clients' || detailTab === 'wifi' ?
          <ClientsView key={selectedCpeId + detailTab} wifiOnly={detailTab === 'wifi'} data={tabData} loading={tabLoading} />
        : detailTab === 'configuration' ? <ConfigurationView data={tabData} loading={tabLoading} />
        : detailTab === 'diagnostic' ? <DiagnosticView data={tabData} loading={tabLoading} />
        : <section className="panel cpe-cpu-panel"><h2>Logins associados ao SN</h2>
          {tabLoading ? <div className="cpe-empty">Carregando…</div> : <SafeData value={tabData?.items || tabData} />}</section>}
      </div></div>
    </>}
  </section>

  if (view === 'cpes') return <section className="page-content cpe-workspace">
    <div className="cpe-inventory-heading">
      <div className="cpe-breadcrumbs"><span>Dispositivos</span><ChevronRight size={14} /><strong>Inventário</strong>{selectedManufacturer && <><ChevronRight size={14} /><span>{selectedManufacturer}</span></>}{selectedModel && <><ChevronRight size={14} /><strong>{selectedModel}</strong></>}</div>
      <div className="cpe-title-row"><div><div className="eyebrow">INVENTÁRIO DE CPE</div><h1>Dispositivos</h1><p>Selecione um dispositivo para consultar a ficha e o histórico.</p></div><button className={`cpe-columns-toggle ${columnsOpen ? 'selected' : ''}`} type="button" aria-expanded={columnsOpen} onClick={() => setColumnsOpen(value => !value)}><Settings2 size={16} /> Colunas</button></div>
    </div>
    <SerialWarning />
    <div className="cpe-browser-toolbar"><form className="cpe-search" onSubmit={event => { event.preventDefault(); setPage(1); setSubmittedSearch(search) }}><Search size={17} /><input aria-label="Buscar por login PPPoE, serial, MAC, IP WAN, fabricante ou modelo" value={search} onChange={event => setSearch(event.target.value)} maxLength={80} placeholder="Login PPPoE, serial, MAC, IP WAN, fabricante ou modelo" /><button type="submit" disabled={listLoading}>{listLoading ? 'Buscando…' : 'Buscar'}</button></form><div className="cpe-gacs-filters"><label>Fabricante<select value={selectedManufacturer} onChange={event => { onFilterChange(event.target.value, ''); setPage(1) }}><option value="">Todos</option>{facets.map(facet => <option key={facet.name} value={facet.name}>{facet.name}</option>)}</select></label><label>Modelo<select value={selectedModel} disabled={!selectedManufacturer} onChange={event => { onFilterChange(selectedManufacturer, event.target.value); setPage(1) }}><option value="">Todos os modelos</option>{(facets.find(facet => facet.name === selectedManufacturer)?.models || []).map(model => <option key={model.name} value={model.name}>{model.name}</option>)}</select></label></div><span className="cpe-result-count">{listLoading ? 'Consultando GenieACS…' : `${numberFormat.format(list?.items.length ?? 0)} de ${numberFormat.format(list?.total ?? 0)} nesta página`}</span></div>
    {rows.length > 0 && !listError && <div className="inventory-health" title="Sinal fraco quando Rx ≤ −27 dBm ou Wi-Fi Score abaixo de 50">
      <span>Nesta página</span>
      {(Object.keys(counts) as (keyof typeof counts)[]).map(key => <span key={key} className={key}>{counts[key]} {states[key]}</span>)}
      <div aria-hidden="true">{Object.entries(counts).map(([key, count]) => <i key={key} className={key} style={{flex: count}} />)}</div>
    </div>}
    <div className="cpe-controls">
      <label>Por página <select value={limit} onChange={e => { setLimit(Number(e.target.value)); setPage(1) }}>
        {[10, 25, 50].map(n => <option key={n}>{n}</option>)}
      </select></label>
      <label>Ordenar nesta página <select value={sort} onChange={e => orderBy(e.target.value as CpeColumn | '')}>
        <option value="">Ordem original</option>
        {cpeColumns.map(c => <option key={c} value={c}>{cpeColumnLabels[c]}</option>)}
      </select></label>
      {sort && <button onClick={() => orderBy(sort)}>{descending ? '↓ Decrescente' : '↑ Crescente'}</button>}
      <button aria-pressed={sort === 'online' && !descending} onClick={() => { setSort(sort === 'online' && !descending ? '' : 'online'); setDescending(false) }}>Problemas primeiro</button>
      <button onClick={() => { setSearch(''); setSubmittedSearch(''); onFilterChange('', ''); setPage(1) }}>Limpar filtros</button>
    </div>
    {columnsOpen && <section className="panel cpe-columns-editor"><header><div><strong>Campos e ordem</strong><span>Essa configuração fica salva no seu perfil.</span></div><button type="button" onClick={() => { setCpeColumns(defaultCpeColumns); setColumnsMessage('') }}>Restaurar padrão</button></header><div className="cpe-columns-options">{(Object.keys(cpeColumnLabels) as CpeColumn[]).map(column => <label key={column}><input type="checkbox" checked={cpeColumns.includes(column)} disabled={column === 'name'} onChange={() => toggleCpeColumn(column)} /><span>{cpeColumnLabels[column]}{column === 'name' ? ' (obrigatório)' : ''}</span></label>)}</div><div className="cpe-column-order"><strong>Ordem da tabela</strong>{cpeColumns.map((column, index) => <div key={column}><span>{index + 1}. {cpeColumnLabels[column]}</span><button type="button" aria-label={`Mover ${cpeColumnLabels[column]} para cima`} disabled={index === 0} onClick={() => moveCpeColumn(index, -1)}><ArrowUp size={14} /></button><button type="button" aria-label={`Mover ${cpeColumnLabels[column]} para baixo`} disabled={index === cpeColumns.length - 1} onClick={() => moveCpeColumn(index, 1)}><ArrowDown size={14} /></button></div>)}</div><footer>{columnsMessage && <span>{columnsMessage}</span>}<button type="button" className="cpe-columns-save" disabled={columnsSaving} onClick={() => void saveCpeColumns()}>{columnsSaving ? 'Salvando…' : 'Salvar no meu perfil'}</button></footer></section>}
    {listError && <div className="error-banner">{listError}</div>}
    <div className="cpe-browser-layout"><aside className="panel cpe-facet-nav"><header><strong>Navegar</strong><button type="button" onClick={() => { onFilterChange('', ''); setPage(1) }}>Limpar</button></header>{facetError && <p className="cpe-facet-error">{facetError}</p>}{facets.map(facet => <div className="cpe-facet-group" key={facet.name}><button type="button" className={`cpe-facet-manufacturer ${selectedManufacturer === facet.name && !selectedModel ? 'selected' : ''}`} onClick={() => { onFilterChange(facet.name, ''); setPage(1) }}><span><ChevronDown size={14} />{facet.name}</span><small>{numberFormat.format(facet.count)}</small></button>{selectedManufacturer === facet.name && <div className="cpe-facet-models">{facet.models.map(item => <button type="button" className={selectedModel === item.name ? 'selected' : ''} key={item.name} onClick={() => { onFilterChange(selectedManufacturer, item.name); setPage(1) }}><span>{item.name}</span><small>{numberFormat.format(item.count)}</small></button>)}</div>}</div>)}{!facets.length && !facetError && <p className="cpe-facet-error">Carregando fabricantes…</p>}</aside>
      <section className="panel cpe-table-panel"><div className="cpe-table-scroll" role="region" aria-label="Resultados da consulta" tabIndex={0}><table aria-label="Inventário de CPEs" className="cpe-table inventory-turbo"><thead><tr>{cpeColumns.map(column => <th key={column} data-column={column} aria-sort={sort === column ? descending ? 'descending' : 'ascending' : undefined}>
          <button onClick={() => orderBy(column)}>{cpeColumnLabels[column]} {sort === column ? descending ? '↓' : '↑' : '↕'}</button>
        </th>)}</tr></thead><tbody>
        {rows.map(item => {
          const href = cpeHash(item.id, 'overview', selectedManufacturer, selectedModel)
          return <tr key={item.id} onClick={event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || window.getSelection()?.toString()) return
            event.preventDefault()
            onSelectCpe(item.id)
          }}>
            {cpeColumns.map(column => <td key={column} data-column={column} data-label={cpeColumnLabels[column]}>
              {inventoryCell(item, column, href, now)}
            </td>)}
          </tr>
        })}
        {!listLoading && list?.items.length === 0 && <tr><td colSpan={cpeColumns.length} className="cpe-empty">Nenhuma CPE encontrada para estes filtros.</td></tr>}
        {listLoading && !list && <tr><td colSpan={cpeColumns.length} className="cpe-empty">Carregando CPEs…</td></tr>}
      </tbody></table></div><footer className="cpe-pagination"><span>Página {list?.page ?? page} de {Math.max(1, list?.pages ?? 1)}</span><div><button disabled={listLoading || !list || page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={16} /> Anterior</button><button disabled={listLoading || !list || page >= list.pages} onClick={() => setPage(value => value + 1)}>Próxima <ChevronRight size={16} /></button></div></footer></section></div>
  </section>

  return <section className="page-content cpe-workspace">
    <div className="cpe-inventory-heading"><div className="cpe-breadcrumbs"> {mapFocusId && <button type="button" onClick={() => onOpenCpe(mapFocusId)}>← Ficha de {mapFocusId}</button>}<span>Locais</span><ChevronRight size={14} /><strong>Mapa de CPEs</strong></div><div className="page-heading map-page-heading"><div><div className="eyebrow">LOCALIZAÇÃO DE EQUIPAMENTOS</div><h1>Mapa</h1><p>Localize CPEs cadastradas e mantenha o endereço e as coordenadas de instalação.</p></div><MapPinned size={24} /></div></div>
    {mapCanRead && !mapLoading && !mapError && <div className="map-summary">
      <article><span>Localizações no mapa</span><strong>{numberFormat.format(mapPoints.length)}</strong><small>Coordenadas cadastradas</small></article>
      <article><span>Sem coordenadas</span><strong>{numberFormat.format(Math.max(0, mapCpes.length - mapPoints.length))}</strong><small>Podem ser cadastradas manualmente</small></article>
      <article><span>Inventário</span><strong>{numberFormat.format(mapCpes.length)}</strong><small>CPEs disponíveis para associação</small></article>
      {mapCanWrite && <button type="button" className="map-add-location" onClick={() => document.getElementById('map-registration')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><MapPinned size={16} /> Cadastrar localização</button>}
    </div>}
    {mapError && <div className="error-banner">{mapError}</div>}
    {mapLoading && <div className="panel cpe-empty">Consultando localizações reportadas…</div>}
    {!mapLoading && !mapError && mapPoints.length === 0 && <div className="panel cpe-empty map-empty"><MapPinned size={28} /><strong>Nenhuma CPE tem coordenadas</strong><span>O mapa passa a mostrar os equipamentos após cadastrar latitude e longitude. O CEP ajuda a preencher o endereço, mas não substitui a posição exata da instalação.</span>{mapCanWrite && <button type="button" onClick={() => document.getElementById('map-registration')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Começar cadastro</button>}</div>}
    {mapCanRead && !mapLoading && mapPoints.length > 0 && <MapView points={mapPoints.filter((point): point is LocatedMapPoint => point.latitude !== null && point.longitude !== null)} focusId={mapFocusId} onSelect={onOpenCpe} />}
    {mapCanRead && mapCanWrite && !mapLoading && <form id="map-registration" className="panel map-registration" onSubmit={saveLocation}>
      <header><div><h2>Cadastro manual da localização da CPE</h2><p>O CEP preenche o endereço. As coordenadas devem ser conferidas no ponto exato da instalação.</p></div></header>
      <label>CPE<select required value={mapCpeId} onChange={event => setMapCpeId(event.target.value)}><option value="">Selecione a CPE</option>{mapCpes.map(item => <option key={item.id} value={item.id}>{item.label} · {item.manufacturer || 'Fabricante'} {item.model || ''}</option>)}</select></label>
      <div className="map-cep-row"><label>CEP<input value={cep} onChange={event => setCep(event.target.value)} inputMode="numeric" maxLength={9} placeholder="00000-000" /></label><button type="button" disabled={cepLoading} onClick={() => void lookupCep()}>{cepLoading ? 'Consultando…' : 'Consultar CEP'}</button></div>
      <div className="map-address-grid"><label>Logradouro<input value={address.street} onChange={event => setAddress(value => ({ ...value, street: event.target.value }))} /></label><label>Complemento<input value={address.complement} onChange={event => setAddress(value => ({ ...value, complement: event.target.value }))} /></label><label>Bairro<input value={address.neighborhood} onChange={event => setAddress(value => ({ ...value, neighborhood: event.target.value }))} /></label><label>Cidade<input value={address.city} onChange={event => setAddress(value => ({ ...value, city: event.target.value }))} /></label><label>UF<input value={address.state} maxLength={2} onChange={event => setAddress(value => ({ ...value, state: event.target.value.toUpperCase() }))} /></label></div>
      <div className="map-coordinate-grid"><label>Latitude<input required type="number" step="any" min="-90" max="90" value={latitude} onChange={event => setLatitude(event.target.value)} placeholder="-23.5505" /></label><label>Longitude<input required type="number" step="any" min="-180" max="180" value={longitude} onChange={event => setLongitude(event.target.value)} placeholder="-46.6333" /></label></div>
      {mapSaveMessage && <div className="map-save-message">{mapSaveMessage}</div>}
      <button className="map-save-button" type="submit" disabled={mapSaving || !mapCpeId}>{mapSaving ? 'Salvando…' : 'Salvar localização'}</button>
    </form>}
  </section>
}

function WifiAnalysisView({ sn }: { sn: string }) {
  const [data, setData] = useState<{ channels: any[], survey: any[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [band, setBand] = useState<'2g' | '5g'>('2g')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetch(`/analytics/api/cpes/${encodeURIComponent(sn)}/wifi-analysis`, { credentials: 'same-origin', signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const result = await response.json()
        if (!signal.aborted) setData({ channels: result.channels || [], survey: result.survey || [] })
      })
      .catch(() => { if (!signal.aborted) setFailed(true) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [sn])

  const ownChannels = (data?.channels || []).filter(c => band === '2g' ? c.channel <= 14 : c.channel >= 32).slice(0, 2)

  const chartOption = useMemo(() => {
    const filtered = (data?.survey || []).filter(s => validSignal(s.rssi) && Number.isInteger(s.channel) &&
      (band === '2g' ? s.channel >= 1 && s.channel <= 14 : s.channel >= 32 && s.channel <= 177))
    const latestByBssid = new Map<string, typeof filtered[number]>()
    for (const sample of filtered) if (!latestByBssid.has(sample.bssid)) latestByBssid.set(sample.bssid, sample)
    const series = [...latestByBssid.values()].map(s => {
      return {
        name: [s.ssid || s.bssid, 'canal ' + s.channel, s.rssi + ' dBm'].join(' · '),
        type: 'line',
        data: spectrum(s.channel, s.bandwidth, s.rssi),
        triggerLineEvent: true,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.1 },
        showSymbol: false
      }
    })

    return {
      backgroundColor: 'transparent',
      tooltip: { trigger: 'item', renderMode: 'richText', formatter: '{a}' },
      legend: { type: 'scroll', textStyle: { color: '#a9b7c8' }, bottom: 0, data: series.map(s => s.name) },
      grid: { left: 75, right: 28, top: 20, bottom: 82 },
      xAxis: { type: 'value', name: 'MHz', nameLocation: 'middle', nameGap: 23,
        min: band === '2g' ? 2390 : 5100, max: band === '2g' ? 2505 : 5950,
        axisLabel: { formatter: '{value}', hideOverlap: true }, splitLine: { show: false } },
      yAxis: { type: 'value', min: -100, max: 0, axisLabel: { formatter: '{value} dBm' } },
      series
    }
  }, [data, band])

  if (failed) return <div className="error-banner">Falha ao consultar o espectro Wi-Fi.</div>
  if (loading) return <div className="cpe-empty">Carregando análise de espectro…</div>
  return <section className="panel wifi-analysis-panel">
    <header className="cpe-panel-heading">
      <div><h2>Wi-Fi Analyzer</h2><p>Curvas aproximadas das redes vizinhas. Sem largura válida, a curva usa 20 MHz. A CPE não reporta um nível de sinal próprio para desenhar uma curva para ela.</p>{ownChannels.length > 0 && <small>Canal próprio reportado nesta faixa: {ownChannels.map(c => `${c.channel} · ${c.bandwidth || '?'} MHz`).join(' / ')}</small>}</div>
      <div className="tab-toggle"><button className={band === '2g' ? 'selected' : ''} onClick={() => setBand('2g')}>2.4 GHz</button><button className={band === '5g' ? 'selected' : ''} onClick={() => setBand('5g')}>5 GHz</button></div>
    </header>
    {chartOption.series.length > 0 ? <div style={{ height: 400, width: '100%', padding: '0 10px' }}><ReactECharts notMerge option={chartOption} style={{ height: '100%', width: '100%' }} /></div> : <div className="cpe-empty">Sem redes vizinhas reportadas nesta faixa nos últimos 7 dias.</div>}
    <div className="cpe-table-scroll" style={{ marginTop: 20 }}>
      <h3>Histórico de Canais desta CPE</h3>
      <table aria-label="Inventário de CPEs" className="cpe-table">
        <thead><tr><th>Rádio</th><th>Canal</th><th>Largura</th><th>Modo</th><th>Data da alteração</th></tr></thead>
        <tbody>
          {data?.channels.map((c, i) => <tr key={i}><td>{c.channel <= 14 ? '2.4GHz' : '5GHz'}</td><td>{c.channel}</td><td>{c.bandwidth || '?'} MHz</td><td>{c.isAuto ? 'Automático' : 'Manual'}{c.isDfs ? ' [DFS]' : ''}</td><td>{new Date(c.changedAt).toLocaleString()}</td></tr>)}
          {!data?.channels.length && <tr><td colSpan={5} className="cpe-empty">Sem histórico de canais.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>
}

function relativeTime(timestamp?: string | null, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(timestamp || '')) / 60000)
  if (!Number.isFinite(minutes)) return '—'
  if (minutes < 0) return timeFormat(timestamp || null)
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  if (minutes < 1440) return `há ${Math.floor(minutes / 60)} h`
  const days = Math.floor(minutes / 1440)
  return days === 1 ? 'há 1 dia' : `há ${days} dias`
}

type Neighbor = { ssid?: string | null; bssid: string; rssi?: number | null; collectedAt: string }
const neighborLabels = { ssid: 'Rede', rssi: 'Sinal', collectedAt: 'Última detecção' }
type NeighborSort = keyof typeof neighborLabels

function sortedNeighbors(survey: Neighbor[], sort: NeighborSort, desc: boolean) {
  const latest = new Map<string, Neighbor>()
  for (const sample of survey) {
    const key = sample.bssid?.trim().toLowerCase()
    if (!key) continue
    const previous = latest.get(key)
    if (!previous || (Date.parse(sample.collectedAt) || 0) > (Date.parse(previous.collectedAt) || 0)) latest.set(key, sample)
  }
  const value = (item: Neighbor) => sort === 'rssi' ? (validSignal(item.rssi) ? item.rssi : null)
    : sort === 'ssid' ? item.ssid?.trim() || null : Date.parse(item.collectedAt) || null
  return [...latest.values()].sort((a, b) => {
    const left = value(a), right = value(b)
    if (left == null || right == null) return Number(left == null) - Number(right == null)
    const order = typeof left === 'number' && typeof right === 'number' ? left - right :
      compareFields(String(left), String(right), false)
    return order * (desc ? -1 : 1)
  })
}

function NeighborView({ data, loading }: { data: { survey?: Neighbor[]; error?: string } | null; loading: boolean }) {
  const [sort, setSort] = useState<NeighborSort>('collectedAt')
  const [desc, setDesc] = useState(true)
  if (loading || !data) return <div className="cpe-empty">Carregando redes…</div>
  if (data.error) return <div className="error-banner">{data.error}</div>
  const rows = sortedNeighbors(data.survey ?? [], sort, desc)
  if (!rows.length) return <div className="cpe-empty">Nenhuma rede Wi-Fi vizinha detectada no período.</div>
  return <section className="panel cpe-compact">
    <h2>Redes Wi-Fi vizinhas</h2>
    <div className="cpe-table-scroll"><table className="cpe-table" aria-label="Redes Wi-Fi vizinhas">
      <thead><tr>{(Object.keys(neighborLabels) as NeighborSort[]).map(key =>
        <th key={key} aria-sort={sort !== key ? 'none' : desc ? 'descending' : 'ascending'}>
          <button type="button" onClick={() => { setDesc(key === sort ? !desc : key !== 'ssid'); setSort(key) }}>
            {neighborLabels[key]} {key === sort ? desc ? '↓' : '↑' : '↕'}
          </button>
        </th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.bssid}>
        <td title={row.bssid}>{row.ssid?.trim() || 'Rede oculta'}</td>
        <td>{validSignal(row.rssi) ? `${row.rssi} dBm` : '—'}</td>
        <td><time dateTime={row.collectedAt} title={timeFormat(row.collectedAt)}>{relativeTime(row.collectedAt)}</time></td>
      </tr>)}</tbody>
    </table></div>
  </section>
}

type Client = { mac: string; vendor?: string; source?: string; ip?: string | null; hostname?: string | null;
  interfaceType?: string | null; connectionType?: string; wifi?: boolean; rssi?: number | null; lastSeen?: string }
function ClientsView({ data, loading, wifiOnly = false }: {
  data: { items?: Client[]; error?: string } | null; loading: boolean; wifiOnly?: boolean
}) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('all')
  const items = (data?.items || []).filter(item => {
    const dhcp = /dhcp/i.test([item.connectionType, item.source].join(' '))
    const wifi = item.wifi || /wi-?fi|wireless/i.test(item.connectionType || '')
    const matches = kind === 'all' || (kind === 'dhcp' ? dhcp : kind === 'wifi' ? wifi : !wifi)
    return matches && [item.hostname, item.mac, item.ip, item.vendor].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  })
  const title = wifiOnly ? 'Clientes Wi-Fi' : 'Clientes e DHCP'
  return <section className="panel cpe-compact">
    <div className="cpe-controls"><h2>{title}</h2>
      <input type="search" aria-label="Buscar cliente" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nome, fabricante, MAC ou IP" />
      {!wifiOnly && <select aria-label="Tipo de conexão" value={kind} onChange={e => setKind(e.target.value)}>
        <option value="all">Todos</option><option value="wifi">Wi-Fi</option><option value="lan">LAN</option><option value="dhcp">DHCP</option>
      </select>}
    </div>
    {loading || !data ? <div className="cpe-empty">Carregando clientes…</div> : data.error ? <div className="error-banner">{data.error}</div>
    : <div className="cpe-table-scroll"><table aria-label={title} className="cpe-table">
      <thead><tr><th>Dispositivo</th><th>IP</th><th>MAC</th><th>Fabricante</th><th>{wifiOnly ? 'Sinal' : 'Conexão'}</th><th>Última vez</th></tr></thead>
      <tbody>{items.map((item, index) => <tr key={item.mac + index}>
        <td>{item.hostname || '—'}</td><td>{item.ip || '—'}</td><td>{item.mac || '—'}</td>
        <td>{item.vendor?.trim() || 'Desconhecido'}</td>
        <td>{wifiOnly ? validSignal(item.rssi) ? `${item.rssi} dBm` : '—' : item.connectionType || item.interfaceType || (item.wifi ? 'Wi-Fi' : '—')}</td>
        <td title={timeFormat(item.lastSeen || null)}>{relativeTime(item.lastSeen)}</td>
      </tr>)}
      {!items.length && <tr><td colSpan={6} className="cpe-empty">{data.items?.length ? 'Nenhum cliente corresponde aos filtros.' : 'A CPE ainda não reportou clientes LAN ou Wi-Fi.'}</td></tr>}
      </tbody></table></div>}
  </section>
}

function ConfigurationView({ data, loading }: { data: { fields?: Record<string, unknown>; changes?: unknown[]; currentDiff?: unknown[]; latestSnapshotAt?: string | null; retentionDays?: number; error?: string } | null; loading: boolean }) {
  if (loading) return <div className="panel cpe-empty">Carregando parâmetros e histórico seguro…</div>
  if (data?.error) return <div className="error-banner">{data.error}</div>
  return <div className="cpe-safe-data">
    <section className="panel">
      <header className="cpe-panel-heading"><div><h2>Parâmetros atuais permitidos</h2><p>Último snapshot: {timeFormat(data?.latestSnapshotAt || null)} · retenção do diff: {data?.retentionDays ?? 7} dias</p></div></header>
      <SafeData value={data?.fields} />
    </section>
    {!!data?.currentDiff?.length && <section className="panel">
      <header className="cpe-panel-heading"><div><h2>Diferenças desde o último snapshot</h2><p>Estado atual do MongoDB comparado ao último estado salvo.</p></div></header>
      <SafeData value={data.currentDiff} />
    </section>}
  </div>
}

function DiagnosticView({ data, loading }: { data: { status?: string; ageMinutes?: number | null; staleAfterMinutes?: number; lastInform?: string | null; cpu?: { value: number; path: string } | null; uptime?: string | number | null; login?: string | null; wanIp?: string | null; dnsServers?: string[]; wifiClientCount?: number; neighborCount?: number; error?: string } | null; loading: boolean }) {
  if (loading) return <div className="panel cpe-empty">Montando diagnóstico…</div>
  if (data?.error) return <div className="error-banner">{data.error}</div>
  const status = data?.status === 'recent' ? 'Inform recente' : data?.status === 'stale' ? `Sem Inform recente há ${data.ageMinutes} min` : 'Último Inform não reportado'
  return <section className="panel cpe-cpu-panel"><header className="cpe-panel-heading"><div><h2>Diagnóstico reportado pela CPE</h2><p>{status}; limite operacional local de {data?.staleAfterMinutes ?? 180} minutos. É uma leitura do último Inform, não um teste de conectividade em tempo real.</p></div></header>
    <div className="cpe-detail-grid">
      <DetailValue label="Último Inform" value={timeFormat(data?.lastInform || null)} />
      <DetailValue label="CPU reportada" value={data?.cpu ? `${data.cpu.value}%` : null} />
      <DetailValue label="Uptime reportado" value={data?.uptime ?? null} />
      <DetailValue label="Login PPPoE" value={data?.login || null} />
      <DetailValue label="IP WAN" value={data?.wanIp || null} />
      <DetailValue label="Clientes Wi-Fi" value={data?.wifiClientCount ?? 0} />
      <DetailValue label="Hosts da rede local" value={data?.neighborCount ?? 0} />
      <DetailValue label="DNS reportado" value={data?.dnsServers?.length ? data.dnsServers.join(', ') : null} />
    </div>
  </section>
}

function DetailValue({ label, value }: { label: string; value: string | number | null }) {
  return <article className="panel cpe-detail-value"><span>{label}</span><strong>{value == null || value === '' ? 'Não reportado' : String(value)}</strong></article>
}

function uptimeLabel(input: number | string | null | undefined) {
  const seconds = Number(input)
  if (!Number.isFinite(seconds) || seconds < 0) return 'Não informado'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return [days ? `${days} d` : '', hours ? `${hours} h` : '', `${minutes} min`].filter(Boolean).join(' ')
}

function WifiScorePanel({ score }: { score: CpeDetails['wifiScore'] }) {
  const metrics = [
    { label: 'Wi-Fi Score', value: score?.total, status: score?.status },
    { label: 'Sinal dos clientes · 60%', value: score?.signal },
    { label: 'Canal · 40%', value: score?.channel },
  ]
  return <section className="wifi-metrics" aria-label="Qualidade do Wi-Fi">
    {metrics.map(({ label, value, status }) => <div key={label}>
      <span>{label}</span>
      <strong>{scoreText(value, status)}</strong>
      {value != null && status !== 'unavailable' && <meter aria-label={label} min={0} max={100} value={value} />}
    </div>)}
    {score?.total == null && <p>{!score ? 'A CPE não informou dados para o cálculo.' :
      [score.signal == null && 'Sem sinal RSSI válido de clientes associados.',
       score.channel == null && 'Sem dados de redes vizinhas na banda do canal avaliado.'].filter(Boolean).join(' ')}</p>}
  </section>
}

const categories = {
  lifecycle: 'Ciclo de vida', configuration: 'Configuração', wifi: 'Wi-Fi', telemetry: 'Reinicializações'
}
type Category = keyof typeof categories
type TimelineRecord = { occurredAt: string; eventType: string; category: Category; details?: Record<string, unknown> | null }
type TimelineData = { error?: string; periodDays?: number; items?: TimelineRecord[]; events?: TimelineRecord[] }

const timelineTitles: Record<string, string> = {
  first_seen: 'Primeira aparição', mac_changed: 'MAC alterado', firmware_changed: 'Firmware alterado',
  login_changed: 'Login alterado', went_offline: 'CPE ficou offline', returned: 'Retorno da CPE',
  abandoned: 'CPE marcada como abandonada', archived: 'CPE arquivada', missing_from_inventory: 'CPE ausente do inventário',
  parameter_changed: 'Parâmetro alterado', wifi_channel_changed: 'Configuração de canal Wi-Fi alterada',
  reboot_detected: 'Reinicialização detectada'
}

function timelineDetail(item: TimelineRecord) {
  const details = item.details || {}
  const show = (value: unknown) => value == null || value === '' ? 'não informado' : typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (item.eventType === 'parameter_changed') return `${show(details.fieldPath)}: ${show(details.oldValue)} → ${show(details.newValue)}`
  if (item.eventType === 'wifi_channel_changed') return `Rádio ${show(details.radioIndex)} · canal ${show(details.channel)}${details.bandwidth == null ? '' : ` · largura ${show(details.bandwidth)} MHz`}`
  if (item.eventType === 'reboot_detected') return `Uptime caiu de ${uptimeLabel(show(details.previousUptimeSeconds))} para ${uptimeLabel(show(details.uptimeSeconds))}${details.parameterPath ? ` · ${show(details.parameterPath)}` : ''}`
  if (details.from !== undefined || details.to !== undefined) return `De ${show(details.from)} para ${show(details.to)}`
  if (details.days !== undefined) return `Limite observado: ${show(details.days)} dias`
  if (item.eventType === 'returned') return details.source === 'inventory' ? 'A CPE voltou ao inventário.' : 'O GenieACS recebeu um novo Inform.'
  if (item.eventType === 'missing_from_inventory') return 'A última leitura completa do inventário não encontrou este SN.'
  if (item.eventType === 'first_seen') return 'A CPE passou a ser acompanhada pelo Analytics.'
  return Object.entries(details).map(([key, value]) => `${key}: ${show(value)}`).join(' · ') || 'Sem detalhe adicional reportado.'
}

function TimelineView({ data, loading, history }: { history: boolean; data: TimelineData | null; loading: boolean }) {
  const [category, setCategory] = useState<Category | 'all'>('all')
  const [limit, setLimit] = useState(30)
  if (loading || !data) return <div className="panel cpe-empty">Carregando eventos…</div>
  if (data.error) return <div className="error-banner">{data.error}</div>
  const records = history ? data.events : data.items
  if (!Array.isArray(records)) return <div className="error-banner">Resposta de eventos inválida.</div>
  const items = history
    ? records.filter(row => row.eventType !== 'parameter_changed' && row.eventType !== 'wifi_channel_changed')
        .map(row => ({ ...row, category: row.eventType === 'reboot_detected' ? 'telemetry' as const : 'lifecycle' as const }))
    : records.filter(row => (row.category === 'configuration' || row.category === 'wifi'))
  const visible = category === 'all' ? items : items.filter(item => item.category === category)
  const filters = history ? { all: 'Todos', lifecycle: 'Ciclo de vida', telemetry: 'Reinicializações' }
    : { all: 'Todos', configuration: 'Parâmetros', wifi: 'Canais Wi-Fi' }
  return <section className="panel cpe-cpu-panel diagnostic-timeline-panel">
    <header className="cpe-panel-heading">
      <div><h2>{history ? 'Histórico da CPE' : 'Linha do tempo de configurações'}</h2>
        <p>{history ? 'Ciclo de vida e reinicializações' : `Alterações nos últimos ${data.periodDays ?? 7} dias`}</p>
      </div>
    </header>
    {items.length === 0 ? <div className="cpe-empty">{history ? 'Sem eventos registrados.' : 'Nenhuma alteração de configuração no período.'}</div> : <>
      <div className="event-filters" role="group" aria-label="Filtrar eventos">
        {(Object.keys(filters) as (keyof typeof filters)[]).map(key => {
          const count = key === 'all' ? items.length : items.filter(item => item.category === key).length
          return <button key={key} type="button" aria-pressed={category === key} disabled={!count}
            onClick={() => { setCategory(key); setLimit(30) }}>{filters[key]} <b>{count}</b></button>
        })}
      </div>
      {records.length === 1000 && <small>Consulta limitada aos 1.000 eventos mais recentes.</small>}
      <ol className="diagnostic-timeline">
        {visible.slice(0, limit).map((item, index) => <li key={`${item.eventType}-${item.occurredAt}-${index}`}>
          <span className="timeline-category">{categories[item.category] ?? 'Outro'}</span>
          <div>
            <time dateTime={item.occurredAt}>{timeFormat(item.occurredAt)}</time>
            <strong>{timelineTitles[item.eventType] || item.eventType}</strong>
            <p>{timelineDetail(item)}</p>
          </div>
        </li>)}
      </ol>
      {limit < visible.length && <button type="button" className="secondary-action" onClick={() => setLimit(limit + 30)}>
        Mostrar mais eventos ({limit} de {visible.length})
      </button>}
    </>}
  </section>
}

function SafeData({ value }: { value: any }) {
  if (!value) return <div className="cpe-empty">Ainda não há dados armazenados para esta guia.</div>
  if (value.error) return <div className="error-banner">{value.error}</div>
  const rows = Array.isArray(value) ? value : Object.entries(value).flatMap(([key, item]) => Array.isArray(item) ? item.map((entry, index) => ({ _section: key, _index: index, ...(entry && typeof entry === 'object' ? entry : { value: entry }) })) : [{ field: key, value: item }])
  if (!rows.length) return <div className="cpe-empty">Ainda não há dados armazenados.</div>
  const labels: Record<string, string> = { channel: 'Canal', frequencyMHz: 'Frequência (MHz)', bandwidth: 'Largura (MHz)', collectedAt: 'Coleta', fieldPath: 'Parâmetro', category: 'Categoria', oldValue: 'Valor anterior', newValue: 'Valor atual', eventType: 'Evento', occurredAt: 'Data', capturedAt: 'Snapshot', changedAt: 'Alterado em', loginType: 'Tipo', loginValue: 'Login', sourcePath: 'Origem', firstSeen: 'Primeiro registro', lastSeen: 'Última observação', accessPoint: 'Ponto de acesso', mac: 'MAC', ip: 'IP', rssi: 'Sinal reportado', downlinkRate: 'Taxa de download', uplinkRate: 'Taxa de upload', hostname: 'Nome do host', interfaceType: 'Interface', source: 'Origem', field: 'Parâmetro' }
  return <div className="cpe-safe-data">{rows.map((row: any, index: number) => {
    const entries = row && typeof row === 'object' ? Object.entries(row).filter(([key]) => !key.startsWith('_') && key !== 'id' && key !== 'fields') : [['value', row]]
    const title = row.fieldPath || row.eventType || row.loginValue || row.ssid || row.mac || row.field || row._section || `Registro ${index + 1}`
    return <article key={row.id || `${row._section || ''}-${index}`}><strong>{title}</strong><dl>{entries.map(([key, item]) => <div key={key}><dt>{labels[key] || key}</dt><dd>{key === 'rssi' ? validSignal(item) ? `${item} dBm` : 'Não informado' : item == null || item === '' ? 'Não informado' : typeof item === 'object' ? JSON.stringify(item) : String(item)}</dd></div>)}</dl></article>
  })}</div>
}

function MapView({ points, focusId, onSelect }: { points: LocatedMapPoint[]; focusId: string; onSelect: (id: string) => void }) {
  const focused = points.find(point => point.id === focusId)
  const bounds = focused ? [focused] : points
  const minLat = Math.min(...bounds.map(point => point.latitude)), maxLat = Math.max(...bounds.map(point => point.latitude))
  const minLon = Math.min(...bounds.map(point => point.longitude)), maxLon = Math.max(...bounds.map(point => point.longitude))
  const latPad = focused ? .02 : Math.max((maxLat - minLat) * .15, .005), lonPad = focused ? .02 : Math.max((maxLon - minLon) * .15, .005)
  const bbox = [minLon - lonPad, minLat - latPad, maxLon + lonPad, maxLat + latPad].join(',')
  const positions = points.map(point => ({ ...point, x: 100 * (point.longitude - minLon + lonPad) / (maxLon - minLon + lonPad * 2), y: 100 * (maxLat + latPad - point.latitude) / (maxLat - minLat + latPad * 2) }))
  return <div className="map-layout"><div className="panel cpe-map-frame">
    <iframe title="Mapa das CPEs" src={`https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik`} loading="lazy" /><div className="map-markers">{positions.map(point => <button key={point.id} className={point.id === focusId ? 'focused' : ''} style={{ left: `${point.x}%`, top: `${point.y}%` }} title={point.label} onClick={() => onSelect(point.id)}><Router size={17} /></button>)}</div></div><aside className="panel map-point-list"><h2>CPEs localizadas</h2>{points.map(point => <button key={point.id} className={point.id === focusId ? 'focused' : ''} onClick={() => onSelect(point.id)}><strong>{point.label}</strong><span>{point.manufacturer || 'Fabricante não informado'} · {point.model || 'Modelo não informado'}</span><small>{point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}</small></button>)}</aside></div>
}

type TrafficRow = {
  sampled_at: string; network: string; source: string; direction: string; delta: string | null; reset: boolean
}
type LanInterval = { time: string; source: string; RX?: TrafficRow; TX?: TrafficRow }

function lanIntervals(items: TrafficRow[]) {
  const intervals = new Map<string, LanInterval>()
  for (const row of items) {
    if (row.network !== 'LAN' || (row.direction !== 'RX' && row.direction !== 'TX')) continue
    const key = row.sampled_at + '/' + row.source
    const interval: LanInterval = intervals.get(key) ?? { time: row.sampled_at, source: row.source }
    interval[row.direction] = row
    intervals.set(key, interval)
  }
  return [...intervals.values()].sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
}

const mbFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
function volume(row?: TrafficRow) {
  if (row?.reset) return 'Reinício do contador'
  if (row?.delta == null) return '—'
  const mb = Number(row.delta) / 1_000_000
  return mb > 0 && mb < 0.005 ? '< 0,01' : mbFormat.format(mb)
}

function TrafficView({ data, loading }: { data: { items?: TrafficRow[], error?: string, truncated?: boolean } | null, loading: boolean }) {
  const [limit, setLimit] = useState(100)
  const rows = useMemo(() => lanIntervals(data?.items ?? []), [data])
  const multiple = new Set(rows.map(row => row.source)).size > 1
  return <section className="panel cpe-compact">
    <h2>Tráfego LAN</h2>
    {loading || !data ? <p>Carregando…</p> : data.error ? <p role="alert">{data.error}</p> : !rows.length ?
      <p className="cpe-empty">Sem dados de tráfego LAN neste período.</p> :
      <>
        <p>Volume desde a leitura anterior de cada interface.</p>
        {data.truncated && <p>A consulta atingiu o limite de leituras. Selecione um período menor.</p>}
        <div className="cpe-table-scroll"><table className="cpe-table" aria-label="Tráfego LAN">
          <thead><tr><th>Leitura</th>{multiple && <th>Interface</th>}<th>RX (MB)</th><th>TX (MB)</th></tr></thead>
          <tbody>{rows.slice(0, limit).map(row => <tr key={row.time + '/' + row.source}>
            <td>{timeFormat(row.time)}</td>{multiple && <td>{row.source}</td>}
            <td>{volume(row.RX)}</td><td>{volume(row.TX)}</td>
          </tr>)}</tbody>
        </table></div>
        {rows.length > limit && <button className="secondary-action" onClick={() => setLimit(limit + 100)}>Mostrar mais ({limit} de {rows.length})</button>}
      </>}
  </section>
}
