import { useCallback, useEffect, useMemo, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Cpu, MapPinned, Search, Router, Settings2 } from 'lucide-react'

type CpeColumn = 'name' | 'manufacturer' | 'model' | 'firmware' | 'hardware' | 'mac' | 'login' | 'wanIp' | 'lastInform'
type CpeRow = { id: string; name: string; title: string; subtitle: string; meta: string; manufacturer: string; model: string; serial: string; firmware: string; hardware: string; mac: string; login: string; wanIp: string; lastInform: string }
type CpeList = { page: number; pages: number; total: number; items: CpeRow[] }
type ManufacturerFacet = { name: string; count: number; models: { name: string; count: number }[] }
type CpeDetails = {
  id: string; manufacturer: string | null; model: string | null; serial: string | null
  firmware: string | null; hardware: string | null; mac: string | null
  uptime: string | number | null; lastInform: string | null
  cpu: { path: string; value: number; timestamp: string | null } | null
  login?: { type: string; value: string; path: string } | null; wanIp?: string | null; fields?: Record<string, unknown>
}
type CpuSample = { timestamp: string; value: number; path?: string; parameterTimestamp?: string | null }
type MapPoint = { id: string; label: string; manufacturer: string | null; model: string | null; latitude: number | null; longitude: number | null; cep: string; street: string; complement: string; neighborhood: string; city: string; state: string }
type LocatedMapPoint = MapPoint & { latitude: number; longitude: number }

type Props = { view: 'cpes' | 'map'; role: string; selectedCpeId: string; mapFocusId: string; onSelectCpe: (id: string) => void; onOpenMap: (id?: string) => void; onOpenCpe: (id: string) => void }

const numberFormat = new Intl.NumberFormat('pt-BR')
const timeFormat = (value: string | null) => value ? new Date(value).toLocaleString('pt-BR') : 'Não informado'
const cpeColumnLabels: Record<CpeColumn, string> = { name: 'Nome da CPE', manufacturer: 'Fabricante', model: 'Modelo', firmware: 'Firmware', hardware: 'Hardware', mac: 'MAC reportado', login: 'Login PPPoE', wanIp: 'IP WAN', lastInform: 'Último contato' }
const defaultCpeColumns: CpeColumn[] = ['name', 'manufacturer', 'model', 'login', 'wanIp', 'firmware', 'lastInform']

