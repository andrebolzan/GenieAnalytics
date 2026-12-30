import { useEffect, useState } from 'react'
import { RefreshCw, Search } from 'lucide-react'

type Kind = 'tasks' | 'faults'
type Action = 'cancel' | 'retry' | 'clear'
type Entry = {
  id: string; sn: string; deviceId: string; manufacturer: string; model: string; title: string
  timestamp: string; expiry?: string; parameters: string[]; taskId?: string; faultId?: string; faultCode?: string
  status: string; username?: string; origin: string; retries?: number; revision: string; action: Action | null
}
type Audit = {
  id: string; origin: string; device_id: string; username: string; role: string; profile: string; auth_source: string
  command: string; task_type?: string; status: string; requested_at: string; sent_at?: string
  checked_at?: string; finished_at?: string; response?: string; observation?: string; http_status?: number
  task_id?: string; fault_id?: string; fault_code?: string
}
type Page<T> = { items: T[]; page: number; pages: number; total: number; writable?: boolean; labels?: Record<string,string> }
const actions = { cancel: 'Cancelar tarefas', retry: 'Reprocessar tarefas', clear: 'Limpar falhas' }
const commands: Record<string,string> = { summon: 'Atualizar dados', reboot: 'Reiniciar CPE', cancel: 'Cancelar tarefa', retry: 'Reprocessar tarefa', clear: 'Limpar falha' }
const statuses: Record<string,string> = {
  requested: 'Solicitado', sent: 'Enviado', queued: 'Enfileirado', completed: 'Concluído', failed: 'Falhou',
  unknown: 'Indeterminado', cancelled: 'Cancelado', expired: 'Expirado'
}
const dateLabel = (date?: string, timeZone?: string) => date ? new Date(date).toLocaleString('pt-BR',{timeZone}) : '—'
function age(date: string) {
  if (!date) return '—'
  const minutes = Math.max(0,Math.floor((Date.now()-Date.parse(date))/60000))
  return minutes < 60 ? minutes + ' min' : minutes < 1440 ? Math.floor(minutes/60) + ' h' : Math.floor(minutes/1440) + ' d'
}
export function operationId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('')
}
function Status({ value }: { value: string }) {
  return <span className={'op-state op-' + value}>{statuses[value] || 'Indeterminado'}</span>
}
function usePage<T>(path: string, revision: number) {
  const [data,setData] = useState<Page<T>>()
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    fetch('/analytics/api/' + path, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const value = await response.json()
        if (!response.ok) throw Error(value.error || 'Consulta indisponível.')
        if (!controller.signal.aborted) setData(value)
      })
      .catch(() => { if (!controller.signal.aborted) { setData(undefined); setError('Não foi possível consultar as operações.') } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [path,revision])
  return { data, loading, error }
}
function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n:number)=>void }) {
  return <footer className="inventory-pagination"><span>Página {page} de {Math.max(1,pages)}</span><div>
    <button disabled={page <= 1} onClick={() => onPage(page-1)}>Anterior</button>
    <button disabled={page >= pages} onClick={() => onPage(page+1)}>Próxima</button>
  </div></footer>
}

