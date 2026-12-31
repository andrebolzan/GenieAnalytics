import { dimensions } from './cpeRoute'
import { CpeOperations, operationId } from './Operations.tsx'
import { ChannelHistory, NeighborHistory, type Analysis, type ChannelRecommendation, type Neighbor } from './WifiHistory.tsx'
import SerialWarning from './SerialWarning'
import { useCpeData, type CpeListItem } from './hooks/useCpeData'
import { cpeHash } from './cpeRoute'
import './CpeWorkspace.css'
import { frequency, type ReportedChannel, channelLabels, reportedAt, reportedValue, type ReportedTelemetry, scoreText, compareFields, spectrum, validSignal } from './cpeDisplay'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import { ArrowDown, ArrowLeft, ArrowUp, Camera, Cable, CircleHelp, ChevronDown, ChevronLeft, ChevronRight, Cpu, Gamepad2, Laptop, MapPinned, Monitor, Network, Power, Printer, Router, Search, Server, Settings2, RotateCcw, Speaker, Smartphone, Tablet, Tv, Wifi, Radio, type LucideIcon } from 'lucide-react'

const DeviceActions=lazy(()=>import('@genieanalytics/cpe-map').then(m=>({default:m.DeviceActions})))
const CpeMap = lazy(() => import('@genieanalytics/cpe-map'))

type InventoryRow = CpeListItem & { online?: boolean | null; rxDbm?: number | null; wifiScore?: number | null }
type CpeColumn = 'brand' | 'commercialModel' | 'platform' | 'groups' | 'labels' | 'life' | 'approval' | 'online' | 'rxDbm' | 'wifiScore' | 'name' | 'manufacturer' | 'model' | 'firmware' | 'hardware' | 'mac' | 'login' | 'wanIp' | 'lastInform' | 'tags' | 'locality'
type ManufacturerFacet = { name: string; count: number; models: { name: string; count: number }[] }
type CpeDetails = ReportedTelemetry & { archivedAt?:string; actionsAvailable?: boolean; genieacsId?: string | null;
  wifiScore?: { total: number | null; signal: number | null; channel: number | null
    status?: 'good' | 'attention' | 'critical' | 'unavailable'
    coverage?: { clients: number; withRssi: number; channels: number; surveyed: number }
  }
  id: string; manufacturer: string | null; model: string | null; serial: string | null
  firmware: string | null; hardware: string | null; mac: string | null
  commercial?:{commercialModel:string;groups:string[];labels:string[];life:string;approval:string;platform:string}; tags?: string[]; ipv6?: string | null; opticalRxDbm?: number | null
  cpuStatus?: string
  ramUsedPercent?: number | null; temperatureC?: number | null
  uptime: string | number | null; lastInform: string | null
  login?: { type: string; value: string; path: string } | null; wanIp?: string | null; fields?: Record<string, unknown>
}
type CpuSample = { timestamp: string; value: number; path?: string }
type HardwareSample = { ramAt?: string | null; temperatureAt?: string | null; timestamp: string; cpuPercent: number | null; ramUsedPercent: number | null; temperatureC: number | null; opticalRxDbm: number | null }
type CpeTab = 'overview' | 'telemetry' | 'wifi-analysis' | 'local-network' | 'diagnostic' | 'history' | 'configuration' | 'logins' | 'neighbors' | 'ids' | 'operations'
const cpeDetailTabs: { id: CpeTab; label: string }[] = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'operations', label: 'Operações' },
  { id: 'telemetry', label: 'Telemetria' },
  { id: 'wifi-analysis', label: 'Wi-Fi Analyzer' },
  { id: 'local-network', label: 'Rede Local' },
  { id: 'neighbors', label: 'Vizinhos' },
  { id: 'diagnostic', label: 'Diagnóstico' },
  { id: 'history', label: 'Histórico' },
  { id: 'configuration', label: 'Configuração' },
  { id: 'logins', label: 'Logins' },
  { id: 'ids', label: 'Mapa de IDs' }
]
const defaultTabs=cpeDetailTabs.map(tab=>tab.id)

function normalizeCpeTab(tab: string): CpeTab {
  if (tab === 'clients' || tab === 'wifi') return 'local-network'
  if (tab === 'timeline') return 'wifi-analysis'
  if (tab === 'reboots') return 'history'
  return ['overview', 'telemetry', 'wifi-analysis', 'local-network', 'diagnostic', 'history', 'configuration', 'logins', 'neighbors', 'ids', 'operations'].includes(tab)
    ? tab as CpeTab
    : 'overview'
}

type Props = { timeZone?:string; canOperate?:boolean; technical?:boolean; view: 'cpes' | 'map'; role: string; selectedCpeId: string; selectedCpeTab: string; mapFocusId: string; filters: { manufacturer: string; model: string }; onFilterChange: (manufacturer: string, model: string) => void; onSelectCpe: (id: string) => void; onCpeTabChange: (tab: string) => void; onOpenMap: (id?: string) => void; onOpenCpe: (id: string) => void }

const numberFormat = new Intl.NumberFormat('pt-BR')
const timeFormat = (value: string | null) => value ? new Date(value).toLocaleString('pt-BR') : 'Não informado'
const cpeColumnLabels: Record<CpeColumn, string> = { brand:'Marca',commercialModel:'Modelo comercial',platform:'Plataforma',groups:'Grupos',labels:'Tags Analytics',life:'Ciclo de vida',approval:'Homologação', online: 'Status', rxDbm: 'Rx (dBm)', wifiScore: 'Wi-Fi Score', name: 'Serial', manufacturer: 'Fabricante', model: 'Modelo', firmware: 'Firmware', hardware: 'Hardware', mac: 'MAC reportado', login: 'Login PPPoE', wanIp: 'IP WAN', lastInform: 'Último Inform', tags: 'Tags GenieACS', locality: 'Localidade cadastrada' }
const defaultCpeColumns: CpeColumn[] = ['online', 'login', 'name', 'manufacturer', 'model', 'commercialModel', 'tags', 'locality', 'firmware', 'rxDbm', 'wifiScore', 'lastInform']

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
  if (column==='groups'||column==='labels') return item[column]?.join(' · ') || missing
  if (column === 'tags') return item.tags?.length ? item.tags.join(' · ') : missing
  if (column === 'locality') return item.locality || missing
  const value = item[column]
  return (typeof value === 'string' || typeof value === 'number') && value ? value : missing
}

