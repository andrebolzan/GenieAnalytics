import { writeFileSync, renameSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const models = [
  ['Aurora','AX600'], ['Aurora','N150'], ['Brisa','Fiber 5'], ['Brisa','Fiber 6'],
  ['Cobalto','Wave'], ['Cobalto','Wave Pro'], ['Delta QA','G4'], ['Delta QA','G5'],
  ['Estrela','Mesh'], ['Estrela','Bridge']
]
const vendors = ['Lume', 'Orla', 'Nuvem', 'Pico']
const hex = n => n.toString(16).padStart(2,'0').toUpperCase()
const mac = (i,j) => `02:DA:00:${hex(j%4)}:${hex(i)}:${hex(j)}`
const hour = 3600000

function device(i, epoch) {
  const m = (i-1)%10
  const [manufacturer,model] = models[m]
  const id = 'QA'+String(i).padStart(4,'0')
  const status = i<=70?'online':i<=85?'offline':i<=95?'abandonada':'arquivada'
  const ageMinutes = [i%20+1,180+i*5,14400+i*30,60000+i*40][['online','offline','abandonada','arquivada'].indexOf(status)]
  const at = h => new Date(epoch-ageMinutes*60000-h*hour).toISOString()
  const lastInform = at(0)
  const legacy = m%2===1
  const radio = m!==9
  const root = legacy?'InternetGatewayDevice':'Device'
  const ppp = legacy?root+'.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1':'Device.PPP.Interface.1'
  const path = root+'.DeviceInfo.ProcessStatus.CPUUsage'
  const login = {type:'PPPoE',path:ppp+'.Username',value:'fibra'+i+'@qa.invalid'}
  const uptime = (i*37%680+4)*3600+i
  const wanIp = '192.0.2.'+i
  const ipv6 = legacy?null:'2001:db8:'+hex(i)+'::1'
  const tags = [i%3?'Residencial':'Empresa','Setor '+(i%4+1),status]
  if (i%11===0 || i>95) tags.push('RMA')
  const firmware = `${m+1}.2.${i%3}`
  const cpuHistory = Array.from({length:721},(_,k)=>{
    const h = 720-k
    const load = 24+14*Math.cos((epoch/hour-ageMinutes/60-h-22)*Math.PI/12)+(i*13+h*7)%17
    const value = Math.round(load+(i%7===0?30:0)+(h%53===0?12:0))
    return {timestamp:at(h),value,ram:Math.round(32+i%24+load/2),
      temperature:legacy?null:Math.round(34+value*.44+i%6)}
  })
  const latest = cpuHistory.at(-1)
  const cpu = {path,value:latest.value,timestamp:lastInform}
  const channelPath = legacy?root+'.LANDevice.1.WLANConfiguration.1.Channel':'Device.WiFi.Radio.1.Channel'
  const channel = [1,6,11][i%3]
  const fields = {
    [root+'.DeviceInfo.SerialNumber']:id,[root+'.DeviceInfo.SoftwareVersion']:firmware,
    [root+'.DeviceInfo.UpTime']:uptime,[path]:cpu.value,[login.path]:login.value,
    [legacy?ppp+'.ExternalIPAddress':'Device.IP.Interface.1.IPv4Address.1.IPAddress']:wanIp,
    ...(ipv6?{'Device.IP.Interface.1.IPv6Address.1.IPAddress':ipv6}:{}),
    ...(radio?{[channelPath]:channel,[channelPath.replace('Channel','Enable')]:true}:{})
  }
  const clients = Array.from({length:radio?4+i%5:2},(_,j)=>{
    const wifi = j>=2
    return {mac:mac(i,j+1),vendor:vendors[(j+1)%4],hostname:['TV','PC','Tablet','Fone'][j%4]+'-'+j,
      ip:'192.168.1.'+(100+j),wifi,connectionType:(wifi?'WiFi':'Ethernet')+' · DHCP',
      rssi:wifi && m!==1?-38-(i*7+j*11)%50:null,firstSeen:at(90+j),lastSeen:lastInform,recentlyObserved:status==='online'}
  })
  const channels = radio?[channel,...(m===1?[]:[36+4*(i%4)])].map((channel,j)=>({
    channel,radioIndex:j+1,bandwidth:j?80:20,isAuto:true,changedAt:at(48)
  })):[]
  const survey = channels.flatMap(({channel,bandwidth},j)=>Array.from({length:4},(_,k)=>{
    const ch = j?36+4*k:1+(channel+k*3)%11
    return {ssid:'Vizinha-'+i+'-'+j+k,bssid:mac(i,30+j*4+k),channel:ch,frequencyMHz:(j?5000:2407)+5*ch,
      bandwidth,rssi:-46-(i+9*k)%42,collectedAt:lastInform}
  }))
  const old = 'antigo'+i+'@qa.invalid'
  const logins = [{...login,firstSeen:at(120),lastSeen:lastInform},{...login,value:old,firstSeen:at(960),lastSeen:at(121)}]
  const changes = [{fieldPath:login.path,oldValue:old,newValue:login.value,changedAt:at(120)}]
  if(radio) changes.unshift({fieldPath:channelPath,oldValue:channel===1?6:1,newValue:channel,changedAt:at(48)})
  const reboot = {detectedAt:at(uptime/3600),previousUptimeSeconds:960000,uptimeSeconds:0,droppedSeconds:960000,parameterPath:root+'.DeviceInfo.UpTime'}
  const events = [{eventType:'first_seen',occurredAt:at(960)},
    {eventType:'reboot_detected',occurredAt:reboot.detectedAt,details:reboot},
    {eventType:'login_changed',occurredAt:at(120),details:{from:old,to:login.value}},
    ...changes.map(details=>({eventType:'parameter_changed',occurredAt:details.changedAt,details}))]
  for(const [eventType,h] of [['went_offline',1],['abandoned',168],['archived',720]])
    if(ageMinutes>60*h) events.push({eventType,occurredAt:at(-h)})
  events.sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt))
  const point = {id,label:id,manufacturer,model,latitude:-23.51+i%10*.004,longitude:-46.63+Math.floor((i-1)/10)*.005,
    street:'Rua Simulada '+i,cep:'00000-000',neighborhood:tags[1],city:'Vila QA',state:'SP',complement:''}
  const cpe = {id,serial:id,manufacturer,model,firmware,hardware:m===1?null:'Rev '+(1+i%3),mac:mac(i,0),
    status,tags,uptime,wanIp,ipv6,lastInform,login,cpu,fields}
  return {cpe,cpuHistory,clients,channels,survey,changes,logins,reboot,events,point,ageMinutes}
}

export function seed(date='2026-12-16T15:00:00Z'){
  const epoch = Date.parse(date)
  return {generatedAt:new Date(epoch).toISOString(),devices:Array.from({length:100},(_,i)=>device(i+1,epoch))}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const file = new URL('./base.json',import.meta.url)
  const tmp = new URL('./base.json.tmp',import.meta.url)
  writeFileSync(tmp,JSON.stringify(seed(process.argv[2])),{flag:'wx'})
  renameSync(tmp,file)
}
