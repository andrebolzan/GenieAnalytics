import {useEffect,useState} from 'react'
import './devices.css'

type Access={canReadIds?:boolean;canArchive?:boolean;canReadArchive?:boolean}
type Identity={sn:string;genieacsId:string;storedId?:string;mac?:string;login?:string;wanIp?:string;importLogin?:string;locationKey?:string;archivedAt?:string;archivedBy?:string;identities?:Record<string,string>[];logins?:Record<string,string>[]}

async function call(path:string,body?:object){
  const r=await fetch('/analytics/api/'+path,{cache:'no-store',credentials:'same-origin',
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
  const data=await r.json()
  if(!r.ok)throw Error(data.error||'Operação indisponível.')
  return data
}
type Props={sn?:string;archived?:boolean;onToggle?:(value:boolean)=>void;onArchived:()=>void}
export function DeviceActions({sn,archived,onToggle,onArchived}:Props){
  const [access,allow]=useState<Access>({})
  const [info,set]=useState<Identity>()
  const [open,toggle]=useState(false)
  const [confirm,ask]=useState(false)
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const path='cpes/'+encodeURIComponent(sn||'')
  useEffect(()=>{
    let live=true
    allow({});set(undefined);fail('');ask(false);toggle(false)
    call('auth/session').then(async a=>{
      if(live)allow(a)
      if(sn&&a.canReadIds){
        const ids=await call(path+'/ids')
        if(live)set(ids)
      }
    }).catch(e=>{if(live)fail(e.message)})
    return ()=>{live=false}
  },[sn,path])
  async function archive(){
    wait(true)
    try{await call(path+'/archive',{confirm:sn});onArchived()}
    catch(e){fail(e instanceof Error?e.message:'Falha ao arquivar.');ask(false)}
    finally{wait(false)}
  }
  if(!sn)return access.canReadArchive?<div className="device-actions">
    <button type="button" aria-pressed={!archived} onClick={()=>onToggle?.(false)}>Dispositivos</button>
    <button type="button" aria-pressed={!!archived} onClick={()=>onToggle?.(true)}>Arquivados</button>
    {archived&&<span>Somente leitura · dados da data do arquivamento</span>}
  </div>:null
  if(!access.canReadIds)return null
  const pairs=[['SN · chave do equipamento',sn],['GenieACS · devices._id',info?.genieacsId],['PostgreSQL · genieacs_id',info?.storedId],['MAC',info?.mac],['Login atual',info?.login],['Login da importação',info?.importLogin],['Localização · device_id',info?.locationKey],['IP WAN · variável',info?.wanIp]]
  return <div className="device-actions">
    <button type="button" aria-expanded={open} onClick={()=>toggle(!open)}>Mapa de IDs</button>
    {info?.archivedAt?<strong>Arquivado em {new Date(info.archivedAt).toLocaleString('pt-BR')} por {info.archivedBy} · Somente leitura</strong>:
      access.canArchive && info && <button type="button" onClick={()=>ask(true)}>Arquivar</button>}
    {error&&<span role="alert">{error}</span>}
    {confirm&&<div role="alertdialog" aria-label="Confirmar arquivamento">
      <p>Arquivar a CPE <b>{sn}</b>? Ela sairá dos dispositivos ativos e deixará de receber atualizações no Analytics. A ficha será preservada em Arquivados. Não há opção de desfazer nesta versão.</p>
      <button disabled={busy} onClick={()=>ask(false)}>Cancelar</button>
      <button disabled={busy} onClick={archive}>{busy?'Salvando ficha…':'Confirmar arquivamento'}</button>
    </div>}
    {open && info && <div className="device-ids">
      <dl>{pairs.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value||'Não informado'}</dd></div>)}</dl>
      {info.storedId&&info.genieacsId!==info.storedId&&<p role="alert">O ID do GenieACS diverge da última coleta.</p>}
      <p>O SN vincula a ficha, os eventos e as medições. Login, MAC e IP podem mudar. O IP WAN não comprova o IP de gerência.</p>
      {[...(info.identities||[]),...(info.logins||[])].map(r=><p key={r.type+r.value}>{r.type} · {r.value} · {new Date(r.first_seen).toLocaleDateString('pt-BR')} a {new Date(r.last_seen).toLocaleDateString('pt-BR')}</p>)}
    </div>}
  </div>
}
