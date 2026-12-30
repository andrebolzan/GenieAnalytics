import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
const db=new PGlite()
function adapter(conn){
 const sql=async(literals,...params)=>{
   const stmt=literals.reduce((text,x,i)=>text+(i?'$'+i:'')+x,'')
   const result=await conn.query(stmt,params)
   return Object.assign(result.rows,{count:result.affectedRows})
 }
 sql.json=JSON.stringify
 sql.begin=fn=>db.transaction(tx=>fn(adapter(tx)))
 return sql
}
globalThis.pgtest=adapter(db)
const hooks=registerHooks({resolve(id,context,next){if(id==='postgres')return {url:'data:text/javascript,export default ()=>globalThis.pgtest',shortCircuit:true};return next(id,context)}})
process.env.ANALYTICS_HISTORY_URL='memory'
process.env.APP_MODE='production'
process.env.ANALYTICS_CPE_DIFF_RETENTION_DAYS='7'
const h=await import(pathToFileURL(process.cwd()+'/../../backend/src/history.mjs'))
hooks.deregister()
await h.initHistoryStore()
await db.exec(`ALTER TABLE cpe_locations DROP CONSTRAINT location_pair, ALTER COLUMN latitude SET NOT NULL,
  ALTER COLUMN longitude SET NOT NULL, DROP COLUMN source, DROP COLUMN import_login, DROP COLUMN estimated;
  INSERT INTO cpe_locations(device_id,cep,state,latitude,longitude,updated_by)
  VALUES ('legacy-sn','09626140','SP',-23,-46,'demo');`)
await h.initHistoryStore()
await h.initHistoryStore()
assert.equal((await h.getCpeLocations())[0].source,'legacy')
await db.exec("DELETE FROM cpe_locations WHERE device_id='legacy-sn'")
const sn='SYNTHETIC',dns='DNS.Device.DNS.Client.Server.1.DNSServer'
const snapshot=(channel,isAuto,value,uptime=6000)=>h.captureCpeSnapshot({
 sn,genieacsId:'test',online:true,lastInform:new Date(),fields:{[dns]:value,'Device.Password':'secret'},uptime:{seconds:uptime,path:'Device.DeviceInfo.UpTime'},
 reasons:[{path:'Device.DeviceInfo.LastRebootReason',value:'power loss',timestamp:new Date()}],
 wifiChannels:[{channel,radioIndex:1,isAuto,bandwidth:20}],wifiSiteSurvey:[{ssid:'Vizinho',bssid:'11:22:33:44:55:66',channel,rssi:-66}]})
await snapshot(1,true,'192.0.2.1')
await snapshot(1,true,'192.0.2.1')
await snapshot(1,false,'192.0.2.2')
await snapshot(6,false,'192.0.2.2',125)
let channels=await h.getCpeWifiChannelHistory(sn)
assert.deepEqual(channels.map(c=>[c.channel,c.isAuto]),[[6,false],[1,false],[1,true]])
assert.ok(channels[2].lastSeen>channels[2].changedAt)
assert.equal((await h.getCpeWifiSiteSurvey(sn)).length,4)
assert.equal((await h.getCpeChanges(sn,500,true)).length,1)
assert.equal((await h.getCpeReboots(sn)).items[0].reason,'Energia')
assert.equal((await h.getCpeTimeline(sn)).items.find(x=>x.eventType==='reboot_detected').details.reason,'Energia')
assert.equal((await h.getCpeLifecycle(sn)).length,0)
const cpuAt=new Date(Date.now()-3000)
const cpu={value:0,path:'Device.DeviceInfo.CPUUsage',timestamp:cpuAt}
assert.equal(await h.recordCpuSample(sn,cpu),true)
assert.equal(await h.recordCpuSample(sn,cpu),false)
assert.equal(await h.recordCpuSample(sn,{...cpu,path:'Device.DeviceInfo.X_HW_CpuUsed'}),false)
assert.equal(await h.recordCpuSample(sn,{...cpu,timestamp:null}),false)
assert.equal((await db.query('SELECT count(*)::int AS n FROM cpe_cpu_samples WHERE device_id=$1',[sn])).rows[0].n,1)
await db.query('INSERT INTO cpe_cpu_samples(device_id,value,parameter_path,parameter_timestamp) VALUES ($1,0,$2,$3)',[sn,cpu.path,cpuAt])
assert.equal((await h.getCpuSamples(sn)).length,1)
assert.equal(await h.recordCpuSample(sn,{...cpu,timestamp:new Date(cpuAt.getTime()+1)}),true)
assert.equal((await h.getCpuSamples(sn)).length,2)
console.log('OK CPU por serial e instante de origem, inclusive duplicatas legadas')
await h.captureCpeSnapshot({sn,genieacsId:'test',online:false,fields:{[dns]:'192.0.2.2'},
  wifiChannels:[{channel:11,radioIndex:1}],wifiSiteSurvey:[{bssid:'bb',channel:11,rssi:-72}]})
