import {archiveSerials,withInventoryLock} from './device-archive.mjs'
import https from 'node:https'
import {randomUUID} from 'node:crypto'

const limit = 500
const trim = value => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
class InputError extends Error {}
const invalid = message => { throw new InputError(message) }

function csvFields(line) {
  const fields = []
  let rest = line
  while (true) {
    const match = /^\s*(?:"((?:[^"]|"")*)"|([^";]*))\s*(;|$)/.exec(rest)
    if (!match) return []
    fields.push((match[1]?.replaceAll('""','"') ?? match[2]).trim())
    if (!match[3]) return fields
    rest = rest.slice(match[0].length)
  }
}

export function csvRecords(csv) {
  if (typeof csv !== 'string' || Buffer.byteLength(csv)>512*1024) invalid('Envie um CSV de até 512 KiB.')
  const lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/).map((line,i)=>({line,lineNo:i+1})).filter(x=>x.line.trim())
  const header=csvFields(lines[0]?.line || '').map(v=>v.toLowerCase()).join(';')
  if (header.startsWith('login;cep')) {
    if (!['login;cep','login;cep;coordenadax;coordenaday','login;cep;x;y','login;cep;latitude;longitude'].includes(header))
      invalid('Cabeçalho esperado: login;cep;coordenadaX;coordenadaY')
    lines.shift()
  }
  if (!lines.length || lines.length>limit) invalid('Informe de 1 a 500 linhas de dados.')
  return lines.map(({line,lineNo})=>{
    const fields=csvFields(line)
    const [login,cep,latitude,longitude]=fields
    return {line:lineNo,login,cep,latitude,longitude,error:[2,4].includes(fields.length)?null:'Esperadas duas ou quatro colunas'}
  })
}

function coordinate(raw,max) {
  const value=trim(raw).replace(',','.')
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(value) || Math.abs(Number(value))>max) return null
  return Number(value)
}

// IXC usa GET com corpo JSON. O destino e as credenciais vêm apenas do servidor.
function ixcGet(url,token,query) {
  const body=JSON.stringify(query)
  return new Promise((resolve,reject)=>{
    const req=https.request(url,{method:'GET',signal:AbortSignal.timeout(15000),headers:{
      authorization:'Basic '+Buffer.from(token).toString('base64'),ixcsoft:'listar',
      'content-type':'application/json','content-length':Buffer.byteLength(body)
    }},res=>{
      const chunks=[]
      let bytes=0
      res.on('error',reject)
      res.on('data',chunk=>{
        bytes+=chunk.length
        if(bytes>8*1024*1024) res.destroy(new Error('Resposta grande'))
        else chunks.push(chunk)
      })
      res.on('end',()=>{
        if(res.statusCode!==200) return reject(new Error('IXC'))
        try { resolve(JSON.parse(Buffer.concat(chunks).toString())) } catch(e){reject(e)}
      })
    })
    req.on('error',reject)
    req.end(body)
  })
}

export async function ixcRecords(page,env=process.env,get=ixcGet) {
  if (!Number.isSafeInteger(page) || page<1 || page>100000) invalid('Página IXC inválida.')
  if (!env.IXC_URL || !env.IXC_TOKEN) invalid('Configure IXC_URL e IXC_TOKEN no backend.')
  const base=new URL(env.IXC_URL)
  if(base.protocol!=='https:' || base.username || base.password) invalid('Use a origem HTTPS do IXC sem credenciais na URL.')
  const table=env.IXC_RESOURCE || 'radusuarios'
  if(!/^[a-z0-9_]+$/i.test(table)) invalid('Recurso IXC inválido.')
  const url=new URL('/webservice/v1/'+table,base)
  const result=await get(url,env.IXC_TOKEN,{qtype:table+'.id',query:'0',oper:'>',page:String(page),rp:'100',sortname:table+'.id',sortorder:'asc'})
  if (!Array.isArray(result?.registros) || result.registros.length>100) invalid('Resposta IXC inválida. Confira o recurso e a permissão de leitura.')
  const fields={login:'login',cep:'cep',latitude:'latitude',longitude:'longitude',street:'endereco',neighborhood:'bairro',city:'cidade_nome',state:'uf',complement:'complemento'}
  return {total:Number(result.total)||result.registros.length,records:result.registros.map((r,i)=>{
    const record={line:(page-1)*100+i+1}
    for(const [key,field] of Object.entries(fields)) record[key]=trim(r[env['IXC_FIELD_'+key.toUpperCase()]||field])
    return record
  })}
}

