import { useState } from 'react'
import { validSignal, type ReportedChannel } from './cpeDisplay'
import './WifiHistory.css'

export type Channel = {
  radioIndex: number; channel: number; bandwidth?: number | null; changedAt: string
  lastSeen?: string | null; isAuto?: boolean | null; isDfs?: boolean | null
}
export type Neighbor = {
  ssid?: string | null; bssid: string; rssi?: number | null; collectedAt: string
  channel?: number; centerChannel?:number; bandwidth?: number | null
}
export type ChannelRecommendation = {
  radioIndex: number; band: '2g' | '5g'; currentChannel: number; suggestedChannel: number | null
  candidatesCompared: number; neighborsConsidered: number
  status: 'recommended' | 'current-best' | 'no-alternative' | 'no-survey' | 'stale-radio'
}
export type Analysis = {
  currentChannels?: ReportedChannel[]
  channels: Channel[]; survey: Neighbor[]; recommendations?: ChannelRecommendation[]
  generatedAt?: string; surveyTruncated?: boolean
}
const date = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const width = (n?: number | null) => n ? n + ' MHz' : '—'
const signal = (n?: number | null) => validSignal(n) ? n + ' dBm' : '—'
const radio = (id: number) => id > 100 ? 'WLAN ' + (id - 100) : 'Rádio ' + id
const periods = [[24,'24 horas'], [72,'3 dias'], [168,'7 dias']] as const
function duration(ms: number) {
  if (ms <= 0) return 'Uma leitura'
  const minutes = Math.floor(ms / 60000)
  if (minutes < 1) return '< 1 min'
  return minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min'
}

export function channelSpans(channels: Channel[], start: number, end: number) {
  return channels.flatMap(c => {
    const from = Date.parse(c.changedAt)
    // Registros anteriores à v0.2 só têm a data da primeira observação.
    const to = Date.parse(c.lastSeen || c.changedAt)
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < start || from > end || to < from) return []
    return [{ ...c, ms: Math.min(end, to) - Math.max(start, from) }]
  })
}

function Period({ hours, change }: { hours: number; change: (value: number) => void }) {
  return <label>Período <select value={hours} onChange={e => change(Number(e.target.value))}>
    {periods.map(([n, label]) => <option key={n} value={n}>{label}</option>)}
  </select></label>
}

export function ChannelHistory({ data, band }: { data: Analysis; band: '2g' | '5g' }) {
  const [hours, setHours] = useState(168)
  const [selected, setSelected] = useState(0)
  const [limit, setLimit] = useState(20)
  const end = data.generatedAt ? Date.parse(data.generatedAt) : Date.now()
  const start = end - hours * 3600000
  const channels = data.channels.filter(c => band === '2g' ? c.channel <= 14 : c.channel >= 32 && c.channel <= 177)
  const radios = [...new Set(channels.map(c => c.radioIndex))].sort((a,b) => a-b)
  const spans = channelSpans(channels, start, end).filter(c => !selected || c.radioIndex === selected)
  const totals = new Map<string, number>()
  for (const span of spans) {
    const label = radio(span.radioIndex) + ' · canal ' + span.channel
    totals.set(label, (totals.get(label) ?? 0) + span.ms)
  }
  const summary = [...totals.entries()].sort((a,b) => b[1] - a[1])
  const neighborCounts = new Map<number, Set<string>>()
  for (const sample of data.survey) {
    if (!sample.channel || Date.parse(sample.collectedAt) < start) continue
    let ids = neighborCounts.get(sample.channel)
    if (!ids) neighborCounts.set(sample.channel, ids = new Set())
    ids.add(sample.bssid.trim().toLowerCase())
  }
  return <section className="radio-history">
    <div className="radio-toolbar">
      <h3>Uso de canais por rádio</h3>
      <Period hours={hours} change={v => { setHours(v); setLimit(20) }} />
      <label>Rádio <select value={selected} onChange={e => { setSelected(Number(e.target.value)); setLimit(20) }}>
        <option value={0}>Todos</option>{radios.map(id => <option key={id} value={id}>{radio(id)}</option>)}
      </select></label>
    </div>
    <p>Tempo estimado entre leituras do mesmo canal. A barra compara cada duração com o período escolhido. Uma leitura isolada não permite estimar o tempo de uso.</p>
    {data.surveyTruncated && <p>A contagem considera apenas as 15.000 leituras mais recentes de redes vizinhas.</p>}
    {!spans.length ? <p>Sem canais observados nesta faixa e período.</p> : <>
      <div className="radio-summary">{summary.map(([label,ms]) =>
        <div key={label}><strong>{label}</strong><progress aria-label={label} value={ms} max={end - start}/><span>{ms ? duration(ms) : 'Sem duração'}</span></div>)}</div>
      <div className="cpe-table-scroll"><table className="cpe-table" aria-label="Histórico de uso de canais">
        <thead><tr><th>Rádio</th><th>Canal</th><th>Largura</th><th>Modo</th><th>Primeira leitura</th><th>Última leitura</th><th>Vizinhas no canal¹</th></tr></thead>
        <tbody>{spans.slice(0,limit).map(c => <tr key={c.radioIndex + ':' + c.changedAt}>
          <td>{radio(c.radioIndex)}</td><td>{c.channel}</td><td>{width(c.bandwidth)}</td>
          <td>{c.isAuto == null ? '—' : c.isAuto ? 'Automático' : 'Manual'}</td>
          <td>{date(c.changedAt)}</td><td>{c.lastSeen ? date(c.lastSeen) : '—'}</td>
          <td>{neighborCounts.get(c.channel)?.size ?? '—'}</td>
        </tr>)}</tbody>
      </table></div>
      <p>¹ BSSIDs distintos observados no mesmo canal durante o período selecionado. Sem varredura, a ocupação é desconhecida.</p>
      {spans.length > limit && <button onClick={() => setLimit(limit + 20)}>Mais intervalos</button>}
    </>}
  </section>
}

