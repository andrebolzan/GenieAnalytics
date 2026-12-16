import { useState } from 'react'
import { states, summarize, type Device } from './fleet'
import './FleetOverview.css'

const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const share = (count: number, total: number) => total ? percent.format(count / total) : '—'

export default function FleetOverview({ rows, open }: { rows: Device[], open: (manufacturer: string) => void }) {
  const [manufacturer, setManufacturer] = useState('')
  const [tag, setTag] = useState('')
  const [status, setStatus] = useState('')
  const { scope, selected, groups } = summarize(rows, manufacturer, tag, status)
  const brands = [...new Set(rows.map(row => row.manufacturer))].sort()
  const tags = [...new Set(rows.flatMap(row => row.tags))].sort()
  const rma = rows.filter(row => row.tags.includes('RMA')).length

  return <section className="fleet" id="manufacturers" aria-label="Parque de CPEs">
    <div className="fleet-controls">
      <button onClick={() => open(manufacturer)}>Inventário · {manufacturer || rows.length + ' CPEs'} ↗</button>
      <select aria-label="Fabricante" value={manufacturer} onChange={e => setManufacturer(e.target.value)}>
        <option value="">Todos os fabricantes</option>
        {brands.map(name => <option key={name}>{name}</option>)}
      </select>
      <select aria-label="Tag" value={tag} onChange={e => setTag(e.target.value)}>
        <option value="">Todas as tags</option>
        {tags.map(name => <option key={name}>{name}</option>)}
      </select>
      <button aria-pressed={tag === 'RMA'} title="Tag transversal aos fabricantes" onClick={() => setTag(tag === 'RMA' ? '' : 'RMA')}>RMA · {rma} no parque</button>
      <button disabled={!manufacturer && !tag && !status} onClick={() => {
        setManufacturer('')
        setTag('')
        setStatus('')
      }}>Limpar filtros</button>
    </div>
    <div className="fleet-states" aria-label="Filtrar gráficos por estado">
      {Object.entries(states).map(([key, label]) => {
        const count = scope.filter(row => row.status === key).length
        return <button key={key} data-state={key} aria-pressed={status === key}
          onClick={() => setStatus(status === key ? '' : key)}>
          {label}<strong>{count}</strong><small>{share(count, scope.length)} de {scope.length} CPEs</small>
        </button>
      })}
    </div>
    <p aria-live="polite">Distribuição de <b>{selected.length} CPEs</b> · Selecione um estado ou uma barra para filtrar.</p>
    {!groups.length ? <p>Nenhuma CPE corresponde aos filtros.</p> :
      <div className="fleet-charts">
        <article>
          <h2>Fabricantes</h2>
          {groups.map(group => <button className="fleet-bar" key={group.name}
            title={group.name + ' · ' + group.count + ' CPEs'}
            aria-pressed={manufacturer === group.name}
            onClick={() => setManufacturer(manufacturer ? '' : group.name)}>
            {group.name}<b>{group.count} · {share(group.count, selected.length)}</b>
            <meter min={0} max={selected.length} value={group.count} aria-label={group.name} />
          </button>)}
          <h2>Tags</h2>
          <small>Uma CPE pode ter várias tags, inclusive RMA.</small>
          <div className="fleet-controls">
            {tags.map(name => <button key={name} aria-pressed={tag === name}
              onClick={() => setTag(tag === name ? '' : name)}>
              {name} · {selected.filter(row => row.tags.includes(name)).length}
            </button>)}
          </div>
        </article>
        <article>
          <h2>Modelos por fabricante</h2>
          <small>Participação em cada fabricante</small>
          {groups.map(group => <details key={group.name} open>
            <summary>{group.name} · {group.count} CPEs</summary>
            {group.models.map(({ model, count }) => <div className="fleet-model" key={model}
              title={model + ' · ' + share(count, group.count)}>
              {model}<meter min={0} max={group.count} value={count} aria-label={model} />
              <b>{count}</b>
            </div>)}
          </details>)}
        </article>
      </div>}
    <h2>Indicadores globais · {rows.length} CPEs</h2>
  </section>
}