export async function lookupCep(cep,env=process.env,fetcher=fetch) {
  if(!env.CEP_LOOKUP_URL) return {}
  const url=new URL(env.CEP_LOOKUP_URL.replace('{cep}',cep))
  if(url.protocol!=='https:' || !env.CEP_LOOKUP_URL.includes('{cep}')) return {}
  const response=await fetcher(url,{signal:AbortSignal.timeout(3500),redirect:'error'})
  if(!response.ok) return {}
  const data=await response.json()
  if(trim(data.cep).replace('-','')!==cep) return {}
  const pos=data.location?.coordinates || data
  return {street:data.street,neighborhood:data.neighborhood,city:data.city,state:data.state,
    latitude:coordinate(pos.latitude,90),longitude:coordinate(pos.longitude,180)}
}

export async function inventoryLogins(database,paths) {
  const projection={'_deviceId._SerialNumber':1,_id:0}
  for(const path of paths) projection[path+'._value']=1
  const items=[]
  for await (const doc of database.collection('devices').find({},{projection,maxTimeMS:30000})) {
    const sn=trim(doc._deviceId?._SerialNumber)
    const logins=new Set(paths.map(path=>trim(path.split('.').reduce((node,k)=>node?.[k],doc)?._value)).filter(Boolean))
    items.push({sn,logins:[...logins]})
  }
  return items
}

function counts(values){
  const map=new Map()
  for(const value of values)map.set(value,(map.get(value)||0)+1)
  return map
}
function matchInventory(items){
  const serials=counts(items.map(x=>x.sn))
  const byLogin=new Map()
  for(const {sn,logins} of items) for(const login of logins){
    byLogin.set(login,byLogin.has(login)||!sn||serials.get(sn)!==1||logins.length!==1 ? null : sn)
  }
  return byLogin
}

export async function previewLocations(records,source,items,locations,lookup=lookupCep,replaceSimulated=false){
  const matches=matchInventory(items)
  const duplicates=counts(records.map(r=>trim(r.login)))
  const existing=new Map(locations.map(r=>[r.sn,r]))
  const cache=new Map()
  const deadline=Date.now()+20000
  const rows=[]
  for(const r of records){
    const login=trim(r.login), cep=trim(r.cep).replace(/^(\d{5})-(\d{3})$/,'$1$2')
    const sn=matches.get(login)
    const row={line:r.line,login,cep,sn,source,ready:false}
    rows.push(row)
    if(r.error) row.reason=r.error
    else if(!login || login.length>160) row.reason='Login inválido'
    else if(!/^\d{8}$/.test(cep)) row.reason='CEP inválido'
    else if(duplicates.get(login)>1) row.reason='Login repetido no lote'
    else if(!sn) row.reason=sn===null?'Vínculo ambíguo':'Login não encontrado'
    else {
      const old=existing.get(sn)
      const simulated=old?.source==='legacy' && old.complement?.startsWith('SIMULADO')
      if(old && !(replaceSimulated && simulated) && (old.source!==source || old.importLogin!==login)) {
        row.reason='Cadastro anterior preservado'
        continue
      }
      const supplied=!!(trim(r.latitude)||trim(r.longitude))
      let latitude=coordinate(r.latitude,90),longitude=coordinate(r.longitude,180)
      if(supplied && (latitude===null || longitude===null)){
        row.reason='Informe o par X/Y válido ou deixe ambos vazios'
        continue
      }
      if(!cache.has(cep) && (!supplied || !r.state) && Date.now()<deadline){
        try{cache.set(cep,await lookup(cep))}catch{cache.set(cep,{})}
      }
      const geo=cache.get(cep)||{}
      const same=old?.source===source && old.cep===cep
      let estimated=false
      if(!supplied){
        if(same && old.latitude!=null && old.longitude!=null){
          latitude=old.latitude;longitude=old.longitude;estimated=!!old.estimated
        }else if(Number.isFinite(geo.latitude)&&Number.isFinite(geo.longitude)){
          latitude=geo.latitude;longitude=geo.longitude;estimated=true
        }
      }
      const field=(key,max=120)=>(trim(r[key])||trim(geo[key])||(same?trim(old[key]):'')).slice(0,max)
      const state=field('state').toUpperCase()
      Object.assign(row,{latitude,longitude,estimated,street:field('street',160),city:field('city'),neighborhood:field('neighborhood'),
        complement:field('complement'),state:/^[A-Z]{2}$/.test(state)?state:'',ready:true,
        reason:simulated?'Substituir simulação':old?'Atualizar':'Criar',previous:old?.revision??null})
    }
  }
  return rows
}

