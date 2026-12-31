// The archive stores only the API's safe projections, never the original TR-069 document.
export const profiles=['redes','gerencia']
export const snapshotTabs=['','diff','configuration','diagnostic','history','timeline','reboots','logins','neighbors','wifi','wifi-analysis','clients']
export function access(profile){
  const technical=profiles.includes(profile)
  return {deviceProfile:profile,canReadIds:technical,canArchive:technical,canReadArchive:technical}
}

export async function archiveSerials(sql){
  return (await sql`SELECT sn FROM cpe_archives`).map(row=>row.sn)
}

export async function archivedInventory(sql,query,facets=false){
  const rows=await sql`SELECT inventory,archived_at AS "archivedAt" FROM cpe_archives ORDER BY archived_at DESC,sn`
  if(facets){
    const groups=new Map()
    for(const {inventory:{manufacturer,model}} of rows){
      if(!groups.has(manufacturer))groups.set(manufacturer,new Map())
      const models=groups.get(manufacturer)
      models.set(model,(models.get(model)||0)+1)
    }
    return {manufacturers:[...groups].map(([name,models])=>({name,count:[...models.values()].reduce((a,b)=>a+b,0),models:[...models].map(([name,count])=>({name,count}))}))}
  }
  const page=Math.max(1,parseInt(query.page)||1),limit=Math.min(100,Math.max(1,parseInt(query.limit)||25))
  const term=String(query.search||'').trim().toLowerCase()
  const filtered=rows.filter(({inventory:r})=>(!query.manufacturer||r.manufacturer===query.manufacturer)
    &&(!query.model||r.model===query.model)&&(!term||Object.values(r).some(v=>String(v??'').toLowerCase().includes(term))))
  const items=filtered.slice((page-1)*limit,page*limit).map(r=>({...r.inventory,archivedAt:r.archivedAt}))
  return {items,page,limit,kind:'devices',total:filtered.length,pages:Math.ceil(filtered.length/limit),archived:true}
}

