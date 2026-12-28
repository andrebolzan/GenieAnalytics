import { useEffect, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import brazil from './br.json'
import './map.css'

type Address = { cep:string; street:string; complement:string; neighborhood:string; city:string; state:string }
type Point = Address & {locationSource?:string;estimated?:boolean;id:string; label:string; manufacturer?:string; model?:string; latitude:number|null; longitude:number|null}
type Located = Point & {latitude:number; longitude:number}
type Props = {focusId?:string; onSelect:(id:string)=>void}
type Dataset = {points:Located[]; cpes:Point[]; editable:boolean;admin:boolean;addressImport:boolean}
const simulated=(p:Point)=>p.complement?.startsWith('SIMULADO')===true
const endpoint='/analytics/api/'
const emptyAddress: Address={cep:'',street:'',complement:'',neighborhood:'',city:'',state:''}
const brazilBounds = L.latLngBounds([[-34,-74],[6,-34]])
const valid = (p:Point):p is Located => typeof p.latitude==='number' && Math.abs(p.latitude)<=90 && typeof p.longitude==='number' && Math.abs(p.longitude)<=180
function message(e:unknown) { return e instanceof Error ? e.message : 'Falha ao consultar o mapa.' }
async function request(path:string, signal?:AbortSignal, body?:object) {
  const response=await fetch(endpoint+path,{credentials:'same-origin',cache:'no-store',signal,
    ...(body && {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})})
  if(response.status===401) throw Error('Sessão expirada. Entre novamente.')
  if(response.status===403) throw Error('Seu perfil não tem permissão para esta operação no mapa.')
  const result=await response.json().catch(()=>null)
  if(!response.ok || !result) throw Error(result?.error || 'API de localização indisponível.')
  return result
}
async function load(signal:AbortSignal):Promise<Dataset> {
  const session=await request('auth/session',signal)
  const admin=session.role==='admin'
  if(!admin && session.mapCanRead!==true) throw Error('Seu perfil não tem permissão para consultar o mapa.')
  const result=await request('cpes/map/points',signal)
  if(!Array.isArray(result.points)||!Array.isArray(result.cpes)) throw Error('Resposta inválida do inventário de localizações.')
  return {admin,addressImport:result.addressImport===true,points:result.points.filter(valid),cpes:result.cpes,editable:admin || session.mapCanWrite===true}
}

function MapCanvas({points,selected,draft,onPick,onSelect}:{
  points:Located[];selected:string;draft:L.LatLngTuple|null;onPick?:(p:L.LatLng)=>void;onSelect:Props['onSelect']
}) {
  const host=useRef<HTMLDivElement>(null)
  const mapRef=useRef<L.Map|null>(null)
  const [streets,setStreets]=useState(()=>points.length>0 && points.every(simulated))
  const [failed,setFailed]=useState(false)
  const pick=useRef(onPick), open=useRef(onSelect)
  useEffect(()=>{pick.current=onPick;open.current=onSelect},[onPick,onSelect])
  useEffect(()=>{
    const node=host.current!
    const map=L.map(node,{preferCanvas:true,minZoom:2,maxZoom:19,scrollWheelZoom:false,worldCopyJump:true})
    mapRef.current=map
    const borders=L.geoJSON(brazil as GeoJSON.GeoJsonObject,{interactive:false,style:{
      color:'#69b5ca',weight:1,fillColor:'#234455',fillOpacity:1
    },attribution:'<a href="https://www.ibge.gov.br/">IBGE</a>'}).addTo(map)
    const fit=()=>map.fitBounds(points.length?L.latLngBounds(points.map(p=>[p.latitude,p.longitude] as L.LatLngTuple)):brazilBounds,{padding:[24,24],maxZoom:15,animate:false})
    fit()
    const resize=new ResizeObserver(()=>map.invalidateSize())
    resize.observe(node)
    map.on('click',e=>pick.current?.(e.latlng.wrap()))
    const markers=L.layerGroup().addTo(map)
    for(const p of points) {
      const text=document.createElement('span')
      text.textContent=p.label+(simulated(p)?' · Simulado':'')
      L.circleMarker([p.latitude,p.longitude],{radius:7,weight:2,color:'#09232c',fillColor:'#41edbd',fillOpacity:1,bubblingMouseEvents:false})
        .addTo(markers).bindTooltip(text).on('click',()=>open.current(p.id))
    }
    const reset=L.DomUtil.create('button','ga-recenter',node)
    reset.type='button';reset.textContent='Enquadrar';reset.onclick=fit
    L.DomEvent.disableClickPropagation(reset)
    map.on('layeradd',e=>{if(e.layer instanceof L.TileLayer)borders.remove()})
    map.on('layerremove',e=>{if(e.layer instanceof L.TileLayer)borders.addTo(map)})
    return ()=>{resize.disconnect();reset.remove();map.off();map.remove();mapRef.current=null}
  },[points])
  useEffect(()=>{
    const map=mapRef.current
    if(!map || !streets)return
    const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    })
    layer.on('tileerror',()=>{setFailed(true);setStreets(false)})
    layer.addTo(map)
    return ()=>{layer.off();layer.remove()}
  },[streets,points])
  useEffect(()=>{
    const map=mapRef.current, p=points.find(row=>row.id===selected)
    if(!map || !p)return
    map.setView([p.latitude,p.longitude],15,{animate:false})
    const highlight=L.circleMarker([p.latitude,p.longitude],{radius:12,fill:false,color:'#ffbc55',interactive:false}).addTo(map)
    return ()=>{highlight.remove()}
  },[points,selected])
  useEffect(()=>{
    const map=mapRef.current
    if(!map || !draft)return
    const mark=L.circleMarker(draft,{radius:8,color:'#fff',fillColor:'#f68c31',fillOpacity:1,interactive:false}).addTo(map)
    if(!map.getBounds().contains(draft))map.panTo(draft,{animate:false})
    return ()=>{mark.remove()}
  },[draft,points])
  return <div className="ga-cartography">
    <div className="ga-options">
      <button type="button" aria-pressed={!streets} onClick={()=>setStreets(false)}>Estados · IBGE</button>
      <button type="button" aria-pressed={streets} onClick={()=>{setFailed(false);setStreets(true)}}>Ruas · OpenStreetMap</button>
    </div>
    <div className="ga-canvas" aria-label="Mapa das CPEs" ref={host}/>
    <p>{failed?'Ruas indisponíveis. Usando a malha local do IBGE. ':''}{onPick?'Clique para marcar a instalação. O ponto laranja só é gravado ao salvar.':'Use + e − para ampliar. Clique em um ponto verde para abrir a ficha.'}</p>
  </div>
}

