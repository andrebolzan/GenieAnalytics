import { stabilityIndex, type StabilityGroup } from './stabilityIndex'
import { DashboardLayout } from './SkinLayout'
import EquipmentCatalog from './EquipmentCatalog'
import { NbiInventory } from './Operations.tsx'
import SerialWarning from './SerialWarning'
import { cpeHash, readCpeContext, parseAnalyticsHash, type MainPage, type InventoryKind } from './cpeRoute'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import {
  Activity, AlertTriangle, CheckCircle2, ChevronRight,
  CircleHelp, Database, FileBarChart2, LayoutDashboard, RefreshCw,
  Search, Server, Settings2, ShieldCheck, UserRound, X, Wifi, Zap, MapPinned, Router, LogOut
} from 'lucide-react'
import type { EChartsOption } from 'echarts'
import './App.css'
import './DesignReset.css'
import AuthPage from './AuthPage'
import AdminPanel from './AdminPanel'
import CpeWorkspace from './CpeWorkspace'
import ReportsWorkspace from './ReportsWorkspace'
import type { UserProfileMode } from './types/profile'
import ProfileSelector from './components/ProfileSelector'
import AtendimentoWorkspace from './components/AtendimentoWorkspace'
import AnalistaWorkspace from './components/AnalistaWorkspace'
import DashboardWidgets from './components/DashboardWidgets'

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

type LifecycleSummary = { tracked: number; online: number; abandoned: number; archived: number; abandonmentDays: number; archiveDays: number }
type CpeStabilitySummary = { stabilityByManufacturer?: StabilityGroup[]; uptimeTracked: number; averageUptimeSeconds: number | null; rebootCount7d: number; devicesRebooted7d: number; modelsWithMostReboots: { manufacturer: string; model: string; rebootCount: number; devices: number }[]; sampleIntervalMinutes: number }
type CpeWifiSummary = { clientsObserved: number; clientsWithRssiDbm: number; averageRssiDbm: number | null; cpesWithWifiClients: number; weakSignalClients: number; observationWindowMinutes: number }
type FirmwareCompliance = { totalModels: number; configuredModels: number; configuredDevices: number; compliantDevices: number; nonCompliantDevices: number; compliancePercent: number | null; models: { manufacturer: string; model: string; hardware: string; evaluated: number; devices: number; versions: { firmware: string; devices: number }[]; recommendedFirmware: string; compliantDevices: number }[] }

type SystemMetrics = {
  collectedAt: string
  cpuCount: number
  cpuUsagePercent: number | null
  loadAverage: number[]
  memory: { totalBytes: number; freeBytes: number; usedBytes: number }
  disk: { totalBytes: number; freeBytes: number } | null
  appUptimeSeconds: number
}


type InventoryList = {
  kind: InventoryKind
  page: number
  pages: number
  total: number
  items: { id: string; title: string; subtitle: string; meta: string }[]
}

const numberFormat = new Intl.NumberFormat('pt-BR')
const uptimeFormat = (value: number | null | undefined) => {
  if (value == null || !Number.isFinite(Number(value))) return 'Sem amostras'
  const seconds = Math.max(0, Math.round(Number(value)))
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  return days ? `${days} d ${hours} h` : `${hours} h ${Math.floor((seconds % 3600) / 60)} min`
}
const inventoryTitles: Record<InventoryKind, string> = { devices: 'Lista de CPEs', tasks: 'Tarefas', faults: 'Falhas', virtualParameters: 'Lista de Virtual Parameters' }
type AccountDeviceProfile = 'atendimento' | 'redes' | 'gerencia'
function uiProfileForAccount(profile: AccountDeviceProfile): UserProfileMode {
  return profile === 'redes' ? 'analista' : profile === 'gerencia' ? 'supervisao' : 'atendimento'
}

