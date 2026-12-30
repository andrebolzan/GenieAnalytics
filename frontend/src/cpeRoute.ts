export const dimensions = {manufacturer:'Fabricante reportado',model:'Modelo técnico',brand:'Marca comercial',
  commercialModel:'Modelo comercial',platform:'Plataforma de hardware',groups:'Grupos',labels:'Tags do Analytics'};

export function readCpeContext(hash: string) {
  const [path, query] = hash.split('?')
  const params = new URLSearchParams(query)
  const manufacturer = params.get('manufacturer') || ''
  return {
    manufacturer,
    model: manufacturer ? params.get('model') || '' : '',
    focus: path === '#/map' ? params.get('focus') || '' : '',
  }
}

export function cpeHash(id: string, tab: string, manufacturer: string, model: string, mapFocus?: string) {
  const path = mapFocus !== undefined ? '#/map' : id ? `#/cpe/${encodeURIComponent(id)}/${tab}` : '#/cpes'
  const params = new URLSearchParams()
  if (manufacturer) params.set('manufacturer', manufacturer)
  if (manufacturer && model) params.set('model', model)
  if (mapFocus) params.set('focus', mapFocus)
  return params.size ? `${path}?${params}` : path
}

export type InventoryKind = 'devices' | 'tasks' | 'faults' | 'virtualParameters'
export type MainPage = 'general' | 'catalog' | 'sessions' | 'dashboard' | 'cpes' | 'map' | 'inventory' | 'reports' | 'atendimento' | 'analista'
const cpeTabs = new Set(['overview', 'telemetry', 'wifi-analysis', 'local-network', 'diagnostic', 'history', 'configuration', 'logins', 'neighbors', 'ids', 'operations'])

export function parseAnalyticsHash(hash: string) {
  const parts = hash.split('?')[0].replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts[0] === 'general' || parts[0] === 'catalog' || parts[0] === 'sessions') return {page:parts[0] as MainPage,cpeId:'',cpeTab:'overview',inventoryKind:null}
  if (parts[0] === 'atendimento') return { page: 'atendimento' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null as InventoryKind | null }
  if (parts[0] === 'analista') return { page: 'analista' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null as InventoryKind | null }
  if (parts[0] === 'cpe' && parts[1]) {
    let id = parts[1]
    try { id = decodeURIComponent(id) } catch { /* hash inválido cai no identificador literal */ }
    const legacyTab = parts[2] === 'clients' || parts[2] === 'wifi' ? 'local-network' : parts[2] === 'reboots' ? 'history' : parts[2] === 'timeline' ? 'wifi-analysis' : parts[2]
    return { page: 'cpes' as MainPage, cpeId: id, cpeTab: cpeTabs.has(legacyTab) ? legacyTab : 'overview', inventoryKind: null as InventoryKind | null }
  }
  if (parts[0] === 'inventory' && ['devices', 'tasks', 'faults', 'virtualParameters'].includes(parts[1])) {
    return { page: 'inventory' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: parts[1] as InventoryKind }
  }
  if (parts[0] === 'cpes') return { page: 'cpes' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null }
  if (parts[0] === 'map') return { page: 'map' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null }
  if (parts[0] === 'reports') return { page: 'reports' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null }
  return { page: 'dashboard' as MainPage, cpeId: '', cpeTab: 'overview', inventoryKind: null }
}
