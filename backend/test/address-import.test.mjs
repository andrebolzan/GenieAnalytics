import test from 'node:test'
import assert from 'node:assert/strict'
import {csvRecords,inventoryLogins,ixcRecords,lookupCep,previewLocations} from '../src/address-import.mjs'

const users=[{sn:'A',logins:['um']},{sn:'B',logins:['dois']}]
const noLookup=async()=>({})
const preview=(csv,inventory=users)=>previewLocations(csvRecords(csv),'csv',inventory,[],noLookup)

test('CSV UTF-8, X latitude e Y longitude, CEP com zero, aspas e vírgula',async()=>{
  const [a,b]=await preview('\uFEFFlogin;cep;coordenadaX;coordenadaY\r\n"um";09626-140;-23,5;-46.8\r\ndois;09626140;;')
  assert.deepEqual([a.sn,a.cep,a.latitude,a.longitude],['A','09626140',-23.5,-46.8])
  assert.deepEqual([b.ready,b.latitude,b.longitude],[true,null,null])
  assert.throws(()=>csvRecords('login;cep;longitude;latitude\na;10000000;-45;-23'))
  assert.equal(csvRecords('"a;b";01234567')[0].login,'a;b')
})
test('CSV recusa dados incompletos, fora do limite e linhas duplicadas',async()=>{
  for(const line of ['um;123','um;09626140;1;', 'um;09626140;91;0','um;09626140;0;181','um;09626140;abc;1','um;09626140;1','outro;09626140','um;09626140\num;09626140']){
    assert.ok((await preview(line)).every(x=>!x.ready))
  }
  assert.throws(()=>csvRecords('um;09626140\n'.repeat(501)))
})
test('não aceita login duplicado, serial duplicado ou várias contas na mesma CPE',async()=>{
  for(const devices of [[...users,{sn:'C',logins:['um']}],[...users,{sn:'A',logins:[]}],[{sn:'A',logins:['um','outra']}]]){
    assert.equal((await preview('um;09626140',devices))[0].ready,false)
  }
})
test('consulta apenas campos de login e serial do inventário',async()=>{
  const db={collection(name){assert.equal(name,'devices');return {find(_,opts){
    assert.deepEqual(Object.keys(opts.projection),['_deviceId._SerialNumber','_id','PPP.Username._value'])
    return [{_deviceId:{_SerialNumber:'A'},PPP:{Username:{_value:'um'}}}]
  }}}}
  assert.deepEqual(await inventoryLogins(db,['PPP.Username']),users.slice(0,1))
})
test('IXC usa apenas origem configurada, página e mapeamento, sem repassar campos extras',async()=>{
  const env={IXC_URL:'https://erp.invalid',IXC_TOKEN:'mock',IXC_FIELD_CEP:'cep_instalacao'}
  const page=await ixcRecords(2,env,async(url,token,query)=>{
    assert.equal(url.href,'https://erp.invalid/webservice/v1/radusuarios')
    assert.equal(query.page,'2')
    return {total:'101',registros:[{login:'um',cep_instalacao:'09626140',latitude:'-23',longitude:'-46',senha:'ignorar'}]}
  })
  assert.equal(page.records[0].line,101)
  assert.equal(page.records[0].cep,'09626140')
  assert.ok(!('senha' in page.records[0]))
  await assert.rejects(ixcRecords(1,{}))
  await assert.rejects(ixcRecords(1,{...env,IXC_URL:'http://erp.invalid'}))
})
test('um CEP compartilhado gera uma estimativa única por lote e falha preserva cadastro pendente',async()=>{
  let requests=0
  const geo=cep=>lookupCep(cep,{CEP_LOOKUP_URL:'https://geo.invalid/{cep}'},async url=>{
    requests++
    assert.equal(url.pathname,'/09626140')
    return {ok:true,json:async()=>({cep,city:'SBC',location:{coordinates:{latitude:'-23',longitude:'-46'}}})}
  })
  const records=csvRecords('um;09626140\ndois;09626140')
  const rows=await previewLocations(records,'csv',users,[],geo)
  assert.equal(requests,1)
  assert.ok(rows.every(x=>x.estimated && x.latitude===-23 && x.longitude===-46))
  const pending=await previewLocations(records,'csv',users,[],async()=>{throw Error()})
  assert.ok(pending.every(r=>r.ready && r.latitude===null && !r.estimated))
})
test('simulados antigos exigem opção expressa, manuais não podem ser substituídos',async()=>{
  for(const source of ['manual','legacy','ixc']){
    const old=[{sn:'A',source,complement:'SIMULADO'}]
    for(const replace of [true,false]){
      const [r]=await previewLocations(csvRecords('um;09626140'),'csv',users,old,noLookup,replace)
      assert.equal(r.ready,source==='legacy'&&replace)
    }
  }
})
