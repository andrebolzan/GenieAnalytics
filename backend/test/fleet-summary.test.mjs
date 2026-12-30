import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarize,firmwareMatrix,readFleet} from '../src/fleet-summary.mjs';
test('unique population, partial uptime / RSSI, recurring reboots, disjoint revisions, overlapping labels',async()=>{
  const now=Date.now();
  const docs=['A','B','C','D','D'].map((sn,i)=>({_deviceId:{_SerialNumber:sn,_Manufacturer:'M',_ProductClass:'T'},
    _id:sn,_lastInform:new Date(now-i*60000),Device:{DeviceInfo:{HardwareVersion:{_value:i===1?'r2':'r1'},SoftwareVersion:{_value:i===2?'':'1'}}}}));
  const rows=await readFleet({find:()=>({toArray:async()=>docs})},{});
  assert.equal(rows.length,3);
  rows[0].labels=['x','y','x'];rows[1].labels=['y'];
  const matrix=firmwareMatrix(rows,[{manufacturer:'M',model:'T',hardware:'r1',version:'1'},{manufacturer:'M',model:'T',version:'1'}]);
  assert.equal(matrix.configuredDevices,1);
  assert.equal(matrix.compliancePercent,100);
  assert.equal(matrix.nonCompliantDevices,0);
  const samples=new Map([['A',{deviceId:'A',uptime:90000,events:2,clients:2,valid:1,signal:-74,weak:1}],
    ['B',{deviceId:'B',uptime:86400}],['C',{deviceId:'old',uptime:88888,valid:1,signal:-42}]]);
  const options={dimension:'labels',now,interval:60000,onlineMinutes:10};
  const d=summarize(rows,{samples},options);
  assert.deepEqual(d.stability,{result:1,evaluated:2,percent:50,coverage:66.7});
  assert.equal(d.recurring.percent,100);
  assert.equal(d.recurring.evaluated,1);
  assert.equal(d.wifi.average,-74);
  assert.equal(d.wifi.cpes,1);
  assert.deepEqual(d.general.stabilitySummary.stabilityByManufacturer,[{manufacturer:"M",total:3,tracked:2,stable:1}]);
  assert.equal(d.general.distribution.models[0].devices,d.inventory);
  assert.equal(d.general.stabilitySummary.modelsWithMostReboots[0].rebootCount,2);
  assert.equal(d.general.wifiSummary.averageRssiDbm,d.wifi.average);
  assert.equal(d.geography,null);
  assert.equal(d.total,3);
  assert.equal(d.overlap,true);
  assert.deepEqual(d.distribution.map(r=>r.total),[2,1,1]);
  const missing=summarize(rows,{samples:new Map()},{...options,selection:'y'});
  assert.equal(missing.total,2);
  assert.equal(missing.stability.percent,null);
  assert.equal(missing.wifi.average,null);
  assert.equal(missing.events,null);
});
