import { Filter, Layers } from 'lucide-react';
import './AnalistaWorkspace.css';

interface AnalistaProps {
  firmwareCompliance: any;
  onFilterCpes: (manufacturer: string, model: string) => void;
}

export default function AnalistaWorkspace({
  firmwareCompliance,
  onFilterCpes
}: AnalistaProps) {
  const rows = Array.isArray(firmwareCompliance?.models) ? firmwareCompliance.models : [];
  const versionCount = new Set(rows.flatMap((row: any) => (row.versions || []).map((version: any) => version.firmware))).size;

  return (
    <div className="analista-workspace">
      {/* Header com KPIs Técnicos */}
      <div className="analista-header">
        <div className="header-titles">
          <h1>Engenharia e Saúde do Parque</h1>
          <p>Inventário e conformidade de firmware disponíveis para consulta por fabricante e modelo.</p>
        </div>
      </div>

      {/* Matriz Modelo x Firmware x Região (Claudi) */}
      <section className="analista-panel">
        <div className="panel-title-row">
          <div>
            <h2>Inventário por modelo e firmware</h2>
            <p>As colunas de região e queda não são exibidas porque não há uma fonte consolidada para essas métricas.</p>
          </div>
          <span className="sample-badge">{firmwareCompliance?.configuredDevices ?? '—'} CPEs configuradas</span>
        </div>

        <div className="matrix-table-wrap">
          <table className="matrix-table">
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Fabricante e modelo</th>
                <th>Firmware observado</th>
                <th>CPEs</th>
                <th>Recomendado</th>
                <th>Conformes</th>
                <th>Pendentes</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row: any) => (
                <tr key={`${row.manufacturer}-${row.model}`}>
                  <td className="model-cell">
                    <strong>{row.manufacturer}</strong>
                    <span>{row.model}</span>
                  </td>
                  <td>{(row.versions || []).map((version: any) => `${version.firmware || 'Não informado'} (${version.devices})`).join(', ') || '—'}</td>
                  <td>{row.devices ?? '—'}</td>
                  <td>{row.recommendedFirmware || 'Não configurado'}</td>
                  <td>{row.recommendedFirmware ? row.compliantDevices : '—'}</td>
                  <td>{row.recommendedFirmware ? Math.max(0, row.devices - row.compliantDevices) : '—'}</td>
                  <td>
                    <button
                      type="button"
                      className="filter-cpes-btn"
                      onClick={() => onFilterCpes(row.manufacturer, row.model)}
                    >
                      <Filter size={13} />
                      <span>Filtrar</span>
                    </button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7}>Dados de firmware indisponíveis para esta conexão.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <div className="analista-cards-grid">
        <div className="trend-card">
          <div className="trend-header">
            <Layers size={18} />
            <strong>Histórico de quedas por região</strong>
          </div>
          <p className="trend-note">— Sem dados agregados de falhas por região.</p>
        </div>

        <div className="trend-card">
          <div className="trend-header">
            <Layers size={18} />
            <strong>Conformidade e Fragmentação</strong>
          </div>
          <div className="compliance-stats">
            <div className="stat-line">
              <span>Firmware Recomendado Ativo</span>
              <strong className="text-good">{firmwareCompliance?.compliancePercent == null ? '—' : `${firmwareCompliance.compliancePercent}%`}</strong>
            </div>
            <div className="stat-line">
              <span>Firmwares Obsoletos</span>
              <strong className="text-warn">{firmwareCompliance?.nonCompliantDevices ?? '—'}</strong>
            </div>
            <div className="stat-line">
              <span>Dispersão de Versões</span>
              <strong>{versionCount || '—'}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