assert.equal((await h.getCpeWifiChannelHistory(sn)).length,3)
assert.equal((await h.getCpeWifiSiteSurvey(sn)).length,4)
await db.exec('BEGIN')
for(const age of [7,8,90,91]) for(const category of ['dns','device']){
 await db.query("INSERT INTO cpe_changes(sn,changed_at,field_path,category) VALUES('AGING',NOW()-($1::int * INTERVAL '1 day'),$2,$3)",[age,category+'.'+age,category])
}
await h.purgeOldHistoryData()
const kept=(await h.getCpeChanges('AGING')).map(x=>x.fieldPath).sort()
assert.deepEqual(kept,['device.7','dns.7','dns.8','dns.90'])
assert.equal((await db.query("SELECT * FROM cpe_changes WHERE sn='AGING'")).rows.length,4)
await db.exec('COMMIT')
const control = await import('../../backend/src/control.mjs')
const legacy = {
  users:[{username:'teste',salt:'ficticio',passwordHash:'teste',role:'viewer'}],
  connections:[{_id:'con1',name:'Exemplo',uri:'mongodb://example.invalid',active:true}],
  cpeLocations:[{deviceId:'antigo',latitude:0,longitude:0}]
}
const options = {
  legacyDatabase:{collection: name=>({find:()=>({toArray:async()=>legacy[name] || []})})},
  operationalDatabase:{collection:()=>({findOne:async()=>({_deviceId:{_SerialNumber:sn}}),countDocuments:async()=>1})},
  mode:'production',environmentConnections:[],encryptConnectionUri:()=>({fixture:true})
}
await control.initializeControlStore(options)
await control.initializeControlStore(options)
assert.equal((await control.listAppUsers()).length,1)
assert.deepEqual((await control.activeMongoConnection()).uri_encrypted,{fixture:true})
assert.equal((await db.query('SELECT device_id FROM cpe_locations')).rows[0].device_id,sn)
assert.deepEqual(await control.getUserResourceAcl('teste','map'),{canRead:false,canWrite:false})
for(const canWrite of [false,true]){
  const acl={canRead:true,canWrite}
  await control.saveUserResourceAcl('teste','map',acl,'teste')
  assert.deepEqual(await control.getUserResourceAcl('teste','map'),acl)
}
console.log('OK migração repetida, localização pelo serial, conexões simuladas e permissões persistidas')
if(process.argv.includes('--load')){
  const start=performance.now()
  for(let i=0;i<1001;i++){
    await h.captureCpeSnapshot({sn:'CPE-'+i,genieacsId:String(i),fields:{[dns]:'192.0.2.4'},online:true,
      wifiChannels:[{channel:6,radioIndex:1,isAuto:true,bandwidth:20}],
      wifiSiteSurvey:[{ssid:'Exemplo',bssid:'02:11:22:33:44:55',channel:6,rssi:-62}]})
  }
  assert.equal((await db.query("SELECT count(*)::int AS n FROM cpe_current_state WHERE sn LIKE 'CPE-%'")).rows[0].n,1001)
  console.log('1001 gravações sintéticas em memória (ms)',Math.round(performance.now()-start))
}
{
  const {applyLocations,previewLocations,registerAddressImports}=await import('../../backend/src/address-import.mjs')
  const {default:Fastify}=await import('../../backend/node_modules/fastify/fastify.js')
  const api=Fastify()
  const docs=[{_deviceId:{_SerialNumber:'A'},PPP:{Username:{_value:'um'}}},{_deviceId:{_SerialNumber:'B'},PPP:{Username:{_value:'dois'}}}]
  const mongo={collection:()=>({find:()=>docs})}
  const devices=[{sn:'A',logins:['um']},{sn:'B',logins:['dois']}]
  delete process.env.CEP_LOOKUP_URL
  const adminOnly=async(req,reply)=>{
    if(!req.headers.actor)return reply.code(403).send({})
    req.analyticsSession={username:req.headers.actor}
  }
  registerAddressImports(api,{database:()=>mongo,adminOnly,paths:['PPP.Username'],sql:h.postgresClient,getLocations:h.getCpeLocations})
  const post=(suffix,payload,actor='test')=>api.inject({url:'/analytics/api/admin/locations/'+suffix,method:'POST',headers:{actor},payload})
  const csv='login;cep;X;Y\num;09626140;-23.64;-46.57\ndois;01234567;;\nsem-vinculo;12345678;;'
  const plan=()=>post('preview',{source:'csv',csv})
  assert.equal((await post('preview',{source:'csv',csv},'')).statusCode,403)
  const {token,rows}=(await plan()).json()
  assert.equal(rows.filter(x=>x.ready).length,2)
  const get=async sn=>(await h.getCpeLocations()).find(x=>x.sn===sn)
  assert.equal(await get('A'),undefined)
  assert.equal((await post('apply',{token},'other')).statusCode,400)
  const applied=await post('apply',{token})
  assert.equal(applied.statusCode,200,applied.body)
  assert.equal(applied.json().saved,2)
  assert.equal((await post('apply',{token})).statusCode,400)
  assert.equal((await get('A')).latitude,-23.64)
  assert.equal((await get('B')).longitude,null)
  const change=(await plan()).json()
  docs[0].PPP.Username._value='outra'
  assert.equal((await post('apply',{token:change.token})).statusCode,400)
  docs[0].PPP.Username._value='um'
  const refreshed=(await plan()).json()
  assert.equal((await post('apply',{token:refreshed.token})).json().saved,2)
  const stale=await previewLocations([{login:'um',cep:'01234567'},{login:'dois',cep:'01234567'}],'csv',devices,await h.getCpeLocations(),async()=>({}))
  await h.saveCpeLocation('B',{cep:'01234567',street:'Rua',state:'SP',city:'Cidade',neighborhood:'',complement:'',latitude:-24,longitude:-47},'test')
  await assert.rejects(applyLocations(h.postgresClient(),stale,devices,'test'),/localização mudou/)
  assert.equal((await get('A')).cep,'09626140')
  assert.equal((await get('B')).source,'manual')
  assert.equal((await plan()).json().rows[1].ready,false)
  await assert.rejects(db.exec("UPDATE cpe_locations SET longitude=NULL WHERE device_id='B'"))
  await api.close()
  console.log('OK importação HTTP, controle de lote, preservação manual e reversão transacional')
}

