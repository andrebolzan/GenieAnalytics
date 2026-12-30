import { reportedValue, reportedAt, channelLabels, type ReportedTelemetry } from '../cpeDisplay'
import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Cable,
  CheckCircle2,
  CircleHelp,
  Clock3,
  ExternalLink,
  MonitorSmartphone,
  Router,
  Search,
  Wifi
} from 'lucide-react';
import './AtendimentoWorkspace.css';

interface InventoryCpe {
  id: string;
  serial?: string;
  manufacturer?: string;
  model?: string;
  firmware?: string;
  login?: string;
  lastInform?: string;
}

interface QuickDiagnostic extends ReportedTelemetry {
  status?: 'recent' | 'stale' | 'unknown';
  ageMinutes?: number | null;
  staleAfterMinutes?: number;
  lastInform?: string | null;
  opticalRxDbm?: number | null;
  uptime?: string | number | null;
  login?: string | null;
  wanIp?: string | null;
  dnsServers?: string[];
  wifiClientCount?: number;
  neighborCount?: number;
  error?: string;
}

interface InventoryResponse {
  items?: InventoryCpe[];
  total?: number;
  moreResults?: boolean;
  error?: string;
}

interface WifiSignalClient {
  recentlyObserved?: boolean;
  active?: boolean | null;
  wifi?: boolean;
  connectionType?: string;
  rssi?: number | null;
}

interface AtendimentoWorkspaceProps {
  onOpenCpe: (id: string, tab?: string) => void;
  username: string;
}

function formatInform(value?: string | null) {
  if (!value) return 'Não informado';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Não informado' : date.toLocaleString('pt-BR');
}