type ImportRow = Partial<Address> & {line:number;login:string;sn?:string;reason:string;ready:boolean;estimated?:boolean;latitude?:number|null;longitude?:number|null}
type Preview = {rows:ImportRow[];token:string;total?:number}
function AddressImport({onSaved}:{onSaved:(count:number)=>void}) {
  const [source,setSource]=useState('csv')
  const [csv,setCsv]=useState('')
  const [page,setPage]=useState(1)
  const [replace,setReplace]=useState(false)
  const [plan,setPlan]=useState<Preview|null>(null)
  const [waiting,setWaiting]=useState(false)
  const [issue,setIssue]=useState('')
  const ready=plan?.rows.filter(row=>row.ready).length||0
  function reset(){setPlan(null);setIssue('')}
  async function read(file?:File){
    reset();setCsv('')
    if(!file)return
    if(file.size>524288)return setIssue('Use um arquivo de até 512 KiB.')
    setWaiting(true)
    try{setCsv(await file.text())}catch{setIssue('Não foi possível abrir o arquivo.')}finally{setWaiting(false)}
  }
  async function run(apply:boolean){
    if(waiting)return
    setWaiting(true);setIssue('')
    try{
      if(apply && plan){
        const result=await request('admin/locations/apply',undefined,{token:plan.token})
        reset();onSaved(result.saved)
      }else{
        setPlan(null)
        setPlan(await request('admin/locations/preview',undefined,{source,replaceSimulated:replace,...(source==='csv'?{csv}:{page})}))
      }
    }catch(e){setIssue(message(e));setPlan(null)}
    finally{setWaiting(false)}
  }
  return <details className="ga-import">
    <summary>Importar endereços · CSV ou IXC</summary>
    <fieldset disabled={waiting}>
      <label>Origem<select value={source} onChange={e=>{reset();setSource(e.target.value)}}>
        <option value="csv">Arquivo CSV</option><option value="ixc">ERP IXC</option>
      </select></label>
      {source==='csv'?<label className="ga-wide">Arquivo CSV em UTF-8<input type="file" accept=".csv,text/csv" onChange={e=>read(e.target.files?.[0])}/></label>:
        <label>Página do IXC<input type="number" min="1" step="1" max="100000" value={page} onChange={e=>{reset();setPage(Number(e.target.value))}}/></label>}
      <button type="button" disabled={source==='csv'?!csv:page<1} onClick={()=>run(false)}>Gerar prévia</button>
    </fieldset>
    <p>{source==='csv'?<>Até 500 linhas. <code>login;cep;coordenadaX;coordenadaY</code> · X = latitude e Y = longitude. Exemplo sem posição: <code>teste;09626140;;</code></>:
      'Consulta de leitura pelo servidor. Cada lote contém uma página de até 100 logins.'}</p>
    <label className="ga-replace"><input type="checkbox" disabled={waiting} checked={replace} onChange={e=>{reset();setReplace(e.target.checked)}}/> Substituir cadastros antigos marcados como SIMULADO</label>
    <p>Uma posição pelo CEP é aproximada. Sem coordenadas, o endereço fica pendente de ajuste. Edições manuais são preservadas.</p>
    {waiting&&<p role="status">Processando o lote…</p>}
    {issue&&<p role="alert">{issue}</p>}
    {plan&&<>
      <p role="status">{ready} de {plan.rows.length} para importar · {plan.rows.length-ready} ignorados{plan.total!=null?' · '+plan.total+' registros no IXC':''}. Prévia válida por 5 minutos.</p>
      <div className="ga-scroll"><table><thead><tr>{['Linha','Login','SN','Endereço','Latitude (X)','Longitude (Y)','Situação'].map(x=><th key={x}>{x}</th>)}</tr></thead>
        <tbody>{plan.rows.map(r=><tr key={r.line}><td>{r.line}</td><td>{r.login}</td><td>{r.sn||'—'}</td>
          <td>{[r.cep,r.street,r.complement,r.neighborhood,r.city,r.state].filter(Boolean).join(' · ')}</td>
          <td>{r.latitude??'—'}</td><td>{r.longitude??'—'}</td><td>{r.reason}{r.ready&&(r.estimated?' · estimada':r.latitude==null?' · sem posição':'')}</td></tr>)}</tbody>
      </table></div>
      <button type="button" disabled={waiting||!ready} onClick={()=>run(true)}>Confirmar importação ({ready})</button>
    </>}
  </details>
}

