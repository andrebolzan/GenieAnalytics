import { useCallback, useEffect, useMemo, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import {
  Activity, AlertTriangle, CheckCircle2, ChevronRight,
  CircleHelp, Database, FileBarChart2, LayoutDashboard, RefreshCw,
  Search, Server, Settings2, ShieldCheck, UserRound, X, Wifi, Zap, MapPinned, Router
} from 'lucide-react'
import type { EChartsOption } from 'echarts'
import './App.css'
import './DesignReset.css'
import AuthPage from './AuthPage'
import AdminPanel from './AdminPanel'
import CpeWorkspace from './CpeWorkspace'
import ReportsWorkspace from './ReportsWorkspace'

type Overview = {
  inventory: {
    devices: number
    tasks: number
    faults: number
    virtualParameters: number
  }
  generatedAt: string
}

type Distribution = {
  manufacturers: { _id: string; devices: number }[]
  models: { _id: { manufacturer: string; model: string }; devices: number }[]
  firmware: { _id: string; devices: number }[]
  generatedAt: string
}

type Quality = {
  quality: {
    total: number
    manufacturerIdentified: number
    modelIdentified: number
    firmwareIdentified: number
    lastInformPresent: number
    manufacturerMissing: number
    modelMissing: number
    firmwareMissing: number
    lastInformMissing: number
  }
}

type LifecycleSummary = { tracked: number; online: number; abandoned: number; archived: number; new_24h: number; returned_7d: number; abandonmentDays: number; archiveDays: number }

type SystemMetrics = {
  collectedAt: string
  cpuCount: number
  cpuUsagePercent: number | null
  loadAverage: number[]
  memory: { totalBytes: number; freeBytes: number; usedBytes: number }
  disk: { totalBytes: number; freeBytes: number } | null
  appUptimeSeconds: number
}

type InventoryKind = 'devices' | 'tasks' | 'faults' | 'virtualParameters'
type MainPage = 'dashboard' | 'cpes' | 'map' | 'inventory' | 'reports'
type InventoryList = {
  kind: InventoryKind
  page: number
  pages: number
  total: number
  items: { id: string; title: string; subtitle: string; meta: string }[]
}

const numberFormat = new Intl.NumberFormat('pt-BR')
const inventoryTitles: Record<InventoryKind, string> = { devices: 'Lista de CPEs', tasks: 'Lista de Tasks', faults: 'Lista de Faults', virtualParameters: 'Lista de Virtual Parameters' }
const cpeTabs = new Set(['overview', 'cpu', 'wifi-analysis', 'clients', 'diagnostic', 'history', 'configuration', 'logins', 'neighbors', 'wifi'])

function parseAnalyticsHash(hash: string) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts[0] === 'cpe' && parts[1]) {
    let id = parts[1]
    try { id = decodeURIComponent(id) } catch { /* hash inválido cai no identificador literal */ }
    return { page: 'cpes' as MainPage, cpeId: id, cpeTab: cpeTabs.has(parts[2]) ? parts[2] : 'overview', inventoryKind: null as InventoryKind | null }
  }
  if (parts[0] === 'inventory' && ['devices', 'tasks', 'faults', 'virtualParameters'].includes(parts[1])) {
    return { page: 'inventory' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: parts[1] as InventoryKind }
  }
  if (parts[0] === 'cpes') return { page: 'cpes' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null }
  if (parts[0] === 'map') return { page: 'map' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null }
  if (parts[0] === 'reports') return { page: 'reports' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null }
  return { page: 'dashboard' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null }
}