function formatUptime(value?: string | number | null) {
  if (value == null || value === '') return 'Não informado';
  if (typeof value === 'string' && !/^\d+(\.\d+)?$/.test(value)) return value;
  const seconds = Number(value);
  if (!Number.isFinite(seconds)) return 'Não informado';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days} d ${hours} h` : `${hours} h ${minutes} min`;
}

function verdictFor(diagnostic: QuickDiagnostic | null) {
  if (!diagnostic) {
    return {
      kind: 'unknown',
      title: 'Aguardando dados da CPE',
      description: 'Localize o assinante pelo login PPPoE para consultar o estado reportado ao GenieACS.'
    };
  }

  if (diagnostic.opticalEnabled && diagnostic.opticalRxDbm != null && diagnostic.opticalRxDbm <= -27) {
    return {
      kind: 'critical',
      title: 'RX óptico em faixa crítica',
      description: `A CPE reportou ${diagnostic.opticalRxDbm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dBm. Verifique o sinal óptico antes de atribuir a falha ao Wi-Fi ou aos dispositivos do assinante.`
    };
  }

  if (diagnostic.opticalEnabled && diagnostic.opticalRxDbm != null && diagnostic.opticalRxDbm <= -25) {
    return {
      kind: 'attention',
      title: 'RX óptico requer atenção',
      description: `A CPE reportou ${diagnostic.opticalRxDbm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dBm. Considere esse valor durante a triagem da conexão.`
    };
  }

  if (diagnostic.status === 'stale') {
    return {
      kind: 'attention',
      title: 'Sem comunicação recente com a CPE',
      description: `O último Inform foi recebido há ${diagnostic.ageMinutes ?? '—'} min, acima do limite de ${diagnostic.staleAfterMinutes ?? 180} min. Isso indica ausência de contato recente com o GenieACS; confirme energia, enlace e conectividade com o assinante.`
    };
  }

  if (diagnostic.status === 'recent') {
    return {
      kind: 'healthy',
      title: 'CPE reportou recentemente',
      description: `Último Inform recebido há ${diagnostic.ageMinutes ?? '—'} min. O contato recente confirma comunicação com o GenieACS, mas não mede sozinho a qualidade da internet no local.`
    };
  }

  return {
    kind: 'unknown',
    title: 'Dados insuficientes para concluir',
    description: 'Não há horário de Inform válido para confirmar o estado atual da CPE. Os campos abaixo mostram somente os dados que o equipamento reportou.'
  };
}

export default function AtendimentoWorkspace({ onOpenCpe, username }: AtendimentoWorkspaceProps) {
  const recentStorageKey = `genieanalytics.atendimento.recent-logins:${username || 'unknown'}`;
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [searchRevision, setSearchRevision] = useState(0);
  const [items, setItems] = useState<InventoryCpe[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [moreResults, setMoreResults] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCpe, setSelectedCpe] = useState<InventoryCpe | null>(null);
  const [recentLogins, setRecentLogins] = useState<string[]>([]);
  const [diagnostic, setDiagnostic] = useState<QuickDiagnostic | null>(null);
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState('');
  const [wifiClients, setWifiClients] = useState<WifiSignalClient[]>([]);
  const [wifiClientsLoading, setWifiClientsLoading] = useState(false);
  const [wifiClientsError, setWifiClientsError] = useState(false);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(recentStorageKey) || '[]');
      setRecentLogins(Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string').slice(0, 3) : []);
    } catch {
      setRecentLogins([]);
    }
  }, [recentStorageKey]);

  useEffect(() => {
    const controller = new AbortController();
    if (!submittedSearch) {
      setItems([]);
      setTotal(0);
      setMoreResults(false);
      setLoading(false);
      setError(null);
      return () => controller.abort();
    }

    const query = new URLSearchParams({ login: submittedSearch });
    setLoading(true);
    setError(null);
    fetch(`/analytics/api/atendimento/cpes?${query}`, {
      credentials: 'same-origin',
      signal: controller.signal
    }).then(async response => {
      const body = await response.json() as InventoryResponse;
      if (!response.ok) throw new Error(body.error || 'Não foi possível consultar o inventário.');
      const found = Array.isArray(body.items) ? body.items : [];
      setItems(found);
      setTotal(typeof body.total === 'number' ? body.total : found.length);
      setMoreResults(body.moreResults === true);
      if (found.length > 0) {
        setDiagnostic(null);
        setDiagnosticError('');
        setSelectedCpe(found[0]);
      } else {
        setSelectedCpe(null);
      }
    }).catch(reason => {
      if (reason instanceof Error && reason.name === 'AbortError') return;
      setItems([]);
      setTotal(null);
      setMoreResults(false);
      setSelectedCpe(null);
      setError(reason instanceof Error ? reason.message : 'Não foi possível consultar o inventário.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });

    return () => controller.abort();
  }, [submittedSearch, searchRevision]);

  useEffect(() => {
    if (!selectedCpe) {
      setDiagnostic(null);
      setDiagnosticError('');
      setDiagnosticLoading(false);
      setWifiClients([]);
      setWifiClientsLoading(false);
      setWifiClientsError(false);
      return;
    }

    const controller = new AbortController();
    const serial = selectedCpe.serial || selectedCpe.id;
    setDiagnostic(null);
    setDiagnosticError('');
    setDiagnosticLoading(true);
    fetch(`/analytics/api/cpes/${encodeURIComponent(serial)}/diagnostic`, {
      credentials: 'same-origin',
      signal: controller.signal
    }).then(async response => {
      const body = await response.json() as QuickDiagnostic;
      if (!response.ok) throw new Error(body.error || 'Não foi possível carregar o diagnóstico rápido.');
      setDiagnostic(body);
    }).catch(reason => {
      if (reason instanceof Error && reason.name === 'AbortError') return;
      setDiagnosticError(reason instanceof Error ? reason.message : 'Não foi possível carregar o diagnóstico rápido.');
    }).finally(() => {
      if (!controller.signal.aborted) setDiagnosticLoading(false);
    });
    return () => controller.abort();
  }, [selectedCpe]);

  useEffect(() => {
    if (!selectedCpe) return;
    const controller = new AbortController();
    const serial = selectedCpe.serial || selectedCpe.id;
    setWifiClients([]);
    setWifiClientsLoading(true);
    setWifiClientsError(false);
    fetch(`/analytics/api/cpes/${encodeURIComponent(serial)}/clients`, {
      credentials: 'same-origin',
      signal: controller.signal
    }).then(async response => {
      const body = await response.json() as { items?: WifiSignalClient[]; error?: string };
      if (!response.ok) throw new Error(body.error || 'Não foi possível consultar os clientes Wi-Fi.');
      setWifiClients(Array.isArray(body.items) ? body.items : []);
    }).catch(reason => {
      if (reason instanceof Error && reason.name === 'AbortError') return;
      setWifiClientsError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setWifiClientsLoading(false);
    });
    return () => controller.abort();
  }, [selectedCpe]);

  function consultLogin(value: string) {
    const login = value.trim();
    if (!login) return;
    setSearch(login);
    const nextRecent = [login, ...recentLogins.filter(item => item.toLocaleLowerCase() !== login.toLocaleLowerCase())].slice(0, 3);
    setRecentLogins(nextRecent);
    try { localStorage.setItem(recentStorageKey, JSON.stringify(nextRecent)); } catch {}
    setSelectedCpe(null);
    setDiagnostic(null);
    setDiagnosticError('');
    setItems([]);
    setTotal(0);
    setMoreResults(false);
    setError(null);
    setLoading(true);
    setSubmittedSearch(login);
    setSearchRevision(revision => revision + 1);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    consultLogin(search);
  }

  function selectCpe(item: InventoryCpe) {
    setDiagnostic(null);
    setDiagnosticError('');
    setSelectedCpe(item);
  }

  const verdict = verdictFor(diagnostic);
  const serial = selectedCpe?.serial || selectedCpe?.id || '';
  const observedWifiSignals = wifiClients.flatMap(client => {
    const isWifi = client.wifi === true || /wi-?fi|wireless/i.test(client.connectionType || '');
    return isWifi && client.active !== false && client.recentlyObserved !== false && typeof client.rssi === 'number' && Number.isFinite(client.rssi) && client.rssi >= -100 && client.rssi < 0 ? [client.rssi] : [];
  });
  const weakestWifiSignal = observedWifiSignals.length ? Math.min(...observedWifiSignals) : null;

  return (
    <div className="atendimento-workspace">
      <header className="atendimento-page-heading">
        <span>PERFIL ATENDIMENTO · TRIAGEM NÍVEL 1</span>
        <h1>Diagnóstico Rápido de Atendimento</h1>
        <p>Triagem Nível 1 &amp; Diagnóstico Conclusivo</p>
      </header>

      <form className="atendimento-search-bar" onSubmit={submit}>
        <div className="search-input-wrap">
          <Search className="search-icon" size={19} aria-hidden="true" />
          <input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Informe o login PPPoE completo do assinante"
            aria-label="Buscar assinante pelo login PPPoE completo"
            autoComplete="off"
            required
          />
          <button type="submit" disabled={loading}>
            {loading ? 'Consultando…' : 'Buscar assinante'}
          </button>
        </div>
        <p>A consulta procura correspondência exata pelo login e mostra somente as CPEs encontradas para esse assinante.</p>
        {recentLogins.length > 0 && <div className="atendimento-recent-logins">
          <span>Últimos logins consultados</span>
          {recentLogins.map(login => <button key={login} type="button" onClick={() => consultLogin(login)}>{login}</button>)}
        </div>}
      </form>

      {error && <div className="atendimento-message error" role="alert">{error}</div>}
      {!loading && !error && submittedSearch && items.length === 0 && (
        <div className="atendimento-message empty" role="status">Nenhuma CPE encontrada para o login informado.</div>
      )}

      {items.length > 0 && (
        <section className="atendimento-matches" aria-label="CPEs encontradas para o login">
          <div className="atendimento-client-chips">
            {items.map(item => (
              <button
                type="button"
                className={`atendimento-client-chip ${selectedCpe?.id === item.id ? 'selected' : ''}`}
                key={item.id}
                aria-pressed={selectedCpe?.id === item.id}
                onClick={() => selectCpe(item)}
              >
                <span className="atendimento-chip-dot" aria-hidden="true" />
                <strong>{item.login || submittedSearch}</strong>
                <small>{[item.manufacturer, item.model].filter(Boolean).join(' · ') || item.serial || item.id}</small>
              </button>
            ))}
          </div>
          {moreResults && <p className="atendimento-more-results">Exibindo {items.length} correspondências para este login.</p>}
          {total != null && total > 1 && <span className="atendimento-match-count">{total} CPEs encontradas</span>}
        </section>
      )}

      {selectedCpe ? (
        <section className="atendimento-home-results">
          <article className={`atendimento-verdict-card ${diagnostic ? verdict.kind : 'unknown'}`}>
            <div className="atendimento-verdict-main">
              <div className="atendimento-verdict-tag"><Activity size={15} /> Veredito da Análise de Dados</div>
              {diagnosticLoading && <><h2>Analisando os dados</h2><p>Consultando o último estado reportado pela CPE…</p></>}
              {diagnosticError && <><h2>Não foi possível concluir a análise</h2><p>{diagnosticError}</p></>}
              {diagnostic && <><h2>{verdict.title}</h2><p>{verdict.description}</p></>}
              <div className="atendimento-device-meta">
                <span>{diagnostic?.login || selectedCpe.login || 'Login não informado'}</span>
                <i aria-hidden="true">·</i>
                <span>{[selectedCpe.manufacturer, selectedCpe.model].filter(Boolean).join(' ') || 'Fabricante/modelo não informado'}</span>
                <i aria-hidden="true">·</i>
                <span className="serial">{serial}</span>
              </div>
            </div>
            <div className="atendimento-verdict-actions">
              <button type="button" className="atendimento-detail-link" onClick={() => onOpenCpe(serial)}>Abrir ficha completa da CPE <ExternalLink size={15} /></button>
            </div>
          </article>

          <div className="atendimento-steps-grid">
            {diagnostic?.opticalEnabled && <article className="atendimento-step-card">
              <header><span className="step-number">01</span><Cable size={18} /><h3>Fibra óptica</h3></header>
              <strong>{diagnostic?.opticalRxDbm == null ? 'Sem leitura' : `${diagnostic.opticalRxDbm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dBm`}</strong>
              <p>{diagnostic?.opticalRxDbm == null ? 'Potência óptica não informada pela CPE.' : diagnostic.opticalRxDbm <= -27 ? 'Valor em faixa crítica para a triagem.' : diagnostic.opticalRxDbm <= -25 ? 'Valor requer atenção durante a triagem.' : 'Valor reportado pela CPE, sem alerta pelo limite configurado.'}</p>
            </article>}

            <article className="atendimento-step-card">
              <header><span className="step-number">{diagnostic?.opticalEnabled ? '02' : '01'}</span><Router size={18} /><h3>CPE</h3></header>
              <strong>{diagnostic?.status === 'recent' ? 'Inform recente' : diagnostic?.status === 'stale' ? 'Inform atrasado' : 'Estado desconhecido'}</strong>
              <p>{diagnostic?.lastInform ? `Último contato: ${formatInform(diagnostic.lastInform)}` : 'Horário do último contato não informado.'}</p>
              <small>Uptime {formatUptime(diagnostic?.uptime)} · {reportedAt(diagnostic?.uptimeAt)}</small>
              <p>CPU {reportedValue(diagnostic?.cpu, '%')}<br />RAM {reportedValue(diagnostic?.ram, '%')}</p>
              {diagnostic?.sensors?.map(sensor => <p key={sensor.path}>{sensor.name} {reportedValue(sensor, ' °C')}</p>)}
              <button type="button" className="atendimento-step-link" onClick={() => onOpenCpe(serial, 'telemetry')}>Análise técnica da CPE <ExternalLink size={13} /></button>
            </article>

            <article className="atendimento-step-card">
              <header><span className="step-number">{diagnostic?.opticalEnabled ? '03' : '02'}</span><Wifi size={18} /><h3>Wi-Fi</h3></header>
              <strong>{diagnostic?.wifiClientCount == null ? 'Sem leitura' : `${diagnostic.wifiClientCount} cliente(s)`}</strong>
              <p>Últimas associações reportadas pela CPE.</p>
              {diagnostic?.wifiChannels?.length ? channelLabels(diagnostic.wifiChannels).map(label => <p key={label}>{label}</p>) : <p>Sem leitura de canal.</p>}
              <button type="button" className="atendimento-step-link" onClick={() => onOpenCpe(serial, 'wifi-analysis')}>Abrir Wi-Fi Analyzer <ExternalLink size={13} /></button>
            </article>

            <article className="atendimento-step-card">
              <header><span className="step-number">{diagnostic?.opticalEnabled ? '04' : '03'}</span><MonitorSmartphone size={18} /><h3>Rede local</h3></header>
              <strong>{diagnostic?.neighborCount == null ? 'Sem leitura' : `${diagnostic.neighborCount} host(s)`}</strong>
              <p>{diagnostic?.activeHosts == null ? 'Atividade não informada' : `${diagnostic.activeHosts} ativo(s) na última leitura`}</p>
              <button type="button" className="atendimento-step-link" onClick={() => onOpenCpe(serial, 'local-network')}>Ver rede local <ExternalLink size={13} /></button>
            </article>
          </div>

          <footer className="atendimento-home-footer">
            <span><Clock3 size={15} /> Últimos valores recebidos pelo GenieACS. Cada parâmetro pode ter um horário diferente.</span>
          </footer>
          <aside className={`atendimento-repeater-alert ${weakestWifiSignal != null && weakestWifiSignal <= -71 ? 'weak' : ''}`} role="status">
            {weakestWifiSignal != null && weakestWifiSignal <= -71 ? <AlertTriangle size={17} aria-hidden="true" /> : <Wifi size={17} aria-hidden="true" />}
            <div>
              <strong>Alerta · repetidor e sinal via Wi-Fi</strong>
              <p>{wifiClientsLoading
                ? 'Consultando o sinal reportado pelos clientes Wi-Fi…'
                : wifiClientsError
                  ? 'Não foi possível consultar os clientes Wi-Fi desta CPE.'
                  : weakestWifiSignal == null
                    ? 'A CPE não reportou RSSI de cliente Wi-Fi nesta leitura. Não é possível confirmar o sinal de um repetidor; verifique o enlace no local.'
                    : weakestWifiSignal <= -71
                      ? `Foi observado sinal fraco em pelo menos um cliente Wi-Fi (mínimo ${weakestWifiSignal} dBm). Se houver repetidor, confira também o sinal entre ele e a CPE principal.`
                      : `O menor RSSI observado entre clientes Wi-Fi foi ${weakestWifiSignal} dBm. Se houver repetidor, confirme a qualidade do enlace entre os equipamentos.`}</p>
            </div>
          </aside>
        </section>
      ) : !submittedSearch ? (
        <section className="atendimento-verdict-empty">
          <div className="atendimento-empty-icon"><CircleHelp size={22} /></div>
          <div>
            <div className="atendimento-verdict-tag"><Activity size={15} /> Veredito da Análise de Dados</div>
            <h2>Localize o assinante para iniciar a triagem</h2>
            <p>Informe o login PPPoE completo. O veredito será montado com os dados reportados pela CPE e você poderá abrir a ficha completa.</p>
          </div>
        </section>
      ) : null}

      {diagnostic?.status === 'recent' && verdict.kind === 'healthy' && <div className="atendimento-data-note"><CheckCircle2 size={15} /> O Inform recente confirma apenas contato da CPE com o GenieACS; não é um teste de velocidade ou de conectividade do assinante.</div>}
      {diagnostic?.status === 'stale' && <div className="atendimento-data-note attention"><AlertTriangle size={15} /> Ausência de Inform recente não identifica sozinha a causa. Confirme o estado físico e o enlace com o assinante.</div>}
    </div>
  );
}
