import { useEffect, useState } from 'react'
import { X, Users, Database, Settings, Info, MapPinned, Cpu, Activity, ArrowRight, CircleCheck, CircleHelp, CircleX, RefreshCw } from 'lucide-react'

type Tab = 'backups' | 'users' | 'connections' | 'settings' | 'about' | 'acl' | 'firmware' | 'services'
type UserRow = { deviceProfile?:string; username: string; role: string; active: boolean; mustChangePassword?: boolean; createdAt?: string }
type Connection = { id: string; name: string; database: string; active: boolean; source: string }
type FirmwareModel = { hardware: string; manufacturer: string; model: string; devices: number; versions: { firmware: string; devices: number }[]; recommendedFirmware: string; compliantDevices: number }
type ServiceStatus = 'up' | 'down' | 'not-monitored'
type Service = { id: string; name: string; group: string; status: ServiceStatus; detail: string }
type ServiceReport = { checkedAt: string; services: Service[] }

async function api(path: string, init?: RequestInit) {
  const response = await fetch(`/analytics/api/admin/${path}`, {
    credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }, ...init,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || data.message || 'Falha ao consultar administração.')
  return data
}

export default function AdminPanel({ onClose, initialTab = 'users' }: { onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [users, setUsers] = useState<UserRow[]>([])
  const [connections, setConnections] = useState<Connection[]>([])
  const [firmwareModels, setFirmwareModels] = useState<FirmwareModel[]>([])
  const [serviceReport, setServiceReport] = useState<ServiceReport | null>(null)
  const [serviceLoading, setServiceLoading] = useState(false)
  const [aclUsers, setAclUsers] = useState<{ username: string; role: string; active: boolean; canRead: boolean; canWrite: boolean }[]>([])
  const [about, setAbout] = useState<Record<string, any> | null>(null)
  const [backups,setBackups]=useState<{timezone:string;policies:Record<string,{frequency:string;time:string;directory:string;retentionDays:number}>}|null>(null)
  const [settings, setSettings] = useState({ opticalEnabled: false, siteName: 'GenieACS Analytics', refreshSeconds: 60, timezone: 'America/Sao_Paulo' })
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('viewer')
  const [name, setName] = useState('')
  const [database, setDatabase] = useState('genieacs')
  const [uri, setUri] = useState('')
  const [editing, setEditing] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function refresh() {
    setError('')
    try {
      if (tab === 'users') setUsers(await api('users'))
      if (tab === 'connections') setConnections((await api('connections')).connections || [])
      if (tab === 'about') setAbout(await api('about'))
      if (tab === 'backups') setBackups(await api('backups'))
      if (tab === 'settings') setSettings(await api('settings'))
      if (tab === 'acl') setAclUsers((await api('acl/map')).users || [])
      if (tab === 'firmware') setFirmwareModels((await api('firmware-recommendations')).models || [])
      if (tab === 'services') {
        setServiceLoading(true)
        try { setServiceReport(await api('services')) }
        finally { setServiceLoading(false) }
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Falha ao carregar dados.') }
  }
  useEffect(() => { void refresh() }, [tab])
  useEffect(() => {
    if (tab !== 'services') return
    const timer = window.setInterval(() => {
      api('services').then(report => { setServiceReport(report); setError('') }).catch(e => setError(e instanceof Error ? e.message : 'Falha ao atualizar serviços.'))
    }, 15000)
    return () => window.clearInterval(timer)
  }, [tab])

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setMessage('')
    try { await action(); setMessage(success); await refresh() }
    catch (e) { setError(e instanceof Error ? e.message : 'Falha ao salvar.') }
    finally { setBusy(false) }
  }

  async function createUser(event: React.FormEvent) {
    event.preventDefault()
    await run(() => api('users', { method: 'POST', body: JSON.stringify({ username, password, role }) }), 'Usuário criado. A troca de senha será exigida no primeiro acesso.')
    setUsername(''); setPassword('')
  }

  async function saveConnection(event: React.FormEvent) {
    event.preventDefault()
    const payload = { name, database, ...(uri ? { uri } : {}) }
    await run(() => api(editing ? `connections/${editing}` : 'connections', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(payload) }), 'Conexão salva. As credenciais não são exibidas novamente.')
    setEditing(''); setName(''); setUri('')
  }

  async function testConnection() {
    await run(() => api('connections/test', { method: 'POST', body: JSON.stringify({ uri, database }) }), 'Teste de conexão concluído.')
  }

  async function saveSettings(event: React.FormEvent) {
    event.preventDefault()
    await run(() => api('settings', { method: 'PUT', body: JSON.stringify(settings) }), 'Configurações salvas.')
  }

  async function saveFirmwareRecommendations(event: React.FormEvent) {
    event.preventDefault()
    const recommendations = firmwareModels.filter(item => item.recommendedFirmware.trim()).map(({ manufacturer, model, hardware, recommendedFirmware }) => ({ manufacturer, model, hardware, version: recommendedFirmware.trim() }))
    await run(() => api('firmware-recommendations', { method: 'PUT', body: JSON.stringify({ recommendations }) }), 'Matriz de firmware recomendada salva.')
  }

  return <div className="admin-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <section className="admin-dialog" role="dialog" aria-modal="true" aria-label={tab === 'services' ? 'Serviços' : 'Administração'}>
      <header className="admin-head"><div><span className="profile-eyebrow">GENIEACS ANALYTICS</span><h2>{tab === 'services' ? 'Serviços' : 'Administração'}</h2></div><button className="profile-close" onClick={onClose} aria-label="Fechar"><X /></button></header>
      <nav className="admin-tabs">
        {([['services', Activity, 'Serviços'], ['users', Users, 'Usuários'], ['connections', Database, 'MongoDB'], ['acl', MapPinned, 'Acesso ao mapa'], ['firmware', Cpu, 'Firmware'], ['settings', Settings, 'Geral'], ['backups', Database, 'Backups'], ['about', Info, 'Sobre']] as const).map(([id, Icon, label]) => <button key={id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}><Icon size={16}/>{label}</button>)}
      </nav>
      <div className="admin-body">
        {error && <div className="profile-feedback error">{error}</div>}{message && <div className="profile-feedback success">{message}</div>}
        {tab === 'services' && <>
          <div className="service-toolbar"><p className="admin-note">Acompanhe o caminho da requisição e a saúde das dependências consultadas pelo Analytics.</p><button type="button" onClick={() => void refresh()} disabled={serviceLoading}><RefreshCw size={15} className={serviceLoading ? 'spin' : ''}/>{serviceLoading ? 'Atualizando…' : 'Atualizar agora'}</button></div>
          {serviceReport && <div className="service-checked-at">Última verificação: {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(serviceReport.checkedAt))} · atualização automática a cada 15 s</div>}
          <section className="service-flow" aria-label="Fluxo e dependências da aplicação">
            <ServiceNode name="Frontend web" group="Entrada web" status="up" detail="Esta interface foi carregada no navegador." />
            <ArrowRight className="service-flow-arrow" aria-hidden="true" />
            <ServiceNode name="API · Fastify" group="Analytics" status="up" detail="A API respondeu à verificação administrativa." />
            <ArrowRight className="service-flow-arrow" aria-hidden="true" />
            <div className="service-flow-databases">
              {serviceReport?.services.filter(service => service.group === 'Banco de dados').map(service => <ServiceNode key={service.id} {...service} />) || <div className="service-loading">Consultando os bancos…</div>}
            </div>
          </section>
          <h3 className="service-section-title">Plataforma e serviços relacionados</h3>
          <div className="service-list">
            {serviceReport?.services.filter(service => service.group !== 'Banco de dados').map(service => <ServiceRow key={service.id} service={service} />) || <div className="service-loading">Consultando os serviços…</div>}
          </div>
          <p className="service-monitor-note">“Não monitorado” significa que esta instalação ainda não fornece um endpoint ou agente para verificar esse processo. A conexão com o MongoDB confirma o banco do GenieACS, não os processos CWMP, NBI ou FS.</p>
        </>}
        {tab === 'users' && <>
          <form className="admin-form-row" onSubmit={createUser}><label>Usuário<input required minLength={3} value={username} onChange={e => setUsername(e.target.value)} /></label><label>Senha provisória<input required minLength={8} type="password" value={password} onChange={e => setPassword(e.target.value)} /></label><label>Perfil<select value={role} onChange={e => setRole(e.target.value)}><option value="viewer">Consulta</option><option value="admin">Administrador</option></select></label><button disabled={busy}>Criar usuário</button></form>
          <div className="admin-table-wrap"><table><thead><tr><th>Usuário</th><th>Perfil</th><th>Dispositivos</th><th>Estado</th><th>Acesso</th><th>Ações</th></tr></thead><tbody>{users.map(user => <tr key={user.username}><td>{user.username}</td><td>{user.role}</td><td><select aria-label={`Acesso a dispositivos de ${user.username}`} disabled={busy||!user.deviceProfile} value={user.deviceProfile||'atendimento'} onChange={e=>{const profile=e.target.value;void run(()=>api(`users/${user.username}/device-profile`,{method:'PUT',body:JSON.stringify({profile})}),'Perfil de dispositivos atualizado.')}}><option value="atendimento">Atendimento</option><option value="redes">Redes</option><option value="gerencia">Gerência</option></select></td><td>{user.active ? 'Ativo' : 'Desativado'}</td><td>{user.mustChangePassword ? 'Troca pendente' : 'Normal'}</td><td><button onClick={() => void run(() => api(`users/${user.username}`, { method: 'PATCH', body: JSON.stringify({ active: !user.active }) }), 'Estado atualizado.')}>{user.active ? 'Desativar' : 'Ativar'}</button><button onClick={() => { const temp = window.prompt(`Senha provisória para ${user.username} (mínimo 8 caracteres):`); if (temp) void run(() => api(`users/${user.username}/reset-password`, { method: 'POST', body: JSON.stringify({ password: temp }) }), 'Senha redefinida; troca obrigatória no próximo acesso.') }}>Redefinir senha</button></td></tr>)}</tbody></table></div>
        </>}
        {tab === 'connections' && <>
          <p className="admin-note">Use credenciais MongoDB com permissão de leitura nos bancos operacionais. A URI fica criptografada no banco administrativo e nunca volta para o navegador.</p>
          <form className="admin-connection-form" onSubmit={saveConnection}><label>Nome<input required value={name} onChange={e => setName(e.target.value)} /></label><label>Database<input required value={database} onChange={e => setDatabase(e.target.value)} /></label><label>URI MongoDB<input required={!editing} type="password" autoComplete="new-password" placeholder={editing ? 'Deixe vazio para manter a atual' : 'mongodb://…'} value={uri} onChange={e => setUri(e.target.value)} /></label><div><button type="button" disabled={!uri || busy} onClick={() => void testConnection()}>Testar conexão</button><button disabled={busy}>{editing ? 'Salvar edição' : 'Adicionar conexão'}</button>{editing && <button type="button" onClick={() => { setEditing(''); setName(''); setUri('') }}>Cancelar</button>}</div></form>
          <div className="admin-connection-list">{connections.map(c => <article key={c.id}><div><strong>{c.name}</strong><small>{c.database} · {c.source}{c.active ? ' · ativa' : ''}</small></div><div><button onClick={() => { setEditing(c.id); setName(c.name); setDatabase(c.database); setUri('') }}>Editar</button><button disabled={c.active} onClick={() => void run(() => api(`connections/${c.id}/activate`, { method: 'POST' }), 'Conexão ativada.')}>Ativar</button>{c.source !== 'environment' && <button disabled={c.active} onClick={() => { if (window.confirm(`Excluir a conexão ${c.name}?`)) void run(() => api(`connections/${c.id}`, { method: 'DELETE' }), 'Conexão excluída.') }}>Excluir</button>}</div></article>)}</div>
        </>}
        {tab === 'acl' && <><p className="admin-note">Defina quem pode consultar o mapa e cadastrar ou ajustar localizações. Administradores têm acesso completo.</p><div className="admin-table-wrap"><table><thead><tr><th>Usuário</th><th>Perfil</th><th>Consultar mapa</th><th>Editar localizações</th></tr></thead><tbody>{aclUsers.map(user => <tr key={user.username}><td>{user.username}</td><td>{user.role}</td><td><input aria-label={`Permitir consulta ao mapa para ${user.username}`} type="checkbox" checked={user.role === 'admin' || user.canRead} disabled={user.role === 'admin' || busy} onChange={e => void run(() => api(`acl/map/${user.username}`, { method: 'PUT', body: JSON.stringify({ canRead: e.target.checked, canWrite: user.canWrite }) }), 'Permissão atualizada.')} /></td><td><input aria-label={`Permitir edição do mapa para ${user.username}`} type="checkbox" checked={user.role === 'admin' || user.canWrite} disabled={user.role === 'admin' || busy} onChange={e => void run(() => api(`acl/map/${user.username}`, { method: 'PUT', body: JSON.stringify({ canRead: user.canRead || e.target.checked, canWrite: e.target.checked }) }), 'Permissão atualizada.')} /></td></tr>)}</tbody></table></div></>}
        {tab === 'firmware' && <form className="admin-firmware-form" onSubmit={saveFirmwareRecommendations}>
          <p className="admin-note">Defina a versão esperada por fabricante, modelo técnico e revisão de hardware. As recomendações antigas sem revisão ficam preservadas e suspensas até a configuração por revisão.</p>
          {!firmwareModels.length ? <div className="admin-empty">A matriz será preenchida após a primeira coleta de CPEs no PostgreSQL.</div> : <div className="admin-table-wrap"><table><thead><tr><th>Fabricante / modelo</th><th>Versões observadas</th><th>CPEs</th><th>Versão recomendada</th></tr></thead><tbody>{firmwareModels.map(item => { const listId = `firmware-options-${encodeURIComponent(item.manufacturer)}-${encodeURIComponent(item.model)}-${encodeURIComponent(item.hardware)}`; return <tr key={listId}><td><strong>{item.manufacturer}</strong><small className="admin-firmware-model">{item.model} · {item.hardware || "Sem revisão"}</small></td><td>{item.versions.map(version => `${version.firmware || 'Sem versão'} (${version.devices})`).join(' · ')}</td><td>{item.devices}</td><td><input disabled={!item.hardware || !item.manufacturer || !item.model} aria-label={`Firmware recomendado para ${item.manufacturer} ${item.model}`} value={item.recommendedFirmware} list={listId} onChange={event => setFirmwareModels(current => current.map(row => row.manufacturer === item.manufacturer && row.model === item.model && row.hardware === item.hardware ? { ...row, recommendedFirmware: event.target.value } : row))} /><datalist id={listId}>{item.versions.filter(version => version.firmware).map(version => <option key={version.firmware} value={version.firmware} />)}</datalist></td></tr>})}</tbody></table></div>}
          <button disabled={busy}>Salvar recomendações</button>
        </form>}
        {tab === 'settings' && <form className="admin-settings-form" onSubmit={saveSettings}><label><input type="checkbox" checked={settings.opticalEnabled === true} onChange={e => setSettings({ ...settings, opticalEnabled: e.target.checked })} /> Habilitar leitura de sinal óptico RX</label><label>Nome da aplicação<input value={settings.siteName} onChange={e => setSettings({ ...settings, siteName: e.target.value })} /></label><label>Atualização do dashboard (segundos)<input type="number" min={15} max={3600} value={settings.refreshSeconds} onChange={e => setSettings({ ...settings, refreshSeconds: Number(e.target.value) })} /></label><label>Fuso horário<input value={settings.timezone} onChange={e => setSettings({ ...settings, timezone: e.target.value })} /></label><button disabled={busy}>Salvar configurações</button></form>}
        {tab==='backups' && backups && <form className="admin-settings-form" onSubmit={event=>{
          event.preventDefault()
          if (confirm('Salvar as políticas dos dois bancos? Nenhum backup será executado ou agendado.'))
            void run(()=>api('backups',{method:'PUT',body:JSON.stringify({policies:backups.policies})}),'Políticas registradas.')
        }}>
          <p className="admin-note">Planejamento de backups · {backups.timezone}. A execução e o agendamento externo exigem autorização específica. Use caminhos locais sem credenciais.</p>
          {Object.entries(backups.policies).map(([engine,value])=>{
            const update=(patch:object)=>setBackups({...backups,policies:{...backups.policies,[engine]:{...value,...patch}}})
            return <fieldset key={engine} className="catalog-grid"><legend>{engine==='postgresql'?'PostgreSQL · Analytics':'MongoDB · GenieACS'}</legend>
              <label>Periodicidade<select value={value.frequency} onChange={e=>update({frequency:e.target.value})}>
                <option value="disabled">Desativada</option><option value="daily">Diária</option><option value="weekly">Semanal (domingo)</option>
              </select></label>
              <label>Horário<input type="time" required={value.frequency!=='disabled'} value={value.time} onChange={e=>update({time:e.target.value})}/></label>
              <label>Diretório de destino<input required={value.frequency!=='disabled'} value={value.directory} onChange={e=>update({directory:e.target.value})}/></label>
              <label>Retenção em dias<input type="number" required min="1" max="3650" value={value.retentionDays} onChange={e=>update({retentionDays:Number(e.target.value)})}/></label>
            </fieldset>
          })}
          <button disabled={busy}>Salvar políticas</button>
        </form>}
        {tab === 'about' && <dl className="admin-metrics">{about && Object.entries(about).map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>}
      </div>
    </section>
  </div>
}

function serviceStatusText(status: ServiceStatus) {
  if (status === 'up') return 'Operacional'
  if (status === 'down') return 'Indisponível'
  return 'Não monitorado'
}

function ServiceStatusMark({ status }: { status: ServiceStatus }) {
  const Icon = status === 'up' ? CircleCheck : status === 'down' ? CircleX : CircleHelp
  return <span className={`service-state ${status}`}><Icon size={15} />{serviceStatusText(status)}</span>
}

function ServiceNode({ name, group, status, detail }: Omit<Service, 'id'>) {
  return <article className={`service-node ${status}`}>
    <span className="service-node-group">{group}</span>
    <strong>{name}</strong>
    <ServiceStatusMark status={status} />
    <p>{detail}</p>
  </article>
}

function ServiceRow({ service }: { service: Service }) {
  return <article className={`service-row ${service.status}`}>
    <Activity size={17} aria-hidden="true" />
    <div><strong>{service.name}</strong><small>{service.group}</small><p>{service.detail}</p></div>
    <ServiceStatusMark status={service.status} />
  </article>
}