function App() {
  const initialRoute = parseAnalyticsHash(window.location.hash)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [cpeInventoryCount, setCpeInventoryCount] = useState<number>()
  const [distribution, setDistribution] = useState<Distribution | null>(null)
  const [quality, setQuality] = useState<Quality | null>(null)
  const [lifecycleSummary, setLifecycleSummary] = useState<LifecycleSummary | null>(null)
  const [systemMetrics, setSystemMetrics] = useState<SystemMetrics | null>(null)
  const [systemHistory, setSystemHistory] = useState<{ time: string; cpu: number | null; ram: number }[]>([])
  const [inventoryDialog, setInventoryDialog] = useState<{ kind: InventoryKind; title: string } | null>(() => initialRoute.inventoryKind ? { kind: initialRoute.inventoryKind, title: inventoryTitles[initialRoute.inventoryKind] } : null)
  const [inventoryList, setInventoryList] = useState<InventoryList | null>(null)
  const [inventoryLoading, setInventoryLoading] = useState(false)
  const [inventoryError, setInventoryError] = useState('')
  const [inventorySearch, setInventorySearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null)
  const [authenticated, setAuthenticated] = useState(false)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [username, setUsername] = useState('')
  const [role, setRole] = useState('viewer')
  const [adminOpen, setAdminOpen] = useState(false)
  const [refreshSeconds, setRefreshSeconds] = useState(60)
  const [appName, setAppName] = useState('GenieACS Analytics')
  const [timezone, setTimezone] = useState('America/Sao_Paulo')
  const [profileOpen, setProfileOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [profileError, setProfileError] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [activePage, setActivePage] = useState<MainPage>(initialRoute.page)
  const [selectedCpeId, setSelectedCpeId] = useState(initialRoute.cpeId)
  const [selectedCpeTab, setSelectedCpeTab] = useState(initialRoute.cpeTab)
  const [manufacturerFilterRequest, setManufacturerFilterRequest] = useState<{ manufacturer: string; nonce: number } | null>(null)
  const [mapFocusId, setMapFocusId] = useState('')
  const [theme, setTheme] = useState<'current' | 'netbox' | 'gacs'>(() => {
    try {
      const saved = localStorage.getItem('genieacs-analytics-theme')
      return saved === 'netbox' || saved === 'gacs' ? saved : 'current'
    } catch { return 'current' }
  })

  useEffect(() => {
    try { localStorage.setItem('genieacs-analytics-theme', theme) } catch { /* armazenamento local indisponível */ }
  }, [theme])

  useEffect(() => {
    const syncFromLocation = () => {
      const route = parseAnalyticsHash(window.location.hash)
      setActivePage(route.page)
      setSelectedCpeId(route.cpeId)
      setSelectedCpeTab(route.cpeTab)
      setInventoryDialog(route.inventoryKind ? { kind: route.inventoryKind, title: inventoryTitles[route.inventoryKind] } : null)
    }
    window.addEventListener('popstate', syncFromLocation)
    window.addEventListener('hashchange', syncFromLocation)
    return () => { window.removeEventListener('popstate', syncFromLocation); window.removeEventListener('hashchange', syncFromLocation) }
  }, [])

  useEffect(() => {
    let hash = '#dashboard'
    if (activePage === 'cpes') hash = selectedCpeId ? `#/cpe/${encodeURIComponent(selectedCpeId)}/${selectedCpeTab}` : '#/cpes'
    else if (activePage === 'map') hash = '#/map'
    else if (activePage === 'reports') hash = '#/reports'
    else if (activePage === 'inventory' && inventoryDialog) hash = `#/inventory/${inventoryDialog.kind}`
    else if (activePage === 'dashboard') hash = '#/dashboard'
    if (window.location.hash !== hash) window.history.pushState({ analytics: true }, '', `${window.location.pathname}${window.location.search}${hash}`)
  }, [activePage, selectedCpeId, selectedCpeTab, inventoryDialog])


  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const responses = await Promise.all([
        fetch('/analytics/api/overview'),
        fetch('/analytics/api/distribution'),
        fetch('/analytics/api/data-quality'),
        fetch('/analytics/api/inventory/devices?page=1&limit=1&search='),
        fetch('/analytics/api/cpes/lifecycle-summary'),
      ])

      if (responses.some((response) => !response.ok)) {
        throw new Error('A API retornou uma resposta inválida.')
      }

      const [overviewData, distributionData, qualityData, cpeInventoryData, lifecycleData] = await Promise.all(
        responses.map((response) => response.json())
      )

      setOverview(overviewData)
      setDistribution(distributionData)
      setQuality(qualityData)
      setCpeInventoryCount(cpeInventoryData.total)
      setLifecycleSummary(lifecycleData)
      setLastUpdate(new Date())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao consultar a API.')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadSystemMetrics = useCallback(async () => {
    try {
      const response = await fetch('/analytics/api/system-metrics', { credentials: 'same-origin' })
      if (!response.ok) return
      const metrics: SystemMetrics = await response.json()
      const time = new Date(metrics.collectedAt).toLocaleTimeString('pt-BR', { timeZone: timezone })
      const ram = metrics.memory.totalBytes ? metrics.memory.usedBytes / metrics.memory.totalBytes * 100 : 0
      setSystemMetrics(metrics)
      setSystemHistory(previous => [...previous, { time, cpu: metrics.cpuUsagePercent, ram: Math.round(ram * 10) / 10 }].slice(-60))
    } catch { /* telemetria do servidor é auxiliar; o dashboard permanece disponível */ }
  }, [timezone])

  const openManufacturerCpes = useCallback((manufacturer: string) => {
    setSelectedCpeId('')
    setManufacturerFilterRequest({ manufacturer, nonce: Date.now() })
    setActivePage('cpes')
  }, [])

  const loadInventoryList = useCallback(async (kind: InventoryKind, page: number, search: string) => {
    setInventoryLoading(true)
    setInventoryError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '25', search })
      const response = await fetch(`/analytics/api/inventory/${kind}?${params}`, { credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Não foi possível carregar a lista.')
      setInventoryList(data)
    } catch (err) {
      setInventoryError(err instanceof Error ? err.message : 'Não foi possível carregar a lista.')
    } finally {
      setInventoryLoading(false)
    }
  }, [])

  const openInventoryList = useCallback((kind: InventoryKind, title: string) => {
    setInventoryDialog({ kind, title: title || inventoryTitles[kind] })
    setInventoryList(null)
    setInventorySearch('')
    setActivePage('inventory')
    void loadInventoryList(kind, 1, '')
  }, [loadInventoryList])

  useEffect(() => {
    if (!authenticated) return
    void loadSystemMetrics()
    const timer = window.setInterval(() => void loadSystemMetrics(), 30000)
    return () => window.clearInterval(timer)
  }, [authenticated, loadSystemMetrics])

  useEffect(() => {
    let active = true

    fetch('/analytics/api/auth/session', { credentials: 'same-origin' })
      .then(async response => response.ok ? response.json() : { authenticated: false })
      .then(data => {
        if (!active) return
        setAuthenticated(Boolean(data.authenticated))
       setUsername(data.username || '')
       setRole(data.role || 'viewer')
        setCheckingAuth(false)
        if (data.authenticated) {
          void loadDashboard()
          fetch('/analytics/api/settings', { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).then(s => { if (s?.refreshSeconds) setRefreshSeconds(s.refreshSeconds); if (s?.siteName) setAppName(s.siteName); if (s?.timezone) setTimezone(s.timezone) }).catch(() => {})
        }
        else setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setAuthenticated(false)
        setCheckingAuth(false)
        setLoading(false)
      })

    return () => { active = false }
  }, [loadDashboard])

  useEffect(() => {
    if (!authenticated || refreshSeconds < 15) return
    const timer = window.setInterval(() => { void loadDashboard() }, refreshSeconds * 1000)
    return () => window.clearInterval(timer)
  }, [authenticated, refreshSeconds, loadDashboard])

  useEffect(() => { document.title = appName }, [appName])

  async function logout() {
    try {
      await fetch('/analytics/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      })
    } finally {
      setAuthenticated(false)
      setOverview(null)
      setDistribution(null)
      setQuality(null)
      setLastUpdate(null)
    }
  }


  async function changeProfilePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProfileError('')
    setProfileMessage('')

    if (newPassword !== confirmPassword) {
      setProfileError('A confirmação da nova senha não confere.')
      return
    }
    if (newPassword.length < 8 || !/[a-z]/.test(newPassword) ||
        !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword) ||
        !/[^A-Za-z0-9]/.test(newPassword)) {
      setProfileError('Use no mínimo 8 caracteres, com maiúscula, minúscula, número e símbolo.')
      return
    }

    setSavingProfile(true)
    try {
      const response = await fetch('/analytics/api/auth/change-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, password: newPassword })
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Falha ao alterar a senha.')

      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setProfileMessage('Senha alterada com sucesso.')
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Falha ao alterar a senha.')
    } finally {
      setSavingProfile(false)
    }
  }

  const manufacturerOption = useMemo<EChartsOption>(() => ({
    backgroundColor: 'transparent',
    tooltip: { trigger: 'item', formatter: '{b}<br/>{c} CPEs ({d}%)' },
    legend: {
      orient: 'vertical',
      right: 4,
      top: 'middle',
      textStyle: { color: theme === 'netbox' ? '#52697b' : '#a9a5b8', fontSize: 11 },
      itemWidth: 9,
      itemHeight: 9,
    },
    series: [{
      type: 'pie',
      radius: ['48%', '72%'],
      center: ['34%', '50%'],
      avoidLabelOverlap: true,
      itemStyle: { borderColor: theme === 'netbox' ? '#fff' : theme === 'gacs' ? '#0d2530' : '#171522', borderWidth: 3, borderRadius: 5 },
      label: { show: false },
      emphasis: { label: { show: true, color: '#fff', fontSize: 13, fontWeight: 'bold' } },
      data: (distribution?.manufacturers ?? []).map((item) => ({
        name: item._id,
        value: item.devices,
      })),
    }],
    color: ['#a78bfa', '#7c3aed', '#c084fc', '#6366f1', '#8b5cf6', '#d946ef', '#4f46e5', '#9333ea'],
  }), [distribution, theme])

  const systemOption = useMemo<EChartsOption>(() => ({
    backgroundColor: 'transparent',
    color: ['#a78bfa', '#38bdf8'],
    grid: { left: 42, right: 18, top: 18, bottom: 30 },
    tooltip: { trigger: 'axis', valueFormatter: (value: unknown) => `${Number(value).toFixed(1)}%` },
    legend: { top: 0, right: 8, textStyle: { color: theme === 'netbox' ? '#52697b' : '#a9a5b8', fontSize: 10 } },
    xAxis: { type: 'category', boundaryGap: false, data: systemHistory.map(item => item.time), axisLabel: { color: theme === 'netbox' ? '#65798a' : '#858197', fontSize: 9 }, axisLine: { lineStyle: { color: theme === 'netbox' ? '#cbd6de' : '#393446' } } },
    yAxis: { type: 'value', min: 0, max: 100, axisLabel: { color: theme === 'netbox' ? '#65798a' : '#858197', fontSize: 9, formatter: '{value}%' }, splitLine: { lineStyle: { color: theme === 'netbox' ? '#e1e7ec' : '#292638' } } },
    series: [
      { name: 'CPU do servidor', type: 'line', smooth: false, showSymbol: false, connectNulls: false, data: systemHistory.map(item => item.cpu), areaStyle: { opacity: .08 } },
      { name: 'RAM do servidor', type: 'line', smooth: false, showSymbol: false, data: systemHistory.map(item => item.ram), areaStyle: { opacity: .06 } },
    ],
  }), [systemHistory, theme])

  const topManufacturers = (distribution?.manufacturers ?? []).slice(0, 5)

  const modelOption = useMemo<EChartsOption>(() => {
    const items = (distribution?.models ?? []).slice(0, 10).reverse()
    return {
      backgroundColor: 'transparent',
      grid: { left: 12, right: 30, top: 12, bottom: 12, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: {
        type: 'value',
        axisLabel: { color: theme === 'netbox' ? '#65798a' : '#858197', fontSize: 10 },
        splitLine: { lineStyle: { color: theme === 'netbox' ? '#e1e7ec' : '#292638' } },
      },
      yAxis: {
        type: 'category',
        data: items.map((item) => item._id.model),
        axisLabel: { color: theme === 'netbox' ? '#52697b' : '#c5c0d2', fontSize: 10, width: 145, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        data: items.map((item) => item.devices),
        barWidth: 13,
        showBackground: true,
        backgroundStyle: { color: theme === 'netbox' ? '#edf1f4' : '#242132', borderRadius: 5 },
        itemStyle: {
          color: '#9870ed',
          borderRadius: [0, 5, 5, 0],
        },
        label: { show: true, position: 'right', color: theme === 'netbox' ? '#52697b' : '#c9c3d8', fontSize: 10 },
      }],
    }
  }, [distribution, theme])

  const firmwareOption = useMemo<EChartsOption>(() => {
    const items = (distribution?.firmware ?? []).slice(0, 8).reverse()
    return {
      backgroundColor: 'transparent',
      grid: { left: 10, right: 25, top: 12, bottom: 12, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: {
        type: 'value',
        axisLabel: { color: theme === 'netbox' ? '#65798a' : '#858197', fontSize: 10 },
        splitLine: { lineStyle: { color: theme === 'netbox' ? '#e1e7ec' : '#292638' } },
      },
      yAxis: {
        type: 'category',
        data: items.map((item) => item._id),
        axisLabel: { color: theme === 'netbox' ? '#52697b' : '#c5c0d2', fontSize: 10 },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        data: items.map((item) => item.devices),
        barWidth: 12,
        itemStyle: { color: '#6475d9', borderRadius: [0, 5, 5, 0] },
        label: { show: true, position: 'right', color: theme === 'netbox' ? '#52697b' : '#c9c3d8', fontSize: 10 },
      }],
    }
  }, [distribution, theme])

  const total = quality?.quality.total ?? 0
  const identified = quality?.quality.firmwareIdentified ?? 0
  const qualityPercent = total ? Math.round((identified / total) * 100) : 0

  const updatedLabel = lastUpdate
    ? lastUpdate.toLocaleTimeString('pt-BR', { timeZone: timezone })
    : 'Aguardando consulta'

  if (checkingAuth) {
    return <div className="auth-screen"><div className="auth-card">Verificando sessão segura...</div></div>
  }

  if (!authenticated) {
    return <AuthPage onAuthenticated={() => {
      setAuthenticated(true)
      fetch('/analytics/api/auth/session', { credentials: 'same-origin' })
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d?.username) setUsername(d.username); if (d?.role) setRole(d.role) })
        .catch(() => {})
      void loadDashboard()
    }} />
  }

  return (
    <div className={`app-shell design-reset theme-${theme}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><Activity size={23} /></div>
          <div>
            <strong>GenieACS</strong>
            <span>ANALYTICS</span>
          </div>
        </div>

        {theme === 'netbox' ? <>
          <div className="side-label">WORKSPACE</div>
          <nav className="side-nav netbox-navigation" aria-label="Navegação do inventário">
            <button className={`nav-item ${activePage === 'dashboard' ? 'active' : ''}`} onClick={() => setActivePage('dashboard')}><LayoutDashboard size={16} /> Visão geral</button>
            <details className="nav-group" open><summary><Router size={15} /> Inventário <ChevronRight size={14} /></summary><div>
              <button className={`nav-item ${activePage === 'cpes' ? 'active' : ''}`} onClick={() => { setSelectedCpeId(''); setManufacturerFilterRequest({ manufacturer: '', nonce: Date.now() }); setActivePage('cpes') }}>CPEs</button>
              <button className={`nav-item ${activePage === 'inventory' && inventoryDialog?.kind === 'devices' ? 'active' : ''}`} onClick={() => openInventoryList('devices', 'Lista de CPEs')}>Dados GenieACS</button>
            </div></details>
            <details className="nav-group" open><summary><Server size={15} /> Operação <ChevronRight size={14} /></summary><div>
              <button className={`nav-item ${activePage === 'inventory' && inventoryDialog?.kind === 'tasks' ? 'active' : ''}`} onClick={() => openInventoryList('tasks', 'Lista de Tasks')}>Tasks</button>
              <button className={`nav-item ${activePage === 'inventory' && inventoryDialog?.kind === 'faults' ? 'active' : ''}`} onClick={() => openInventoryList('faults', 'Lista de Faults')}>Faults</button>
              <button className={`nav-item ${activePage === 'inventory' && inventoryDialog?.kind === 'virtualParameters' ? 'active' : ''}`} onClick={() => openInventoryList('virtualParameters', 'Virtual Parameters')}>Virtual Parameters</button>
            </div></details>
            <details className="nav-group" open><summary><MapPinned size={15} /> Análise <ChevronRight size={14} /></summary><div>
              <button className={`nav-item ${activePage === 'map' ? 'active' : ''}`} onClick={() => setActivePage('map')}>Mapa</button>
              <button className={`nav-item ${activePage === 'reports' ? 'active' : ''}`} onClick={() => setActivePage('reports')}>Relatórios</button>
            </div></details>
          </nav>
          <div className="side-label secondary-label">ADMINISTRAÇÃO</div>
          {role === 'admin' && <button className="nav-item profile-link" onClick={() => setAdminOpen(true)}><Database size={16} /> Conexões e usuários</button>}
          <button className="nav-item profile-link" onClick={() => { setProfileOpen(true); setProfileError(''); setProfileMessage('') }}><UserRound size={16} /> Meu perfil</button>
        </> : theme === 'gacs' ? <>
          <nav className="side-nav gacs-navigation" aria-label="Navegação principal">
            <button className={`nav-item ${activePage === 'dashboard' ? 'active' : ''}`} onClick={() => setActivePage('dashboard')}><LayoutDashboard size={16} /> Painel</button>
            <button className={`nav-item ${activePage === 'cpes' ? 'active' : ''}`} onClick={() => { setSelectedCpeId(''); setManufacturerFilterRequest({ manufacturer: '', nonce: Date.now() }); setActivePage('cpes') }}><Router size={16} /> Dispositivos</button>
            <button className={`nav-item ${activePage === 'inventory' && inventoryDialog?.kind === 'tasks' ? 'active' : ''}`} onClick={() => openInventoryList('tasks', 'Lista de Tasks')}><Server size={16} /> Tasks</button>
            <button className={`nav-item ${activePage === 'map' ? 'active' : ''}`} onClick={() => setActivePage('map')}><MapPinned size={16} /> Mapa</button>
            <button className={`nav-item ${activePage === 'reports' ? 'active' : ''}`} onClick={() => setActivePage('reports')}><FileBarChart2 size={16} /> Relatórios</button>
          </nav>
          <div className="gacs-account-nav">
            <button className="nav-item profile-link" onClick={() => { setProfileOpen(true); setProfileError(''); setProfileMessage('') }}><UserRound size={16} /> {username}</button>
            {role === 'admin' && <button className="nav-item profile-link" onClick={() => setAdminOpen(true)}><Settings2 size={16} /> Administração</button>}
          </div>
        </> : <>
          <div className="side-label">MONITORAMENTO</div>
          <nav className="side-nav">
            <button className={`nav-item ${activePage === 'dashboard' ? 'active' : ''}`} onClick={() => setActivePage('dashboard')}><LayoutDashboard size={17} /> Painel CPE</button>
            <button className={`nav-item ${activePage === 'cpes' ? 'active' : ''}`} onClick={() => { setSelectedCpeId(''); setManufacturerFilterRequest({ manufacturer: '', nonce: Date.now() }); setActivePage('cpes') }}><Router size={17} /> CPEs</button>
            <button className={`nav-item ${activePage === 'inventory' && inventoryDialog?.kind === 'tasks' ? 'active' : ''}`} onClick={() => openInventoryList('tasks', 'Lista de Tasks')}><Server size={17} /> Tasks</button>
            <button className={`nav-item ${activePage === 'map' ? 'active' : ''}`} onClick={() => setActivePage('map')}><MapPinned size={17} /> Mapa</button>
            <button className={`nav-item ${activePage === 'reports' ? 'active' : ''}`} onClick={() => setActivePage('reports')}><FileBarChart2 size={17} /> Relatórios</button>
          </nav>
          <div className="side-label secondary-label">SISTEMA</div>
          {role === 'admin' && <button className="nav-item profile-link" onClick={() => setAdminOpen(true)}><Database size={17} /> MongoDB</button>}
          <button className="nav-item profile-link" onClick={() => { setProfileOpen(true); setProfileError(''); setProfileMessage('') }}><UserRound size={17} /> Perfil</button>
          {role === 'admin' && <button className="nav-item profile-link" onClick={() => setAdminOpen(true)}><Settings2 size={17} /> Administração</button>}
        </>}

        <div className="sidebar-bottom">
          <div className="connection-card">
            <span className="connection-dot" />
            <div>
              <strong>Banco conectado</strong>
              <small>MongoDB · read-only</small>
            </div>
          </div>
          <div className="version">{appName} · v0.10.0-preview</div>
          <button className="logout-button" onClick={() => void logout()}>
            Sair
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">Analytics <ChevronRight size={14} /> <strong>{activePage === 'dashboard' ? 'Painel CPE' : activePage === 'cpes' ? selectedCpeId ? 'Detalhe da CPE' : 'CPEs' : activePage === 'inventory' ? inventoryDialog?.title || 'Inventário GenieACS' : activePage === 'reports' ? 'Relatórios' : 'Mapa'}</strong></div>
          <div className="topbar-right">
            <div className="theme-picker" role="group" aria-label="Tema visual">
              {([['current', 'Atual'], ['netbox', 'NetBox'], ['gacs', 'GACS']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={theme === id} className={theme === id ? 'selected' : ''} onClick={() => setTheme(id)}>{label}</button>)}
            </div>
            <span className="live-status"><span /> SISTEMA ONLINE</span>
            <button className="refresh-button" onClick={() => activePage === 'inventory' && inventoryDialog ? void loadInventoryList(inventoryDialog.kind, inventoryList?.page ?? 1, inventorySearch) : void loadDashboard()} disabled={loading || inventoryLoading}>
              <RefreshCw size={15} className={loading || inventoryLoading ? 'spin' : ''} />
              {loading || inventoryLoading ? 'Atualizando' : 'Atualizar'}
            </button>
          </div>
        </header>

        {activePage === 'dashboard' && <section className="page-content dashboard-page" id="overview">
          <div className="page-heading">
            <div>
              <div className="eyebrow">CENTRAL DE INTELIGÊNCIA</div>
              <h1>Visão geral</h1>
              <p>Análise do ambiente e do ciclo de vida das CPEs.</p>
            </div>
            <div className="update-info">
              <span>ÚLTIMA ATUALIZAÇÃO</span>
              <strong>{updatedLabel}</strong>
            </div>
          </div>

          {error && (
            <div className="error-banner">
              <AlertTriangle size={18} />
              <span>{error}</span>
              <button onClick={() => void loadDashboard()}>Tentar novamente</button>
            </div>
          )}

          <div className="section-caption"><span>INVENTÁRIO</span><i /></div>
          <div className="dashboard-kpis">
            <StatCard className="stat-card-primary" icon={<Wifi />} label="CPEs identificadas" value={cpeInventoryCount} accent="purple" loading={loading} detail="SN válido · abrir inventário" onClick={() => openInventoryList('devices', 'Lista de CPEs')} />
            <div className="dashboard-secondary-kpis">
              <StatCard className="stat-card-compact" icon={<Server />} label="Tasks" value={overview?.inventory.tasks} accent="blue" loading={loading} detail="Ver lista" onClick={() => openInventoryList('tasks', 'Lista de Tasks')} />
              <StatCard className="stat-card-compact" icon={<AlertTriangle />} label="Faults" value={overview?.inventory.faults} accent="orange" loading={loading} detail="Ver lista" onClick={() => openInventoryList('faults', 'Lista de Faults')} />
              <StatCard className="stat-card-compact" icon={<Zap />} label="Virtual Parameters" value={overview?.inventory.virtualParameters} accent="pink" loading={loading} detail="Ver lista" onClick={() => openInventoryList('virtualParameters', 'Lista de Virtual Parameters')} />
            </div>
          </div>

          <section className="lifecycle-summary" aria-label="Resumo do ciclo de vida das CPEs">
            <div className="section-caption"><span>CICLO DE VIDA DAS CPEs</span><i /></div>
            <div className="lifecycle-summary-grid">
              <LifecycleMetric label="Online pelo último Inform" value={lifecycleSummary?.online} detail={`de ${numberFormat.format(lifecycleSummary?.tracked ?? 0)} acompanhadas`} tone="online" loading={loading} />
              <LifecycleMetric label={`Novas nas últimas 24h`} value={lifecycleSummary?.new_24h} detail="Primeira aparição observada" tone="new" loading={loading} />
              <LifecycleMetric label="Abandonadas" value={lifecycleSummary?.abandoned} detail={`Sem comunicação há mais de ${lifecycleSummary?.abandonmentDays ?? 7} dias`} tone="abandoned" loading={loading} />
              <LifecycleMetric label="Retornaram nos últimos 7d" value={lifecycleSummary?.returned_7d} detail="Após ausência registrada" tone="returned" loading={loading} />
              <LifecycleMetric label="Arquivadas" value={lifecycleSummary?.archived} detail={`Ausência de inventário por mais de ${lifecycleSummary?.archiveDays ?? 30} dias`} tone="archived" loading={loading} />
            </div>
            <p className="lifecycle-summary-note">Resumo calculado do histórico PostgreSQL. A classificação depende dos Inform recebidos pela CPE e da coleta read-only do inventário.</p>
          </section>

          <div className="charts-grid" id="manufacturers">
            <section className="panel manufacturer-panel">
              <PanelHeader title="Fabricantes" subtitle="Distribuição por fabricante" />
              {distribution?.manufacturers.length ? (
                <>
                  <div className="chart-wrap donut-chart">
                    <ReactECharts option={manufacturerOption} style={{ height: 260, width: '100%' }} onEvents={{ click: (params: { name?: string }) => { if (params.name) openManufacturerCpes(params.name) } }} />
                    <div className="donut-center">
                      <strong>{numberFormat.format(cpeInventoryCount ?? 0)}</strong>
                      <span>DISPOSITIVOS</span>
                    </div>
                  </div>
                  <div className="panel-foot">Selecione um fabricante para abrir as CPEs correspondentes no inventário.</div>
                </>
              ) : <EmptyChart loading={loading} />}
            </section>

            <section className="panel model-panel">
              <PanelHeader title="Modelos mais utilizados" subtitle="Top 10 por quantidade de CPEs" />
              {distribution?.models.length ? (
                <ReactECharts option={modelOption} style={{ height: 300, width: '100%' }} />
              ) : <EmptyChart loading={loading} />}
            </section>
          </div>

          <div className="lower-grid" id="firmware">
            <section className="panel firmware-panel">
              <PanelHeader title="Firmware por fabricante" subtitle="Guia rápido — cinco principais fabricantes" />
              <div className="manufacturer-shortcuts" aria-label="Principais fabricantes">
                {topManufacturers.map((item, index) => <button type="button" key={item._id} onClick={() => openManufacturerCpes(item._id)}><span>{String(index + 1).padStart(2, '0')}</span><strong>{item._id}</strong><small>{numberFormat.format(item.devices)} CPEs · filtrar lista</small><ChevronRight size={15} /></button>)}
                {!topManufacturers.length && <p>Fabricantes ainda não identificados.</p>}
              </div>
              {distribution?.firmware.length ? (
                <><div className="firmware-chart-heading">Versões mais comuns no inventário</div><ReactECharts option={firmwareOption} style={{ height: 210, width: '100%' }} /></>
              ) : <EmptyChart loading={loading} />}
            </section>

            <section className="panel quality-panel" id="quality">
              <PanelHeader title="Qualidade do inventário" subtitle="Cobertura dos campos principais" />
              <div className="quality-score">
                <div className="quality-ring">
                  <strong>{qualityPercent}%</strong>
                  <span>COBERTURA</span>
                </div>
                <div className="quality-description">
                  <div className="quality-good"><CheckCircle2 size={16} /> Inventário identificado</div>
                  <p>{numberFormat.format(identified)} de {numberFormat.format(total)} dispositivos com firmware identificado.</p>
                </div>
              </div>
              <div className="quality-list">
                <QualityRow label="Fabricante" value={quality?.quality.manufacturerIdentified} total={total} />
                <QualityRow label="Modelo" value={quality?.quality.modelIdentified} total={total} />
                <QualityRow label="Firmware" value={quality?.quality.firmwareIdentified} total={total} />
                <QualityRow label="Último inform" value={quality?.quality.lastInformPresent} total={total} />
              </div>
            </section>
          </div>

          <details className="server-guide-disclosure" id="server-guide">
            <summary><span><strong>Saúde do servidor Analytics</strong><small>Indicadores do host · abrir detalhes</small></span><ChevronRight size={18} /></summary>
            <section className="panel server-guide-panel">
            <PanelHeader title="Indicadores do servidor" subtitle="Referência operacional do host do Analytics; não representa telemetria das CPEs" />
            <div className="server-guide-layout">
              <div className="server-chart"><ReactECharts option={systemOption} style={{ height: 230, width: '100%' }} /></div>
              <div className="server-stat-list">
                <div><span>CPU do host</span><strong>{systemMetrics?.cpuUsagePercent == null ? 'Aguardando amostra' : `${systemMetrics.cpuUsagePercent}%`}</strong></div>
                <div><span>RAM do host</span><strong>{systemMetrics ? `${(systemMetrics.memory.usedBytes / 1024 ** 3).toFixed(1)} / ${(systemMetrics.memory.totalBytes / 1024 ** 3).toFixed(1)} GB` : 'Indisponível'}</strong></div>
                <div><span>Disco livre</span><strong>{systemMetrics?.disk ? `${(systemMetrics.disk.freeBytes / 1024 ** 3).toFixed(1)} GB` : 'Indisponível'}</strong></div>
                <div><span>CPUs</span><strong>{systemMetrics?.cpuCount ?? '—'}</strong></div>
                <p>Gráfico amostrado a cada 30 segundos enquanto esta tela estiver aberta. Histórico apenas da sessão atual.</p>
              </div>
            </div>
            </section>
          </details>

          <footer className="dashboard-footer">
            <div><ShieldCheck size={15} /> Modo de consulta somente leitura</div>
            <span>{appName} · Dados consultados diretamente do MongoDB</span>
          </footer>
        </section>}

        {(activePage === 'cpes' || activePage === 'map') && <CpeWorkspace
          view={activePage}
          role={role}
          manufacturerFilterRequest={manufacturerFilterRequest}
          selectedCpeId={selectedCpeId}
          mapFocusId={mapFocusId}
          selectedCpeTab={selectedCpeTab}
          onSelectCpe={id => { setSelectedCpeId(id); setSelectedCpeTab('overview') }}
          onCpeTabChange={setSelectedCpeTab}
          onOpenMap={id => { setMapFocusId(id || ''); setActivePage('map') }}
          onOpenCpe={id => { setSelectedCpeId(id); setSelectedCpeTab('overview'); setActivePage('cpes') }}
        />}

        {activePage === 'inventory' && inventoryDialog && <section className="page-content inventory-page">
          <button className="back-link" type="button" onClick={() => setActivePage('dashboard')}><ChevronRight size={16} className="back-chevron" /> Voltar ao painel</button>
          <div className="page-heading"><div><div className="eyebrow">INVENTÁRIO GENIEACS</div><h1>{inventoryDialog.title}</h1><p>Consulta dos registros atuais, sem sair do fluxo principal.</p></div><strong className="inventory-page-count">{numberFormat.format(inventoryList?.total ?? 0)} registros</strong></div>
          <section className="panel inventory-page-panel">
            <form className="inventory-search" onSubmit={event => { event.preventDefault(); void loadInventoryList(inventoryDialog.kind, 1, inventorySearch) }}>
              <Search size={17} /><input value={inventorySearch} onChange={event => setInventorySearch(event.target.value)} placeholder={inventoryDialog.kind === 'devices' ? 'Buscar por ID, fabricante ou modelo' : 'Buscar na lista'} aria-label="Buscar na lista" />
              <button type="submit" disabled={inventoryLoading}>Buscar</button>
            </form>
            {inventoryError && <div className="error-banner">{inventoryError}</div>}
            <div className="inventory-list-status">{inventoryLoading ? 'Carregando registros…' : `${numberFormat.format(inventoryList?.total ?? 0)} registros encontrados`}</div>
            <div className="inventory-items">
              {inventoryList?.items.map(item => <article key={item.id}><strong>{item.title}</strong><span>{item.subtitle}</span><small>{item.meta}</small></article>)}
              {!inventoryLoading && !inventoryError && inventoryList?.items.length === 0 && <div className="inventory-empty">Nenhum registro encontrado.</div>}
            </div>
            <footer className="inventory-pagination"><span>Página {inventoryList?.page ?? 1} de {Math.max(1, inventoryList?.pages ?? 1)}</span><div>
              <button type="button" disabled={inventoryLoading || !inventoryList || inventoryList.page <= 1} onClick={() => void loadInventoryList(inventoryDialog.kind, inventoryList!.page - 1, inventorySearch)}>Anterior</button>
              <button type="button" disabled={inventoryLoading || !inventoryList || inventoryList.page >= inventoryList.pages} onClick={() => void loadInventoryList(inventoryDialog.kind, inventoryList!.page + 1, inventorySearch)}>Próxima</button>
            </div></footer>
          </section>
        </section>}

        {activePage === 'reports' && <ReportsWorkspace />}

        {profileOpen && (
          <div className="profile-overlay" onMouseDown={e => {
            if (e.target === e.currentTarget) setProfileOpen(false)
          }}>
            <section className="profile-modal" role="dialog" aria-modal="true">
              <div className="profile-modal-head">
                <div>
                  <span className="profile-eyebrow">CONTA E SEGURANÇA</span>
                  <h2>Meu perfil</h2>
                  <p>Usuário: <strong>{username}</strong></p>
                </div>
                <button type="button" className="profile-close"
                  onClick={() => setProfileOpen(false)} aria-label="Fechar"><X size={19} /></button>
              </div>
              <form className="profile-form" onSubmit={changeProfilePassword}>
                <h3>Alterar senha</h3>
                <label>Senha atual
                  <input type="password" autoComplete="current-password" required
                    value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
                </label>
                <label>Nova senha
                  <input type="password" autoComplete="new-password" required minLength={8}
                    value={newPassword} onChange={e => setNewPassword(e.target.value)} />
                </label>
                <label>Confirmar nova senha
                  <input type="password" autoComplete="new-password" required minLength={8}
                    value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
                </label>
                <p className="profile-hint">Mínimo de 8 caracteres: maiúscula, minúscula, número e símbolo.</p>
                {profileError && <div className="profile-feedback error">{profileError}</div>}
                {profileMessage && <div className="profile-feedback success">{profileMessage}</div>}
                <div className="profile-actions">
                  <button type="button" className="profile-cancel"
                    onClick={() => setProfileOpen(false)}>Fechar</button>
                  <button type="submit" className="profile-save" disabled={savingProfile}>
                    {savingProfile ? 'Salvando...' : 'Salvar nova senha'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
        {adminOpen && <AdminPanel onClose={() => {
          setAdminOpen(false)
          fetch('/analytics/api/settings', { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).then(s => {
            if (s?.refreshSeconds) setRefreshSeconds(s.refreshSeconds)
            if (s?.siteName) setAppName(s.siteName)
            if (s?.timezone) setTimezone(s.timezone)
          }).catch(() => {})
        }} />}
      </main>
    </div>
  )
}

function LifecycleMetric({ label, value, detail, tone, loading }: { label: string; value?: number; detail: string; tone: string; loading: boolean }) {
  return <article className={`lifecycle-metric lifecycle-${tone}`}>
    <span>{label}</span>
    <strong>{loading ? '—' : value == null ? '—' : numberFormat.format(value)}</strong>
    <small>{detail}</small>
  </article>
}

function StatCard({
  icon, label, value, accent, loading, detail, onClick, className = '',
}: {
  icon: React.ReactNode
  label: string
  value?: number
  accent: string
  loading: boolean
  detail: string
  onClick: () => void
  className?: string
}) {
  return (
    <button type="button" className={`stat-card ${className}`} onClick={onClick} aria-label={`${label}: ${numberFormat.format(value ?? 0)}. ${detail}`}>
      <div className={`stat-icon ${accent}`}>{icon}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{loading && value === undefined ? '—' : numberFormat.format(value ?? 0)}</div>
      <div className="stat-detail">{detail}</div>
      <span className="stat-open-hint">Abrir lista <ChevronRight size={13} /></span>
    </button>
  )
}

function PanelHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="panel-header">
      <div><h2>{title}</h2><p>{subtitle}</p></div>
      <span className="panel-menu"><CircleHelp size={16} /></span>
    </div>
  )
}

function EmptyChart({ loading }: { loading: boolean }) {
  return <div className="empty-chart">{loading ? 'Carregando dados...' : 'Nenhum dado disponível'}</div>
}

function QualityRow({ label, value, total }: { label: string; value?: number; total: number }) {
  const percent = total && value !== undefined ? Math.round((value / total) * 100) : 0
  return (
    <div className="quality-row">
      <div className="quality-row-head">
        <span>{label}</span>
        <strong>{value === undefined ? '—' : `${percent}%`}</strong>
      </div>
      <div className="progress-track"><div className="progress-fill" style={{ width: `${percent}%` }} /></div>
    </div>
  )
}

export default App
