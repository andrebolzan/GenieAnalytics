import { useState, useEffect } from 'react';
import { ArrowUp, ArrowDown, GripVertical, CheckCircle2, AlertTriangle, ShieldCheck, Wifi, Activity, RotateCcw } from 'lucide-react';
import type { DashboardWidgetId } from '../types/profile';
import './DashboardWidgets.css';

interface DashboardWidgetsProps {
  overview: any;
  lifecycleSummary: any;
  stabilitySummary: any;
  distribution: any;
  quality: any;
  wifiSummary: any;
  firmwareCompliance: any;
  onOpenSection: (section: string) => void;
}

const DEFAULT_WIDGET_ORDER: DashboardWidgetId[] = [
  'stability',
  'lifecycle',
  'traffic',
  'models',
  'quality',
  'firmware'
];

export default function DashboardWidgets({
  overview,
  lifecycleSummary,
  stabilitySummary,
  distribution,
  quality,
  wifiSummary,
  firmwareCompliance,
  onOpenSection
}: DashboardWidgetsProps) {
  const [widgetOrder, setWidgetOrder] = useState<DashboardWidgetId[]>(() => {
    try {
      const saved = localStorage.getItem('genieanalytics.widgetsOrder');
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_WIDGET_ORDER;
  });

  const [editMode, setEditMode] = useState(false);

  function saveOrder(newOrder: DashboardWidgetId[]) {
    setWidgetOrder(newOrder);
    try {
      localStorage.setItem('genieanalytics.widgetsOrder', JSON.stringify(newOrder));
    } catch {}
  }

  function moveWidget(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= widgetOrder.length) return;
    const next = [...widgetOrder];
    [next[index], next[target]] = [next[target], next[index]];
    saveOrder(next);
  }

  function resetOrder() {
    saveOrder(DEFAULT_WIDGET_ORDER);
  }

  // Renderiza o conteúdo específico de cada widget
  function renderWidgetContent(id: DashboardWidgetId) {
    switch (id) {
      case 'stability':
        return (
          <div className="widget-body">
            <div className="widget-kpi-main">
              <span className="kpi-value text-accent">
                {stabilitySummary?.uptimeTracked ?? '—'}
              </span>
              <span className="kpi-label">CPEs com uptime recente</span>
            </div>
            <div className="widget-kpi-grid">
              <div>
                <strong>{stabilitySummary?.rebootCount7d ?? '—'}</strong>
                <span>Reboots em 7 dias</span>
              </div>
              <div>
                <strong>{stabilitySummary?.devicesRebooted7d ?? '—'}</strong>
                <span>CPEs afetadas</span>
              </div>
              <div>
                <strong>{wifiSummary?.averageRssiDbm != null ? `${wifiSummary.averageRssiDbm} dBm` : '—'}</strong>
                <span>Média RSSI Wi-Fi</span>
              </div>
            </div>
          </div>
        );

      case 'lifecycle':
        return (
          <div className="widget-body">
            <div className="widget-kpi-main">
              <span className="kpi-value">{lifecycleSummary?.online ?? '—'}</span>
              <span className="kpi-label">CPEs Ativas no Parque</span>
            </div>
            <div className="widget-kpi-grid">
              <div>
                <strong className="text-good">{lifecycleSummary?.online ?? '—'}</strong>
                <span>Online</span>
              </div>
              <div>
                <strong className="text-bad">{lifecycleSummary?.abandoned ?? '—'}</strong>
                <span>Offline / Abandonadas</span>
              </div>
              <div>
                <strong>{lifecycleSummary?.archived ?? '—'}</strong>
                <span>Arquivadas</span>
              </div>
            </div>
          </div>
        );

      case 'traffic':
        return (
          <div className="widget-body">
            <div className="widget-kpi-main">
            <span className="kpi-value text-accent">—</span>
              <span className="kpi-label">Tráfego Agregado no Parque</span>
            </div>
            <div className="widget-kpi-grid">
              <div>
                <strong>—</strong>
                <span>Download (RX)</span>
              </div>
              <div>
                <strong>—</strong>
                <span>Upload (TX)</span>
              </div>
              <div>
                <strong>—</strong>
                <span>Latência Média</span>
              </div>
            </div>
          </div>
        );

      case 'models':
        const models = distribution?.models || [];
        return (
          <div className="widget-body">
            <div className="models-mini-list">
              {models.slice(0, 4).map((m: any, idx: number) => (
                <div key={idx} className="model-mini-item">
                  <span>{m._id.manufacturer} {m._id.model}</span>
                  <strong>{m.devices} un.</strong>
                </div>
              ))}
            </div>
          </div>
        );

      case 'quality':
        const total = quality?.quality?.total;
        const ident = quality?.quality?.firmwareIdentified;
        const pct = typeof total === 'number' && total > 0 && typeof ident === 'number'
          ? Math.round((ident / total) * 100)
          : null;
        return (
          <div className="widget-body">
            <div className="widget-kpi-main">
              <span className="kpi-value">{pct == null ? '—' : `${pct}%`}</span>
              <span className="kpi-label">Completude de Metadados TR-069</span>
            </div>
            {pct == null ? <div className="widget-progress-bar">Sem dados de qualidade</div> : (
              <div className="widget-progress-bar">
                <div className="progress-fill" style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        );

      case 'firmware':
        const firmwareModels = firmwareCompliance?.models || [];
        const firmwareVersionCount = firmwareModels.reduce((count: number, model: any) => count + (model.versions?.length || 0), 0);
        return (
          <div className="widget-body">
            <div className="widget-kpi-main">
              <span className="kpi-value text-warn">
                {firmwareCompliance?.compliancePercent != null ? `${firmwareCompliance.compliancePercent}%` : '—'}
              </span>
              <span className="kpi-label">Conformidade de Firmware Homologado</span>
            </div>
            <div className="widget-kpi-grid">
              <div>
                <strong>{firmwareVersionCount || '—'}</strong>
                <span>Firmwares em uso</span>
              </div>
              <div>
                <strong>{firmwareCompliance?.nonCompliantDevices ?? '—'}</strong>
                <span>Pendente atualização</span>
              </div>
            </div>
          </div>
        );
    }
  }

  const widgetTitles: Record<DashboardWidgetId, string> = {
    stability: 'Estabilidade Global do Parque',
    lifecycle: 'Ciclo de Vida e Presença',
    traffic: 'Vazão e Tráfego Agregado',
    models: 'Distribuição de Modelos',
    quality: 'Qualidade dos Dados TR-069',
    firmware: 'Fragmentação de Firmware'
  };

  return (
    <div className="dashboard-widgets">
      <div className="dashboard-toolbar">
        <div className="toolbar-info">
          <h2>Painel Executivo de Supervisão</h2>
          <p>Widgets modulares reordenáveis. Adapte o painel à sua necessidade operacional.</p>
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className={`edit-layout-btn ${editMode ? 'active' : ''}`}
            onClick={() => setEditMode(!editMode)}
          >
            <GripVertical size={15} />
            <span>{editMode ? 'Concluir Organização' : 'Mover Blocos'}</span>
          </button>
          {editMode && (
            <button type="button" className="reset-layout-btn" onClick={resetOrder}>
              Restaurar Padrão
            </button>
          )}
        </div>
      </div>

      <div className="widgets-grid">
        {widgetOrder.map((widgetId, index) => (
          <div key={widgetId} className={`widget-card ${editMode ? 'in-edit' : ''}`}>
            <div className="widget-header">
              <h3>{widgetTitles[widgetId]}</h3>
              {editMode && (
                <div className="widget-controls">
                  <button
                    type="button"
                    aria-label="Subir bloco"
                    disabled={index === 0}
                    onClick={() => moveWidget(index, -1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label="Descer bloco"
                    disabled={index === widgetOrder.length - 1}
                    onClick={() => moveWidget(index, 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                </div>
              )}
            </div>
            {renderWidgetContent(widgetId)}
          </div>
        ))}
      </div>
    </div>
  );
}