export default function CpeWorkspace({ view, role, selectedCpeId, mapFocusId, onSelectCpe, onOpenMap, onOpenCpe }: Props) {
  const [search, setSearch] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [list, setList] = useState<CpeList | null>(null)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [facets, setFacets] = useState<ManufacturerFacet[]>([])
  const [facetError, setFacetError] = useState('')
  const [selectedManufacturer, setSelectedManufacturer] = useState('')
  const [selectedModel, setSelectedModel] = useState('')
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
  const [detailTab, setDetailTab] = useState<'overview' | 'cpu' | 'diagnostic' | 'history' | 'configuration' | 'logins' | 'neighbors' | 'wifi'>('overview')
  const [tabData, setTabData] = useState<any>(null)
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

  const loadList = useCallback(async (nextPage: number, query: string, manufacturer: string, model: string) => {
    setListLoading(true); setListError('')
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: '25', search: query })
      if (manufacturer) params.set('manufacturer', manufacturer)
      if (model) params.set('model', model)
      const response = await fetch(`/analytics/api/inventory/devices?${params}`, { credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Falha ao carregar as CPEs.')
      setList(data)
    } catch (error) { setListError(error instanceof Error ? error.message : 'Falha ao carregar as CPEs.') }
    finally { setListLoading(false) }
  }, [])

  const loadDetail = useCallback(async (id: string, reset = false) => {
    if (reset) { setDetail(null); setCpuHistory([]) }
    setDetailError(''); setDetailLoading(true)
    try {
      const response = await fetch(`/analytics/api/cpes/${encodeURIComponent(id)}`, { credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Falha ao carregar o detalhe da CPE.')
      setDetail(data.cpe); setCpuHistory(data.cpuHistory || []); setSampleIntervalMinutes(data.sampleIntervalMinutes || 50); setRetentionDays(data.retentionDays || 30)
    } catch (error) { setDetailError(error instanceof Error ? error.message : 'Falha ao carregar o detalhe da CPE.') }
    finally { setDetailLoading(false) }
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
    if (view === 'cpes' && !selectedCpeId) void loadList(page, submittedSearch, selectedManufacturer, selectedModel)
  }, [view, page, submittedSearch, selectedManufacturer, selectedModel, selectedCpeId, loadList])

  useEffect(() => {
    if (view !== 'cpes' || !selectedCpeId) return
    void loadDetail(selectedCpeId, true)
    const timer = window.setInterval(() => void loadDetail(selectedCpeId), 30000)
    return () => window.clearInterval(timer)
  }, [view, selectedCpeId, loadDetail])

  useEffect(() => {
    if (view !== 'map') return
    fetch('/analytics/api/auth/session', { credentials: 'same-origin' }).then(r => r.json()).then(session => { setMapCanRead(role === 'admin' || Boolean(session.mapCanRead)); setMapCanWrite(role === 'admin' || Boolean(session.mapCanWrite)) }).catch(() => {})
  }, [view, role])

  useEffect(() => {
    if (view !== 'map' || (!mapCanRead && role !== 'admin')) { if (view === 'map') setMapError('Seu perfil não tem permissão para consultar o mapa.'); return }
    setMapLoading(true); setMapError('')
    fetch('/analytics/api/cpes/map/points', { credentials: 'same-origin' })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Falha ao consultar o mapa.'); setMapPoints(data.points || []); setMapCpes(data.cpes || []) })
      .catch(error => setMapError(error instanceof Error ? error.message : 'Falha ao consultar o mapa.'))
      .finally(() => setMapLoading(false))
  }, [view, role, mapCanRead])

  useEffect(() => {
    if (!selectedCpeId || detailTab === 'overview' || detailTab === 'cpu' || detailTab === 'configuration') { setTabData(null); return }
    const endpoint: Record<string, string> = { diagnostic: 'diff', history: 'history', logins: 'logins', neighbors: 'neighbors', wifi: 'wifi' }
    setTabLoading(true)
    fetch(`/analytics/api/cpes/${encodeURIComponent(selectedCpeId)}/${endpoint[detailTab]}`, { credentials: 'same-origin' })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Não foi possível carregar esta guia.'); setTabData(data) })
      .catch(error => setTabData({ error: error instanceof Error ? error.message : 'Não foi possível carregar esta guia.' }))
      .finally(() => setTabLoading(false))
  }, [selectedCpeId, detailTab])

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
    event.preventDefault(); setMapSaving(true); setMapError(''); setMapSaveMessage('')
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

  const chartSamples = useMemo(() => cpuHistory.length ? cpuHistory : detail?.cpu?.timestamp ? [{ timestamp: detail.cpu.timestamp, value: detail.cpu.value }] : [], [cpuHistory, detail])
  const cpuOption = useMemo(() => ({
    backgroundColor: 'transparent',
    tooltip: { trigger: 'axis', valueFormatter: (value: unknown) => `${Number(value)}%` },
    grid: { left: 42, right: 20, top: 22, bottom: 42 },
    xAxis: { type: 'time', axisLabel: { color: '#858197' }, axisLine: { lineStyle: { color: '#393446' } } },
    yAxis: { type: 'value', min: 0, max: 100, name: '%', axisLabel: { color: '#858197' }, splitLine: { lineStyle: { color: '#292638' } } },
    series: [{ name: 'CPU da CPE', type: 'line', smooth: false, showSymbol: true, connectNulls: false, data: chartSamples.map(sample => [sample.timestamp, sample.value]), lineStyle: { color: '#9c7bf0', width: 2 }, itemStyle: { color: '#b49aff' }, areaStyle: { color: 'rgba(156,123,240,0.12)' } }],
  }), [chartSamples])

  if (view === 'cpes' && selectedCpeId) return <section className="page-content cpe-workspace">
    <button className="back-link" type="button" onClick={() => { onSelectCpe(''); setDetail(null); setDetailTab('overview') }}><ArrowLeft size={16} /> Voltar à lista de CPEs</button>
    {detailLoading && !detail && <div className="panel cpe-empty">Carregando dados atuais da CPE…</div>}
    {detailError && <div className="error-banner">{detailError}</div>}
    {detail && <>
      <header className="page-heading cpe-identity"><div><div className="eyebrow">FICHA DO EQUIPAMENTO</div><h1>{detail.serial || detail.id}</h1><p>{detail.manufacturer || 'Fabricante não informado'} · {detail.model || 'Modelo não informado'}</p><div className="cpe-identity-facts"><span><small>FIRMWARE</small><strong>{detail.firmware || 'Não informado'}</strong></span><span><small>ÚLTIMO CONTATO</small><strong>{timeFormat(detail.lastInform)}</strong></span></div></div><button className="secondary-action" type="button" onClick={() => onOpenMap(detail.id)}><MapPinned size={16} /> Ver no mapa</button></header>
      <div className="cpe-detail-tabs" role="tablist" aria-label="Guias da CPE">
        <button role="tab" aria-selected={detailTab === 'overview'} className={detailTab === 'overview' ? 'selected' : ''} onClick={() => setDetailTab('overview')}>Visão geral</button>
        {([['cpu', 'CPU'], ['diagnostic', 'Diagnóstico'], ['history', 'Histórico'], ['configuration', 'Configuração'], ['logins', 'Logins'], ['neighbors', 'Vizinhos'], ['wifi', 'Wi-Fi']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={detailTab === id} className={detailTab === id ? 'selected' : ''} onClick={() => setDetailTab(id)}>{label}</button>)}
      </div>
      {detailTab === 'overview' ? <div className="cpe-detail-grid">
        <DetailValue label="ID GenieACS" value={detail.id} />
        <DetailValue label="Número de série" value={detail.serial} />
        <DetailValue label="Fabricante" value={detail.manufacturer} />
        <DetailValue label="Modelo" value={detail.model} />
        <DetailValue label="Firmware" value={detail.firmware} />
        <DetailValue label="Hardware" value={detail.hardware} />
        <DetailValue label="MAC reportado" value={detail.mac} />
        <DetailValue label="Uptime reportado" value={detail.uptime} />
        <DetailValue label="Último Inform" value={timeFormat(detail.lastInform)} />
      </div> : detailTab === 'cpu' ? <section className="panel cpe-cpu-panel">
        <header className="cpe-panel-heading"><div><h2>Uso de CPU da CPE</h2><p>{detail.cpu ? `Parâmetro: ${detail.cpu.path}` : 'Este modelo não reportou um parâmetro de CPU reconhecido.'}</p></div>{detail.cpu && <strong className="cpu-current">{detail.cpu.value}%</strong>}</header>
        {detail.cpu ? <>{chartSamples.length ? <ReactECharts option={cpuOption} style={{ height: 320, width: '100%' }} /> : <div className="cpe-empty">O parâmetro de CPU foi encontrado, mas ainda não há amostra com timestamp para o gráfico.</div>}<p className="cpe-chart-note">Amostragem a cada {sampleIntervalMinutes} minutos; retenção de {retentionDays} dias. Caminho observado: {detail.cpu.path}. O valor depende do que o modelo reporta.</p></> : <div className="cpe-empty">Sem dado de CPU para desenhar o gráfico. O sistema não estima nem inventa valores.</div>}
      </section> : detailTab === 'configuration' ? <section className="panel cpe-cpu-panel"><h2>Parâmetros seguros reportados</h2><SafeData value={detail.fields || {}} /></section> : <section className="panel cpe-cpu-panel"><h2>{({ diagnostic: 'Diferenças desde o último snapshot', history: 'Histórico do ciclo de vida', logins: 'Logins associados ao SN', neighbors: 'Vizinhos reportados', wifi: 'Clientes Wi-Fi reportados' } as Record<string, string>)[detailTab]}</h2>{tabLoading ? <div className="cpe-empty">Carregando…</div> : <SafeData value={tabData} />}</section>}
    </>}
  </section>

  if (view === 'cpes') return <section className="page-content cpe-workspace">
    <div className="page-heading"><div><div className="eyebrow">INVENTÁRIO GENIEACS</div><h1>{selectedManufacturer ? <><button className="cpe-heading-link" type="button" onClick={() => { setSelectedManufacturer(''); setSelectedModel(''); setPage(1) }}>CPEs</button><span className="cpe-heading-separator"> / </span>{selectedManufacturer}{selectedModel && <> <span className="cpe-heading-separator">/</span> {selectedModel}</>}</> : 'CPEs'}</h1><p>Explore por fabricante e modelo; abra uma CPE pelo nome para ver o detalhe.</p></div><div className="cpe-total">{numberFormat.format(list?.total ?? 0)} CPEs</div></div>
    <div className="cpe-browser-toolbar"><form className="cpe-search" onSubmit={event => { event.preventDefault(); setPage(1); setSubmittedSearch(search) }}><Search size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar ID, nome, fabricante ou modelo" /><button type="submit" disabled={listLoading}>Buscar</button></form><button className={`cpe-columns-toggle ${columnsOpen ? 'selected' : ''}`} type="button" aria-expanded={columnsOpen} onClick={() => setColumnsOpen(value => !value)}><Settings2 size={16} /> Campos da lista</button></div>
    {columnsOpen && <section className="panel cpe-columns-editor"><header><div><strong>Campos e ordem</strong><span>Essa configuração fica salva no seu perfil.</span></div><button type="button" onClick={() => { setCpeColumns(defaultCpeColumns); setColumnsMessage('') }}>Restaurar padrão</button></header><div className="cpe-columns-options">{(Object.keys(cpeColumnLabels) as CpeColumn[]).map(column => <label key={column}><input type="checkbox" checked={cpeColumns.includes(column)} disabled={column === 'name'} onChange={() => toggleCpeColumn(column)} /><span>{cpeColumnLabels[column]}{column === 'name' ? ' (obrigatório)' : ''}</span></label>)}</div><div className="cpe-column-order"><strong>Ordem da tabela</strong>{cpeColumns.map((column, index) => <div key={column}><span>{index + 1}. {cpeColumnLabels[column]}</span><button type="button" aria-label={`Mover ${cpeColumnLabels[column]} para cima`} disabled={index === 0} onClick={() => moveCpeColumn(index, -1)}><ArrowUp size={14} /></button><button type="button" aria-label={`Mover ${cpeColumnLabels[column]} para baixo`} disabled={index === cpeColumns.length - 1} onClick={() => moveCpeColumn(index, 1)}><ArrowDown size={14} /></button></div>)}</div><footer>{columnsMessage && <span>{columnsMessage}</span>}<button type="button" className="cpe-columns-save" disabled={columnsSaving} onClick={() => void saveCpeColumns()}>{columnsSaving ? 'Salvando…' : 'Salvar no meu perfil'}</button></footer></section>}
    {listError && <div className="error-banner">{listError}</div>}
    <div className="cpe-browser-layout"><aside className="panel cpe-facet-nav"><header><strong>Navegar</strong><button type="button" onClick={() => { setSelectedManufacturer(''); setSelectedModel(''); setPage(1) }}>Limpar</button></header>{facetError && <p className="cpe-facet-error">{facetError}</p>}{facets.map(facet => <div className="cpe-facet-group" key={facet.name}><button type="button" className={`cpe-facet-manufacturer ${selectedManufacturer === facet.name && !selectedModel ? 'selected' : ''}`} onClick={() => { setSelectedManufacturer(facet.name); setSelectedModel(''); setPage(1) }}><span><ChevronDown size={14} />{facet.name}</span><small>{numberFormat.format(facet.count)}</small></button>{selectedManufacturer === facet.name && <div className="cpe-facet-models">{facet.models.map(item => <button type="button" className={selectedModel === item.name ? 'selected' : ''} key={item.name} onClick={() => { setSelectedModel(item.name); setPage(1) }}><span>{item.name}</span><small>{numberFormat.format(item.count)}</small></button>)}</div>}</div>)}{!facets.length && !facetError && <p className="cpe-facet-error">Carregando fabricantes…</p>}</aside>
      <section className="panel cpe-table-panel"><div className="cpe-table-scroll"><table className="cpe-table"><thead><tr>{cpeColumns.map(column => <th key={column}>{cpeColumnLabels[column]}</th>)}</tr></thead><tbody>
        {list?.items.map(item => <tr key={item.id}>{cpeColumns.map(column => <td key={column}>{column === 'name' ? <a className="cpe-name-link" href={`#cpe-${encodeURIComponent(item.id)}`} onClick={event => { event.preventDefault(); onSelectCpe(item.id) }}>{item.title || item.id}<ChevronRight size={14} /></a> : item[column] || <span className="cpe-field-empty">—</span>}</td>)}</tr>)}
        {!listLoading && list?.items.length === 0 && <tr><td colSpan={cpeColumns.length} className="cpe-empty">Nenhuma CPE encontrada para estes filtros.</td></tr>}
        {listLoading && !list && <tr><td colSpan={cpeColumns.length} className="cpe-empty">Carregando CPEs…</td></tr>}
      </tbody></table></div><footer className="cpe-pagination"><span>Página {list?.page ?? page} de {Math.max(1, list?.pages ?? 1)}</span><div><button disabled={listLoading || !list || page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={16} /> Anterior</button><button disabled={listLoading || !list || page >= list.pages} onClick={() => setPage(value => value + 1)}>Próxima <ChevronRight size={16} /></button></div></footer></section></div>
  </section>

  return <section className="page-content cpe-workspace">
    <div className="page-heading"><div><div className="eyebrow">AMBIENTE DAS CPEs</div><h1>Mapa</h1><p>Localizações encontradas nos parâmetros reportados pelas CPEs.</p></div><MapPinned size={25} /></div>
    {mapError && <div className="error-banner">{mapError}</div>}
    {mapLoading && <div className="panel cpe-empty">Consultando localizações reportadas…</div>}
    {!mapLoading && !mapError && mapPoints.length === 0 && <div className="panel cpe-empty map-empty"><MapPinned size={28} /><strong>Nenhuma localização cadastrada</strong><span>Busque o endereço pelo CEP e cadastre manualmente as coordenadas exatas da instalação.</span></div>}
    {!mapLoading && mapPoints.length > 0 && <MapView points={mapPoints.filter((point): point is LocatedMapPoint => point.latitude !== null && point.longitude !== null)} focusId={mapFocusId} onSelect={onOpenCpe} />}
    {mapCanWrite && !mapLoading && <form className="panel map-registration" onSubmit={saveLocation}>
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

function DetailValue({ label, value }: { label: string; value: string | number | null }) {
  return <article className="panel cpe-detail-value"><span>{label}</span><strong>{value == null || value === '' ? 'Não reportado' : String(value)}</strong></article>
}

function SafeData({ value }: { value: any }) {
  if (!value) return <div className="cpe-empty">Ainda não há dados armazenados para esta guia.</div>
  if (value.error) return <div className="error-banner">{value.error}</div>
  const rows = Array.isArray(value) ? value : Object.entries(value).flatMap(([key, item]) => Array.isArray(item) ? item.map((entry, index) => ({ _section: key, _index: index, ...(entry && typeof entry === 'object' ? entry : { value: entry }) })) : [{ field: key, value: item }])
  if (!rows.length) return <div className="cpe-empty">Ainda não há dados armazenados.</div>
  const labels: Record<string, string> = { fieldPath: 'Parâmetro', category: 'Categoria', oldValue: 'Valor anterior', newValue: 'Valor atual', eventType: 'Evento', occurredAt: 'Data', capturedAt: 'Snapshot', changedAt: 'Alterado em', loginType: 'Tipo', loginValue: 'Login', sourcePath: 'Origem', firstSeen: 'Primeiro registro', lastSeen: 'Última observação', accessPoint: 'Ponto de acesso', mac: 'MAC', ip: 'IP', rssi: 'Sinal reportado', downlinkRate: 'Taxa de download', uplinkRate: 'Taxa de upload', hostname: 'Nome do host', interfaceType: 'Interface', source: 'Origem', field: 'Parâmetro' }
  return <div className="cpe-safe-data">{rows.map((row: any, index: number) => {
    const entries = row && typeof row === 'object' ? Object.entries(row).filter(([key]) => !key.startsWith('_') && key !== 'id' && key !== 'fields') : [['value', row]]
    const title = row.fieldPath || row.eventType || row.loginValue || row.mac || row.field || row._section || `Registro ${index + 1}`
    return <article key={row.id || `${row._section || ''}-${index}`}><strong>{title}</strong><dl>{entries.map(([key, item]) => <div key={key}><dt>{labels[key] || key}</dt><dd>{item == null || item === '' ? 'Não informado' : typeof item === 'object' ? JSON.stringify(item) : String(item)}</dd></div>)}</dl></article>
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
  return <div className="map-layout"><div className="panel cpe-map-frame"><iframe title="Mapa das CPEs" src={`https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik`} loading="lazy" /><div className="map-markers">{positions.map(point => <button key={point.id} className={point.id === focusId ? 'focused' : ''} style={{ left: `${point.x}%`, top: `${point.y}%` }} title={point.label} onClick={() => onSelect(point.id)}><Router size={17} /></button>)}</div></div><aside className="panel map-point-list"><h2>CPEs localizadas</h2>{points.map(point => <button key={point.id} className={point.id === focusId ? 'focused' : ''} onClick={() => onSelect(point.id)}><strong>{point.label}</strong><span>{point.manufacturer || 'Fabricante não informado'} · {point.model || 'Modelo não informado'}</span><small>{point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}</small></button>)}</aside></div>
}