export function NbiInventory({ kind, sn, timeZone, revision = 0, open }: { kind: Kind; timeZone?: string; sn?: string; revision?: number; open?: (sn:string)=>void }) {
  const when = (date?: string) => dateLabel(date, timeZone)
  const [query,setQuery] = useState({ search:'', type:'', days:'', status:'', sort:'date', order:'desc', page:'1' })
  const [term,setTerm] = useState('')
  const [selected,select] = useState<Entry[]>([])
  const [busy,setBusy] = useState(false)
  const [refresh,reload] = useState(0)
  const [messages,notify] = useState<string[]>([])
  const { data,loading,error } = usePage<Entry>('inventory/'+kind+'?'+new URLSearchParams({...query, sn:sn || ''}),refresh+revision)
  const update = (values: Partial<typeof query>) => { select([]); setQuery({ ...query, page:'1', ...values }) }
  useEffect(() => select([]), [revision])
  const action = selected[0]?.action
  const available = data?.items.filter(row => row.action && (!action || row.action === action)) || []
  const group = available.filter(row=>row.action===available[0]?.action).slice(0,5)
  const allSelected = group.length>0 && group.length===selected.length && group.every(row=>selected.some(item=>item.id===row.id))
  const disabled = busy || loading
  async function apply(command: Action) {
    if (!selected.length || disabled) return
    const summary = selected.map(row => [row.sn,row.title,row.id].join(' · ')).join('\n')
    const warning = command === 'clear' ? 'A limpeza também pode excluir a tarefa associada. Para tentar de novo, use Reprocessar em Tarefas.'
      : command === 'retry' ? 'A tarefa poderá ser executada no próximo contato da CPE.' : 'O cancelamento remove a tarefa da fila.'
    if (!window.confirm(actions[command] + ' (' + selected.length + ')?\n' + warning + '\n\n' + summary)) return
    setBusy(true)
    notify([])
    const results: string[] = []
    for (const row of selected) {
      const key = row.sn + ' · ' + row.id + ' — '
      try {
        const response = await fetch('/analytics/api/inventory/'+kind+'/actions/'+command, {
          method:'POST', redirect:'error', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({ id:row.id, revision:row.revision, confirm:command, operationId:operationId() })
        })
        const value = await response.json()
        results.push(key + (value.error || value.message || statuses[value.status] || 'Resultado indeterminado. Verifique antes de repetir.'))
        if (!response.ok || !['completed','cancelled','queued'].includes(value.status)) break
      } catch {
        results.push(key + 'Resultado indeterminado. Verifique antes de repetir.')
        break
      }
    }
    if (selected.length > results.length) results.push((selected.length-results.length)+' operações restantes não enviadas.')
    notify(results)
    select([])
    setBusy(false)
    reload(v=>v+1)
  }
  return <section className="panel inventory-page-panel op-panel">
    <form className="op-tools" onSubmit={e=>{e.preventDefault();update({search:term})}}>
      <label className="op-search"><Search size={15}/><input aria-label="Pesquisar operações" placeholder="Serial, modelo, tipo ou ID" value={term} maxLength={80} onChange={e=>setTerm(e.target.value)} /></label>
      <button disabled={disabled}>Buscar</button>
      <select aria-label="Tipo de tarefa" value={query.type} onChange={e=>update({type:e.target.value})}><option value="">Todos os tipos</option>
        {Object.entries(data?.labels || {}).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select>
      {kind==='tasks' && <select aria-label="Situação" value={query.status} onChange={e=>update({status:e.target.value})}><option value="">Todos os estados</option><option value="queued">Pendentes</option><option value="failed">Com falha</option><option value="expired">Expiradas</option></select>}
      <select aria-label="Antiguidade" value={query.days} onChange={e=>update({days:e.target.value})}><option value="">Qualquer idade</option>{[1,7,30].map(n=><option value={n} key={n}>Mais de {n} {n===1?'dia':'dias'}</option>)}</select>
      <select aria-label="Ordenar por" value={query.sort} onChange={e=>update({sort:e.target.value})}><option value="date">Data e hora</option><option value="serial">Serial</option><option value="manufacturer">Fabricante</option><option value="model">Modelo</option><option value="type">Tipo</option></select>
      <button type="button" aria-label="Inverter ordem" onClick={()=>update({order:query.order==='asc'?'desc':'asc'})}>{query.order==='asc'?'↑ Crescente':'↓ Decrescente'}</button>
      {sn && <button type="button" disabled={disabled} onClick={()=>{select([]);reload(v=>v+1)}}><RefreshCw size={13}/> Atualizar</button>}
    </form>
    <div className="op-bar"><strong>{loading?'Consultando…':(data?.total ?? 0)+' registros'}</strong>
      {data?.writable ? <>
        <span>{selected.length} de 5 selecionados · Selecione uma ação por vez</span>
        {(kind==='tasks' ? ['cancel','retry'] as const : ['clear'] as const).map(cmd=>
          <button className="op-action" key={cmd} disabled={disabled || action!==cmd} onClick={()=>void apply(cmd)}>{actions[cmd]}</button>)}
      </> : <span>Somente leitura</span>}
    </div>
    {messages.length>0 && <div role="status" className="op-result">{messages.map(line=><div key={line}>{line}</div>)}</div>}
    {error && <p role="alert">{error}</p>}
    {data && !loading && <>
      <div className="inventory-table-wrap"><table className="inventory-table"><thead><tr>
        {data.writable && <th><input type="checkbox" aria-label="Selecionar até cinco registros da mesma ação" disabled={disabled || !available.length}
          checked={allSelected} ref={node=>{if(node) node.indeterminate=selected.length>0 && !allSelected}}
          onChange={e=>select(e.target.checked ? group : [])}/></th>}
        <th>Operação</th><th>Equipamento</th><th>Data e idade<small>{timeZone}</small></th><th>Estado</th><th>Origem</th><th>Detalhes</th>
      </tr></thead><tbody>{data.items.map(row=>{
        const checked = selected.some(item=>item.id===row.id)
        return <tr key={row.id}>
          {data.writable && <td><input type="checkbox" aria-label={'Selecionar '+row.id} checked={checked}
            disabled={disabled || !row.action || (!checked && (selected.length>=5 || Boolean(action && row.action!==action)))}
            onChange={()=>select(checked?selected.filter(r=>r.id!==row.id):[...selected,row])}/></td>}
          <td><strong>{row.title}</strong><small>{row.id}</small></td>
          <td>{open && row.sn ? <button className="inventory-open-link" onClick={()=>open(row.sn)}>{row.sn}</button> : row.sn || 'Sem serial'}<small>{row.manufacturer} · {row.model}</small></td>
          <td>{when(row.timestamp)}<small>{age(row.timestamp)}</small></td>
          <td><Status value={row.status}/><small>{row.faultCode}</small></td><td>{row.origin}<small>{row.username}</small></td>
          <td><details><summary>Ver detalhes</summary><div>CPE · {row.deviceId}</div>{row.parameters.length===50 && <small>Até 50 parâmetros</small>}
            {row.taskId && <div>Tarefa · {row.taskId}</div>}{row.faultId && <div>Falha · {row.faultId}</div>}
            {row.retries!=null && <div>Tentativas · {row.retries}</div>}{row.expiry && <div>Expira em {when(row.expiry)}</div>}
            {row.parameters.map((p,i)=><div key={i}>{p}</div>)}</details></td>
        </tr>
      })}</tbody></table></div>
      {!data.items.length && <p className="inventory-empty">Nenhum registro encontrado.</p>}
      <Pager page={data.page} pages={data.pages} onPage={n=>update({page:String(n)})}/>
    </>}
  </section>
}

export function CpeOperations({ sn, archived, timeZone, revision }: {sn:string; timeZone?:string; archived:boolean; revision:number}) {
  const when = (date?: string) => dateLabel(date, timeZone)
  const [view,setView] = useState<'history'|'pending'|Kind>('history')
  const [page,setPage] = useState(1)
  const [refresh,reload] = useState(0)
  const live = view==='tasks' || view==='faults'
  const {data,loading,error} = usePage<Audit>('cpes/'+encodeURIComponent(sn)+'/operations?page='+page+'&pending='+(view==='pending'?'1':'0'),revision+refresh)
  return <section className="op-panel">
    <div className="op-tools">{([['history','Histórico'],['pending','Fila de comandos'],['tasks','Tarefas'],['faults','Falhas']] as const).map(([key,label])=>
      (!archived || key==='history' || key==='pending') && <button key={key} aria-pressed={view===key} onClick={()=>{setView(key);setPage(1);reload(n=>n+1)}}>{label}</button>)}
      {!live && <button onClick={()=>reload(n=>n+1)}><RefreshCw size={13}/> Atualizar</button>}</div>
    {live ? <NbiInventory key={view} sn={sn} timeZone={timeZone} kind={view} revision={revision}/> :
      loading ? <p>Consultando histórico…</p> : error ? <p role="alert">{error}</p> : data && <>
        <div className="inventory-table-wrap"><table className="inventory-table"><thead><tr><th>Solicitação<small>{timeZone}</small></th><th>Responsável</th><th>Comando</th><th>Estado</th><th>Resultado</th></tr></thead>
          <tbody>{data.items.map(row=><tr key={row.id}>
            <td>{when(row.requested_at)}<small>{row.id}</small></td><td>{row.username}<small>{row.role==='admin'?'Administrador · '+row.profile:row.profile} · {row.auth_source}</small></td>
            <td>{commands[row.command]}<small>{[row.task_type && data.labels?.[row.task_type],row.origin].filter(Boolean).join(' · ')}</small></td><td><Status value={row.status}/></td>
            <td>{row.observation || row.response || 'Aguardando resposta'}<details><summary>Rastrear operação</summary>
              <div>CPE · {row.device_id}</div><div>Envio · {when(row.sent_at)}</div><div>Verificação · {when(row.checked_at)}</div><div>Conclusão · {when(row.finished_at)}</div>
              <div>HTTP · {row.http_status || '—'} · {row.response}</div><div>Tarefa · {row.task_id || '—'}</div><div>Falha · {row.fault_id || '—'} {row.fault_code}</div>
            </details></td></tr>)}</tbody></table></div>
        {!data.items.length && <p className="inventory-empty">Nenhum comando registrado nesta consulta.</p>}
        <Pager page={page} pages={data.pages} onPage={setPage}/>
      </>}
  </section>
}