export default function CpeMap({focusId='',onSelect}:Props){
  const [data,setData]=useState<Dataset|null>(null)
  const [error,setError]=useState('')
  const [imported,setImported]=useState<number|null>(null)
  const [revision,reload]=useState(0)
  const [selected,select]=useState(focusId)
  const [address,setAddress]=useState<Address>(emptyAddress)
  const [lat,setLat]=useState(''),[lon,setLon]=useState('')
  const [query,search]=useState('')
  const [notice,notify]=useState('')
  const [busy,setBusy]=useState(false)
  const [draft,setDraft]=useState<L.LatLngTuple|null>(null)
  useEffect(()=>{
    const controller=new AbortController()
    setData(null);setError('')
    load(controller.signal).then(result=>{if(!controller.signal.aborted)setData(result)})
      .catch(e=>{if(!controller.signal.aborted)setError(message(e))})
    return ()=>controller.abort()
  },[revision])
  const current=data?.cpes.find(p=>p.id===selected)
  useEffect(()=>{
    setAddress({cep:current?.cep||'',street:current?.street||'',complement:current?.complement||'',
      neighborhood:current?.neighborhood||'',city:current?.city||'',state:current?.state||''})
    setLat(current?.latitude?.toString()||'');setLon(current?.longitude?.toString()||'');setDraft(null)
  },[current])
  if(error)return <div className="ga-map" role="alert">{error} <button onClick={()=>reload(n=>n+1)}>Tentar novamente</button></div>
  if(!data)return <div className="ga-map" role="status">Consultando o inventário e as localizações…</div>
  const {points,cpes,editable,addressImport}=data
  const pending=cpes.filter(p=>p.cep && !valid(p))
  const visible=points.filter(p=>[p.label,p.city,p.model].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  function coordinates(a:string,b:string){
    setLat(a);setLon(b);notify('')
    setDraft(a.trim() && b.trim() && Math.abs(+a)<=90 && Math.abs(+b)<=180 ? [+a,+b] : null)
  }
  async function lookup(){
    const cep=address.cep.replace(/\D/g,'')
    if(cep.length!==8)return notify('Informe os oito dígitos do CEP.')
    setBusy(true)
    try{
      const r=await fetch('https://viacep.com.br/ws/'+cep+'/json/')
      const result=await r.json()
      if(!r.ok||result.erro)throw Error('CEP não encontrado.')
      setAddress({...address,street:result.logradouro||'',neighborhood:result.bairro||'',city:result.localidade||'',state:result.uf||''})
      notify('Confira o endereço e marque a posição exata da instalação.')
    }catch{notify('Não foi possível consultar o CEP. Preencha o endereço manualmente.')}
    finally{setBusy(false)}
  }
  async function save(e:React.FormEvent){
    e.preventDefault()
    if(!current || !editable || busy)return
    if(Boolean(lat.trim())!==Boolean(lon.trim()))return notify('Informe as duas coordenadas ou apague ambas.')
    if(!addressImport && !lat.trim())return notify('Esta API exige coordenadas.')
    setBusy(true)
    try{
      await request('cpes/'+encodeURIComponent(selected)+'/location',undefined,{...address,latitude:lat.trim()?Number(lat):null,longitude:lon.trim()?Number(lon):null})
      notify('Localização salva.');reload(n=>n+1)
    }catch(e){notify(message(e))}
    finally{setBusy(false)}
  }
  return <section className="ga-map">
    <div className="ga-heading"><div><h1>Mapa de CPEs</h1>
      <p>{points.length} com coordenadas · {cpes.length-points.length} sem coordenadas · {cpes.length} no inventário</p>
      {points.some(simulated) && <strong>{points.filter(simulated).length} localizações simuladas · uso exclusivo para testes</strong>}</div>
      {focusId && <button onClick={()=>onSelect(focusId)}>Voltar à ficha</button>}
    </div>
    {data.admin && !addressImport && <p>Importação IXC e CSV indisponível nesta versão da API.</p>}
    {data.admin && addressImport && <AddressImport onSaved={count=>{setImported(count);reload(n=>n+1)}}/>}
    {imported!=null && <p role="status">Importação concluída. {imported} endereços salvos.</p>}
    {editable && pending.length>0 && <label className="ga-pending">Pendentes de posição ({pending.length})
      <select aria-label="Pendentes de posição" value={pending.some(p=>p.id===selected)?selected:''} onChange={e=>{select(e.target.value);notify('')}}>
        <option value="">Escolha uma CPE para posicionar no mapa</option>
        {pending.map(p=><option key={p.id} value={p.id}>{p.label} · {p.cep}</option>)}
      </select></label>}
    <div className="ga-body">
      <MapCanvas points={points} selected={selected} draft={draft} onSelect={onSelect}
        onPick={editable && current && !busy ? p=>coordinates(p.lat.toFixed(6),p.lng.toFixed(6)):undefined}/>
      <div className="ga-list">
        <h2>CPEs localizadas</h2>
        {points.length>0 ? <>
          <input type="search" placeholder="Serial, cidade ou modelo" aria-label="Filtrar CPEs localizadas" value={query} onChange={e=>search(e.target.value)}/>
          {visible.map(p=><div key={p.id}><button disabled={busy} onClick={()=>{notify('');select(p.id)}}>{p.label}<small>{simulated(p) && 'Simulado · '}{p.estimated && 'Estimativa pelo CEP · '}{p.city} · {p.model}</small></button>
            <button onClick={()=>onSelect(p.id)}>Ficha ↗</button></div>)}
          {!visible.length && <p>Sem resultados para esse filtro.</p>}
        </>:<p>Nenhuma CPE tem coordenadas. {editable?'Selecione o equipamento abaixo e clique no mapa ou digite a latitude e a longitude.':'Um usuário autorizado pode cadastrar as localizações.'}</p>}
      </div>
    </div>
    {editable && <form onSubmit={save} id="map-registration"><h2>Cadastrar localização</h2>
      {current?.locationSource && <p>Origem · {({ixc:'IXC',csv:'CSV',manual:'Manual',legacy:'Cadastro anterior'} as Record<string,string>)[current.locationSource]}{current.estimated?' · estimativa pelo CEP':''}. Salvar manualmente protege o endereço nas próximas importações.</p>}
      {addressImport&&<p>Preencha as duas coordenadas ou deixe ambas em branco para posicionar depois.</p>}
      <fieldset disabled={busy}>
        <label className="ga-wide">CPE<select required value={selected} onChange={e=>{notify('');select(e.target.value)}}>
          <option value="">Selecione uma CPE</option>{cpes.map(p=><option key={p.id} value={p.id}>{p.label} · {p.model}</option>)}
        </select></label>
        <label>CEP<input value={address.cep} required pattern="[0-9]{5}-?[0-9]{3}" inputMode="numeric" placeholder="00000-000" onChange={e=>setAddress({...address,cep:e.target.value})}/></label>
        <button type="button" onClick={lookup}>Consultar CEP</button>
        {([['street','Logradouro'],['complement','Complemento'],['neighborhood','Bairro'],['city','Cidade'],['state','UF']] as const).map(([key,title])=>
          <label key={key}>{title}<input value={address[key]} required={!addressImport && key==='state'} maxLength={key==='state'?2:120} onChange={e=>setAddress({...address,[key]:e.target.value})}/></label>)}
        <label>Latitude<input type="number" required={!addressImport} min="-90" max="90" step="any" value={lat} onChange={e=>coordinates(e.target.value,lon)}/></label>
        <label>Longitude<input type="number" required={!addressImport} min="-180" max="180" step="any" value={lon} onChange={e=>coordinates(lat,e.target.value)}/></label>
        <button type="submit" disabled={!current}>Salvar localização</button>
      </fieldset>
      <p role="status">{notice}</p>
    </form>}
  </section>
}
export { DeviceActions } from './DeviceActions'