export function NeighborHistory({ survey, generatedAt, truncated }: {
  survey: Neighbor[]; generatedAt?: string; truncated?: boolean
}) {
  const [hours, setHours] = useState(168)
  const [channel, setChannel] = useState(0)
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(25)
  const start = (generatedAt ? Date.parse(generatedAt) : Date.now()) - hours * 3600000
  const channels = [...new Set(survey.flatMap(s => s.channel ? [s.channel] : []))].sort((a,b) => a-b)
  const rows = survey.filter(s => Date.parse(s.collectedAt) >= start && (!channel || s.channel === channel)
    && ((s.ssid || 'Rede oculta') + ' ' + s.bssid).toLowerCase().includes(search.toLowerCase().trim()))
    .sort((a,b) => Date.parse(b.collectedAt) - Date.parse(a.collectedAt))
  const count = new Set(rows.map(s => s.bssid.trim().toLowerCase())).size
  return <section className="radio-history">
    <div className="radio-toolbar">
      <h3>Histórico das redes vizinhas</h3>
      <Period hours={hours} change={v => { setHours(v); setLimit(25) }}/>
      <label>Canal <select value={channel} onChange={e => { setChannel(Number(e.target.value)); setLimit(25) }}>
        <option value={0}>Todos</option>{channels.map(c => <option key={c}>{c}</option>)}
      </select></label>
      <input type="search" aria-label="Filtrar por SSID ou BSSID" placeholder="SSID ou BSSID" value={search} onChange={e => { setSearch(e.target.value); setLimit(25) }}/>
    </div>
    <p aria-live="polite">{count} BSSID(s) · {rows.length} leitura(s). O horário é o da coleta no Analytics. A CPE pode repetir a última varredura.</p>
    {truncated && <p>Exibindo apenas as 15.000 leituras mais recentes.</p>}
    {rows.length === 0 ? <p>Sem leituras para os filtros selecionados.</p> :
      <div className="cpe-table-scroll"><table className="cpe-table" aria-label="Histórico das redes vizinhas">
        <thead><tr><th>Coleta</th><th>Rede</th><th>BSSID</th><th>Canal</th><th>Largura</th><th>RSSI</th></tr></thead>
        <tbody>{rows.slice(0,limit).map((row,i) => <tr key={row.collectedAt + row.bssid + i}>
          <td>{date(row.collectedAt)}</td><td>{row.ssid?.trim() || 'Rede oculta'}</td><td>{row.bssid}</td>
          <td>{row.channel ?? '—'}</td><td>{width(row.bandwidth)}</td><td>{signal(row.rssi)}</td>
        </tr>)}</tbody>
      </table></div>}
    {rows.length > limit && <button onClick={() => setLimit(limit + 25)}>Mais leituras</button>}
  </section>
}