function App() {
  const [dashboard,setDashboard] = useState<any>(null)
  const { distribution, quality, lifecycleSummary, stabilitySummary, wifiSummary }: {
    distribution?: Distribution; quality?: Quality; lifecycleSummary?: LifecycleSummary;
    stabilitySummary?: CpeStabilitySummary; wifiSummary?: CpeWifiSummary
  } = dashboard?.general ?? {}
  const firmwareCompliance: FirmwareCompliance | undefined = dashboard?.matrix
  const cpeInventoryCount = dashboard?.inventory
  const [stabilityManufacturer, setStabilityManufacturer] = useState('')
  const stability = stabilityIndex(stabilitySummary?.stabilityByManufacturer, stabilityManufacturer)
  const [grouping,setGrouping] = useState({dimension:'manufacturer',selection:''})
  const latest = useRef(0)
  const initialRoute = parseAnalyticsHash(window.location.hash)
  const [overview, setOverview] = useState<Overview | null>(null)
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
  const [authSource, setAuthSource] = useState<'analytics' | 'genieacs'>('analytics')
  const [role, setRole] = useState('viewer')
  const [deviceProfile, setDeviceProfile] = useState<AccountDeviceProfile>('atendimento')
  const canOperate = role === 'admin' || deviceProfile === 'redes'
  const [sessionsRevision,refreshSessions] = useState(0)
  const [mapAllowed,setMapAllowed] = useState(false)
  const [operationsRevision,refreshOperations] = useState(0)
  const operationsKind = inventoryDialog?.kind === 'tasks' || inventoryDialog?.kind === 'faults' ? inventoryDialog.kind : null
  const [adminOpen, setAdminOpen] = useState(false)
  const [adminInitialTab, setAdminInitialTab] = useState<'users' | 'services' | 'settings'>('settings')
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
  const [listRevision, setListRevision] = useState(0)
  const [context, setContext] = useState(() => readCpeContext(window.location.hash))
  const openMap = (focus = '') => {
    setContext(previous => ({ ...previous, focus }))
    setActivePage('map')
  }
  const [theme] = useState<'current' | 'netbox' | 'gacs'>('current')

  const [activeProfile, setActiveProfile] = useState<UserProfileMode>(() => {
    try {
      const saved = localStorage.getItem('genieanalytics.profile') as UserProfileMode
      if (saved === 'supervisao' || saved === 'analista' || saved === 'atendimento') return saved
    } catch {}
    return 'supervisao'
  })

  const [showRawData, setShowRawData] = useState<boolean>(() => {
    try {
      return localStorage.getItem('genieanalytics.showRaw') === 'true'
    } catch {
      return false
    }
  })

  const handleProfileChange = (newProfile: UserProfileMode) => {
    if (role !== 'admin') return
    setActiveProfile(newProfile)
    try {
      localStorage.setItem('genieanalytics.profile', newProfile)
    } catch {}
    if (newProfile === 'supervisao') setActivePage('dashboard')
    if (newProfile === 'analista') setActivePage('analista')
    if (newProfile === 'atendimento') setActivePage('atendimento')
  }

  const handleToggleRawData = () => {
    if (role !== 'admin') return
    const next = !showRawData
    setShowRawData(next)
    try {
      localStorage.setItem('genieanalytics.showRaw', String(next))
    } catch {}
  }

  useEffect(() => {
    const syncFromLocation = () => {
      const route = parseAnalyticsHash(window.location.hash)
      setContext(readCpeContext(window.location.hash))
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
    if (!authenticated || role === 'admin' || deviceProfile !== 'atendimento') return
    if (activePage === 'atendimento' || (activePage === 'cpes' && selectedCpeId)) return
    setActivePage('atendimento')
    setSelectedCpeId('')
    setSelectedCpeTab('overview')
    setInventoryDialog(null)
  }, [activePage, authenticated, deviceProfile, role, selectedCpeId])

  useEffect(() => {
    let hash = '#dashboard'
    if (activePage === 'atendimento') hash = '#/atendimento'
    else if (activePage === 'analista') hash = '#/analista'
    else if (activePage === 'cpes' || activePage === 'map') {
      hash = cpeHash(selectedCpeId, selectedCpeTab, context.manufacturer, context.model, activePage === 'map' ? context.focus : undefined)
    }
    else if (activePage === 'general' || activePage === 'catalog' || activePage === 'sessions') hash = '#/'+activePage
    else if (activePage === 'reports') hash = '#/reports'
    else if (activePage === 'inventory' && inventoryDialog) hash = `#/inventory/${inventoryDialog.kind}`
    else if (activePage === 'dashboard') hash = '#/dashboard'
    if (window.location.hash !== hash) window.history.pushState({ analytics: true }, '', `${window.location.pathname}${window.location.search}${hash}`)
  }, [activePage, selectedCpeId, selectedCpeTab, inventoryDialog, context])


  const loadDashboard = useCallback(async () => {
    if (role !== 'admin' && deviceProfile === 'atendimento') {
      setLoading(false)
      return
    }
    const token = ++latest.current
    setLoading(true)
    setError('')
    try {
      const [info, fleet] = await Promise.all([
        fetch('/analytics/api/overview'),
        fetch('/analytics/api/dashboard?' + new URLSearchParams(grouping))
      ])
      if (!fleet.ok || !info.ok) throw new Error('Não foi possível atualizar os indicadores.')
      const [summary, data] = await Promise.all([info.json(),fleet.json()])
      if (token !== latest.current) return
      setOverview(summary)
      setDashboard(data)
      setLastUpdate(new Date())
    } catch (err) {
      if (token === latest.current) setError(err instanceof Error ? err.message : 'Falha ao consultar a API.')
    } finally {
      if (token === latest.current) setLoading(false)
    }
  }, [deviceProfile, role, grouping])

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

  const openManufacturerCpes = useCallback((manufacturer: string,model='') => {
    setSelectedCpeId('')
    setListRevision(value => value + 1)
    setContext({ manufacturer, model, focus: '' })
    setActivePage('cpes')
  }, [])

  const loadInventoryList = useCallback(async (kind: InventoryKind, page: number, search: string) => {
    if (kind === 'tasks' || kind === 'faults') { refreshOperations(v=>v+1); return }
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
        setMapAllowed(data.mapCanRead===true)
        setUsername(data.username || '')
        setAuthSource(data.authSource === 'genieacs' ? 'genieacs' : 'analytics')
        setRole(data.role || 'viewer')
        const nextDeviceProfile: AccountDeviceProfile = ['atendimento', 'redes', 'gerencia'].includes(data.deviceProfile) ? data.deviceProfile : 'atendimento'
        setDeviceProfile(nextDeviceProfile)
        if (data.role === 'admin') {
          setActiveProfile('supervisao')
          if (initialRoute.page === 'atendimento') setActivePage('dashboard')
        } else if (data.authenticated) {
          setActiveProfile(uiProfileForAccount(nextDeviceProfile))
          setShowRawData(false)
          if (nextDeviceProfile === 'atendimento' && !(initialRoute.page === 'cpes' && initialRoute.cpeId)) {
            setActivePage('atendimento')
            setSelectedCpeId('')
          } else if (initialRoute.page === 'map' && data.mapCanRead !== true) {
            setActivePage(nextDeviceProfile === 'redes' ? 'analista' : 'dashboard')
          } else if (initialRoute.page === 'dashboard' && nextDeviceProfile === 'redes') setActivePage('analista')
        }
        setCheckingAuth(false)
        if (data.authenticated) {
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
  }, [])

  useEffect(() => {
    if (!authenticated) return
    if (role !== 'admin' && deviceProfile === 'atendimento') {
      setLoading(false)
      return
    }
    void loadDashboard()
  }, [authenticated, deviceProfile, role, loadDashboard])

  useEffect(() => {
    if (!authenticated || refreshSeconds < 15 || (role !== 'admin' && deviceProfile === 'atendimento')) return
    const timer = window.setInterval(() => { void loadDashboard() }, refreshSeconds * 1000)
    return () => window.clearInterval(timer)
  }, [authenticated, deviceProfile, role, refreshSeconds, loadDashboard])

  useEffect(() => { document.title = appName }, [appName])

  async function logout() {
    latest.current++
    setDashboard(null)
    setGrouping({dimension:'manufacturer',selection:''})
    try {
      await fetch('/analytics/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      })
    } finally {
      setAuthenticated(false)
      setAuthSource('analytics')
      setOverview(null)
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

  const chartTextColor = theme === 'netbox' ? '#a5b7c7' : theme === 'gacs' ? '#9bbcc2' : '#888888'
  const chartAxisColor = theme === 'netbox' ? '#91a4b5' : theme === 'gacs' ? '#83a8af' : '#737373'
  const chartGridColor = theme === 'netbox' ? '#2b3c4b' : theme === 'gacs' ? '#1c4652' : '#242424'

  const manufacturerOption = useMemo<EChartsOption>(() => ({
    backgroundColor: 'transparent',
    tooltip: { trigger: 'item', formatter: '{b}<br/>{c} CPEs ({d}%)' },
    legend: {
      orient: 'vertical',
      right: 4,
      top: 'middle',
      textStyle: { color: chartTextColor, fontSize: 11 },
      itemWidth: 9,
      itemHeight: 9,
    },
    series: [{
      type: 'pie',
      radius: ['48%', '72%'],
      center: ['34%', '50%'],
      cursor: 'pointer',
      avoidLabelOverlap: true,
      itemStyle: { borderColor: theme === 'netbox' ? '#172431' : theme === 'gacs' ? '#0d2530' : '#121212', borderWidth: 2 },
      label: { show: false },
      emphasis: { label: { show: true, color: '#fff', fontSize: 13, fontWeight: 'bold' } },
      data: (distribution?.manufacturers ?? []).map((item) => ({
        name: item._id,
        value: item.devices,
      })),
    }],
    color: theme === 'current'
      ? ['#00c853', '#71d89a', '#b1e2c1', '#168d45', '#56b876', '#9acdaa', '#378956', '#d7f0df']
      : ['#a78bfa', '#7c3aed', '#c084fc', '#6366f1', '#8b5cf6', '#d946ef', '#4f46e5', '#9333ea'],
  }), [distribution, theme, chartTextColor])

  const topManufacturers = (distribution?.manufacturers ?? []).slice(0, 5)

  const modelOption = useMemo<EChartsOption>(() => {
    const items = (distribution?.models ?? []).slice(0, 10).reverse()
    return {
      backgroundColor: 'transparent',
      grid: { left: 12, right: 30, top: 12, bottom: 12, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: {
        type: 'value',
        axisLabel: { color: chartAxisColor, fontSize: 10 },
        splitLine: { lineStyle: { color: chartGridColor } },
      },
      yAxis: {
        type: 'category',
        data: items.map((item) => item._id.manufacturer + " · " + item._id.model),
        axisLabel: { color: chartTextColor, fontSize: 10, width: 145, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        data: items.map((item) => item.devices),
        barWidth: 13,
        showBackground: true,
        backgroundStyle: { color: chartGridColor, borderRadius: 5 },
        itemStyle: {
          color: theme === 'current' ? '#00c853' : theme === 'netbox' ? '#47b7f0' : '#9870ed',
          borderRadius: 0,
        },
        label: { show: true, position: 'right', color: chartTextColor, fontSize: 10 },
      }],
    }
  }, [distribution, theme, chartAxisColor, chartGridColor, chartTextColor])

  const firmwareOption = useMemo<EChartsOption>(() => {
    const items = (distribution?.firmware ?? []).slice(0, 8).reverse()
    return {
      backgroundColor: 'transparent',
      grid: { left: 10, right: 25, top: 12, bottom: 12, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: {
        type: 'value',
        axisLabel: { color: chartAxisColor, fontSize: 10 },
        splitLine: { lineStyle: { color: chartGridColor } },
      },
      yAxis: {
        type: 'category',
        data: items.map((item) => item._id),
        axisLabel: { color: chartTextColor, fontSize: 10 },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        data: items.map((item) => item.devices),
        barWidth: 12,
        itemStyle: { color: theme === 'current' ? '#00c853' : theme === 'netbox' ? '#68c7ee' : '#6475d9', borderRadius: 0 },
        label: { show: true, position: 'right', color: chartTextColor, fontSize: 10 },
      }],
    }
  }, [distribution, theme, chartAxisColor, chartGridColor, chartTextColor])

  const total = quality?.quality?.total
  const identified = quality?.quality?.firmwareIdentified
  const qualityPercent = typeof total === 'number' && total > 0 && typeof identified === 'number'
    ? Math.round((identified / total) * 100)
    : null
  const systemOption = useMemo<EChartsOption>(() => ({
    backgroundColor: 'transparent',
    color: theme === 'current' ? ['#00c853', '#888888'] : theme === 'netbox' ? ['#47b7f0', '#7fd39a'] : ['#a78bfa', '#38bdf8'],
    grid: { left: 42, right: 18, top: 18, bottom: 30 },
    tooltip: { trigger: 'axis', valueFormatter: (value: unknown) => `${Number(value).toFixed(1)}%` },
    legend: { top: 0, right: 8, textStyle: { color: chartTextColor, fontSize: 10 } },
    xAxis: { type: 'category', boundaryGap: false, data: systemHistory.map(item => item.time), axisLabel: { color: chartAxisColor, fontSize: 9 }, axisLine: { lineStyle: { color: chartGridColor } } },
    yAxis: { type: 'value', min: 0, max: 100, axisLabel: { color: chartAxisColor, fontSize: 9, formatter: '{value}%' }, splitLine: { lineStyle: { color: chartGridColor } } },
    series: [
      { name: 'CPU do servidor', type: 'line', smooth: false, showSymbol: false, connectNulls: false, data: systemHistory.map(item => item.cpu), areaStyle: { opacity: .08 } },
      { name: 'RAM do servidor', type: 'line', smooth: false, showSymbol: false, data: systemHistory.map(item => item.ram), areaStyle: { opacity: .06 } },
    ],
  }), [systemHistory, theme, chartTextColor, chartAxisColor, chartGridColor])

  const updatedLabel = lastUpdate
    ? lastUpdate.toLocaleTimeString('pt-BR', { timeZone: timezone })
    : 'Aguardando consulta'

  if (checkingAuth) {
    return <div className="auth-screen"><div className="auth-card">Verificando sessão segura...</div></div>
  }

  if (!authenticated) {
    return <AuthPage onAuthenticated={() => {
      fetch('/analytics/api/auth/session', { credentials: 'same-origin' })
        .then(r => r.ok ? r.json() : null)
        .then(d => {
          if (!d?.authenticated) return
          const nextRole = d.role || 'viewer'
          const nextDeviceProfile: AccountDeviceProfile = ['atendimento', 'redes', 'gerencia'].includes(d.deviceProfile) ? d.deviceProfile : 'atendimento'
          setMapAllowed(d.mapCanRead===true)
          setUsername(d.username || '')
          setAuthSource(d.authSource === 'genieacs' ? 'genieacs' : 'analytics')
          setRole(nextRole)
          setDeviceProfile(nextDeviceProfile)
          if (nextRole === 'admin') {
            setActiveProfile('supervisao')
            setActivePage('dashboard')
          } else {
            setActiveProfile(uiProfileForAccount(nextDeviceProfile))
            setShowRawData(false)
            if (nextDeviceProfile === 'atendimento') {
              setActivePage('atendimento')
              setSelectedCpeId('')
              setSelectedCpeTab('overview')
            } else setActivePage(nextDeviceProfile === 'redes' ? 'analista' : 'dashboard')
          }
          if (nextRole === 'admin' || nextDeviceProfile === 'redes') {
            const route = parseAnalyticsHash(window.location.hash)
            if (route.page === 'cpes' && route.cpeTab === 'operations') setActivePage('cpes')
            if (route.inventoryKind === 'tasks' || route.inventoryKind === 'faults') setActivePage('inventory')
          }
          setAuthenticated(true)
        })
        .catch(() => {})
    }} />
  }

  return (
    <div data-skin="standard" className={`app-shell design-reset theme-${theme}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><Activity size={23} /></div>
          <div>
            <strong>GenieACS</strong>
            <span>ANALYTICS</span>
          </div>
        </div>

        <div className="side-label">PERFIL: {activeProfile === 'supervisao' ? 'GERÊNCIA' : activeProfile === 'analista' ? 'REDES' : 'ATENDIMENTO'}</div>
        <nav className="side-nav">
          {activeProfile!=='atendimento' && <>
            <button className={`nav-item ${activePage==='dashboard'?'active':''}`} onClick={()=>setActivePage('dashboard')}><LayoutDashboard size={16}/> Dashboard de KPIs</button>
            {activeProfile === 'supervisao' && <button className={`nav-item ${activePage==='general'?'active':''}`} onClick={()=>setActivePage('general')}><Activity size={16}/> Dashboard Geral</button>}
            {activeProfile==='analista' && <button className={`nav-item ${activePage==='analista'?'active':''}`} onClick={()=>setActivePage('analista')}><Server size={16}/> Matriz de firmware</button>}
            <button className={`nav-item ${activePage==='cpes'?'active':''}`} onClick={()=>openManufacturerCpes('')}><Router size={16}/> Dispositivos</button>
            <button className={`nav-item ${activePage==='catalog'?'active':''}`} onClick={()=>setActivePage('catalog')}><Database size={16}/> Catálogo de equipamentos</button>
            {(mapAllowed || role==='admin') && <button className={`nav-item ${activePage==='map'?'active':''}`} onClick={()=>openMap()}><MapPinned size={16}/> Mapa</button>}
            <button className={`nav-item ${activePage==='reports'?'active':''}`} onClick={()=>setActivePage('reports')}><FileBarChart2 size={16}/> Relatórios</button>
            <button className={`nav-item ${activePage==='sessions'?'active':''}`} onClick={()=>setActivePage('sessions')}><UserRound size={16}/> Usuários logados</button>
          </>}
          {canOperate && activeProfile!=='atendimento' && <>
              <div className="side-label secondary-label">OPERAÇÕES GENIEACS</div>
              <button className={`nav-item ${operationsKind==='tasks' && activePage==='inventory' ? 'active' : ''}`} onClick={()=>openInventoryList('tasks','Tarefas')}><Server size={16}/> Tarefas</button>
              <button className={`nav-item ${operationsKind==='faults' && activePage==='inventory' ? 'active' : ''}`} onClick={()=>openInventoryList('faults','Falhas')}><AlertTriangle size={16}/> Falhas</button>
          </>}
          {canOperate && activeProfile!=='atendimento' && <>
            {(activeProfile==='analista' || showRawData) && <>
              <div className="side-label secondary-label">DADOS BRUTOS (MONGO / ACS)</div>
              <button className={`nav-item ${activePage === 'inventory' && inventoryDialog?.kind === 'virtualParameters' ? 'active' : ''}`} onClick={() => openInventoryList('virtualParameters', 'Virtual Parameters')}><Database size={16} /> Virtual Parameters</button>
            </>}
          </>}

          {activeProfile === 'atendimento' && <>
            <button className={`nav-item ${activePage === 'atendimento' ? 'active' : ''}`} onClick={() => setActivePage('atendimento')}><Zap size={16} /> Atendimento Rápido</button>
          </>}
          {role === 'admin' && <>
            <div className="side-label secondary-label">ADMINISTRAÇÃO</div>
            <button className="nav-item" onClick={() => { setAdminInitialTab('services'); setAdminOpen(true) }}><Activity size={16} /> Serviços</button>
            <button className="nav-item" onClick={() => { setAdminInitialTab('settings'); setAdminOpen(true) }}><Settings2 size={16} /> Configurações</button>
          </>}
          <button className="nav-item" onClick={() => setProfileOpen(true)}><UserRound size={16} /> Minha conta</button>
        </nav>

        <div className="sidebar-bottom">
          <div className="connection-card">
            <span className="connection-dot" />
            <div>
              <strong>{dashboard?.inventory ?? '—'} CPEs no inventário</strong>
              <small>GenieACS Analytics</small>
            </div>
          </div>
          <button className="logout-button" onClick={() => void logout()}>
            Sair
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            Analytics <ChevronRight size={14} /> <strong>{activePage === 'catalog' ? 'Catálogo de equipamentos' : activePage === 'sessions' ? 'Usuários logados' : activePage === 'general' ? 'Dashboard Geral' : activePage === 'dashboard' ? 'Dashboard de KPIs' : activePage === 'atendimento' ? 'Atendimento' : activePage === 'analista' ? 'Engenharia de Redes' : activePage === 'cpes' ? selectedCpeId ? selectedCpeTab === 'diagnostic' ? 'Diagnóstico da CPE' : 'Detalhe da CPE' : 'Dispositivos' : activePage === 'reports' ? 'Relatórios' : activePage === 'inventory' ? inventoryDialog?.title : 'Mapa'}</strong>
          </div>
          <div className="topbar-right">
            {role === 'admin' ? <ProfileSelector
              currentProfile={activeProfile}
              onProfileChange={handleProfileChange}
              showRawData={showRawData}
              onToggleRawData={handleToggleRawData}
            /> : <span className="account-profile-badge">PERFIL: {deviceProfile === 'atendimento' ? 'ATENDIMENTO' : deviceProfile === 'redes' ? 'REDES' : 'GERÊNCIA'}</span>}
            <span className="live-status"><span /> ONLINE</span>
            <button className="refresh-button" onClick={() => activePage==='sessions' ? refreshSessions(v=>v+1) : activePage === 'inventory' && inventoryDialog ? void loadInventoryList(inventoryDialog.kind, inventoryList?.page ?? 1, inventorySearch) : void loadDashboard()} disabled={loading || inventoryLoading}>
              <RefreshCw size={15} className={loading || inventoryLoading ? 'spin' : ''} />
              {loading || inventoryLoading ? 'Atualizando' : 'Atualizar'}
            </button>
          </div>
        </header>

        {activePage === 'atendimento' && (
          <section className="page-content">
            <AtendimentoWorkspace username={username} onOpenCpe={(id, tab = 'overview') => { setSelectedCpeId(id); setSelectedCpeTab(tab); setActivePage('cpes') }} />
          </section>
        )}

        {activePage==='sessions' && <SessionList revision={sessionsRevision} timezone={timezone}/>}
        {activePage==='catalog' && <EquipmentCatalog onSave={loadDashboard}/>}
        {activePage === 'analista' && (
          <section className="page-content">
            <AnalistaWorkspace
              firmwareCompliance={dashboard?.matrix}
              onFilterCpes={openManufacturerCpes}
            />
          </section>
        )}

        {(activePage === 'dashboard' || (activePage === 'general' && activeProfile === 'supervisao')) && <section className="page-content dashboard-page" id="overview">
          {error && (
            <div className="error-banner">
              <AlertTriangle size={18} />
              <span>{error}</span>
              <button onClick={() => void loadDashboard()}>Tentar novamente</button>
            </div>
          )}

          {activePage === 'dashboard' && dashboard && <DashboardWidgets data={dashboard} updated={updatedLabel} overview={overview?.inventory}
            onGroup={(dimension,selection)=>setGrouping({dimension,selection})}
            onOpen={()=>openManufacturerCpes('')} canOperate={canOperate}
            onList={kind=>openInventoryList(kind,inventoryTitles[kind])} />}
          {activePage === 'general' && dashboard?.general && <>
          <h2>Dashboard Geral</h2>
          <DashboardLayout skin="standard" inventory={<>
          <div className="section-caption gaos-section-caption"><span>INVENTÁRIO</span><i /></div>
          <div className="dashboard-kpis gaos-kpi-grid">
            <StatCard className="stat-card-devices" icon={<Wifi />} label="CPEs identificadas" value={cpeInventoryCount} accent="purple" loading={loading} detail="Abrir inventário" onClick={() => openManufacturerCpes('')} />
            <StatCard icon={<Server />} label="Tarefas" disabled={!canOperate} value={overview?.inventory.tasks} accent="blue" loading={loading} detail="Ver fila GenieACS" onClick={() => openInventoryList('tasks', 'Tarefas')} />
            <StatCard icon={<AlertTriangle />} label="Falhas" disabled={!canOperate} value={overview?.inventory.faults} accent="orange" loading={loading} detail="Ver falhas reportadas" onClick={() => openInventoryList('faults', 'Falhas')} />
            <StatCard icon={<Zap />} label="Virtual Parameters" value={overview?.inventory.virtualParameters} accent="pink" loading={loading} detail="Ver parâmetros virtuais" onClick={() => openInventoryList('virtualParameters', 'Lista de Virtual Parameters')} />
          </div>

          <section className="lifecycle-summary gaos-lifecycle" aria-label="Resumo do ciclo de vida das CPEs">
            <div className="section-caption"><span>CICLO DE VIDA DAS CPEs</span><i /></div>
            <div className="lifecycle-summary-grid">
              <LifecycleMetric label="Online pelo último Inform" value={lifecycleSummary?.online} detail={lifecycleSummary?.tracked == null ? 'Total acompanhado indisponível' : `de ${numberFormat.format(lifecycleSummary.tracked)} acompanhadas`} tone="online" loading={loading} />
              <LifecycleMetric label="Abandonadas" value={lifecycleSummary?.abandoned} detail={`Sem comunicação há mais de ${lifecycleSummary?.abandonmentDays ?? 7} dias`} tone="abandoned" loading={loading} />
              <LifecycleMetric label="Arquivadas" value={lifecycleSummary?.archived} detail={`Ausência de inventário por mais de ${lifecycleSummary?.archiveDays ?? 30} dias`} tone="archived" loading={loading} />
            </div>
            <p className="lifecycle-summary-note">Resumo do inventário e do histórico PostgreSQL. A classificação depende dos Inform recebidos pela CPE e da coleta read-only do inventário.</p>
          </section>
          </>} telemetry={<>
          <section className="panel stability-panel" aria-label="Estabilidade global do parque de CPEs">
            <PanelHeader title="Estabilidade do parque" subtitle="Uptime reportado e reinicializações detectadas nos últimos 7 dias" />
            <div className="fleet-stability">
              <label>Fabricante do índice
                <select value={stability.manufacturer} onChange={event => setStabilityManufacturer(event.target.value)}>
                  <option value="">Todos os fabricantes</option>
                  {stability.options.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <strong>Índice de estabilidade · Uptime &gt; 24 h</strong>
              {stability.percent === null ? <span>Sem dados para calcular o índice</span> : <>
                <span>{stability.percent.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% · {stability.stable} de {stability.tracked} CPEs avaliadas</span>
                <progress aria-label="Percentual de CPEs com uptime superior a 24 horas" max={100} value={stability.percent} />
              </>}
              {stability.total > 0 && <small>Cobertura de {stability.tracked} em {stability.total} CPEs · {stability.total - stability.tracked} sem amostra recente.</small>}
            </div>
            <div className="stability-kpis">
              <article><span>Uptime médio recente</span><strong>{uptimeFormat(stabilitySummary?.averageUptimeSeconds)}</strong><small>{stabilitySummary?.uptimeTracked == null ? 'Amostras indisponíveis' : `${numberFormat.format(stabilitySummary.uptimeTracked)} CPEs com amostra válida`}</small></article>
              <article><span>Reinicializações detectadas</span><strong>{stabilitySummary?.rebootCount7d == null ? '—' : numberFormat.format(stabilitySummary.rebootCount7d)}</strong><small>{stabilitySummary?.devicesRebooted7d == null ? 'CPEs afetadas indisponíveis' : `Em ${numberFormat.format(stabilitySummary.devicesRebooted7d)} CPEs nos últimos 7 dias`}</small></article>
            </div>
            <div className="stability-models">
              <h3>Fabricantes e modelos com mais reinicializações</h3>
              {stabilitySummary?.modelsWithMostReboots.length ? <div className="stability-model-table"><div className="stability-model-row stability-model-head"><span>Fabricante / modelo</span><span>CPEs</span><span>Reboots</span></div>{stabilitySummary.modelsWithMostReboots.map(item => <div className="stability-model-row" key={`${item.manufacturer}-${item.model}`}><span><strong>{item.model}</strong><small>{item.manufacturer}</small></span><span>{numberFormat.format(item.devices)}</span><strong>{numberFormat.format(item.rebootCount)}</strong></div>)}</div> : <p className="stability-empty">Nenhuma reinicialização foi detectada no período. A comparação começa quando houver duas amostras recentes de uptime por CPE.</p>}
            </div>
            <p className="stability-note">Amostragem a cada {stabilitySummary?.sampleIntervalMinutes ?? 50} minutos. O resultado usa somente o uptime informado pela CPE; modelos sem esse parâmetro ficam fora do uptime médio e não recebem eventos estimados.</p>
          </section>

          <section className="panel wifi-park-panel" aria-label="Qualidade global do Wi-Fi">
            <PanelHeader title="Sinal Wi-Fi do parque" subtitle={wifiSummary?.observationWindowMinutes == null ? 'Janela de observação indisponível' : `Clientes Wi-Fi observados nos últimos ${wifiSummary.observationWindowMinutes} minutos`} />
            <div className="wifi-park-kpis">
              <article><span>RSSI médio</span><strong>{wifiSummary?.averageRssiDbm == null ? 'Sem amostras dBm' : `${numberFormat.format(wifiSummary.averageRssiDbm)} dBm`}</strong><small>{wifiSummary?.clientsWithRssiDbm == null ? 'Contagem indisponível' : `${numberFormat.format(wifiSummary.clientsWithRssiDbm)} clientes com RSSI em dBm`}</small></article>
              <article><span>Sinal fraco</span><strong>{wifiSummary?.weakSignalClients == null ? '—' : numberFormat.format(wifiSummary.weakSignalClients)}</strong><small>Clientes com RSSI ≤ −71 dBm</small></article>
              <article><span>Clientes observados</span><strong>{wifiSummary?.clientsObserved == null ? '—' : numberFormat.format(wifiSummary.clientsObserved)}</strong><small>{wifiSummary?.cpesWithWifiClients == null ? 'CPEs observadas indisponíveis' : `Em ${numberFormat.format(wifiSummary.cpesWithWifiClients)} CPEs`}</small></article>
            </div>
            <p className="wifi-park-note">Média calculada apenas com valores entre −100 e −1 dBm. Valores positivos de SignalStrength podem representar percentual e ficam fora da média; o painel não converte nem estima unidades.</p>
          </section>

          </>} />
          <div className="charts-grid gaos-chart-grid" id="manufacturers">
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
                  <div className="panel-foot">Clique em uma fatia para abrir o inventário filtrado por fabricante.</div>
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

          <div className="lower-grid gaos-analysis-grid" id="firmware">
            <section className="panel firmware-panel">
              <PanelHeader title="Firmware por fabricante" subtitle="Guia rápido — cinco principais fabricantes" />
              <div className="manufacturer-shortcuts" aria-label="Principais fabricantes">
                {topManufacturers.map((item, index) => <button type="button" key={item._id} onClick={() => openManufacturerCpes(item._id)}><span>{String(index + 1).padStart(2, '0')}</span><strong>{item._id}</strong><small>{numberFormat.format(item.devices)} CPEs · filtrar lista</small><ChevronRight size={15} /></button>)}
                {!topManufacturers.length && <p>Fabricantes ainda não identificados.</p>}
              </div>
              {distribution?.firmware.length ? (
                <><div className="firmware-chart-heading">Versões mais comuns no inventário</div><ReactECharts option={firmwareOption} style={{ height: 210, width: '100%' }} /></>
              ) : <EmptyChart loading={loading} />}
              <div className="firmware-compliance">
                <div className="firmware-compliance-heading"><div><h3>Conformidade recomendada</h3><p>Versão esperada configurada por fabricante, modelo e revisão</p></div><strong>{firmwareCompliance?.compliancePercent == null ? '—' : `${firmwareCompliance.compliancePercent}%`}</strong></div>
                <div className="firmware-compliance-kpis"><span><b>{firmwareCompliance?.compliantDevices == null ? '—' : numberFormat.format(firmwareCompliance.compliantDevices)}</b> conformes</span><span><b>{firmwareCompliance?.nonCompliantDevices == null ? '—' : numberFormat.format(firmwareCompliance.nonCompliantDevices)}</b> fora da recomendação</span><span><b>{numberFormat.format(firmwareCompliance?.configuredDevices ?? 0)}</b> CPEs cobertas</span></div>
                {!firmwareCompliance?.configuredModels ? <p className="firmware-compliance-empty">Configure a versão recomendada por modelo em Administração → Firmware. A comparação usa o firmware da última coleta.</p> : <div className="firmware-compliance-rows">{firmwareCompliance.models.filter(item => item.recommendedFirmware && item.evaluated).slice(0, 6).map(item => <article key={`${item.manufacturer}-${item.model}-${item.hardware}`}><span><strong>{item.model}</strong><small>{item.manufacturer} · {item.hardware} · esperado {item.recommendedFirmware}</small></span><b>{numberFormat.format(item.compliantDevices)} / {numberFormat.format(item.evaluated)}</b></article>)}</div>}
              </div>
            </section>

            <section className="panel quality-panel" id="quality">
              <PanelHeader title="Qualidade do inventário" subtitle="Cobertura dos campos principais" />
              <div className="quality-score">
                <div className="quality-ring">
                  <strong>{qualityPercent == null ? '—' : `${qualityPercent}%`}</strong>
                  <span>COBERTURA</span>
                </div>
                <div className="quality-description">
                  <div className="quality-good"><CheckCircle2 size={16} /> Inventário identificado</div>
                  <p>{identified == null || total == null ? 'Dados de qualidade indisponíveis.' : `${numberFormat.format(identified)} de ${numberFormat.format(total)} dispositivos com firmware identificado.`}</p>
                </div>
              </div>
              <div className="quality-list">
                <QualityRow label="Fabricante" value={quality?.quality?.manufacturerIdentified} total={total} />
                <QualityRow label="Modelo" value={quality?.quality?.modelIdentified} total={total} />
                <QualityRow label="Firmware" value={quality?.quality?.firmwareIdentified} total={total} />
                <QualityRow label="Último inform" value={quality?.quality?.lastInformPresent} total={total} />
              </div>
            </section>
          </div>

          </>}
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
            <span>{appName} · MongoDB e PostgreSQL</span>
          </footer>
        </section>}

        {(activePage === 'cpes' || activePage === 'map') && <CpeWorkspace
          key={listRevision}
          technical={activeProfile!=='atendimento'} canOperate={canOperate} timeZone={timezone}
          view={activePage}
          role={role}
          filters={context}
          onFilterChange={(manufacturer, model) => setContext({ manufacturer, model, focus: '' })}
          selectedCpeId={selectedCpeId}
          mapFocusId={context.focus}
          selectedCpeTab={selectedCpeTab}
          onSelectCpe={id => { setSelectedCpeId(id); setSelectedCpeTab('overview') }}
          onCpeTabChange={setSelectedCpeTab}
          onOpenMap={openMap}
          onOpenCpe={id => { setSelectedCpeId(id); setSelectedCpeTab('overview'); setActivePage('cpes') }}
        />}

        {activePage === 'inventory' && inventoryDialog && <section className="page-content inventory-page">
          <div className="inventory-page-heading"><div className="cpe-breadcrumbs"><span>GenieACS</span><ChevronRight size={14} /><strong>Operação</strong><ChevronRight size={14} /><strong>{inventoryDialog.title}</strong></div><div className="page-heading"><div><div className="eyebrow">DADOS OPERACIONAIS</div><h1>{inventoryDialog.title}</h1><p>{operationsKind ? 'Fila do GenieACS e origem dos comandos.' : 'Consulta do inventário GenieACS.'}</p></div>{!operationsKind && <strong className="inventory-page-count">{numberFormat.format(inventoryList?.total ?? 0)} registros</strong>}</div></div>
          <nav className="inventory-type-nav" aria-label="Listas GenieACS">
            {([['devices', 'CPEs'], ['tasks', 'Tarefas'], ['faults', 'Falhas'], ['virtualParameters', 'Virtual Parameters']] as const).filter(([kind])=>canOperate || !['tasks','faults'].includes(kind)).map(([kind, label]) => <button key={kind} type="button" className={inventoryDialog.kind === kind ? 'active' : ''} onClick={() => openInventoryList(kind, `Lista de ${label}`)}>{label}</button>)}
          </nav>
          {operationsKind ? canOperate ? <NbiInventory key={operationsKind} kind={operationsKind} timeZone={timezone} revision={operationsRevision}
            open={id=>{setSelectedCpeId(id);setSelectedCpeTab('operations');setActivePage('cpes')}}/> : <p>Acesso restrito.</p> :
          <section className="panel inventory-page-panel">
            {inventoryDialog.kind === 'devices' && <SerialWarning />}
            <form className="inventory-search" onSubmit={event => { event.preventDefault(); void loadInventoryList(inventoryDialog.kind, 1, inventorySearch) }}>
              <Search size={17} /><input value={inventorySearch} onChange={event => setInventorySearch(event.target.value)} placeholder={inventoryDialog.kind === 'devices' ? 'Buscar por ID, fabricante ou modelo' : 'Buscar na lista'} aria-label="Buscar na lista" />
              <button type="submit" disabled={inventoryLoading}>Buscar</button>
            </form>
            {inventoryError && <div className="error-banner">{inventoryError}</div>}
            <div className="inventory-list-status"><span>{inventoryLoading ? 'Consultando GenieACS…' : `${numberFormat.format(inventoryList?.total ?? 0)} registros encontrados`}</span><small>{inventoryList ? `Exibindo ${inventoryList.items.length} registros · página ${inventoryList.page} de ${Math.max(1, inventoryList.pages)}` : 'Busca limitada aos campos permitidos'}</small></div>
            <div className="inventory-table-wrap"><table className="inventory-table"><thead><tr><th>{inventoryDialog.kind === 'tasks' ? 'Task' : inventoryDialog.kind === 'faults' ? 'Falha' : inventoryDialog.kind === 'virtualParameters' ? 'Parâmetro virtual' : 'CPE'}</th><th>Associação</th><th>Detalhes</th><th>Ação</th></tr></thead><tbody>
              {inventoryList?.items.map(item => <tr key={item.id}><td><strong>{item.title}</strong><small>{item.id}</small></td><td>{item.subtitle || 'Não informado'}</td><td>{item.meta || 'Sem detalhes adicionais'}</td><td>{inventoryDialog.kind === 'devices' ? <button type="button" className="inventory-open-link" onClick={() => { setSelectedCpeId(item.id); setSelectedCpeTab('overview'); setActivePage('cpes') }}>Abrir ficha <ChevronRight size={14} /></button> : inventoryDialog.kind==='virtualParameters' && canOperate ? <VirtualParameter id={item.id}/> : <span className="inventory-readonly-label">Somente leitura</span>}</td></tr>)}
              {!inventoryLoading && !inventoryError && inventoryList?.items.length === 0 && <tr><td className="inventory-empty" colSpan={4}>Nenhum registro corresponde à busca.</td></tr>}
              {inventoryLoading && !inventoryList && <tr><td className="inventory-empty" colSpan={4}>Carregando registros…</td></tr>}
            </tbody></table></div>
            <footer className="inventory-pagination"><span>Página {inventoryList?.page ?? 1} de {Math.max(1, inventoryList?.pages ?? 1)}</span><div>
              <button type="button" disabled={inventoryLoading || !inventoryList || inventoryList.page <= 1} onClick={() => void loadInventoryList(inventoryDialog.kind, inventoryList!.page - 1, inventorySearch)}>Anterior</button>
              <button type="button" disabled={inventoryLoading || !inventoryList || inventoryList.page >= inventoryList.pages} onClick={() => void loadInventoryList(inventoryDialog.kind, inventoryList!.page + 1, inventorySearch)}>Próxima</button>
            </div></footer>
          </section>}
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
                  <p>Origem do login: <strong>{authSource === 'genieacs' ? 'GenieACS' : 'Analytics · PostgreSQL'}</strong></p>
                </div>
                <button type="button" className="profile-close"
                  onClick={() => setProfileOpen(false)} aria-label="Fechar"><X size={19} /></button>
              </div>
              {authSource === 'genieacs' ? (
                <div className="profile-form">
                  <h3>Senha gerenciada pelo GenieACS</h3>
                  <p className="profile-hint">Para alterar esta senha, use a interface do GenieACS. O Analytics não grava credenciais no banco ACS.</p>
                  <div className="profile-actions">
                    <button type="button" className="profile-cancel" onClick={() => setProfileOpen(false)}>Fechar</button>
                  </div>
                </div>
              ) : (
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
              )}
            </section>
          </div>
        )}
        {adminOpen && <AdminPanel initialTab={adminInitialTab} onClose={() => {
          setAdminOpen(false); setListRevision(n=>n+1)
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
  icon, label, value, accent, loading, detail, onClick, className = '', disabled = false,
}: {
  icon: React.ReactNode
  label: string
  value?: number
  accent: string
  loading: boolean
  detail: string
  onClick: () => void
  className?: string
  disabled?: boolean
}) {
  return (
    <button disabled={disabled} type="button" className={`stat-card ${className}`} onClick={onClick} aria-label={`${label}: ${numberFormat.format(value ?? 0)}. ${detail}`}>
      <div className={`stat-icon ${accent}`}>{icon}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{loading && value === undefined ? '—' : numberFormat.format(value ?? 0)}</div>
      <div className="stat-detail">{detail}</div>
      {!disabled && <span className="stat-open-hint">Abrir lista <ChevronRight size={13} /></span>}
    </button>
  )
}

function EmptyChart({ loading }: { loading: boolean }) {
  return <div className="empty-chart">{loading ? 'Carregando dados...' : 'Nenhum dado disponível'}</div>
}

function QualityRow({ label, value, total }: { label: string; value?: number; total?: number }) {
  const percent = total != null && total > 0 && value !== undefined ? Math.round((value / total) * 100) : null
  return (
    <div className="quality-row">
      <div className="quality-row-head">
        <span>{label}</span>
        <strong>{percent == null ? '—' : `${percent}%`}</strong>
      </div>
      {percent != null && <div className="progress-track"><div className="progress-fill" style={{ width: `${percent}%` }} /></div>}
    </div>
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

function SessionList({revision,timezone}:{revision:number;timezone:string}) {
  const [users,setUsers]=useState<{username:string;source:string;profile:string;connections:number;since:number;lastSeen:number}[]>([])
  const [error,setError]=useState('')
  useEffect(()=>{
    const controller=new AbortController()
    async function load() {
      try {
        const res=await fetch('/analytics/api/sessions',{signal:controller.signal})
        if(!res.ok) throw new Error()
        setUsers((await res.json()).users)
        setError('')
      } catch { if(!controller.signal.aborted){ setUsers([]); setError('Falha ao consultar as sessões.') } }
    }
    void load()
    const timer=setInterval(load,60000)
    return ()=>{clearInterval(timer);controller.abort()}
  },[revision])
  const date=(ms:number)=>new Date(ms).toLocaleString('pt-BR',{timeZone:timezone})
  return <section className="page-content"><div className="page-heading"><div><h1>Usuários logados</h1>
    <p>Sessões válidas nesta API. A última consulta inclui atualizações automáticas.</p></div></div>
    {error && <p role="alert">{error}</p>}
    <div className="admin-table-wrap"><table><thead><tr>{['Usuário','Origem','Perfil','Sessões','Desde','Última consulta'].map(label=><th key={label}>{label}</th>)}</tr></thead>
      <tbody>{users.map(u=><tr key={u.source+u.username}><td>{u.username}</td><td>{u.source}</td><td>{u.profile}</td><td>{u.connections}</td><td>{date(u.since)}</td><td>{date(u.lastSeen)}</td></tr>)}</tbody>
    </table></div></section>
}

export default App

function VirtualParameter({id}:{id:string}) {
  const [text,setText]=useState('')
  return <details onToggle={async e=>{
    if (!e.currentTarget.open || text) return
    try {
      const response=await fetch('/analytics/api/virtual-parameters/'+encodeURIComponent(id),{cache:'no-store'})
      if (!response.ok) throw Error()
      const result=await response.json()
      setText((result.script || 'Sem código reportado.')+(result.truncated?'\n… Exibição limitada a 128 mil caracteres.':''))
    } catch { setText('Não foi possível consultar o parâmetro.') }
  }}>
    <summary style={{cursor:'pointer'}}>Código · somente leitura</summary>
    <pre style={{maxWidth:'min(52vw,700px)',maxHeight:400,overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{text || 'Consultando…'}</pre>
  </details>
}