export default function CpeWorkspace({ timeZone, canOperate, technical, view, role, selectedCpeId, selectedCpeTab, mapFocusId, filters, onFilterChange, onSelectCpe, onCpeTabChange, onOpenMap, onOpenCpe }: Props) {
  const [showArchived,setArchived]=useState(false)
  const archived=!!technical && showArchived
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
  const [dimension,setDimension] = useState("")
  const [selection,setSelection] = useState("")
  const { list, listLoading, listError } = useCpeData(
    view, selectedCpeId, page, limit, submittedSearch, selectedManufacturer, selectedModel, archived,dimension,selection)
  const [cpeColumns, setCpeColumns] = useState<CpeColumn[]>(defaultCpeColumns)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [columnsSaving, setColumnsSaving] = useState(false)
  const [columnsMessage, setColumnsMessage] = useState('')
  const [opticalEnabled, setOpticalEnabled] = useState(false)
  const visibleColumn = (column: CpeColumn) => opticalEnabled || column !== 'rxDbm'
  const shownColumns = cpeColumns.filter(visibleColumn)
  const [detail, setDetail] = useState<CpeDetails | null>(null)
  const [cpuHistory, setCpuHistory] = useState<CpuSample[]>([])
  const [hardwareHistory, setHardwareHistory] = useState<HardwareSample[]>([])
  const [sampleIntervalMinutes, setSampleIntervalMinutes] = useState<number | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const detailController = useRef<AbortController | null>(null)
  const [opRevision,setOpRevision] = useState(0)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionFeedback, setActionFeedback] = useState<{ text: string; error: boolean } | null>(null)
  const [order,setOrder]=useState(defaultTabs)
  const [draft,setDraft]=useState<CpeTab[]|null>(null)
  const [savingTabs,setSavingTabs]=useState(false)
  const [tabError,setTabError]=useState('')
  const visibleTabs=(ids:CpeTab[])=>ids.filter(id=>(id!=='operations'||canOperate) && (id!=='ids'||technical))
    .map(id=>cpeDetailTabs.find(tab=>tab.id===id)!)
  const editingTabs=visibleTabs(draft||order)
  function reorder(index:number,step:number) {
    if (!draft) return
    const a=draft.indexOf(editingTabs[index].id), b=draft.indexOf(editingTabs[index+step].id)
    const next=draft.slice()
    next[a]=draft[b]
    next[b]=draft[a]
    setDraft(next)
  }
  async function saveTabs() {
    if (!draft) return
    setSavingTabs(true)
    try {
      const response=await fetch('/analytics/api/profile/cpe-tabs',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({order:draft})})
      if (!response.ok) throw Error()
      setOrder(draft)
      setDraft(null)
    } catch {setTabError('Falha ao salvar a ordem das abas.')}
    finally { setSavingTabs(false) }
  }
  const [detailTab, setDetailTab] = useState<CpeTab>(() => normalizeCpeTab(selectedCpeTab))
  const [tabResult, setTabResult] = useState<{ id: string; tab: CpeTab; data: any } | null>(null)
  const tabData = tabResult?.id === selectedCpeId && tabResult.tab === detailTab ? tabResult.data : null
  const [tabLoading, setTabLoading] = useState(false)
  const [mapCanRead, setMapCanRead] = useState(role === 'admin')
  useEffect(() => {
    if (selectedCpeId) setDetailTab(normalizeCpeTab(selectedCpeTab))
  }, [selectedCpeId, selectedCpeTab])

  useEffect(() => {
    setPage(1)
  }, [selectedManufacturer, selectedModel])

  const loadDetail = useCallback(async (id: string, signal: AbortSignal, reset = false) => {
    if (reset) { setDetail(null); setCpuHistory([]); setHardwareHistory([]); setSampleIntervalMinutes(null) }
    setDetailError(''); setDetailLoading(true)
    try {
      const response = await fetch(`/analytics/api/cpes/${encodeURIComponent(id)}`, { signal, credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Falha ao carregar o detalhe da CPE.')
      if (signal.aborted) return
      setDetail({...data.cpe,actionsAvailable:data.actionsAvailable,archivedAt:data.archivedAt}); setCpuHistory(data.cpuHistory || []); setHardwareHistory(data.hardwareHistory || []); setSampleIntervalMinutes(data.sampleIntervalMinutes ?? null)
    } catch (error) { if (!signal.aborted) setDetailError(error instanceof Error ? error.message : 'Falha ao carregar o detalhe da CPE.') }
    finally { if (!signal.aborted) setDetailLoading(false) }
  }, [])

  useEffect(() => {
    if (view !== 'cpes' || selectedCpeId) return
    fetch('/analytics/api/inventory/device-facets'+(archived?'?archived=1':''), { credentials: 'same-origin' })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Falha ao carregar fabricantes.'); setFacets(data.manufacturers || []) })
      .catch(error => setFacetError(error instanceof Error ? error.message : 'Falha ao carregar fabricantes.'))
  }, [view, selectedCpeId, archived])

  useEffect(() => {
    if (view!=='cpes') return
    const controller=new AbortController()
    fetch('/analytics/api/profile/cpe-list', { credentials: 'same-origin',signal:controller.signal })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Falha ao carregar o perfil.'); setOpticalEnabled(data.opticalEnabled === true)
        const saved:CpeTab[]=Array.isArray(data.tabs)?data.tabs.filter((id:CpeTab)=>defaultTabs.includes(id)):[]
        setOrder([...new Set([...saved,...defaultTabs])])
         const valid = (data.columns || []).filter((column: string): column is CpeColumn => column in cpeColumnLabels); setCpeColumns(valid.includes('name') ? valid : defaultCpeColumns) })
      .catch(() => { if (!controller.signal.aborted) setCpeColumns(defaultCpeColumns) })
    return ()=>controller.abort()
  }, [view])

  useEffect(() => {
    if (view !== 'cpes' || !selectedCpeId || (detail?.id===selectedCpeId && detail.archivedAt)) return
    const controller = new AbortController()
    detailController.current = controller
    setActionFeedback(null)
    void loadDetail(selectedCpeId, controller.signal, true)
    const timer = window.setInterval(() => void loadDetail(selectedCpeId, controller.signal), 30000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [view, selectedCpeId, loadDetail,detail?.archivedAt])

  useEffect(() => {
    let active = true
    setMapCanRead(role === 'admin')
    if (role === 'admin') return
    fetch('/analytics/api/auth/session', { credentials: 'same-origin' })
      .then(r => r.ok ? r.json() : null)
      .then(session => {
        if (!active || !session?.authenticated || session.role !== role) return
        setMapCanRead(session.mapCanRead === true)
      }).catch(() => {})
    return () => { active = false }
  }, [role])

  useEffect(() => {
    const setTabData = (data: unknown) => setTabResult({ id: selectedCpeId, tab: detailTab, data })
    if (view !== 'cpes' || !selectedCpeId || detailTab === 'overview' || detailTab === 'telemetry' || detailTab === 'wifi-analysis' || detailTab === 'operations') { setTabData(null); return }
    const endpoint: Record<string, string> = { timeline: 'timeline', 'local-network': 'clients', diagnostic: 'diagnostic', history: 'history', configuration: 'configuration', logins: 'logins', neighbors: 'neighbors', ids: 'ids' }
    let active = true
    setTabData(null)
    setTabLoading(true)
    fetch(`/analytics/api/cpes/${encodeURIComponent(selectedCpeId)}/${endpoint[detailTab]}`, { credentials: 'same-origin' })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Não foi possível carregar esta guia.'); if (active) setTabData(data) })
      .catch(error => active && setTabData({ error: error instanceof Error ? error.message : 'Não foi possível carregar esta guia.' }))
      .finally(() => { if (active) setTabLoading(false) })
    return () => { active = false }
  }, [selectedCpeId, detailTab, view])

  function toggleCpeColumn(column: CpeColumn) {
    if (column === 'name') return
    if (sort === column) setSort('')
    setCpeColumns(current => current.includes(column) ? current.filter(item => item !== column) : [...current, column])
    setColumnsMessage('')
  }

  function moveCpeColumn(index: number, direction: -1 | 1) {
    setCpeColumns(current => {
      const source = current.indexOf(shownColumns[index])
      const target = current.indexOf(shownColumns[index + direction])
      if (source < 0 || target < 0) return current
      const next = [...current]
      ;[next[source], next[target]] = [next[target], next[source]]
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
  const simulated = cpuHistory.some(sample => sample.path === 'QA.SIM60.CPUUsage')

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

  async function sendCpeAction(action: 'summon' | 'reboot') {
    const signal = detailController.current?.signal
    if (actionBusy || !selectedCpeId || !signal || signal.aborted) return
    if (!window.confirm(`Confirma ${action==='reboot'?'reiniciar a CPE':'atualizar os dados da CPE'} ${selectedCpeId}?`)) return
    setActionBusy(true)
    setActionFeedback(null)
    const label = action === 'summon' ? 'Atualização' : 'Reinicialização'
    const unknown = { text: `${label} com resultado indeterminado. Confira a tarefa no GenieACS antes de repetir a ação.`, error: true }
    try {
      const response = await fetch('/analytics/api/cpes/' + encodeURIComponent(selectedCpeId) + '/actions/' + action, {
        method: 'POST', credentials: 'same-origin', redirect: 'error',
        headers: { 'Content-Type':'application/json' }, body: JSON.stringify({ confirm: action, operationId: operationId() })
      })
      const data = await response.json()
      if (signal.aborted) return
      const reference = data.taskId ? ` Tarefa ${data.taskId}.` : ''
      if (response.status === 200 && data.status === 'completed') {
        setActionFeedback({ text: (action === 'summon' ? 'Atualização concluída pelo GenieACS.' : 'Comando de reinicialização concluído pelo GenieACS. Verifique o retorno da CPE.') + reference, error: false })
        if (action === 'summon') await loadDetail(selectedCpeId, signal)
      } else if (response.status === 202 && data.status === 'queued') {
        setActionFeedback({ text: `${label} enfileirada. Aguarde o próximo contato da CPE.${reference}`, error: false })
      } else if (data.status === 'failed' || [401, 403].includes(response.status)) {
        setActionFeedback({ text: (data.error || 'Falha confirmada na solicitação.') + reference, error: true })
      } else {
        setActionFeedback({ text: unknown.text + reference, error: true })
      }
    } catch {
      if (!signal.aborted) setActionFeedback(unknown)
    } finally {
      setActionBusy(false)
      setOpRevision(v=>v+1)
    }
  }

  if (view === 'cpes' && selectedCpeId) return <section className="page-content cpe-workspace">
    <div className="cpe-breadcrumbs cpe-detail-breadcrumbs"><button type="button" onClick={() => { onSelectCpe(''); onCpeTabChange('overview'); setDetail(null); setDetailTab('overview') }}>Dispositivos</button><ChevronRight size={14} /><span>{detailTab === 'diagnostic' ? 'Diagnóstico' : 'Ficha da CPE'}</span><ChevronRight size={14} /><strong>{detail?.serial || selectedCpeId}</strong></div>
    {technical && <Suspense fallback={null}><DeviceActions key={selectedCpeId} sn={selectedCpeId} onArchived={()=>{location.hash='#/cpes';location.reload()}}/></Suspense>}
    {detailLoading && !detail && <div className="panel cpe-empty">Carregando dados atuais da CPE…</div>}
    {detailError && <div className="error-banner">{detailError}</div>}
    {detail && detail.id === selectedCpeId && <>
      {simulated && <p className="cpe-chart-note" role="note">QA · Esta ficha inclui histórico simulado de 60 dias. Os dados simulados não representam medições reais.</p>}
      <header className="page-heading cpe-identity">
        <div className="cpe-identity-main">
          <div className="eyebrow">{detailTab === 'diagnostic' ? 'DIAGNÓSTICO DA CPE' : 'FICHA DO EQUIPAMENTO'}</div>
          <h1>{detail.serial || detail.id}</h1>
          <p>{detail.manufacturer || 'Fabricante não informado'} · {detail.model || 'Modelo não informado'}</p>
          {detailTab !== 'diagnostic' && <div className="cpe-identity-facts">
            <span><small>FIRMWARE</small><strong>{detail.firmware || 'Não informado'}</strong></span>
            <span><small>ÚLTIMO CONTATO</small><strong>{timeFormat(detail.lastInform)}</strong></span>
            <span><small>IP WAN</small><strong>{detail.wanIp || 'Não informado'}</strong></span>
            <span><small>LOGIN PPPoE</small><strong>{detail.login?.value || 'Não informado'}</strong></span>
            {detail.opticalEnabled && <span><small>RX ÓPTICO</small><strong>{detail.opticalRxDbm == null ? 'Não informado' : `${detail.opticalRxDbm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dBm`}</strong></span>}
          </div>}

          {detailTab !== 'diagnostic' && <div className="cpe-custom-note-bar" style={{ marginTop: '12px' }}>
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
          </div>}
        </div>
        <div className="cpe-identity-actions">
          {canOperate && detail.actionsAvailable && !detail.archivedAt && <>
            <button className="secondary-action cpe-action-button" type="button" disabled={actionBusy} onClick={() => void sendCpeAction('summon')}>
              <RotateCcw size={16} /> {actionBusy ? 'Enviando...' : 'Atualizar dados'}
            </button>
            <button className="secondary-action cpe-action-button" type="button" disabled={actionBusy} onClick={() => void sendCpeAction('reboot')}>
              <Power size={16} /> Reiniciar CPE
            </button>
          </>}
          {!detail.archivedAt && mapCanRead && <button className="secondary-action" type="button" onClick={() => onOpenMap(detail.id)}><MapPinned size={16} /> Ver no mapa</button>}
        </div>
      </header>
      {actionFeedback && <div className={actionFeedback.error ? 'error-banner cpe-action-feedback' : 'cpe-action-feedback'} role={actionFeedback.error ? 'alert' : 'status'} aria-live="polite">{actionFeedback.text}</div>}
      <div className="cpe-controls">
        <button type="button" aria-expanded={!!draft} disabled={savingTabs} onClick={()=>{setTabError('');setDraft(draft?null:order)}}><Settings2 size={15}/> Ordenar abas</button>
      </div>
      {draft && <section className="panel cpe-columns-editor">
        <header><strong>Ordem das abas no meu perfil</strong><button disabled={savingTabs} onClick={()=>setDraft(defaultTabs)}>Restaurar padrão</button></header>
        <div className="cpe-column-order">{editingTabs.map(({id,label},i)=><div key={id}>
          <span>{i+1}. {label}</span>
          <button aria-label={'Subir '+label} disabled={!i||savingTabs} onClick={()=>reorder(i,-1)}><ArrowUp size={14}/></button>
          <button aria-label={'Descer '+label} disabled={i===editingTabs.length-1||savingTabs} onClick={()=>reorder(i,1)}><ArrowDown size={14}/></button>
        </div>)}</div>
        <footer>{tabError && <span role="alert">{tabError}</span>}<button disabled={savingTabs} onClick={()=>setDraft(null)}>Cancelar</button>
          <button className="cpe-columns-save" disabled={savingTabs} onClick={()=>void saveTabs()}>Salvar ordem</button></footer>
      </section>}
      <div className="cpe-detail-layout">
      <nav className="cpe-detail-tabs" role="tablist" aria-label="Guias da CPE">
        {visibleTabs(order).map(({ id, label }) => <button key={id} type="button" role="tab" aria-selected={detailTab === id} className={detailTab === id ? 'selected' : ''} onClick={() => { setDetailTab(id); onCpeTabChange(id) }}>{label}</button>)}
      </nav>
      <div className="cpe-detail-content" role="tabpanel">
      {detailTab === 'overview' ? <div className="cpe-detail-grid">
        {!!detail.tags?.length && <DetailValue label="Tags GenieACS" value={detail.tags.join(' · ')} />}
        {detail.ipv6 && <DetailValue label="IPv6" value={detail.ipv6} />}
        <DetailValue label="Número de série" value={detail.serial} />
        <DetailValue label="Fabricante" value={detail.manufacturer} />
        <DetailValue label="Modelo" value={detail.model} />
        {detail.commercial && <>
          <DetailValue label="Modelo comercial" value={detail.commercial.commercialModel}/>
          <DetailValue label="Plataforma" value={detail.commercial.platform}/>
          <DetailValue label="Classificação" value={[detail.commercial.approval,detail.commercial.life].join(' · ')}/>
          <DetailValue label="Grupos" value={detail.commercial.groups.join(' · ')}/>
          <DetailValue label="Tags Analytics" value={detail.commercial.labels.join(' · ')}/>
        </>}
        <DetailValue label="Firmware" value={detail.firmware} />
        <DetailValue label="Hardware" value={detail.hardware} />
        <DetailValue label="MAC reportado" value={detail.mac} />
        {detail.opticalEnabled && <DetailValue label="RX óptico" value={detail.opticalRxDbm == null ? null : `${detail.opticalRxDbm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dBm`} />}
        <HardwareReadings data={detail} />
        <DetailValue label="Último Inform" value={timeFormat(detail.lastInform)} />
        <WifiScorePanel score={detail.wifiScore} />
        <details className="wifi-score-info">
          <summary>Cobertura e cálculo da nota</summary>
          {detail.wifiScore?.coverage && <p>
            Clientes com RSSI válido: {detail.wifiScore.coverage.withRssi} de {detail.wifiScore.coverage.clients} ·
            Canais com Site Survey na mesma faixa de frequência: {detail.wifiScore.coverage.surveyed} de {detail.wifiScore.coverage.channels}
          </p>}
          <p>Sinal (60%): média dos pontos por cliente associado. De −90 a −50 dBm, a nota sobe de 0 a 100, com limite nos extremos.</p>
          <p>Canal (40%): média dos canais avaliados. Cada BSSID no mesmo canal desconta 20 pontos de 100, até zero. Em 2,4 GHz, redes a 1–4 canais de distância descontam 16, 12, 8 ou 4 pontos. É uma estimativa de concorrência.</p>
          <p>0–49 crítico · 50–79 atenção · 80–100 bom. A nota exige sinal e canal avaliados. Uma busca vazia não confirma canal livre.</p>
        </details>
      </div> : detailTab === 'telemetry' ? <TelemetryView detail={detail} cpuHistory={cpuHistory} hardwareHistory={hardwareHistory} sampleIntervalMinutes={sampleIntervalMinutes} />
        : detailTab === 'wifi-analysis' ? <WifiAnalysisView key={selectedCpeId} sn={selectedCpeId} />
        : detailTab === 'operations' ? canOperate ? <CpeOperations key={selectedCpeId} sn={selectedCpeId} archived={!!detail.archivedAt} timeZone={timeZone} revision={opRevision}/> : <p>Acesso restrito.</p>
        : detailTab === 'history' ? <TimelineView key={selectedCpeId + detailTab} history data={tabData} loading={tabLoading} />
        : detailTab === 'neighbors' ? <NeighborView key={selectedCpeId} data={tabData} loading={tabLoading} />
        : detailTab === 'local-network' ?
          <ClientsView key={selectedCpeId} data={tabData} loading={tabLoading} />
        : detailTab === 'configuration' ? <ConfigurationView data={tabData} loading={tabLoading} />
        : detailTab === 'diagnostic' ? <DiagnosticView data={tabData} loading={tabLoading} />
        : detailTab === 'ids' ? <IdMapView data={tabData} loading={tabLoading} />
        : <section className="panel cpe-cpu-panel"><h2>Logins associados ao SN</h2>
          {tabLoading ? <div className="cpe-empty">Carregando…</div> : <SafeData value={tabData?.items || tabData} />}</section>}
      </div></div>
    </>}
  </section>

  if (view === 'cpes') return <section className="page-content cpe-workspace">
    {technical && <Suspense fallback={null}><DeviceActions archived={archived} onToggle={v=>{setArchived(v);setPage(1);onFilterChange('','')}} onArchived={()=>{}}/></Suspense>}
    <div className="cpe-inventory-heading">
      <div className="cpe-breadcrumbs"><span>Dispositivos</span><ChevronRight size={14} /><strong>Inventário</strong>{selectedManufacturer && <><ChevronRight size={14} /><span>{selectedManufacturer}</span></>}{selectedModel && <><ChevronRight size={14} /><strong>{selectedModel}</strong></>}</div>
      <div className="cpe-title-row"><div><div className="eyebrow">INVENTÁRIO DE CPE</div><h1>{archived?'Arquivados':'Dispositivos'}</h1><p>Selecione um dispositivo para consultar a ficha e o histórico.</p></div><button className={`cpe-columns-toggle ${columnsOpen ? 'selected' : ''}`} type="button" aria-expanded={columnsOpen} onClick={() => setColumnsOpen(value => !value)}><Settings2 size={16} /> Colunas</button></div>
    </div>
    {!archived && <SerialWarning />}
    <div className="cpe-browser-toolbar"><form className="cpe-search" onSubmit={event => { event.preventDefault(); setPage(1); setSubmittedSearch(search) }}><Search size={17} /><input aria-label="Buscar por login PPPoE, serial, MAC, IP WAN, fabricante ou modelo" value={search} onChange={event => setSearch(event.target.value)} maxLength={80} placeholder="Login PPPoE, serial, MAC, IP WAN, fabricante ou modelo" /><button type="submit" disabled={listLoading}>{listLoading ? 'Buscando…' : 'Buscar'}</button></form><div className="cpe-gacs-filters"><label>Fabricante<select value={selectedManufacturer} onChange={event => { onFilterChange(event.target.value, ''); setPage(1) }}><option value="">Todos</option>{facets.map(facet => <option key={facet.name} value={facet.name}>{facet.name}</option>)}</select></label><label>Modelo<select value={selectedModel} disabled={!selectedManufacturer} onChange={event => { onFilterChange(selectedManufacturer, event.target.value); setPage(1) }}><option value="">Todos os modelos</option>{(facets.find(facet => facet.name === selectedManufacturer)?.models || []).map(model => <option key={model.name} value={model.name}>{model.name}</option>)}</select></label></div><span className="cpe-result-count">{listLoading ? 'Consultando GenieACS…' : `${numberFormat.format(list?.items.length ?? 0)} de ${numberFormat.format(list?.total ?? 0)} nesta página`}</span></div>
    {rows.length > 0 && !listError && <div className="inventory-health" title={opticalEnabled ? 'Sinal fraco quando Rx ≤ −27 dBm ou Wi-Fi Score abaixo de 50' : 'Wi-Fi Score abaixo de 50'}>
      <span>Nesta página</span>
      {(Object.keys(counts) as (keyof typeof counts)[]).map(key => <span key={key} className={key}>{counts[key]} {states[key]}</span>)}
      <div aria-hidden="true">{Object.entries(counts).map(([key, count]) => <i key={key} className={key} style={{flex: count}} />)}</div>
    </div>}
    <div className="cpe-controls">
      {!archived && <>
        <label>Agrupar por <select value={dimension} onChange={e=>{setDimension(e.target.value);setSelection('');setPage(1)}}>
          <option value="">Sem agrupamento</option>{Object.entries(dimensions).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
        {dimension && <label>Parque <select value={selection} onChange={e=>{setSelection(e.target.value);setPage(1)}}>
          <option value="">Todos</option>{list?.options?.map(o=><option key={o.name} value={o.name}>{o.name} ({o.count})</option>)}</select>
          {['groups','labels'].includes(dimension) && ' Pode haver sobreposição.'}</label>}
      </>}
      <label>Por página <select value={limit} onChange={e => { setLimit(Number(e.target.value)); setPage(1) }}>
        {[10, 25, 50].map(n => <option key={n}>{n}</option>)}
      </select></label>
      <label>Ordenar nesta página <select value={sort} onChange={e => orderBy(e.target.value as CpeColumn | '')}>
        <option value="">Ordem original</option>
        {shownColumns.map(c => <option key={c} value={c}>{cpeColumnLabels[c]}</option>)}
      </select></label>
      {sort && <button onClick={() => orderBy(sort)}>{descending ? '↓ Decrescente' : '↑ Crescente'}</button>}
      <button aria-pressed={sort === 'online' && !descending} onClick={() => { setSort(sort === 'online' && !descending ? '' : 'online'); setDescending(false) }}>Problemas primeiro</button>
      <button onClick={() => { setSearch(''); setSubmittedSearch(''); setDimension('');setSelection(''); onFilterChange('', ''); setPage(1) }}>Limpar filtros</button>
    </div>
    {columnsOpen && <section className="panel cpe-columns-editor"><header><div><strong>Campos e ordem</strong><span>Essa configuração fica salva no seu perfil.</span></div><button type="button" onClick={() => { setCpeColumns(defaultCpeColumns); setColumnsMessage('') }}>Restaurar padrão</button></header><div className="cpe-columns-options">{(Object.keys(cpeColumnLabels) as CpeColumn[]).filter(visibleColumn).map(column => <label key={column}><input type="checkbox" checked={cpeColumns.includes(column)} disabled={column === 'name'} onChange={() => toggleCpeColumn(column)} /><span>{cpeColumnLabels[column]}{column === 'name' ? ' (obrigatório)' : ''}</span></label>)}</div><div className="cpe-column-order"><strong>Ordem da tabela</strong>{shownColumns.map((column, index) => <div key={column}><span>{index + 1}. {cpeColumnLabels[column]}</span><button type="button" aria-label={`Mover ${cpeColumnLabels[column]} para cima`} disabled={index === 0} onClick={() => moveCpeColumn(index, -1)}><ArrowUp size={14} /></button><button type="button" aria-label={`Mover ${cpeColumnLabels[column]} para baixo`} disabled={index === shownColumns.length - 1} onClick={() => moveCpeColumn(index, 1)}><ArrowDown size={14} /></button></div>)}</div><footer>{columnsMessage && <span>{columnsMessage}</span>}<button type="button" className="cpe-columns-save" disabled={columnsSaving} onClick={() => void saveCpeColumns()}>{columnsSaving ? 'Salvando…' : 'Salvar no meu perfil'}</button></footer></section>}
    {listError && <div className="error-banner">{listError}</div>}
    <div className="cpe-browser-layout"><aside className="panel cpe-facet-nav"><header><strong>Navegar</strong><button type="button" onClick={() => { onFilterChange('', ''); setPage(1) }}>Limpar</button></header>{facetError && <p className="cpe-facet-error">{facetError}</p>}{facets.map(facet => <div className="cpe-facet-group" key={facet.name}><button type="button" className={`cpe-facet-manufacturer ${selectedManufacturer === facet.name && !selectedModel ? 'selected' : ''}`} onClick={() => { onFilterChange(facet.name, ''); setPage(1) }}><span><ChevronDown size={14} />{facet.name}</span><small>{numberFormat.format(facet.count)}</small></button>{selectedManufacturer === facet.name && <div className="cpe-facet-models">{facet.models.map(item => <button type="button" className={selectedModel === item.name ? 'selected' : ''} key={item.name} onClick={() => { onFilterChange(selectedManufacturer, item.name); setPage(1) }}><span>{item.name}</span><small>{numberFormat.format(item.count)}</small></button>)}</div>}</div>)}{!facets.length && !facetError && <p className="cpe-facet-error">Carregando fabricantes…</p>}</aside>
      <section className="panel cpe-table-panel"><div className="cpe-table-scroll" role="region" aria-label="Resultados da consulta" tabIndex={0}><table aria-label="Inventário de CPEs" className="cpe-table inventory-turbo"><thead><tr>{shownColumns.map(column => <th key={column} data-column={column} aria-sort={sort === column ? descending ? 'descending' : 'ascending' : undefined}>
          <button onClick={() => orderBy(column)}>{cpeColumnLabels[column]} {sort === column ? descending ? '↓' : '↑' : '↕'}</button>
        </th>)}</tr></thead><tbody>
        {rows.map(item => {
          const href = cpeHash(item.id, 'overview', selectedManufacturer, selectedModel)
          return <tr key={item.id} onClick={event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || window.getSelection()?.toString()) return
            event.preventDefault()
            onSelectCpe(item.id)
          }}>
            {shownColumns.map(column => <td key={column} data-column={column} data-label={cpeColumnLabels[column]}>
              {inventoryCell(item, column, href, now)}
            </td>)}
          </tr>
        })}
        {!listLoading && list?.items.length === 0 && <tr><td colSpan={shownColumns.length} className="cpe-empty">Nenhuma CPE encontrada para estes filtros.</td></tr>}
        {listLoading && !list && <tr><td colSpan={shownColumns.length} className="cpe-empty">Carregando CPEs…</td></tr>}
      </tbody></table></div><footer className="cpe-pagination"><span>Página {list?.page ?? page} de {Math.max(1, list?.pages ?? 1)}</span><div><button disabled={listLoading || !list || page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={16} /> Anterior</button><button disabled={listLoading || !list || page >= list.pages} onClick={() => setPage(value => value + 1)}>Próxima <ChevronRight size={16} /></button></div></footer></section></div>
  </section>

  return <Suspense fallback={<p>Carregando mapa…</p>}>
    <CpeMap key={mapFocusId} focusId={mapFocusId} onSelect={onOpenCpe} />
  </Suspense>
}

function channelRecommendationText(item: ChannelRecommendation) {
  if (item.status === 'recommended') return `Canal ${item.suggestedChannel} tem a menor interferência observada entre os canais recentes desta CPE.`
  if (item.status === 'current-best') return `O canal atual ${item.currentChannel} tem a menor interferência observada entre os canais recentes desta CPE.`
  if (item.status === 'no-alternative') return `Canal atual ${item.currentChannel}; a CPE não informou outro canal nos últimos 30 dias.`
  if (item.status === 'stale-radio') return 'Sem atualização do canal desta CPE nas últimas 24 horas.'
  return 'Sem varredura de redes vizinhas nas últimas 24 horas; não há base para sugerir mudança.'
}

function TelemetryView({ detail, cpuHistory, hardwareHistory, sampleIntervalMinutes }: {
  detail: CpeDetails;
  cpuHistory: CpuSample[];
  hardwareHistory: HardwareSample[];
  sampleIntervalMinutes: number | null;
}) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const metrics = [
    {
      label: 'CPU', unit: '%', color: '#00c853', current: detail.cpuStatus === 'ready' ? detail.cpu?.value ?? null : null,
      points: cpuHistory.flatMap(sample => {
        const time = Date.parse(sample.timestamp);
        return Number.isFinite(time) && time >= cutoff && Number.isFinite(sample.value) ? [{ time, value: sample.value }] : [];
      })
    },
    {
      label: 'Memória RAM', unit: '% usada', color: '#47b7f0', current: detail.ramUsedPercent ?? null,
      points: hardwareHistory.flatMap(sample => {
        const time = Date.parse(sample.ramAt ?? sample.timestamp);
        return Number.isFinite(time) && time >= cutoff && sample.ramUsedPercent != null ? [{ time, value: sample.ramUsedPercent }] : [];
      })
    },
    {
      label: 'Temperatura', unit: '°C', color: '#ffb347', current: detail.temperatureC ?? null,
      points: hardwareHistory.flatMap(sample => {
        const time = Date.parse(sample.temperatureAt ?? sample.timestamp);
        return Number.isFinite(time) && time >= cutoff && sample.temperatureC != null ? [{ time, value: sample.temperatureC }] : [];
      })
    }
  ];

  return <section className="cpe-telemetry-view">
    <header className="panel cpe-telemetry-heading">
      <div><h2>Telemetria de hardware</h2><p>CPU, memória RAM e temperatura reportadas pela CPE · janela das últimas 24 horas.</p></div>
      <span>{sampleIntervalMinutes == null ? 'Intervalo de coleta indisponível' : `Coleta a cada ${numberFormat.format(sampleIntervalMinutes)} min`}</span>
    </header>
    <div className="panel cpe-detail-grid"><HardwareReadings data={detail} /></div>
    <div className="cpe-telemetry-grid">
      {metrics.map(metric => {
        const points = [...new Map(metric.points.map(point => [point.time, point.value]))].sort(([a], [b]) => a - b)
        const option = {
          backgroundColor: 'transparent',
          animation: false,
          tooltip: { trigger: 'axis' },
          grid: { left: 52, right: 18, top: 18, bottom: 30 },
          xAxis: { type: 'time', boundaryGap: false, axisLabel: { hideOverlap: true } },
          yAxis: { type: 'value', scale: true, name: metric.unit },
          series: [{
            type: 'line',
            data: points,
            showSymbol: points.length === 1,
            symbolSize: 6,
            smooth: false,
            connectNulls: false,
            lineStyle: { width: 2, color: metric.color },
            itemStyle: { color: metric.color }
          }]
        };
        return <article className="panel cpe-telemetry-card" key={metric.label}>
          <header><span>{metric.label}</span><strong>{metric.current == null ? 'Sem leitura recente' : `${metric.current.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${metric.unit}`}</strong></header>
          {metric.points.length
            ? <ReactECharts notMerge option={option} style={{ height: 220, width: '100%' }} />
            : <div className="cpe-telemetry-empty">Sem amostras desta métrica nas últimas 24 horas.</div>}
        </article>;
      })}
    </div>
    <p className="cpe-telemetry-note">Cada ponto corresponde a uma leitura observada pela coleta do Analytics. Valores que a CPE não reporta aparecem sem amostras.</p>
  </section>;
}

function localDateInputValue(timestamp: number) {
  const offset = new Date(timestamp).getTimezoneOffset() * 60000;
  return new Date(timestamp - offset).toISOString().slice(0, 10);
}

function WifiAnalysisView({ sn }: { sn: string }) {
  const [data, setData] = useState<Analysis | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [mode, setMode] = useState<'current' | 'timeline'>('current')
  const [band, setBand] = useState<'2g' | '5g'>('2g')
  const [rangeStart, setRangeStart] = useState(() => localDateInputValue(Date.now() - 7 * 24 * 60 * 60 * 1000))
  const [rangeEnd, setRangeEnd] = useState(() => localDateInputValue(Date.now()))

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetch(`/analytics/api/cpes/${encodeURIComponent(sn)}/wifi-analysis`, { credentials: 'same-origin', signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const result = await response.json()
        if (!signal.aborted) setData({ ...result, channels: result.channels || [], survey: result.survey || [] })
      })
      .catch(() => { if (!signal.aborted) setFailed(true) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [sn])

  const latestRadios = new Map<number, Analysis['channels'][number]>()
  for (const row of data?.channels ?? []) {
    if (!latestRadios.has(row.radioIndex)) latestRadios.set(row.radioIndex, row)
  }
  const inBand = (channel: number) => band === '2g' ? channel >= 1 && channel <= 14 : channel >= 32 && channel <= 177
  const ownChannels: ReportedChannel[] = (data?.currentChannels ?? [...latestRadios.values()].map(row => ({
    ...row, observedAt: row.lastSeen || row.changedAt
  }))).filter(c => inBand(c.channel))
  const recommendations = (data?.recommendations ?? []).filter(item => item.band === band)
  const generatedAt = data?.generatedAt ? Date.parse(data.generatedAt) : Date.now()
  const minimumDate = localDateInputValue(generatedAt - 7 * 24 * 60 * 60 * 1000)
  const maximumDate = localDateInputValue(generatedAt)
  const rangeStartTime = new Date(`${rangeStart}T00:00:00`).getTime()
  const rangeEndTime = new Date(`${rangeEnd}T23:59:59.999`).getTime()
  const validRange = mode === "current" || (Number.isFinite(rangeStartTime) && Number.isFinite(rangeEndTime) && rangeStartTime <= rangeEndTime)
  const timelineSurvey = (data?.survey ?? []).filter(sample => {
    const time = Date.parse(sample.collectedAt)
    return validRange && time >= rangeStartTime && time <= rangeEndTime
  })
  const bandSurvey = timelineSurvey.filter(sample => sample.channel && inBand(sample.channel))
  const timelineRows = sortedNeighbors(bandSurvey, 'collectedAt', true)
  const chartSurvey = mode === 'timeline'
    ? timelineSurvey
    : (data?.survey ?? []).filter(sample => Date.parse(sample.collectedAt) >= Date.now() - 24 * 60 * 60 * 1000)

  const nearby = sortedNeighbors(chartSurvey, 'collectedAt', true).filter(s => s.channel && inBand(s.channel))
  const own = mode === 'current' ? ownChannels : []
  const hasSignal = nearby.some(row=>validSignal(row.rssi))
  const channels = band === '2g' ? Array.from({length:14},(_,i)=>i+1) :
    [36,40,44,48,52,56,60,64,100,104,108,112,116,120,124,128,132,136,140,144,149,153,157,161,165,169,173,177]
  const series = [
    ...own.map(row => {
      const names = row.networks?.map(n=>n.ssid).filter(Boolean).join(' / ')
      return {name:`CPE · ${names || 'Rádio '+row.radioIndex} · canal ${row.channel}`, channel:row.centerChannel ?? row.channel,
        primary:row.primary===null?null:row.channel, width:row.bandwidth, signal:null, own:true}
    }),
    ...nearby.map(row => ({name:`Vizinha · ${row.ssid || row.bssid} · canal ${row.channel}`,
      primary:null, channel:row.centerChannel ?? row.channel!, width:row.bandwidth, signal:validSignal(row.rssi) ? row.rssi : null, own:false}))
  ].map(row => {
    const label = row.width ? `${row.width} MHz` : 'largura não informada'
    const color = row.own ? '#26d693' : ['#6ab7ff','#b59aff','#ffb457','#f589b6'][row.channel%4]
    const primary=row.primary && frequency(row.primary)
    return {
      name:`${row.name} · centro ${frequency(row.channel)} MHz · ${label} · ${row.signal == null ? 'esquema' : row.signal+' dBm'}`,
      type:'line', yAxisIndex:row.signal == null ? 1 : 0, z:row.own ? 4 : 2,
      data:spectrum(row.channel,row.width ?? 20,row.signal),
      triggerLineEvent:true, showSymbol:false, itemStyle:{color},
      lineStyle:{color,width:row.own ? 3 : 2,type:row.width ? 'solid' : 'dashed'},
      areaStyle:{origin:'start',color:{type:'linear',x:0,y:0,x2:0,y2:1,
        colorStops:[{offset:0,color:color+(row.own?'70':'50')},{offset:1,color:color+'09'}]}},
      markLine:primary ? {silent:true,symbol:'none',lineStyle:{color,type:'dotted'},
        label:{formatter:'CH '+row.primary,color,fontWeight:'bold'},data:[{xAxis:primary}]} : undefined,
      emphasis:{focus:'series',lineStyle:{width:4}},
    }
  })
  const chartOption = {
    backgroundColor:'transparent', animation:false,
    tooltip:{trigger:'item',renderMode:'richText',formatter:'{a}'},
    legend:{type:'scroll',textStyle:{color:'#c9d9e7',width:240,overflow:'truncate'},bottom:0,
      pageTextStyle:{color:'#c9d9e7'},pageIconColor:'#98bedc',formatter:(name:string)=>name.split(' · centro')[0]},
    grid:{left:hasSignal ? 75 : 26,right:28,top:38,bottom:96},
    xAxis:{type:'value',name:'Canal / MHz',nameLocation:'middle',nameGap:46,nameTextStyle:{color:'#b2c2d4'},axisLine:{onZero:false},
      min:band==='2g'?2390:5140,max:band==='2g'?2505:5935,interval:band==='2g'?1:5,
      axisLabel:{color:'#c9d9e7',fontSize:11,lineHeight:15,hideOverlap:true,formatter:(mhz:number)=>{
        const channel = channels.find(c=>frequency(c)===mhz)
        return channel ? `${channel}\n${mhz}` : ''
      }},
      axisTick:{show:false},splitLine:{show:false}},
    yAxis:[{type:'value',show:hasSignal,min:-100,max:0,axisLabel:{color:'#afc4d6',formatter:'{value} dBm'},splitLine:{lineStyle:{color:'#344455',type:'dashed'}}},
      {type:'value',show:false,min:0,max:1.08}],
    series
  }

  if (failed) return <div className="error-banner">Falha ao consultar o espectro Wi-Fi.</div>
  if (loading) return <div className="cpe-empty">Carregando análise de espectro…</div>
  return <section className={`panel wifi-analysis-panel ${mode === 'timeline' ? 'wifi-timeline-panel' : ''}`}>
    <header className="cpe-panel-heading">
      <div><h2>{mode === 'current' ? 'Wi-Fi Analyzer · Atual' : 'Wi-Fi Analyzer · Intervalo de datas'}</h2><p>{mode === 'current'
        ? 'Sem RSSI, a altura do arco é esquemática. Tracejado indica largura desconhecida.'
        : 'O mesmo gráfico do Wi-Fi Analyzer, filtrado pelo intervalo selecionado. Dados disponíveis dos últimos 7 dias.'}</p>{mode === 'current' && ownChannels.length > 0 && <small>{channelLabels(ownChannels).join(' / ')}</small>}</div>
      <div className="wifi-analysis-controls">
        <div className="wifi-analysis-mode-toggle" role="group" aria-label="Período do analisador Wi-Fi">
          <button type="button" className={mode === 'current' ? 'selected' : ''} aria-pressed={mode === 'current'} onClick={() => setMode('current')}>Atual</button>
          <button type="button" className={mode === 'timeline' ? 'selected' : ''} aria-pressed={mode === 'timeline'} onClick={() => setMode('timeline')}>Intervalo</button>
        </div>
        <div className="tab-toggle"><button type="button" className={band === '2g' ? 'selected' : ''} onClick={() => setBand('2g')}>2,4 GHz</button><button type="button" className={band === '5g' ? 'selected' : ''} onClick={() => setBand('5g')}>5 GHz</button></div>
      </div>
    </header>
    {mode === 'timeline' && <div className="wifi-date-range">
      <label>De<input type="date" value={rangeStart} min={minimumDate} max={maximumDate} onChange={event => setRangeStart(event.target.value)} /></label>
      <label>Até<input type="date" value={rangeEnd} min={minimumDate} max={maximumDate} onChange={event => setRangeEnd(event.target.value)} /></label>
      {!validRange && <span role="alert">A data inicial precisa ser anterior à data final.</span>}
    </div>}
    <div className="spectrum-key">
      {mode==='current' && <span><i/>CPE · {own.length} rádio(s) reportado(s)</span>}
      <span><i/>{nearby.length} vizinha(s) reportada(s)</span>
      {hasSignal && <span>dBm apenas para sinais medidos</span>}
    </div>
    {own.length>0 && <div className="wifi-own-labels">{own.map(r=><span key={r.radioIndex}>
      <b>{r.networks?.map(n=>n.ssid).filter(Boolean).join(' / ') || 'CPE'}</b> · {r.primary===null?'Canal em uso':'Primário'} {r.channel} ({frequency(r.channel)} MHz)
      {r.centerChannel && r.centerChannel!==r.channel ? ` · Centro ${frequency(r.centerChannel)} MHz` : ''}
      {r.channelsInUse?.length ? ` · Em uso ${r.channelsInUse.join(', ')}` : ''}
      {r.bandwidth ? ` · ${r.bandwidth} MHz${r.inferredWidth?' inferidos':''}` : ' · Largura não informada'}
    </span>)}</div>}
    {mode==='current' && !nearby.length && own.length>0 && <p>Sem redes vizinhas reportadas nesta faixa. Não é possível avaliar interferência.</p>}
    {mode === 'current' && nearby.length>0 && <div className="wifi-channel-guidance" aria-live="polite">
      <strong>Canal sugerido · somente leitura</strong>
      {recommendations.length ? recommendations.map(item => <article key={item.radioIndex}>
        <b>{item.radioIndex > 100 ? `WLAN ${item.radioIndex - 100}` : `Rádio ${item.radioIndex}`}</b>
        <span>{channelRecommendationText(item)}</span>
        <small>{item.neighborsConsidered} redes distintas avaliadas nas últimas 24 horas · {item.candidatesCompared} canais reportados pela CPE nos últimos 30 dias. Nenhuma configuração foi alterada.</small>
      </article>) : <p>Sem telemetria recente de rádio nesta faixa para estimar um canal.</p>}
    </div>}
    {validRange && chartOption.series.length > 0 ? <div style={{ height: 400, width: '100%', padding: '0 10px' }}><ReactECharts notMerge option={chartOption} style={{ height: '100%', width: '100%' }} /></div> : <div className="cpe-empty">{validRange ? 'Sem medições de redes vizinhas nesta faixa e período. Não é possível avaliar interferência.' : 'Selecione um intervalo de datas válido.'}</div>}
    {mode === 'current' && data && <ChannelHistory key={band} data={data} band={band}/>}
    {mode === 'timeline' && <div className="wifi-timeline-observations">
      <h3>Redes observadas no intervalo · {timelineRows.length}</h3>
      {data?.surveyTruncated && <p>Resultados limitados às 15.000 leituras mais recentes.</p>}
      {!timelineRows.length ? <div className="cpe-empty">Sem leituras de redes vizinhas no intervalo selecionado.</div> : <div className="cpe-table-scroll"><table className="cpe-table" aria-label="Redes Wi-Fi observadas no intervalo selecionado">
        <thead><tr><th>Última leitura</th><th>SSID</th><th>BSSID</th><th>Canal</th><th>RSSI</th></tr></thead>
        <tbody>{timelineRows.slice(0, 100).map(row => <tr key={row.bssid}><td>{timeFormat(row.collectedAt)}</td><td>{row.ssid?.trim() || 'Rede oculta'}</td><td>{row.bssid}</td><td>{row.channel ?? '—'}</td><td>{validSignal(row.rssi) ? `${row.rssi} dBm` : '—'}</td></tr>)}</tbody>
      </table></div>}
    </div>}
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

function NeighborView({ data, loading }: { data: { survey?: Neighbor[]; generatedAt?: string; surveyTruncated?: boolean; error?: string } | null; loading: boolean }) {
  const [sort, setSort] = useState<NeighborSort>('collectedAt')
  const [desc, setDesc] = useState(true)
  if (loading || !data) return <div className="cpe-empty">Carregando redes…</div>
  if (data.error) return <div className="error-banner">{data.error}</div>
  const rows = sortedNeighbors(data.survey ?? [], sort, desc)
  if (!rows.length) return <div className="cpe-empty">Nenhuma rede Wi-Fi vizinha detectada no período.</div>
  return <section className="panel cpe-compact">
    <h2>Redes Wi-Fi vizinhas</h2>
    <div className="cpe-table-scroll"><table className="cpe-table" aria-label="Redes Wi-Fi vizinhas">
      <thead><tr><th>BSSID</th><th>Canal</th>{(Object.keys(neighborLabels) as NeighborSort[]).map(key =>
        <th key={key} aria-sort={sort !== key ? 'none' : desc ? 'descending' : 'ascending'}>
          <button type="button" onClick={() => { setDesc(key === sort ? !desc : key !== 'ssid'); setSort(key) }}>
            {neighborLabels[key]} {key === sort ? desc ? '↓' : '↑' : '↕'}
          </button>
        </th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.bssid}>
        <td>{row.bssid}</td><td>{row.channel ?? "—"}</td>
        <td title={row.bssid}>{row.ssid?.trim() || 'Rede oculta'}</td>
        <td>{validSignal(row.rssi) ? `${row.rssi} dBm` : '—'}</td>
        <td><time dateTime={row.collectedAt} title={timeFormat(row.collectedAt)}>{relativeTime(row.collectedAt)}</time></td>
      </tr>)}</tbody>
    </table></div>
    <NeighborHistory survey={data.survey ?? []} generatedAt={data.generatedAt} truncated={data.surveyTruncated} />
  </section>
}

type Lan = { gateway?:string; mask?:string; dhcp?:boolean|null; min?:string; max?:string; lease?:number }
type Client = {
  historical?:boolean; historicalHostname?:boolean; signalRecent?:boolean; ipv6?:string; addressSource?:string; leaseRemaining?:number|null; ssid?:string
  downlinkUnit?:string|null; uplinkUnit?:string|null; downlinkRate?:number|null; uplinkRate?:number|null
  mac: string; vendor?: string; source?: string; ip?: string | null; hostname?: string | null;
  interfaceType?: string | null; connectionType?: string; wifi?: boolean; wifiBand?: '2g' | '5g' | null;
  active?: boolean | null; rssi?: number | null; recentlyObserved?: boolean; lastSeen?: string }
function clientDevicePresentation(item: Client): { label: string; Icon: LucideIcon } {
  const identity = [item.hostname, item.vendor].filter(Boolean).join(' ').toLocaleLowerCase()
  if (/router|roteador|gateway|modem|\bont\b|\bonu\b/.test(identity)) return { label: 'Roteador', Icon: Router }
  if (/tablet|ipad/.test(identity)) return { label: 'Tablet', Icon: Tablet }
  if (/iphone/.test(identity)) return { label: 'iPhone', Icon: Smartphone }
  if (/television|android.?tv|google.?tv|smart.?tv|fire.?tv|firestick|chromecast|roku|\btv\b/.test(identity)) return { label: 'TV', Icon: Tv }
  if (/smartphone|android|redmi|moto.?g|galaxy|pixel|celular|phone/.test(identity)) return { label: 'Celular', Icon: Smartphone }
  if (/laptop|notebook|macbook|chromebook/.test(identity)) return { label: 'Notebook', Icon: Laptop }
  if (/printer|impressora/.test(identity)) return { label: 'Impressora', Icon: Printer }
  if (/camera|câmera|cctv|webcam/.test(identity)) return { label: 'Câmera', Icon: Camera }
  if (/console|playstation|\bps[345]\b|xbox|nintendo|switch/.test(identity)) return { label: 'Console', Icon: Gamepad2 }
  if (/server|\bnas\b|storage/.test(identity)) return { label: 'Servidor / armazenamento', Icon: Server }
  if (/speaker|alto.?falante|caixa de som|sonos|echo/.test(identity)) return { label: 'Áudio', Icon: Speaker }
  if (/desktop|computer|computador|\bpc\b|windows/.test(identity)) return { label: 'Computador', Icon: Monitor }
  return { label: 'Dispositivo desconhecido', Icon: CircleHelp }
}
function leaseLabel(seconds?: number | null) {
  if (seconds == null || !Number.isFinite(Number(seconds))) return '—'
  if (Number(seconds) < 0) return 'Sem prazo definido'
  return seconds < 60 ? `${seconds} s` : uptimeLabel(seconds)
}
function ClientsView({ data, loading }: {
  data: { lan?:Lan; activeHosts?:number|null; wiredHosts?:number; wifiClientCount?:number|null; items?: Client[]; error?: string } | null; loading: boolean
}) {
  const [query, setQuery] = useState('')
  const lan = data?.lan
  const [kind, setKind] = useState('all')
  const items = (data?.items || []).filter(item => {
    const dhcp = /dhcp/i.test([item.connectionType, item.source, item.addressSource].join(' '))
    const wifi = item.wifi || /wi-?fi|wireless/i.test(item.connectionType || '')
    const current = !item.historical && item.recentlyObserved !== false
    const matches = kind === 'all' || (kind === 'dhcp' ? dhcp : kind === 'wifi' ? wifi :
      kind === 'active' ? current && item.active === true : kind === 'inactive' ? current && item.active === false :
      kind === 'history' ? item.historical : kind === 'unknown' ? !item.historical && (!current || item.active==null) :
      !wifi && /ethernet|cabo/i.test(item.interfaceType || ''))
    return matches && [item.hostname, item.mac, item.ip, item.ipv6, item.ssid, item.vendor].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  })
  const title = 'Dispositivos na rede local'
  return <section className="panel cpe-compact">
    {lan && <div className="cpe-detail-grid">
      <DetailValue label="Gateway LAN" value={lan.gateway || null} />
      <DetailValue label="Máscara" value={lan.mask || null} />
      <DetailValue label="Servidor DHCP" value={lan.dhcp == null ? null : lan.dhcp ? 'Habilitado' : 'Desabilitado'} />
      <DetailValue label="Faixa DHCP" value={[lan.min,lan.max].filter(Boolean).join(' – ') || null} />
      <DetailValue label="Concessão DHCP" value={leaseLabel(lan.lease)} />
    </div>}
    {data?.items && <p>{data.items.length} conhecidos · {data.activeHosts ?? '—'} ativos · {data.wiredHosts ?? '—'} ativos por cabo · {data.wifiClientCount ?? '—'} no Wi-Fi</p>}
    <div className="cpe-controls"><h2>{title}</h2>
      <input type="search" aria-label="Buscar cliente" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nome, fabricante, MAC ou IP" />
      <select aria-label="Tipo de conexão" value={kind} onChange={e => setKind(e.target.value)}>
        <option value="all">Todos</option><option value="wifi">Wi-Fi</option><option value="lan">Ethernet</option><option value="active">Ativos</option><option value="inactive">Inativos</option><option value="history">Somente histórico</option><option value="unknown">Sem estado recente</option><option value="dhcp">DHCP</option>
      </select>
    </div>
    {loading || !data ? <div className="cpe-empty">Carregando clientes…</div> : data.error ? <div className="error-banner">{data.error}</div>
    : <div className="local-device-grid" role="list" aria-label={title}>{items.map((item, index) => {
        const wifi = item.wifi || /wi-?fi|wireless/i.test(item.connectionType || '')
        const { Icon, label } = clientDevicePresentation(item)
        const state = item.active == null ? 'Estado desconhecido' : item.active ? 'Ativo' : 'Inativo'
        const status = item.historical ? 'Somente histórico' : item.recentlyObserved === false
          ? `${item.lastSeen ? 'Leitura antiga' : 'Sem data de origem'} · ${state.toLowerCase()} na leitura` : state
        const signalDbm = wifi && !item.historical && item.signalRecent !== false && item.active !== false && item.recentlyObserved !== false && validSignal(item.rssi) ? item.rssi : null
        const signalState = signalDbm == null ? 'off' : signalDbm >= -60 ? 'good' : signalDbm >= -70 ? 'regular' : 'weak'
        const signalLabel = signalState === 'good' ? 'Bom' : signalState === 'regular' ? 'Regular' : signalState === 'weak' ? 'Fraco' : item.active === false ? 'Inativo' : wifi ? 'Sem leitura' : '—'
        const signalPercent = signalDbm == null ? 0 : Math.max(0, Math.min(100, ((signalDbm + 100) / 70) * 100))
        const linkType = !wifi ? (/ethernet|cabo/i.test(item.interfaceType || '') ? 'Cabo' : item.interfaceType || 'Não informado') : item.wifiBand === '2g' ? '2,4 GHz' : item.wifiBand === '5g' ? '5 GHz' : 'Wi-Fi'
        return <article className="local-device-card" role="listitem" key={item.mac + index}>
          <div className="local-device-icon" data-state={item.historical || item.recentlyObserved===false?'old':item.active==null?'unknown':item.active?'active':'inactive'} title={label+' · '+status}><Icon size={27} strokeWidth={1.8} /></div>
          <div className="local-device-content">
            <header><div><h3 title={item.hostname?.trim() || undefined}>{item.hostname?.trim() || 'Hostname não reportado'}{item.historicalHostname && ' (histórico)'}</h3><span title="Tipo estimado pelo nome e fabricante">{label} · {item.vendor || 'Fabricante desconhecido'}</span></div><span className={`local-device-link ${wifi ? 'wifi' : 'wired'}`}>{wifi ? <Wifi size={13} /> : linkType === 'Cabo' ? <Cable size={13} /> : <Network size={13} />}{linkType}</span></header>
            <div className="local-addresses">
              <div>MAC {item.mac}</div>
              {item.ip && <div>IPv4 {item.ip}</div>}
              {item.ipv6 && <div>IPv6 {item.ipv6}</div>}
              {item.addressSource && <div>{item.addressSource}{/dhcp/i.test(item.addressSource) && item.leaseRemaining != null ? ` · concessão restante na leitura ${leaseLabel(item.leaseRemaining)}` : ''}</div>}
              {wifi && item.ssid && <div>SSID {item.ssid}</div>}
              {wifi && (item.downlinkRate != null || item.uplinkRate != null) && <div>Enlace ↓ {item.downlinkRate ?? '—'} {item.downlinkUnit} / ↑ {item.uplinkRate ?? '—'} {item.uplinkUnit}{!item.downlinkUnit && !item.uplinkUnit && ' · unidade não informada'}</div>}
            </div>
            {wifi && <div className={`local-device-wifi-state ${signalState}`} role="img" aria-label={`Sinal Wi-Fi: ${signalLabel}${signalDbm == null ? '' : `, ${signalDbm} dBm`}`} title={signalDbm == null ? (wifi ? 'Sem leitura recente de sinal Wi-Fi' : 'Conectado por cabo') : `${signalLabel}: ${signalDbm} dBm`}>
              {signalDbm!=null && <div className="rssi-ruler" aria-hidden="true">
                <i style={{left:`${signalPercent}%`}}/>
                <span>−100</span><span>−70</span><span>−60</span><span>−30</span>
              </div>}
              <strong>{signalLabel}</strong>
              <small>{signalDbm == null ? (wifi ? 'RSSI indisponível' : linkType) : `${signalDbm} dBm`}</small>
            </div>}
            <time className="local-device-last-seen" dateTime={item.lastSeen || undefined} title={timeFormat(item.lastSeen || null)}>{status} · {item.lastSeen ? relativeTime(item.lastSeen) : 'Sem data'}</time>
          </div>
        </article>
      })}
      {!items.length && <div className="cpe-empty local-device-empty" role="status">{data.items?.length ? 'Nenhum dispositivo corresponde aos filtros.' : 'A CPE ainda não reportou dispositivos LAN ou Wi-Fi.'}</div>}
    </div>}
  </section>
}

function ConfigurationView({ data, loading }: { data: { fields?: Record<string, unknown>; changes?: unknown[]; dnsRetentionDays?: number; dnsTruncated?: boolean; dnsChanges?: {fieldPath:string; oldValue:unknown; newValue:unknown; changedAt:string}[]; currentDiff?: unknown[]; latestSnapshotAt?: string | null; retentionDays?: number; error?: string } | null; loading: boolean }) {
  if (loading) return <div className="panel cpe-empty">Carregando parâmetros e histórico seguro…</div>
  if (data?.error) return <div className="error-banner">{data.error}</div>
  return <div className="cpe-safe-data">
    <section className="panel">
      <header className="cpe-panel-heading"><div><h2>Parâmetros atuais permitidos</h2><p>Último snapshot: {timeFormat(data?.latestSnapshotAt || null)} · outras alterações · {data?.retentionDays ?? 7} dias</p></div></header>
      <SafeData value={data?.fields} />
    </section>
    {data?.dnsChanges && <section className="panel">
      <h2>Alterações de DNS · {data.dnsRetentionDays} dias</h2>
      {data.dnsTruncated && <p>Exibindo as 500 alterações mais recentes.</p>}
      {data.dnsChanges.length ? <div className="cpe-table-scroll"><table className="cpe-table">
        <thead><tr><th>Coleta</th><th>Parâmetro</th><th>Antes</th><th>Depois</th></tr></thead>
        <tbody>{data.dnsChanges.map((row,i) => <tr key={i}><td>{timeFormat(row.changedAt)}</td>
          <td>{row.fieldPath}</td><td>{String(row.oldValue ?? '—')}</td><td>{String(row.newValue ?? '—')}</td></tr>)}</tbody>
      </table></div> : <p>Sem mudanças de DNS registradas.</p>}
    </section>}
    {!!data?.currentDiff?.length && <section className="panel">
      <header className="cpe-panel-heading"><div><h2>Diferenças desde o último snapshot</h2><p>Estado atual do MongoDB comparado ao último estado salvo.</p></div></header>
      <SafeData value={data.currentDiff} />
    </section>}
  </div>
}

function HardwareReadings({ data }: { data: ReportedTelemetry & { uptime?: string | number | null } }) {
  return <>
    <DetailValue label="Uptime reportado" value={data.uptime == null ? null : `${uptimeLabel(data.uptime)} · ${reportedAt(data.uptimeAt)}`} />
    <DetailValue label="Última CPU reportada" value={reportedValue(data.cpu, '%')} />
    <DetailValue label="Última RAM usada" value={reportedValue(data.ram, '%')} />
    {data.sensors?.length ? data.sensors.map(sensor => <DetailValue key={sensor.path} label={`Temperatura · ${sensor.name}`} value={reportedValue(sensor, ' °C')} />)
      : <DetailValue label="Temperatura" value={null} />}
  </>
}

function DiagnosticView({ data, loading }: { data: ReportedTelemetry & { status?: string; ageMinutes?: number | null; staleAfterMinutes?: number; lastInform?: string | null; opticalRxDbm?: number | null; uptime?: string | number | null; login?: string | null; wanIp?: string | null; dnsServers?: string[]; wifiClientCount?: number; neighborCount?: number; error?: string } | null; loading: boolean }) {
  if (loading) return <div className="panel cpe-empty">Montando diagnóstico…</div>
  if (data?.error) return <div className="error-banner">{data.error}</div>
  const status = data?.status === 'recent' ? 'Inform recente' : data?.status === 'stale' ? `Sem Inform recente há ${data.ageMinutes} min` : 'Último Inform não reportado'
  return <section className="panel cpe-cpu-panel"><header className="cpe-panel-heading"><div><h2>Diagnóstico reportado pela CPE</h2><p>{status}; limite operacional local de {data?.staleAfterMinutes ?? 180} minutos. É uma leitura do último Inform, não um teste de conectividade em tempo real.</p></div></header>
    <div className="cpe-detail-grid">
      <DetailValue label="Último Inform" value={timeFormat(data?.lastInform || null)} />
      {data?.opticalEnabled && <DetailValue label="RX óptico" value={data?.opticalRxDbm == null ? null : `${data.opticalRxDbm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dBm`} />}
      {data && <HardwareReadings data={data} />}
      <DetailValue label="Canais reportados" value={channelLabels(data?.wifiChannels).join(' / ') || null} />
      <DetailValue label="Hosts ativos" value={data?.activeHosts ?? null} />
      <DetailValue label="Login PPPoE" value={data?.login || null} />
      <DetailValue label="IP WAN" value={data?.wanIp || null} />
      <DetailValue label="Clientes Wi-Fi" value={data?.wifiClientCount ?? null} />
      <DetailValue label="Hosts da rede local" value={data?.neighborCount ?? null} />
      <DetailValue label="DNS reportado" value={data?.dnsServers?.length ? data.dnsServers.join(', ') : null} />
    </div>
  </section>
}

function IdMapView({ data, loading }: { data: any; loading: boolean }) {
  if (loading) return <section className="panel cpe-cpu-panel"><h2>Mapa de IDs</h2><div className="cpe-empty">Carregando identificadores…</div></section>
  if (!data || data.error) return <section className="panel cpe-cpu-panel"><h2>Mapa de IDs</h2><div className={data?.error ? 'error-banner' : 'cpe-empty'}>{data?.error || 'Dados do mapa de IDs indisponíveis.'}</div></section>
  const current = data.current || {}
  const identifiers = Array.isArray(data.identifiers) ? data.identifiers : []
  const logins = Array.isArray(data.logins) ? data.logins : []
  const location = data.location || null
  const idStatus = current.idsDiffer === true ? 'Divergência: o ID salvo pelo coletor é diferente do documento atual.'
    : current.idsDiffer === false ? 'O ID atual e o último ID salvo pelo coletor coincidem.'
      : 'Ainda não existe um ID anterior salvo pelo coletor para comparar.'
  return <section className="panel cpe-cpu-panel id-map-panel">
    <header><h2>Mapa de IDs</h2><p>O SN é a chave da ficha. A comparação usa o documento atual do GenieACS e o último vínculo gravado pelo coletor.</p></header>
    <div className="cpe-detail-grid">
      <DetailValue label="Número de série (SN)" value={data.sn || null} />
      <DetailValue label="ID atual do GenieACS" value={current.genieacsId || null} />
      <DetailValue label="Último ID salvo pelo coletor" value={current.lastCollectorGenieacsId || null} />
      <DetailValue label="Comparação dos IDs" value={idStatus} />
      <DetailValue label="MAC atual" value={current.mac || null} />
      <DetailValue label="IP WAN" value={current.wanIp || null} />
      <DetailValue label="Login atual" value={current.login || null} />
      <DetailValue label="Chave da localização" value={current.locationKey || null} />
      <DetailValue label="Login usado na importação" value={current.importLogin || null} />
      <DetailValue label="IP de gerência" value={current.managementIp || 'Não cadastrado'} />
    </div>
    <p className="id-map-note">{data.managementIpSource || 'O IP de gerência precisa de uma origem própria.'} O IP WAN não é usado como IP de gerência.</p>
    {location && <section className="id-map-section"><h3>Localização cadastrada</h3><p>{[location.street, location.complement, location.neighborhood, location.city, location.state, location.cep].filter(Boolean).join(' · ') || 'Endereço sem detalhes'}</p><small>Origem: {location.source || 'não informada'}{location.estimated ? ' · posição estimada' : ''}{location.updatedAt ? ` · atualizada ${timeFormat(location.updatedAt)}` : ''}</small></section>}
    <section className="id-map-section"><h3>Identificadores observados</h3>{identifiers.length ? <div className="id-map-records">{identifiers.map((item: any, index: number) => <article key={`${item.identityType}-${item.identityValue}-${index}`}><strong>{item.identityType}: {item.identityValue}</strong><span>Origem: {item.sourcePath || 'não informada'}</span><small>Primeira leitura: {timeFormat(item.firstSeen || null)} · Última leitura: {timeFormat(item.lastSeen || null)}</small></article>)}</div> : <p>O coletor ainda não registrou histórico de identificadores.</p>}</section>
    <section className="id-map-section"><h3>Logins observados</h3>{logins.length ? <div className="id-map-records">{logins.map((item: any, index: number) => <article key={`${item.loginType}-${item.loginValue}-${index}`}><strong>{item.loginValue}</strong><span>Tipo: {item.loginType || 'não informado'} · Origem: {item.sourcePath || 'não informada'}</span><small>Primeira leitura: {timeFormat(item.firstSeen || null)} · Última leitura: {timeFormat(item.lastSeen || null)}</small></article>)}</div> : <p>O coletor ainda não registrou histórico de logins.</p>}</section>
  </section>
}

function DetailValue({ label, value }: { label: string; value: string | number | null }) {
  return <article className="panel cpe-detail-value"><span>{label}</span><strong>{value == null || value === '' ? 'Não reportado' : String(value)}</strong></article>
}

function uptimeLabel(input: number | string | null | undefined) {
  if (input == null || input === '') return 'Não informado'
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
       score.channel == null && 'Sem dados de redes vizinhas na faixa de frequência do canal avaliado.'].filter(Boolean).join(' ')}</p>}
  </section>
}

const categories = {
  lifecycle: 'Ciclo de vida', configuration: 'Configuração', wifi: 'Wi-Fi', telemetry: 'Reinicializações'
}
type Category = keyof typeof categories
type TimelineRecord = { occurredAt: string; eventType: string; category: Category; details?: Record<string, unknown> | null }
type TimelineData = { error?: string; periodDays?: number; items?: TimelineRecord[]; events?: TimelineRecord[] }

const timelineTitles: Record<string, string> = {
  login_changed: 'Login alterado',
  parameter_changed: 'Parâmetro alterado', wifi_channel_changed: 'Canal Wi-Fi observado',
  reboot_detected: 'Reinicialização detectada'
}

function timelineDetail(item: TimelineRecord) {
  const details = item.details || {}
  const show = (value: unknown) => value == null || value === '' ? 'não informado' : typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (item.eventType === 'parameter_changed') return `${show(details.fieldPath)}: ${show(details.oldValue)} → ${show(details.newValue)}`
  if (item.eventType === 'wifi_channel_changed') return `Rádio ${show(details.radioIndex)} · canal ${show(details.channel)}${details.bandwidth == null ? '' : ` · largura ${show(details.bandwidth)} MHz`}`
  if (item.eventType === 'reboot_detected') return `Motivo informado pela CPE · ${show(details.reason)}. Uptime caiu de ${uptimeLabel(show(details.previousUptimeSeconds))} para ${uptimeLabel(show(details.uptimeSeconds))}${details.parameterPath ? ` · ${show(details.parameterPath)}` : ''}`
  if (details.from !== undefined || details.to !== undefined) return `De ${show(details.from)} para ${show(details.to)}`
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
    : records.filter(row => ['configuration', 'wifi', 'telemetry', 'lifecycle'].includes(row.category) && row.details?.fieldPath !== 'QA.SIM60.RxDbm')
  const visible = category === 'all' ? items : items.filter(item => item.category === category)
  const filters = history ? { all: 'Todos', lifecycle: 'Trocas de login' }
    : { all: 'Todos', lifecycle: 'Logins', configuration: 'Parâmetros', wifi: 'Canais Wi-Fi', telemetry: 'Reinicializações' }
  return <section className="panel cpe-cpu-panel diagnostic-timeline-panel">
    <header className="cpe-panel-heading">
      <div><h2>{history ? 'Histórico de logins' : 'Linha do tempo de configurações'}</h2>
        <p>{history ? 'Trocas de login observadas. Reinicializações aparecem na linha do tempo.' : `Alterações nos últimos ${data.periodDays ?? 7} dias`}</p>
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