{
  const {migrateNbi,checkPending,operationHistory,recordOperation}=await import('../../backend/src/nbi-audit.mjs')
  const {registerNbi}=await import('../../backend/src/nbi-routes.mjs')
  const {default:Fastify}=await import('../../backend/node_modules/fastify/fastify.js')
  const sql=h.postgresClient()
  await migrateNbi(sql)
  await migrateNbi(sql)
  const api=Fastify()
  const device='qa-device',taskId='a'.repeat(24),faultId=device+':task_'+taskId
  const task={_id:taskId,device,name:'reboot',timestamp:new Date(),parameterValues:[['Device.Password','never-store']]}
  const fault={_id:faultId,code:'cwmp.9005',timestamp:new Date()}
  let faulted=false,missing=false,timeout=false,postCount=0,observations=0
  const source={collection:kind=>({
    find:()=>({limit:()=>({toArray:async()=>[{_id:device}]})}),
    countDocuments:async()=>1,
    aggregate:()=>({toArray:async()=>{
      const tasks=kind==='tasks'
      const row={...(tasks?task:fault),identity:{_SerialNumber:sn},key:tasks?taskId:faultId,
        deviceId:device,related:tasks?(faulted?[fault]:[]):[task]}
      return [{items:missing?[]:[row],total:[{count:1}]}]
    }})
  })}
  api.addHook('preHandler',async req=>{
    req.analyticsSession={username:'operator',role:req.headers.role||'viewer',authSource:'analytics'}
  })
  const send=async (url,opts)=>{
    postCount++
    const [sent]=await sql`SELECT * FROM nbi_operations WHERE status='sent'`
    assert.ok(sent && sent.sent_at && sent.requested_at)
    observations++
    if(timeout)throw new DOMException('never-store','TimeoutError')
    if(opts.method==='DELETE'||url.pathname.endsWith('/retry'))return new Response(null,{status:200})
    return Response.json({_id:taskId,token:'never-store'},{status:202})
  }
  registerNbi(api,{db:()=>source,sql:()=>sql,profileFor:req=>req.headers.profile||'redes',mode:'production',baseFor:()=>new URL('http://nbi.invalid'),send})
  const call=async(path,code,payload,headers={})=>{
    const response=await api.inject({method:payload?'POST':'GET',url:'/analytics/api/'+path,payload,headers})
    assert.equal(response.statusCode,code,response.body)
    assert.doesNotMatch(response.body,/never-store/)
    return response.json()
  }
  const start='cpes/'+sn+'/actions/reboot'
  const body={operationId:'1'.repeat(32),confirm:'reboot'}
  for(const profile of ['atendimento','gerencia']){
    await call(start,403,body,{profile})
    await call('inventory/tasks',403,null,{profile})
    await call('cpes/'+sn+'/operations',403,null,{profile})
    await call('inventory/faults/actions/clear',403,body,{profile})
  }
  await call(start,400,{...body,confirm:false})
  assert.equal(postCount,0)
  assert.equal((await call(start,202,body)).status,'queued')
  await call(start,409,body)
  await call(start,409,{...body,operationId:'2'.repeat(32)})
  assert.equal(postCount,1)
  const [item]=(await call('inventory/tasks',200)).items
  assert.equal(item.username,'operator')
  const cancel='inventory/tasks/actions/cancel'
  const selection={id:item.id,revision:item.revision,operationId:'3'.repeat(32),confirm:'cancel'}
  await call(cancel,400,{...selection,id:'*'})
  await call(cancel,400,{...selection,confirm:false})
  missing=true
  await call(cancel,409,selection)
  missing=false
  faulted=true
  await call(cancel,409,selection)
  assert.equal(postCount,1)
  const history=async()=> (await operationHistory(sql,sn,1,false)).items
  const poll=async(tasks,faults)=>{
    await sql`UPDATE nbi_operations SET checked_at=now()-interval '5 minutes'`
    await checkPending(sql,async()=>({tasks:new Map(tasks),faults:new Map(faults)}))
  }
  await checkPending(sql,async()=>assert.fail('verificação prematura'))
  await poll([],[])
  assert.equal((await history())[0].status,'unknown')
  await poll([[taskId,device]],[])
  assert.equal((await history())[0].status,'queued')
  await poll([],[[faultId,{code:fault.code}]])
  assert.equal((await history())[0].status,'failed')
  const [failed]=(await call('inventory/tasks',200)).items
  await call('inventory/tasks/actions/retry',202,{...selection,confirm:'retry',revision:failed.revision})
  faulted=false
  assert.equal((await call(cancel,200,{...selection,operationId:'4'.repeat(32)})).status,'cancelled')
  assert.equal((await history()).find(r=>r.command==='retry').status,'cancelled')
  faulted=true
  const [failure]=(await call('inventory/faults',200)).items
  const clear={...selection,id:faultId,operationId:'5'.repeat(32),revision:failure.revision,confirm:'clear'}
  await call('inventory/faults/actions/clear',400,{...clear,confirm:''})
  await call('inventory/faults/actions/clear',200,clear,{role:'admin',profile:'gerencia'})
  missing=true
  timeout=true
  const uncertain={...body,operationId:'6'.repeat(32)}
  await call(start,504,uncertain)
  await call(start,409,uncertain)
  await poll([],[])
  await migrateNbi(sql)
  const audit=await call('cpes/'+sn+'/operations',200)
  assert.equal(audit.total,5)
  assert.equal(audit.items[0].status,'unknown')
  assert.equal(audit.items.find(row=>row.command==='clear').role,'admin')
  assert.ok(audit.items.every(row=>row.sent_at && row.requested_at && row.username==='operator' && row.auth_source==='analytics'))
  assert.equal((await call('cpes/'+sn+'/operations?pending=1',200)).total,1)
  assert.equal(postCount,5)
  assert.equal(observations,5)
  let unsafe=false
  await assert.rejects(recordOperation(async()=>{throw Error('no database')},{},async()=>{unsafe=true}))
  assert.equal(unsafe,false)
  await api.close()
  console.log('OK NBI simulada, auditoria prévia, permissões, duplicidade, confirmação, fila, falha, retry, cancelamento, limpeza e timeout')
}
{
  const {migrateCatalog,readCatalog,registerCatalog,classifier}=await import('../../backend/src/equipment-catalog.mjs')
  const {default:Fastify}=await import('../../backend/node_modules/fastify/fastify.js')
  const api=Fastify(),sql=h.postgresClient()
  const rows=['A','B','C'].map((sn,i)=>({sn,deviceId:'id'+sn,manufacturer:'X',productClass:i===2?'B':'A',hardware:'1'}))
  await migrateCatalog(sql)
  api.addHook('preHandler',async req=>{req.analyticsSession={username:'QA',role:req.headers.profile==='admin'?'admin':'viewer'}})
  registerCatalog(api,{sql:()=>sql,fleet:()=>rows,profile:req=>req.headers.profile})
  async function call(method,path,payload,code=200,profile='redes'){
    const response=await api.inject({url:'/analytics/api/equipment-catalog'+path,method,payload,headers:{profile}})
    assert.equal(response.statusCode,code,response.body.slice(0,200))
    return response.json()
  }
  const input={kind:'groups',id:'grupo123',revision:0,value:{name:'Rede'}}
  await call('GET','',undefined,403,'atendimento')
  assert.equal((await call('GET','',undefined,200,'gerencia')).canEdit,false)
  await call('PUT','',input,403,'gerencia')
  await call('POST','/preview',input,403,'gerencia')
  await call('PUT','',input,400)
  async function change(x,expected) {
    const data={...x,revision:(await call('GET','')).revision}
    const preview=await call('POST','/preview',data)
    assert.equal(preview.affected,expected)
    const op={...data,token:preview.token,confirm:true}
    await call('PUT','',op)
    await call('PUT','',op,409)
    return preview
  }
  await change(input,0)
  const model={kind:'models',id:'modelo01',value:{name:'Teste',brand:'Marca',groups:[input.id],approval:'Homologado',life:'EOS',
    rules:['A','B'].map(productClass=>({manufacturer:'X',productClass,evidence:'Ficha técnica'}))}}
  const preview=await change(model,3)
  assert.deepEqual(preview.breakdown.map(x=>x.matched),[2,1])
  const m={...model,revision:2,id:'modelo02'}
  const conflict=await call('POST','/preview',m)
  assert.equal(conflict.conflicts.length,2)
  await call('PUT','',{...m,token:conflict.token,confirm:true},409)
  await call('POST','/preview',{...m,value:{...m.value,rules:[{manufacturer:'X'}]}},400)
  await change({kind:'overrides',id:'A',value:{life:'EOL'}},1)
  await migrateCatalog(sql)
  const state=await readCatalog(sql), resolve=classifier(state)
  assert.equal(resolve(rows[0]).life,'EOL')
  assert.equal(resolve(rows[1]).life,'EOS')
  assert.equal(resolve(rows[0]).approval,'Homologado')
  assert.deepEqual(resolve(rows[0]).groups,['Rede'])
  assert.equal(classifier({...state,models:[...state.models,m.value]})(rows[0]).ambiguous,true)
  const del={...input,remove:true,revision:3}
  const check=await call('POST','/preview',del)
  rows[1].deviceId='replaced'
  await call('PUT','',{...del,token:check.token,confirm:true},409)
  await change(del,3)
  assert.deepEqual(classifier(await readCatalog(sql))(rows[0]).groups,[])
  const history=await call('GET','/history',undefined,200,'admin')
  assert.equal(history.items.length,5)
  assert.equal(history.items[1].previous.name,'Rede')
  assert.equal(history.items[1].value,null)
  assert.ok(history.items.every(x=>x.author==='QA'&&x.changed_at))
  await api.close()
  console.log('OK catálogo, conflitos, herança, prévia, concorrência, perfis e auditoria persistente')
}
await db.close()
console.log('OK PostgreSQL em memória: schema, DNS 7/8/90/91, CPU, canais, modos, vizinhos e reboot')
