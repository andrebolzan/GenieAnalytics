import { useEffect, useMemo, useState } from 'react'
import { Download, Play, Save, Trash2 } from 'lucide-react'

type ReportField = { id: string; label: string }
type Dataset = { id: string; label: string; fields: ReportField[] }
type Definition = { dataset: string; fields: string[]; filters: { search: string; manufacturer: string; model: string; lastInformDays: number | '' }; sortBy: string; direction: 'asc' | 'desc'; groupBy: string; limit: number }
type SavedReport = { id: string; name: string; definition: Definition }
type Preview = { uniqueDevices?:number; overlap?:boolean; rows: Record<string, unknown>[]; columns: string[]; definition: Definition; generatedAt: string; source: string; truncated: boolean; fieldLabels: Record<string, string> }

const initialDefinition: Definition = { dataset: 'devices', fields: ['id', 'manufacturer', 'model', 'firmware', 'login', 'wanIp', 'lastInform'], filters: { search: '', manufacturer: '', model: '', lastInformDays: '' }, sortBy: 'lastInform', direction: 'desc', groupBy: '', limit: 200 }

export default function ReportsWorkspace() {
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [definition, setDefinition] = useState<Definition>(initialDefinition)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [saved, setSaved] = useState<SavedReport[]>([])
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const dataset = useMemo(() => datasets.find(item => item.id === definition.dataset), [datasets, definition.dataset])
  const loadSaved = async () => {
    const response = await fetch('/analytics/api/reports', { credentials: 'same-origin' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Não foi possível carregar relatórios salvos.')
    setSaved(data.items || [])
  }

  useEffect(() => {
    Promise.all([
      fetch('/analytics/api/reports/catalog', { credentials: 'same-origin' }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error); return data }),
      loadSaved()
    ]).then(([catalog]) => setDatasets(catalog.datasets || [])).catch(cause => setError(cause.message || 'Não foi possível iniciar o construtor de relatórios.'))
  }, [])

  function update(patch: Partial<Definition>) { setDefinition(current => ({ ...current, ...patch })) }
  function updateFilter(key: keyof Definition['filters'], value: string) {
    setDefinition(current => {
      const filters = { ...current.filters }
      if (key === 'lastInformDays') filters.lastInformDays = value ? Number(value) : ''
      else filters[key] = value
      return { ...current, filters }
    })
  }

  async function runQuery(next = definition) {
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/analytics/api/reports/preview', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Não foi possível executar a consulta.')
      setPreview(data)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Erro ao consultar o inventário.') }
    finally { setBusy(false) }
  }

  async function saveReport() {
    if (!name.trim()) { setError('Informe um nome para salvar este relatório.'); return }
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/analytics/api/reports', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, definition }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Não foi possível salvar o relatório.')
      await loadSaved(); setMessage('Relatório salvo no seu perfil.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Erro ao salvar o relatório.') }
    finally { setBusy(false) }
  }

  async function removeReport(id: string) {
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch(`/analytics/api/reports/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' })
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Não foi possível remover o relatório.')
      await loadSaved(); setMessage('Relatório removido.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Erro ao remover o relatório.') }
    finally { setBusy(false) }
  }

  async function exportCsv() {
    setBusy(true); setError('')
    try {
      const response = await fetch('/analytics/api/reports/export.csv', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(definition) })
      if (!response.ok) { const data = await response.json(); throw new Error(data.error || 'Não foi possível gerar CSV.') }
      const blob = await response.blob(), url = URL.createObjectURL(blob), link = document.createElement('a')
      link.href = url; link.download = `relatorio-${definition.dataset}.csv`; link.click(); URL.revokeObjectURL(url)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Erro na exportação CSV.') }
    finally { setBusy(false) }
  }

  function selectDataset(id: string) {
    const next = datasets.find(item => item.id === id)
    const fields = next?.fields.slice(0, Math.min(7, next.fields.length)).map(field => field.id) || []
    setDefinition(current => ({ ...current, dataset: id, fields, sortBy: fields[0] || 'id', groupBy: '', filters: { search: '', manufacturer: '', model: '', lastInformDays: '' } }))
    setPreview(null)
  }

  function toggleField(field: string) {
    setDefinition(current => ({ ...current, fields: current.fields.includes(field) ? current.fields.filter(item => item !== field) : current.fields.length < 10 ? [...current.fields, field] : current.fields }))
  }

  return <section className="page-content reports-page">
    <div className="page-heading"><div><div className="eyebrow">CONSULTAS DO GENIEACS</div><h1>Relatórios</h1><p>Monte uma consulta limitada, confira o resultado e salve-a no seu perfil.</p></div></div>
    <div className="reports-layout">
      <section className="panel reports-builder">
        <header className="cpe-panel-heading"><div><h2>Construtor de consultas</h2><p>Fonte: MongoDB GenieACS em modo somente leitura. Limite por consulta: 1.000 linhas.</p></div></header>
        <label className="reports-label">Conjunto de dados
          <select value={definition.dataset} onChange={event => selectDataset(event.target.value)}>{datasets.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
        </label>
        <fieldset className="reports-fields"><legend>Campos para mostrar</legend>{dataset?.fields.map(field => <label key={field.id}><input type="checkbox" checked={definition.fields.includes(field.id)} onChange={() => toggleField(field.id)} />{field.label}</label>)}</fieldset>
        <div className="reports-filter-grid">
          <label className="reports-label reports-wide">Busca textual<input value={definition.filters.search} maxLength={80} onChange={event => updateFilter('search', event.target.value)} placeholder="SN, fabricante, modelo ou texto disponível" /></label>
          {definition.dataset === 'devices' && <>
            <label className="reports-label">Fabricante<input value={definition.filters.manufacturer} maxLength={120} onChange={event => updateFilter('manufacturer', event.target.value)} placeholder="Correspondência exata" /></label>
            <label className="reports-label">Modelo<input value={definition.filters.model} maxLength={120} onChange={event => updateFilter('model', event.target.value)} placeholder="Correspondência exata" /></label>
            <label className="reports-label">Inform nos últimos dias<input type="number" min="1" max="3650" value={definition.filters.lastInformDays} onChange={event => updateFilter('lastInformDays', event.target.value)} placeholder="Qualquer data" /></label>
          </>}
          <label className="reports-label">Ordenar por<select value={definition.sortBy} onChange={event => update({ sortBy: event.target.value })}>{dataset?.fields.map(field => <option key={field.id} value={field.id}>{field.label}</option>)}</select></label>
          <label className="reports-label">Ordem<select value={definition.direction} onChange={event => update({ direction: event.target.value as Definition['direction'] })}><option value="desc">Decrescente</option><option value="asc">Crescente</option></select></label>
          <label className="reports-label">Agrupar por<select value={definition.groupBy} onChange={event => update({ groupBy: event.target.value })}><option value="">Sem agrupamento</option>{dataset?.fields.map(field => <option key={field.id} value={field.id}>{field.label}</option>)}</select></label>
          <label className="reports-label">Máximo de linhas<select value={definition.limit} onChange={event => update({ limit: Number(event.target.value) })}><option value={50}>50</option><option value={200}>200</option><option value={500}>500</option><option value={1000}>1.000</option></select></label>
        </div>
        <div className="reports-actions"><button type="button" className="primary-action" onClick={() => void runQuery()} disabled={busy || !definition.fields.length}><Play size={16} />{busy ? 'Consultando…' : 'Pré-visualizar'}</button><button type="button" className="secondary-action" onClick={() => void exportCsv()} disabled={busy || !definition.fields.length}><Download size={16} />Exportar CSV</button></div>
        <div className="reports-save-row"><input value={name} maxLength={80} onChange={event => setName(event.target.value)} placeholder="Nome para salvar" aria-label="Nome para salvar relatório" /><button type="button" onClick={() => void saveReport()} disabled={busy}><Save size={15} />Salvar</button></div>
        {error && <div className="error-banner">{error}</div>}{message && <div className="profile-feedback success">{message}</div>}
      </section>
      <aside className="panel reports-saved"><h2>Meus relatórios</h2>{saved.map(item => <article key={item.id}><button type="button" className="reports-saved-open" onClick={() => { setName(item.name); setDefinition(item.definition); void runQuery(item.definition) }}><strong>{item.name}</strong><small>{datasets.find(d => d.id === item.definition.dataset)?.label || item.definition.dataset}</small></button><button type="button" className="reports-delete" aria-label={`Excluir ${item.name}`} onClick={() => void removeReport(item.id)} disabled={busy}><Trash2 size={15} /></button></article>)}{!saved.length && <p>Nenhum relatório salvo neste perfil.</p>}</aside>
    </div>
    {preview && <section className="panel reports-results"><header className="cpe-panel-heading"><div><h2>Pré-visualização</h2><p>{preview.uniqueDevices!=null && `${preview.uniqueDevices} CPEs únicas · `}{preview.overlap && "Categorias sobrepostas · "}{preview.source} · {new Date(preview.generatedAt).toLocaleString('pt-BR')} · até {preview.definition.limit.toLocaleString('pt-BR')} linhas</p></div><strong>{preview.rows.length.toLocaleString('pt-BR')} registros</strong></header>{preview.truncated && <p className="reports-truncated">A consulta atingiu o limite configurado. Reduza os filtros para ver mais resultados.</p>}<div className="cpe-table-scroll"><table className="cpe-table"><thead><tr>{preview.columns.map(field => <th key={field}>{preview.fieldLabels[field] || field}</th>)}</tr></thead><tbody>{preview.rows.map((row,index)=><tr key={`${String(row.id ?? row[preview.columns[0]])}-${index}`}>{preview.columns.map(field=><td key={field}>{row[field] == null || row[field] === '' ? '—' : String(row[field])}</td>)}</tr>)}{!preview.rows.length&&<tr><td className="cpe-empty" colSpan={preview.columns.length}>Nenhum registro corresponde aos filtros.</td></tr>}</tbody></table></div></section>}
  </section>
}