export async function applyLocations(sql,rows,items,username){
  const matches=matchInventory(items)
  return sql.begin(async tx=>{
    let saved=0
    for(const r of rows.filter(x=>x.ready).sort((a,b)=>a.sn.localeCompare(b.sn))){
      if(matches.get(r.login)!==r.sn) invalid('O inventário mudou. Gere uma nova prévia.')
      const updated=await tx`INSERT INTO cpe_locations
        (device_id,cep,street,complement,neighborhood,city,state,latitude,longitude,updated_by,source,import_login,estimated)
        SELECT ${r.sn},${r.cep},${r.street},${r.complement},${r.neighborhood},${r.city},${r.state},${r.latitude}::double precision,${r.longitude}::double precision,${username},${r.source},${r.login},${r.estimated}::boolean
        WHERE ${r.previous}::text IS NULL OR EXISTS(SELECT 1 FROM cpe_locations WHERE device_id=${r.sn})
        ON CONFLICT(device_id) DO UPDATE SET cep=EXCLUDED.cep,street=EXCLUDED.street,complement=EXCLUDED.complement,
          neighborhood=EXCLUDED.neighborhood,city=EXCLUDED.city,state=EXCLUDED.state,latitude=EXCLUDED.latitude,
          longitude=EXCLUDED.longitude,updated_by=EXCLUDED.updated_by,updated_at=NOW(),source=EXCLUDED.source,
          import_login=EXCLUDED.import_login,estimated=EXCLUDED.estimated
        WHERE cpe_locations.updated_at::text=${r.previous} AND cpe_locations.source<>'manual'
        RETURNING device_id`
      if(!updated.length) invalid('Uma localização mudou. Gere uma nova prévia.')
      saved++
    }
    return saved
  })
}

export function registerAddressImports(app,{adminOnly,database,paths,getLocations,sql}){
  const previews=new Map()
  const inventory=async()=>{
    const blocked=new Set(await archiveSerials(sql()))
    const devices=await inventoryLogins(database(),paths)
    return devices.map(d=>blocked.has(d.sn)?{...d,sn:''}:d)
  }
  const handler=fn=>async(req,reply)=>{
    try{return await fn(req.body||{},req.analyticsSession.username)}
    catch(error){return reply.code(error instanceof InputError?400:502).send({error:error instanceof InputError?error.message:'Falha ao consultar a origem ou gravar o lote. Confira a configuração e tente de novo.'})}
  }
  app.post('/analytics/api/admin/locations/preview',{preHandler:adminOnly},handler(async(body,user)=>{
    if(!['ixc','csv'].includes(body.source)) invalid('Origem inválida.')
    const {records,total}=body.source==='ixc'?await ixcRecords(body.page):{records:csvRecords(body.csv)}
    const db=database()
    const rows=await previewLocations(records,body.source,await inventory(),await getLocations(),lookupCep,body.replaceSimulated===true)
    const token=randomUUID()
    previews.set(user,{rows,token,db,expires:Date.now()+300000})
    setTimeout(()=>{if(previews.get(user)?.token===token) previews.delete(user)},300000).unref()
    return {token,total,rows:rows.map(({previous,...row})=>row)}
  }))
  app.post('/analytics/api/admin/locations/apply',{preHandler:adminOnly},handler(async(body,user)=>{
    const plan=previews.get(user)
    if(!plan || plan.token!==body.token || plan.expires<=Date.now() || plan.db!==database()) invalid('Gere uma nova prévia antes de importar.')
    previews.delete(user)
    return withInventoryLock(async()=>{
    const items=await inventory()
    if(plan.db!==database()) invalid('A origem mudou. Gere uma nova prévia.')
    return {saved:await applyLocations(sql(),plan.rows,items,user)}
    })
  }))
}
