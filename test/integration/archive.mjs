import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const folder=resolve(process.env.GA_TEST_ROOT||'../..')
const db=new PGlite()
function adapter(conn){
 const sql=(parts,...params)=>parts[0]==="ARRAY[]::text[]"?{literal:parts[0]}:query(parts,...params)
 const query=async(parts,...params)=>{
   const args=[];const text=parts.reduce((t,p,i)=>t+(i?(params[i-1]?.literal || "$"+args.push(params[i-1])):"")+p,"")
   if(args.some(a=>a instanceof Promise))throw Error(text.slice(0,100))
   const result=await conn.query(text,args)
   return Object.assign(result.rows,{count:result.affectedRows})
 }
 sql.json=JSON.stringify
 sql.unsafe=literal=>({literal})
 sql.array=x=>x
 sql.begin=fn=>db.transaction(tx=>fn(adapter(tx)))
 sql.end=async()=>{}
 return sql
}
globalThis.pgtest=adapter(db)
const sn='T-123',item={_id:'DOC-123',_lastInform:new Date(),_deviceId:{_SerialNumber:sn,_Manufacturer:'Teste',_ProductClass:'XYZ'},Device:{PPP:{Interface:{1:{Username:{_value:'login1'}}}}}}
let reads=0
function rows(filter){
  reads++
  const excluded=filter?.$and?.[0]?.['_deviceId._SerialNumber']?.$nin||filter?.['_deviceId._SerialNumber']?.$nin||[]
  return excluded.includes(sn)?[]:[item]
}
globalThis.fakeDb={command:async()=>({ok:1}),collection(){return {
  findOne:async()=>item,countDocuments:async filter=>rows(filter).length,
  find(filter){const r=rows(filter);return {sort(){return this},limit(){return this},batchSize(){return this},maxTimeMS(){return this},toArray:async()=>r,async *[Symbol.asyncIterator](){yield* r}}},
  aggregate(pipeline){const list=rows(pipeline[0].$match);return {toArray:async()=>pipeline.some(p=>p.$facet)?[{documents:list,countRows:[{total:list.length}]}]:list}}
}}}
const server=pathToFileURL(folder+'/backend/src/server.mjs').href
registerHooks({
 resolve(id,ctx,next){
    if(id==='postgres')return {url:'data:text/javascript,export default ()=>globalThis.pgtest',shortCircuit:true}
    if(id==='mongodb' && ctx.parentURL===server)return {url:'data:text/javascript,export class MongoClient {connect(){} db(){return globalThis.fakeDb} async close(){}}',shortCircuit:true}
    return next(id,ctx)
 },
 load(url,ctx,next){
    const r=next(url,ctx)
    if(url===server)r.source=String(r.source).replace('await app.listen({ port: PORT, host: HOST });','globalThis.server=app; globalThis.collect=collectCpeCpuSnapshots;').replace('logger: true','logger: false')
    return r
 }
})
const password=randomBytes(24).toString('hex')
Object.assign(process.env,{TLS_ENABLED:'false',APP_MODE:'production',MONGODB_DATABASE:'mock',MONGODB_URI:'mongodb://mock/mock',ANALYTICS_HISTORY_URL:'postgres://mock/test',ANALYTICS_INITIAL_ADMIN_PASSWORD:password,ANALYTICS_CONFIG_KEY:randomBytes(32).toString('hex')})
await import(server)
const app=globalThis.server
assert.ok(app)
await db.exec("UPDATE app_users SET must_change_password=false WHERE username='admin'")
const login=await app.inject({url:'/analytics/api/auth/login',method:'POST',payload:{username:'admin',password}})
assert.equal(login.statusCode,200,login.body)
let cookie=login.headers['set-cookie'].split(';')[0]
async function api(path,method='GET',payload,status=200){
 const r=await app.inject({url:'/analytics/api/'+path,method,payload,headers:{cookie}})
 assert.equal(r.statusCode,status,path+' '+r.body.slice(0,170))
 return r.json()
}
const detail='cpes/'+sn
const adminCookie=cookie
await api('admin/users','POST',{username:'viewer',password,role:'viewer'},201)
await db.exec("UPDATE app_users SET must_change_password=false WHERE username='viewer'")
const viewer=await app.inject({url:'/analytics/api/auth/login',method:'POST',payload:{username:'viewer',password}})
assert.equal(viewer.statusCode,200)
const viewerCookie=viewer.headers['set-cookie'].split(';')[0]
cookie=viewerCookie
await api(detail+'/ids','GET',undefined,403)
await api(detail+'/archive','POST',{confirm:sn},403)
await api('inventory/devices?archived=1','GET',undefined,403)
cookie=adminCookie
await api('admin/users/viewer/device-profile','PUT',{profile:'gerencia'})
assert.equal((await api(detail+'/ids')).genieacsId,item._id)
await api(detail+'/archive','POST',{confirm:'errado'},400)
assert.equal((await api('inventory/devices')).total,1)
await api(detail+'/archive','POST',{confirm:sn})
item._deviceId._ProductClass='CHANGED'
await api(detail+'/archive','POST',{confirm:sn},409)
await api(detail+'/location','POST',{},409)
const before=reads
const archived=await api('inventory/devices?archived=1&search=XYZ')
assert.equal(archived.total,1)
assert.equal(archived.items[0].model,'XYZ')
assert.equal((await api(detail)).cpe.model,'XYZ')
for(const suffix of ['ids','history','wifi-analysis','configuration','traffic?hours=168','clients','logins']){
 assert.ok((await api(detail+'/'+suffix)).archivedAt)
}
assert.equal(reads,before)
assert.equal((await api('inventory/devices')).total,0)
assert.equal((await api('cpes/map/points')).cpes.length,0)
await globalThis.collect()
assert.equal((await db.query('SELECT count(*)::int AS n FROM cpe_snapshots')).rows[0].n,0)
await api('admin/users/viewer/device-profile','PUT',{profile:'redes'})
cookie=viewerCookie
assert.equal((await api(detail+'/ids')).sn,sn)
cookie=adminCookie
await api('admin/users/viewer/device-profile','PUT',{profile:'atendimento'})
cookie=viewerCookie
await api(detail+'/ids','GET',undefined,403)
await api(detail,'GET',undefined,404)
await app.close()
await db.close()
console.log('OK permissões, arquivo congelado, consulta de guias, mapa e exclusão da coleta')
