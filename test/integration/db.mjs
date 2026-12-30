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
await h.recordCpuSample(sn,{value:0,path:'Device.DeviceInfo.CPUUsage',timestamp:new Date()})
assert.equal((await h.getCpuSamples(sn)).length,1)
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

await db.close()
console.log('OK PostgreSQL em memória: schema, DNS 7/8/90/91, CPU, canais, modos, vizinhos e reboot')
