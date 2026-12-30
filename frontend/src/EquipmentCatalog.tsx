import { useEffect, useState } from 'react'

const path='/analytics/api/equipment-catalog'
const names:Record<string,string>={models:'Modelos',groups:'Grupos',labels:'Tags do Analytics',overrides:'Por equipamento',history:'Histórico'}
const fields:Record<string,string>={manufacturer:'Manufacturer',productClass:'ProductClass',oui:'OUI',modelName:'ModelName',hardware:'Revisão de hardware'}
const modelName=(v:any)=>[v.brand,v.name,v.submodel].filter(Boolean).join(' · ')
async function request(suffix='',method='GET',body?:unknown) {
  const res=await fetch(path+suffix,{method,headers:body?{'Content-Type':'application/json'}:{},body:JSON.stringify(body)})
  const data=await res.json()
  if (!res.ok) throw new Error(data.error && !data.message ? data.error : data.message || 'Falha no catálogo.')
  return data
}

export default function EquipmentCatalog({onSave}:{onSave:()=>void}) {
  const [data,setData]=useState<any>()
  const [kind,setKind]=useState('models')
  const [draft,setDraft]=useState<any>(null)
  const [preview,setPreview]=useState<any>(null)
  const [message,setMessage]=useState('')
  const [search,setSearch]=useState('')
  const [history,setHistory]=useState<any[]>([])
  const [busy,setBusy]=useState(false)
  const individual=kind==='overrides'
  const model=kind==='models'
  async function run(fn:()=>Promise<void>) {
    setMessage('');setBusy(true)
    try { await fn() } catch(err) {setMessage((err as Error).message)} finally {setBusy(false)}
  }
  async function load(term='') {setData(await request('?search='+encodeURIComponent(term)))}
  useEffect(()=>{void run(()=>load())},[])
  function edit(v:any) {setPreview(null);setDraft(v)}
  function update(patch:object) {edit({...draft,...patch})}
  function listHistory(before='') {
    void run(async()=>{
      const result=await request('/history?before='+before)
      setHistory(previous=>[...(before?previous:[]),...result.items])
    })
  }
  function tab(key:string) {
    setKind(key);edit(null);setSearch('');setMessage('')
    if(key==='history') listHistory()
    else if(key==='overrides') void run(()=>load())
  }
  async function simulate(remove=false) {
    const change={kind,id:draft.id,revision:data.revision,remove,value:draft}
    const result=await request('/preview','POST',change)
    setPreview({...result,change})
  }
  async function apply() {
    const action=preview.change.remove?'Remover':'Salvar'
    if(!window.confirm(`${action} esta classificação? ${preview.affected} CPEs vinculadas ou afetadas.${preview.linkedEntries?' Os vínculos serão removidos.':''}`)) return
    await request('','PUT',{...preview.change,confirm:true,token:preview.token})
    edit(null)
    await load(individual?search:'')
    setMessage('Alteração registrada no histórico.')
    onSave()
  }
  const input=(key:string,label:string,type='text')=><label>{label}<input type={type} maxLength={key.includes('otes')?800:120}
    value={draft[key]||''} onChange={e=>update({[key]:e.target.value})}/></label>
  const options=(key:string,label:string,values:string[])=><label>{label}<select value={draft[key]||''} onChange={e=>update({[key]:e.target.value})}>
    <option value="">{individual?'Herdar do modelo':values.at(-1)}</option>
    {values.slice(0,individual?values.length:-1).map(x=><option key={x}>{x}</option>)}</select></label>
  const memberships=(key:string)=><fieldset key={key}><legend>{names[key]}</legend>
    {individual && <label><input type="checkbox" checked={draft[key]==null} onChange={e=>update({[key]:e.target.checked?null:[]})}/> Herdar do modelo</label>}
    {data[key].map((x:any)=><label key={x.id}><input type="checkbox" disabled={individual && draft[key]==null}
      checked={draft[key]?.includes(x.id)||false} onChange={e=>update({[key]:e.target.checked?[...(draft[key]||[]),x.id]:draft[key].filter((id:string)=>id!==x.id)})}/> {x.name}</label>)}
    {!data[key].length && 'Nenhum cadastro'}</fieldset>
  const summary=(x:any)=>Object.keys(fields).map(key=>x[key]||'—').join(' / ')
  const entries=data?.[kind] || []
  const exists=draft && entries.some((x:any)=>x.id===draft.id)
  return <section className="page-content">
    <div className="page-heading"><div><h1>Catálogo de equipamentos</h1>
      <p>{data?.canEdit?'Prévia obrigatória antes de salvar.':'Consulta'} Os identificadores e as tags originais do GenieACS são preservados.</p></div></div>
    <div className="catalog-actions">{Object.entries(names).map(([key,label])=><button key={key} aria-pressed={kind===key} disabled={busy} onClick={()=>tab(key)}>{label}</button>)}</div>
    {message && <p role="status">{message}</p>}
    {busy && <p>Consultando…</p>}
    {data && <fieldset className="catalog-form" disabled={busy}>
      {kind==='history'?<>
        {!history.length && <p>Sem alterações registradas.</p>}
        {history.map(row=><details key={row.revision}><summary>{new Date(row.changed_at).toLocaleString('pt-BR')} · {row.author} · {names[row.kind]} · {row.value?row.previous?'Edição':'Cadastro':'Remoção'} · {row.affected} CPEs</summary>
          <pre>{JSON.stringify({anterior:row.previous,novo:row.value},null,2)}</pre></details>)}
        {history.length>0 && history.length%50===0 && <button onClick={()=>listHistory(history.at(-1).revision)}>Anteriores</button>}
      </>:draft?<>
        <h2>{individual?draft.id:exists?'Editar cadastro':'Novo cadastro'}</h2>
        {individual?<label>Modelo comercial<select value={draft.modelId||''} onChange={e=>update({modelId:e.target.value})}>
          <option value="">Pelas regras</option>{data.models.map((m:any)=><option value={m.id} key={m.id}>{modelName(m)}</option>)}</select></label>:
          <div className="catalog-grid">{model && input('brand','Marca comercial')}{input('name',model?'Modelo comercial':'Nome')}
            {model && <>{input('platform','Família ou plataforma')}{input('submodel','Submodelo')}</>}</div>}
        {model && <>
          <h3>Identificações técnicas</h3>
          <p>Campos vazios aceitam qualquer valor. Sem regras, a associação é individual. Para agregar identificações, registre a evidência de equivalência.</p>
          <label>Usar identificação observada · {Object.values(fields).join(' / ')}
            <select value="" onChange={e=>{if(e.target.value!=='') update({rules:[...draft.rules,data.identities[Number(e.target.value)]]})}}>
              <option value="">Escolha uma identificação</option>{data.identities.map((row:any,i:number)=><option key={i} value={i}>{row.count} CPEs · {summary(row)}</option>)}</select></label>
          {draft.rules.map((r:any,i:number)=><fieldset key={i} className="catalog-grid"><legend>Regra {i+1}</legend>
            {Object.entries({...fields,evidence:'Evidência'}).map(([key,label])=><label key={key}>{label}
              <input value={r[key]||''} maxLength={key==='evidence'?500:120} onChange={e=>update({rules:draft.rules.map((old:any,j:number)=>i===j?{...old,[key]:e.target.value}:old)})}/></label>)}
            <button onClick={()=>update({rules:draft.rules.filter((_:any,j:number)=>i!==j)})}>Excluir regra da edição</button>
          </fieldset>)}
          <button onClick={()=>update({rules:[...draft.rules,{}]})}>Adicionar regra</button>
        </>}
        {(model||individual) && <>
          <div className="catalog-grid">{options('approval','Homologação',data.approvals)}{options('life','Ciclo de vida',data.lives)}
            {input('lifeDate','Data da fase','date')}{input('lifeNotes','Observações da fase')}{input('notes','Observações')}</div>
          <div className="catalog-grid">{memberships('groups')}{memberships('labels')}</div>
        </>}
        <div className="catalog-actions"><button onClick={()=>edit(null)}>Voltar</button>
          <button onClick={()=>run(()=>simulate())}>Simular impacto</button>
          {exists && <button onClick={()=>run(()=>simulate(true))}>Preparar remoção</button>}</div>
        {preview && <section className="panel" aria-label="Prévia de impacto">
          <strong>{preview.change.remove?'Remoção':'Gravação'} · {preview.affected} CPEs vinculadas ou afetadas · {preview.linkedEntries} vínculos a remover</strong>
          {preview.breakdown.map((r:any)=><p key={r.rule}>Regra {r.rule} · {r.matched} correspondências · {r.assigned} com este modelo</p>)}
          {preview.conflicts.map((x:string,i:number)=><p key={i} role="alert">{x}</p>)}
          <button disabled={preview.conflicts.length>0} onClick={()=>run(apply)}>{preview.change.remove?'Confirmar remoção':'Confirmar gravação'}</button>
        </section>}
      </>:<>
        <div className="catalog-actions">
          <label>{individual?'Serial (até 50 resultados)':'Pesquisar'}<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
          {individual?<button onClick={()=>run(()=>load(search))}>Buscar serial</button>:data.canEdit &&
            <button onClick={()=>edit({id:Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''),rules:[]})}>Novo cadastro</button>}
        </div>
        {individual?<><p>{Object.values(fields).join(' / ')}</p>
          {data.devices.map((x:any)=><article className="model-mini-item" key={x.sn}><span><b>{x.sn}</b> · {summary(x)}<br/>
            {x.manual?'Individual':x.ambiguous?'Ambígua':'Por regra'} · {x.commercialModel||'Sem modelo'} · {x.approval} · {x.life} · {[...x.groups,...x.labels].join(' · ')}</span>
            {data.canEdit && <button onClick={()=>edit(entries.find((y:any)=>y.id===x.sn)||{id:x.sn})}>Classificar</button>}</article>)}
          {!data.devices.length && 'Nenhum serial único encontrado.'}</>:
          <>{!entries.length && <p>Nenhum cadastro.</p>}
            {entries.filter((x:any)=>JSON.stringify(x).toLowerCase().includes(search.toLowerCase())).map((x:any)=><article key={x.id} className="model-mini-item">
              <details><summary>{modelName(x)} {model && ` · ${x.platform || '—'} · ${x.approval||'Não classificado'} · ${x.life||'Desconhecido'}`}</summary>
                {model && <><p>{x.lifeDate} {x.lifeNotes} {x.notes}</p>
                  {['groups','labels'].map(key=><p key={key}>{names[key]} · {data[key].filter((o:any)=>x[key]?.includes(o.id)).map((o:any)=>o.name).join(', ')||'—'}</p>)}
                  <p>{Object.values(fields).join(' / ')}</p>
                  {x.rules.map((r:any,i:number)=><p key={i}>{summary(r)} · {r.evidence}</p>)}</>}</details>
              {data.canEdit && <button onClick={()=>edit(x)}>Editar</button>}</article>)}</>}
      </>}
    </fieldset>}
  </section>
}
