import { useState } from 'react';
import { ArrowUp, ArrowDown, GripVertical } from 'lucide-react';
import { DEFAULT_PREFERENCES, type DashboardWidgetId } from '../types/profile';
import './DashboardWidgets.css';

const DEFAULT_WIDGET_ORDER = DEFAULT_PREFERENCES.widgetsOrder;
import { dimensions } from '../cpeRoute'
const pct = (v:number|null)=>v==null?'—':v.toLocaleString('pt-BR')+'%';
const coverage = (n:number,total:number)=>pct(total ? Math.round(10000*n/total)/100 : null);
type Metric = {result:number|null; evaluated:number; percent:number|null; coverage:number|null};
type Item = {name:string; total:number};
function MetricView({m,label}:{m:Metric;label:string}) {
  return <><div className="widget-kpi-main"><strong className="kpi-value text-accent">{pct(m.percent)}</strong>
    <span>{label} · {m.result ?? '—'} de {m.evaluated} avaliadas</span></div>
    <small>Cobertura {pct(m.coverage)}</small>
    {m.coverage!=null && <div className="widget-progress-bar"><div className="progress-fill" style={{width:m.coverage+'%'}} /></div>}</>
}
function Breakdown({items}:{items:Item[]}) {
  return <div className="models-mini-list">{items.length ? items.map(({name,total})=>
    <div key={name} className="model-mini-item"><span>{name}</span><strong>{total}</strong></div>) : 'Sem dados disponíveis'}</div>
}
export default function DashboardWidgets({data:d,overview,updated,onGroup,onOpen,onList,canOperate}: {
  data:any; overview?:Record<string,number>; updated:string; canOperate:boolean;
  onGroup:(dimension:string,selection:string)=>void; onOpen:()=>void;
  onList:(kind:'tasks'|'faults'|'virtualParameters')=>void
}) {
  const [rank,setRank] = useState('total')
  const [widgetOrder, setWidgetOrder] = useState<DashboardWidgetId[]>(() => {
    try {
      const saved = localStorage.getItem('genieanalytics.widgetsOrder');
      const order: unknown = saved && JSON.parse(saved);
      if (Array.isArray(order)) {
        const valid = order.filter((id): id is DashboardWidgetId => DEFAULT_WIDGET_ORDER.includes(id));
        return [...new Set([...valid, ...DEFAULT_WIDGET_ORDER])];
      }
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
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    saveOrder(widgetOrder.map(id=>order.includes(id)?next.shift()!:id));
  }

  function resetOrder() {
    saveOrder(DEFAULT_WIDGET_ORDER);
  }

  const widgetTitles: Record<DashboardWidgetId,string> = {
    inventory:'Visão geral do inventário', lifecycle:'Ciclo de vida das CPEs',stability:'Estabilidade do parque',
    reboots:'Reinicializações recorrentes',wifi:'Saúde Wi-Fi',models:'Distribuição e rankings',groups:'Classificação do parque',
    firmware:'Conformidade de firmware', quality:'Qualidade e confiabilidade',geo:'Distribuição geográfica'
  };
  const order = widgetOrder.filter(id=>id!=='geo'||d.geography!==null);
  function renderWidgetContent(id: DashboardWidgetId) {
    switch(id) {
      case 'inventory': return <>
        <strong className="kpi-value">{d.total.toLocaleString('pt-BR')} CPEs</strong>
        <span>{d.online.result ?? '—'} online ({pct(d.online.percent)}) de {d.online.evaluated} com Inform válido</span>
        <small>Cobertura {pct(d.online.coverage)} · online até {d.onlineMinutes} min desde o Inform</small>
        <button className="edit-layout-btn" onClick={onOpen}>Inventário completo · {d.inventory}</button>
        <div className="toolbar-actions">{canOperate && <><button onClick={()=>onList('tasks')}>{overview?.tasks ?? '—'} tarefas</button>
          <button onClick={()=>onList('faults')}>{overview?.faults ?? '—'} falhas</button></>}
          <button onClick={()=>onList('virtualParameters')}>{overview?.virtualParameters ?? '—'} parâmetros virtuais</button></div>
        <small>Contagens do GenieACS sem filtro</small>
      </>
      case 'lifecycle':return <><Breakdown items={d.lifecycle}/>
        <span>Inform há mais de 7 dias · {d.quality.inform ? d.abandoned : '—'} de {d.quality.inform}</span>
        <small>Arquivo global · {d.archived} fora do inventário</small></>
      case 'stability':return <><MetricView m={d.stability} label="Uptime superior a 24 h"/>
        <span>Média · {d.averageUptime==null?"Sem amostras":d.averageUptime+" h"}</span><small>Última amostra em até {3*d.intervalMinutes} min</small></>
      case 'reboots':return <><MetricView m={d.recurring} label="Duas ou mais quedas de uptime em 7 dias"/>
        <small>Entre CPEs com ao menos uma queda detectada. Eventos registrados em 7 dias</small>
        <span>{d.events ?? '—'} eventos · {d.events==null?'—':d.rebooted} CPEs</span></>
      case 'wifi':return <><strong className="kpi-value">{d.wifi.average==null?'—':d.wifi.average+' dBm'}</strong>
        <span>RSSI médio de {d.wifi.valid} de {d.wifi.clients} clientes observados · {coverage(d.wifi.valid,d.wifi.clients)}</span>
        <span>{d.wifi.weak ?? '—'} abaixo de −70 dBm</span>
        <small>{d.wifi.cpes} CPEs avaliadas · cobertura {coverage(d.wifi.cpes,d.total)} · até {2*d.intervalMinutes} min</small></>
      case 'models':return <>
        <select aria-label="Ordenar ranking" value={rank} onChange={e=>setRank(e.target.value)}>
          <option value="total">Quantidade de CPEs</option><option value="stability">Estabilidade</option>
          <option value="compliance">Conformidade</option><option value="events">Reinicializações em 7 dias</option>
        </select>
        {d.overlap && <small>Há CPEs em mais de uma categoria. Os totais gerais são únicos.</small>}
        <div className="models-mini-list">{[...d.distribution].sort((a,b)=>(b[rank]?.percent??(typeof b[rank]==='number'?b[rank]:-1))-(a[rank]?.percent??(typeof a[rank]==='number'?a[rank]:-1))).map(r=>
          <button key={r.name} className="model-mini-item" onClick={()=>onGroup(d.dimension,r.name)}>
            <span>{r.name} · {r.total} CPEs</span>
            <strong>{rank==='total'?coverage(r.total,d.inventory):rank==='events'?r.events??'—':pct(r[rank].percent)}</strong>
            {r[rank]?.evaluated!=null && <small>{r[rank].result??'—'} de {r[rank].evaluated} · cobertura {pct(r[rank].coverage)}</small>}
          </button>)}</div></>
      case 'groups':return <><span>Homologação</span><Breakdown items={d.approvals}/>
        {d.dimension!=='groups' && <><span>Grupos {d.multipleGroups && '· com sobreposição'}</span><Breakdown items={d.groupCounts}/></>}</>
      case 'firmware':return <><MetricView m={d.compliance} label="Conformes por revisão técnica"/>
        <small>Versões observadas · {d.quality.firmware} CPEs</small><Breakdown items={d.versions}/></>
      case 'quality':return <>{Object.entries({manufacturer:'Fabricante',model:'Modelo técnico',firmware:'Firmware',hardware:'Revisão',inform:'Último Inform',brand:'Marca classificada'}).map(([key,name])=>
        <div className="model-mini-item" key={key}><span>{name}</span><strong>{d.quality[key]} / {d.total} · {coverage(d.quality[key],d.total)}</strong></div>)}</>
      case 'geo':return <><span>Município informado · {d.quality.city} CPEs · {coverage(d.quality.city,d.total)}</span><Breakdown items={d.geography}/></>
    }
  }

  return (
    <div className="dashboard-widgets">
      <div className="dashboard-toolbar">
        <div className="toolbar-info">
          <h2>Painel Executivo de Supervisão</h2>
          <p>Atualizado às {updated} · {d.total} de {d.inventory} CPEs com serial único</p>
        </div>
        <div className="toolbar-actions">
          <select aria-label="Agrupar indicadores" value={d.dimension} onChange={e=>onGroup(e.target.value,'')}>
            {Object.entries(dimensions).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
          <select aria-label="Filtrar indicadores" value={d.selection} onChange={e=>onGroup(d.dimension,e.target.value)}>
            <option value="">Todo o parque</option>{d.options.map((name:string)=><option key={name}>{name}</option>)}</select>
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
        {order.map((widgetId, index) => (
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
                    disabled={index === order.length - 1}
                    onClick={() => moveWidget(index, 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                </div>
              )}
            </div>
            <div className="widget-body">{renderWidgetContent(widgetId)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
