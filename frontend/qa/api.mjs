import { calculateWifiScore } from '../../backend/src/wifi-score.mjs'

function timelineFor({ events, channels }, generatedAt) {
  const since = Date.parse(generatedAt) - 7 * 86400000
  const items = events
    .filter(event => !event.details?.fieldPath?.endsWith('.Channel'))
    .map(event => ({
      ...event,
      category: event.eventType === 'reboot_detected' ? 'telemetry'
        : event.eventType === 'parameter_changed' ? 'configuration' : 'lifecycle'
    }))
  for (const details of channels) {
    items.push({ category: 'wifi', eventType: 'wifi_channel_changed', occurredAt: details.changedAt, details })
  }
  return {
    periodDays: 7,
    items: items.filter(item => Date.parse(item.occurredAt) >= since)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  }
}

const countBy = (rows,key) => Object.entries(Object.groupBy(rows,r=>r[key]))
  .map(([_id,group])=>({_id,devices:group.length})).sort((a,b)=>b.devices-a.devices)
const average = values => Math.round(values.reduce((a,b)=>a+b,0)/values.length)
const matches = (row,name) => name==='RMA'?row.tags.includes(name):row.manufacturer===name

export function createApi({generatedAt,devices},mapCanRead=true){
  const rows = devices.map(({cpe:{fields,cpu,login,...r}})=>({...r,login:login.value,
    name:r.id+' · '+r.tags.slice(2).join(' · '),title:r.id,subtitle:r.model,meta:r.tags.join(' · ')}))
  const manufacturers = countBy(rows,'manufacturer')
  const models = countBy(rows,'model').map(({_id,devices})=>({
    _id:{manufacturer:rows.find(r=>r.model===_id).manufacturer,model:_id},devices}))
  const facets = [...manufacturers.map(r=>r._id),'RMA'].map(name=>{
    const group = rows.filter(r=>matches(r,name))
    return {name,count:group.length,models:countBy(group,'model').map(r=>({name:r._id,count:r.devices}))}
  })
  const online = devices.filter(d=>d.cpe.status==='online')
  const wifi = online.flatMap(d=>d.clients.filter(c=>c.wifi))
  const signals = wifi.map(c=>c.rssi).filter(Number.isFinite)
  const recent = devices.filter(d=>Date.parse(generatedAt)-Date.parse(d.reboot.detectedAt)<=7*86400000).map(d=>d.cpe)
  const points = devices.map(d=>d.point)
  const unique = new Map(rows.filter(row => row.serial?.trim()).map(row => [row.serial, row]))
  const stabilityByManufacturer = Object.entries(Object.groupBy([...unique.values()],
    row => row.manufacturer?.trim() || 'Não informado')).map(([manufacturer, group]) => {
    const tracked = group.filter(row => Number.isSafeInteger(row.uptime) && row.uptime >= 0)
    return {manufacturer, total:group.length, tracked:tracked.length, stable:tracked.filter(row => row.uptime > 86400).length}
  })
  const total = rows.length
  const inventory = {devices:total,tasks:0,faults:0,virtualParameters:0}
  const summary = new Map(Object.entries({
    'auth/session':{authenticated:true,username:'qa',role:'viewer',mapCanRead,mapCanWrite:false},
    settings:{siteName:'QA · '+generatedAt.slice(0,10),timezone:'America/Sao_Paulo'},
    'profile/cpe-list':{},overview:{inventory,generatedAt},
    distribution:{manufacturers,models,firmware:countBy(rows,'firmware'),generatedAt},
    'data-quality':{quality:{total,manufacturerIdentified:total,modelIdentified:total,firmwareIdentified:total,
      lastInformPresent:total,manufacturerMissing:0,modelMissing:0,firmwareMissing:0,lastInformMissing:0}},
    'inventory/device-facets':{manufacturers:facets},
    'cpes/lifecycle-summary':{tracked:total,online:online.length,abandoned:rows.filter(r=>r.status==='abandonada').length,
      archived:rows.filter(r=>r.status==='arquivada').length,new_24h:0,returned_7d:0,abandonmentDays:7,archiveDays:30},
    'cpes/stability-summary':{stabilityByManufacturer,uptimeTracked:total,averageUptimeSeconds:average(rows.map(r=>r.uptime)),
      rebootCount7d:recent.length,devicesRebooted7d:recent.length,sampleIntervalMinutes:60,
      modelsWithMostReboots:countBy(recent,'model').map(({_id,devices})=>({model:_id,devices,rebootCount:devices,
        manufacturer:recent.find(r=>r.model===_id).manufacturer}))},
    'cpes/wifi-summary':{clientsObserved:wifi.length,clientsWithRssiDbm:signals.length,averageRssiDbm:average(signals),
      cpesWithWifiClients:online.filter(d=>d.channels.length).length,weakSignalClients:signals.filter(s=>s<=-71).length,observationWindowMinutes:100},
    'cpes/firmware-compliance':{totalModels:models.length,configuredModels:0,configuredDevices:0,compliantDevices:0,
      nonCompliantDevices:0,compliancePercent:null,models:[]}
  }))
  return function api(url,method='GET'){
    const {pathname,searchParams:q} = new URL(url,'http://localhost')
    const path = pathname.slice('/analytics/api/'.length)
    if(method!=='GET') return [403,{error:'QA somente leitura'}]
    if(summary.has(path)) return [200,summary.get(path)]
    if(path==='cpes/map/points') return mapCanRead?[200,{points,cpes:points}]:[403,{error:'Mapa restrito'}]
    if(path.startsWith('inventory/') && Object.hasOwn(inventory,path.slice(10))){
      const page = Math.max(1,Number(q.get('page'))||1)
      const limit = Math.max(1,Number(q.get('limit'))||25)
      const group = path==='inventory/devices'?rows.filter(r=>
        (!q.get('manufacturer')||matches(r,q.get('manufacturer'))) &&
        (!q.get('model')||r.model===q.get('model')) &&
        Object.values(r).join(' ').toLowerCase().includes((q.get('search')||'').toLowerCase())):[]
      return [200,{page,limit,total:group.length,pages:Math.ceil(group.length/limit),items:group.slice((page-1)*limit,page*limit)}]
    }
    const [,id,tab] = /^cpes\/(QA\d{4})(?:\/([a-z-]+))?$/.exec(path)||[]
    const d = devices.find(d=>d.cpe.id===id)
    if(d){
      const {cpe,cpuHistory,clients,channels,survey,changes,logins,reboot,events,ageMinutes} = d
      const views = {
        detail:{cpe:{...cpe,wifiScore:calculateWifiScore({
          wifiClients:clients.filter(client=>client.wifi),wifiChannels:channels,wifiSiteSurvey:survey
        })},cpuHistory,sampleIntervalMinutes:60,retentionDays:30},
        clients:{items:clients,observationWindowMinutes:100},neighbors:{items:survey},
        wifi:{items:clients.filter(c=>c.wifi)},'wifi-analysis':{channels,survey},logins:{items:logins.map(({type,value,path,...dates})=>({loginType:type,loginValue:value,sourcePath:path,...dates}))},
        configuration:{fields:cpe.fields,changes,currentDiff:[],latestSnapshotAt:cpe.lastInform},
        diagnostic:{...cpe,login:cpe.login.value,wifiClientCount:clients.filter(c=>c.wifi).length,neighborCount:clients.length,ageMinutes,status:ageMinutes<=100?'recent':'stale',staleAfterMinutes:100},
        history:{events,changes},timeline:timelineFor(d,generatedAt),
        reboots:{generatedAt,items:[reboot],count:1,periodDays:90,uptimeReported:true,latestUptimeSeconds:cpe.uptime,
          latestSampleAt:cpe.lastInform,parameterPath:reboot.parameterPath,sampleIntervalMinutes:60}
      }
      if(Object.hasOwn(views,tab||'detail')) return [200,views[tab||'detail']]
    }
    return [404,{error:'Indisponível na base QA'}]
  }
}