export function registerDeviceArchive(app,{sql,adminOnly,inventoryRow,db,withLock,mapPermissions}){
  async function visibleIds(req,ids) {
    if ((await mapPermissions(req.analyticsSession)).canRead) return ids
    return {...ids,location:null,locationKey:null,importLogin:null,current:{...ids.current,locationKey:null,importLogin:null}}
  }
  const allowed=async req=>{
    if(req.analyticsSession?.role==='admin')return access('gerencia')
    if(req.analyticsSession?.authSource==='genieacs')return access(req.analyticsSession.deviceProfile||'atendimento')
    const [account]=await sql()`SELECT device_profile FROM app_users WHERE username=${req.analyticsSession.username} AND active`
    return access(account?.device_profile)
  }
  const denied=reply=>reply.code(403).send({error:'Perfil sem permissão para esta operação.'})
  app.put('/analytics/api/admin/users/:username/device-profile',{preHandler:adminOnly},async(req,reply)=>{
    const profile=req.body?.profile
    if(![...profiles,'atendimento'].includes(profile))return reply.code(400).send({error:'Perfil inválido.'})
    const result=await sql()`UPDATE app_users SET device_profile=${profile},updated_by=${req.analyticsSession.username},updated_at=NOW()
      WHERE username=${req.params.username} RETURNING username`
    if(!result.length)return reply.code(404).send({error:'Conta inexistente.'})
    return {saved:true}
  })
  app.addHook('preHandler',async(req,reply)=>{
    const route=req.routeOptions.url
    if(!route?.startsWith('/analytics/api/'))return
    if(req.query?.archived==='1' && (route.endsWith('/inventory/:kind') && req.params.kind==='devices'||route.endsWith('/inventory/device-facets'))){
      if(!(await allowed(req)).canReadArchive)return denied(reply)
      return reply.send(await archivedInventory(sql(),req.query,route.endsWith('device-facets')))
    }
    if(!route.startsWith('/analytics/api/cpes/:id') || route.endsWith('/operations'))return
    const sn=String(req.params.id||'').trim()
    if(route.endsWith('/ids') && !(await allowed(req)).canReadIds)return denied(reply)
    const suffix=route.slice('/analytics/api/cpes/:id'.length).replace(/^\//,'')
    const key=suffix==='traffic'?'traffic?hours='+Number(req.query.hours||24):suffix
    const [snapshot]=await sql()`SELECT archived_at,archived_by,views->${key}::text AS payload FROM cpe_archives WHERE sn=${sn}`
    if(!snapshot)return
    if(!(await allowed(req)).canReadArchive)return reply.code(404).send({error:'CPE indisponível.'})
    if(req.method!=='GET')return reply.code(409).send({error:'CPE arquivada. A ficha é somente para leitura.'})
    if(!snapshot.payload)return reply.code(404).send({error:'Consulta ausente no arquivo.'})
    const payload=key==='ids'?await visibleIds(req,snapshot.payload):snapshot.payload
    return reply.send({...payload,archivedAt:snapshot.archived_at,archivedBy:snapshot.archived_by})
  })

  async function identifiers(sn,row){
    const [stored]=await sql()`SELECT genieacs_id,login_value,login_path,mac,wan_ip,observed_at FROM cpe_current_state WHERE sn=${sn}`
    const [location]=await sql()`SELECT device_id AS sn,source,import_login AS "importLogin",estimated,updated_at AS "updatedAt",
      cep,street,complement,neighborhood,city,state,latitude,longitude FROM cpe_locations WHERE device_id=${sn}`
    const logins=await sql()`SELECT login_type AS type,login_value AS value,login_type AS "loginType",login_value AS "loginValue",
      source_path AS "sourcePath",first_seen AS "firstSeen",last_seen AS "lastSeen" FROM cpe_login_history WHERE sn=${sn} ORDER BY last_seen DESC`
    const identifiers=await sql()`SELECT identity_type AS "identityType",identity_value AS "identityValue",source_path AS "sourcePath",
      first_seen AS "firstSeen",last_seen AS "lastSeen" FROM cpe_identity_history WHERE sn=${sn} ORDER BY last_seen DESC`
    const login=row.item.login||stored?.login_value||null
    const mac=row.item.mac||stored?.mac||null
    const wanIp=row.item.wanIp||stored?.wan_ip||null
    const idsDiffer=stored?.genieacs_id?stored.genieacs_id!==row.genieacsId:null
    return {sn,genieacsId:row.genieacsId,storedId:stored?.genieacs_id,observedAt:stored?.observed_at,
      login,loginPath:stored?.login_path,mac,wanIp,locationKey:location?sn:null,importLogin:location?.importLogin||null,
      current:{genieacsId:row.genieacsId,lastCollectorGenieacsId:stored?.genieacs_id||null,idsDiffer,login,mac,wanIp,
        locationKey:location?sn:null,importLogin:location?.importLogin||null,managementIp:null},
      logins,identities:identifiers,identifiers,location:location||null,
      managementIpSource:'Não cadastrado. O IP WAN não é usado como IP de gerência.'}
  }
  app.get('/analytics/api/cpes/:id/ids',async(req,reply)=>{
    const sn=req.params.id.trim()
    const row=await inventoryRow(sn)
    if(!row)return reply.code(404).send({error:'Serial ausente ou duplicado.'})
    return visibleIds(req,await identifiers(sn,row))
  })
  app.post('/analytics/api/cpes/:id/archive',async(req,reply)=>{
    if(!(await allowed(req)).canArchive)return denied(reply)
    const sn=req.params.id.trim()
    if(!sn||sn.length>160||req.body?.confirm!==sn)return reply.code(400).send({error:'Confirme o serial da CPE.'})
    return withLock(async()=>{
      const origin=db()
      const row=await inventoryRow(sn)
      if(!row)return reply.code(409).send({error:'Serial ausente ou duplicado.'})
      const views={ids:await identifiers(sn,row)}
      const hours=process.env.APP_MODE==='qa'?[24,168,720,1440]:[24,168,720]
      for(const suffix of [...snapshotTabs,...hours.map(n=>'traffic?hours='+n)]){
        const response=await app.inject({method:'GET',url:'/analytics/api/cpes/'+encodeURIComponent(sn)+(suffix?'/'+suffix:''),
          headers:{cookie:req.headers.cookie||''}})
        if(response.statusCode!==200)return reply.code(409).send({error:'Arquivamento cancelado. Falha ao salvar a guia '+(suffix||'geral')+'.'})
        views[suffix]=response.json()
      }
      const check=await inventoryRow(sn)
      if(db()!==origin || row.genieacsId!==check?.genieacsId || !(await allowed(req)).canArchive)
        return reply.code(409).send({error:'Conexão, equipamento ou permissão mudou. Confira o alvo.'})
      const client=sql()
      const result=await client`INSERT INTO cpe_archives(sn,archived_by,inventory,views)
        VALUES (${sn},${req.analyticsSession.username},${client.json(row.item)},${client.json(views)})
        ON CONFLICT(sn) DO NOTHING RETURNING archived_at`
      if(!result.length)return reply.code(409).send({error:'Equipamento já arquivado.'})
      return {sn,archivedAt:result[0].archived_at}
    })
  })
}

// Serialize archiving with the local collector and address writes.
let tail=Promise.resolve()
export function withInventoryLock(work){
  const result=tail.then(work)
  tail=result.catch(()=>{})
  return result
}
