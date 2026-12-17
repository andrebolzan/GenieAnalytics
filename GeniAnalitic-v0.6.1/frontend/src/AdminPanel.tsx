import { useEffect, useState } from 'react'
import { X, Users, Database, Gauge, Settings, Info } from 'lucide-react'

type Tab = 'users' | 'connections' | 'system' | 'settings' | 'about'
type UserRow = { username: string; role: string; active: boolean; mustChangePassword?: boolean; createdAt?: string }
type Connection = { id: string; name: string; database: string; active: boolean; source: string }

async function api(path: string, init?: RequestInit) {
  const response = await fetch(`/analytics/api/admin/${path}`, {
    credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }, ...init,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || data.message || 'Falha ao consultar administração.')
  return data
}

export default function AdminPanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('users')
  const [users, setUsers] = useState<UserRow[]>([])
  const [connections, setConnections] = useState<Connection[]>([])
  const [system, setSystem] = useState<Record<string, any> | null>(null)
  const [about, setAbout] = useState<Record<string, any> | null>(null)
  const [settings, setSettings] = useState({ siteName: 'GenieACS Analytics', refreshSeconds: 60, timezone: 'America/Sao_Paulo' })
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
      if (tab === 'system') setSystem(await api('system'))
      if (tab === 'about') setAbout(await api('about'))
      if (tab === 'settings') setSettings(await api('settings'))
    } catch (e) { setError(e instanceof Error ? e.message : 'Falha ao carregar dados.') }
  }
  useEffect(() => { void refresh() }, [tab])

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

  return <div className="admin-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <section className="admin-dialog" role="dialog" aria-modal="true" aria-label="Administração">
      <header className="admin-head"><div><span className="profile-eyebrow">GENIEACS ANALYTICS · V0.6.1</span><h2>Administração</h2></div><button className="profile-close" onClick={onClose} aria-label="Fechar"><X /></button></header>
      <nav className="admin-tabs">
        {([['users', Users, 'Usuários'], ['connections', Database, 'MongoDB'], ['system', Gauge, 'Servidor'], ['settings', Settings, 'Configurações'], ['about', Info, 'Sobre']] as const).map(([id, Icon, label]) => <button key={id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}><Icon size={16}/>{label}</button>)}
      </nav>
      <div className="admin-body">
        {error && <div className="profile-feedback error">{error}</div>}{message && <div className="profile-feedback success">{message}</div>}
        {tab === 'users' && <>
          <form className="admin-form-row" onSubmit={createUser}><label>Usuário<input required minLength={3} value={username} onChange={e => setUsername(e.target.value)} /></label><label>Senha provisória<input required minLength={8} type="password" value={password} onChange={e => setPassword(e.target.value)} /></label><label>Perfil<select value={role} onChange={e => setRole(e.target.value)}><option value="viewer">Consulta</option><option value="admin">Administrador</option></select></label><button disabled={busy}>Criar usuário</button></form>
          <div className="admin-table-wrap"><table><thead><tr><th>Usuário</th><th>Perfil</th><th>Estado</th><th>Acesso</th><th>Ações</th></tr></thead><tbody>{users.map(user => <tr key={user.username}><td>{user.username}</td><td>{user.role}</td><td>{user.active ? 'Ativo' : 'Desativado'}</td><td>{user.mustChangePassword ? 'Troca pendente' : 'Normal'}</td><td><button onClick={() => void run(() => api(`users/${user.username}`, { method: 'PATCH', body: JSON.stringify({ active: !user.active }) }), 'Estado atualizado.')}>{user.active ? 'Desativar' : 'Ativar'}</button><button onClick={() => { const temp = window.prompt(`Senha provisória para ${user.username} (mínimo 8 caracteres):`); if (temp) void run(() => api(`users/${user.username}/reset-password`, { method: 'POST', body: JSON.stringify({ password: temp }) }), 'Senha redefinida; troca obrigatória no próximo acesso.') }}>Redefinir senha</button></td></tr>)}</tbody></table></div>
        </>}
        {tab === 'connections' && <>
          <p className="admin-note">Use credenciais MongoDB com permissão de leitura nos bancos operacionais. A URI fica criptografada no banco administrativo e nunca volta para o navegador.</p>
          <form className="admin-connection-form" onSubmit={saveConnection}><label>Nome<input required value={name} onChange={e => setName(e.target.value)} /></label><label>Database<input required value={database} onChange={e => setDatabase(e.target.value)} /></label><label>URI MongoDB<input required={!editing} type="password" autoComplete="new-password" placeholder={editing ? 'Deixe vazio para manter a atual' : 'mongodb://…'} value={uri} onChange={e => setUri(e.target.value)} /></label><div><button type="button" disabled={!uri || busy} onClick={() => void testConnection()}>Testar conexão</button><button disabled={busy}>{editing ? 'Salvar edição' : 'Adicionar conexão'}</button>{editing && <button type="button" onClick={() => { setEditing(''); setName(''); setUri('') }}>Cancelar</button>}</div></form>
          <div className="admin-connection-list">{connections.map(c => <article key={c.id}><div><strong>{c.name}</strong><small>{c.database} · {c.source}{c.active ? ' · ativa' : ''}</small></div><div><button onClick={() => { setEditing(c.id); setName(c.name); setDatabase(c.database); setUri('') }}>Editar</button><button disabled={c.active} onClick={() => void run(() => api(`connections/${c.id}/activate`, { method: 'POST' }), 'Conexão ativada.')}>Ativar</button>{c.source !== 'environment' && <button disabled={c.active} onClick={() => { if (window.confirm(`Excluir a conexão ${c.name}?`)) void run(() => api(`connections/${c.id}`, { method: 'DELETE' }), 'Conexão excluída.') }}>Excluir</button>}</div></article>)}</div>
        </>}
        {tab === 'system' && <dl className="admin-metrics">{system && <>{Object.entries({ Host: system.host, Plataforma: system.platform, 'Node.js': system.nodeVersion, CPUs: system.cpuCount, 'CPU usada': system.cpuUsagePercent == null ? 'Coletando' : `${system.cpuUsagePercent}%`, 'Load (1/5/15 min)': system.loadAverage?.map((n: number) => n.toFixed(2)).join(' / '), 'RAM total': bytes(system.memory?.totalBytes), 'RAM usada': bytes(system.memory?.usedBytes), 'Disco total': bytes(system.disk?.totalBytes), 'Disco livre': bytes(system.disk?.freeBytes), 'Uptime Analytics': duration(system.appUptimeSeconds) }).map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{String(v ?? 'Indisponível')}</dd></div>)}</>}</dl>}
        {tab === 'settings' && <form className="admin-settings-form" onSubmit={saveSettings}><label>Nome da aplicação<input value={settings.siteName} onChange={e => setSettings({ ...settings, siteName: e.target.value })} /></label><label>Atualização do dashboard (segundos)<input type="number" min={15} max={3600} value={settings.refreshSeconds} onChange={e => setSettings({ ...settings, refreshSeconds: Number(e.target.value) })} /></label><label>Fuso horário<input value={settings.timezone} onChange={e => setSettings({ ...settings, timezone: e.target.value })} /></label><button disabled={busy}>Salvar configurações</button></form>}
        {tab === 'about' && <dl className="admin-metrics">{about && Object.entries(about).map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>}
      </div>
    </section>
  </div>
}

function bytes(value?: number) { return value == null ? 'Indisponível' : `${(value / 1024 / 1024 / 1024).toFixed(1)} GB` }
function duration(value?: number) { if (value == null) return 'Indisponível'; return `${Math.floor(value / 86400)}d ${Math.floor(value % 86400 / 3600)}h ${Math.floor(value % 3600 / 60)}m` }
