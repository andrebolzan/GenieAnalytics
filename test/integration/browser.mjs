import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(10000)
  await page.route('**/*', route => new URL(route.request().url()).hostname === 'frontend'
    ? route.continue() : route.abort())
  const base = 'http://frontend/analytics/'
  await page.addInitScript(() => {
    localStorage.setItem('genieanalytics.widgetsOrder', JSON.stringify([
      'models', 'traffic', 'stability', 'quality', 'firmware', 'lifecycle'
    ]))
  })
  await page.goto(base)
  await page.locator('#auth-source').selectOption('analytics')
  await page.fill('#username', 'admin')
  await page.fill('#password', 'Analytics-QA-123')
  await page.click('.auth-submit')
  const titles = page.locator('.widget-card h3')
  await titles.first().waitFor()
  assert.deepEqual(await titles.allTextContents(), [
    'Distribuição e rankings','Estabilidade do parque','Qualidade e confiabilidade','Conformidade de firmware',
    'Ciclo de vida das CPEs','Visão geral do inventário','Reinicializações recorrentes','Saúde Wi-Fi','Classificação do parque','Distribuição geográfica'
  ])
  await page.getByRole('button', { name: 'Mover Blocos' }).click()
  await page.getByRole('button', { name: 'Restaurar Padrão' }).click()
  assert.equal(await titles.count(), 10)
  assert.equal(await titles.first().textContent(), 'Visão geral do inventário')
  assert.doesNotMatch(await page.locator('.dashboard-widgets').innerText(), /tráfego|vazão|download|upload|consumo/i)
  await page.getByRole('button', { name: 'Concluir Organização' }).click()
  await page.setViewportSize({width:390,height:844})
  await page.waitForFunction(()=>document.body.scrollWidth<=window.innerWidth &&
    [...document.querySelectorAll('.side-nav button')].every(b=>b.scrollWidth<=b.clientWidth+1))
  await page.setViewportSize({width:1440,height:980})
  console.log('OK painel de CPEs com ordem anterior, padrão restaurado e navegação em 390 px')
  await page.getByRole('button',{name:'Usuários logados'}).click()
  await page.locator('.admin-table-wrap tr').filter({hasText:'admin'}).first().waitFor()
  await page.getByRole('button',{name:'Catálogo de equipamentos'}).click()
  await page.getByRole('button',{name:'Novo cadastro'}).click()
  const name='Simulado '+Date.now()
  await page.getByLabel('Marca comercial').fill(name)
  await page.getByLabel('Modelo comercial').fill('Teste')
  await page.getByRole('button',{name:'Adicionar regra'}).click()
  await page.getByLabel('Manufacturer',{exact:true}).fill('QA')
  await page.getByLabel('ProductClass',{exact:true}).fill('Router')
  await page.getByRole('button',{name:'Simular impacto'}).click()
  await page.getByText(/80 correspondências/).waitFor()
  page.once('dialog',dlg=>dlg.accept())
  await page.getByRole('button',{name:'Confirmar gravação'}).click()
  const row=page.locator('.catalog-form article').filter({hasText:name})
  await row.waitFor()
  const grouped=await (await page.request.get(base+'api/dashboard?dimension=brand&selection='+encodeURIComponent(name))).json()
  assert.equal(grouped.inventory,100)
  assert.equal(grouped.total,80)
  const inventory=await (await page.request.get(base+'api/inventory/devices?dimension=brand&selection='+encodeURIComponent(name))).json()
  assert.equal(inventory.total,80)
  assert.equal(inventory.items[0].brand,name)
  const report=await (await page.request.post(base+'api/reports/preview',{data:{dataset:'devices',fields:['id'],groupBy:'brand',limit:2}})).json()
  assert.equal(report.rows.find(row=>row.brand===name).count,80)
  await row.getByRole('button',{name:'Editar'}).click()
  await page.getByRole('button',{name:'Preparar remoção'}).click()
  page.once('dialog',dlg=>dlg.accept())
  await page.getByRole('button',{name:'Confirmar remoção'}).click()
  await page.getByRole('button',{name:'Novo cadastro'}).waitFor()
  await page.getByRole('button',{name:'Histórico',exact:true}).click()
  await page.locator('.catalog-form summary').filter({hasText:'Remoção'}).first().waitFor()
  await page.getByRole('button',{name:'Configurações',exact:true}).click()
  await page.getByRole('button',{name:'Backups'}).click()
  await page.getByText('PostgreSQL · Analytics').waitFor()
  await page.click('.admin-dialog .profile-close')
  console.log('OK usuários logados, políticas, catálogo e totais iguais no painel, inventário e relatório')
  await page.getByRole('button', { name: 'Serviços', exact: true }).click()
  await page.locator('.service-flow-databases .service-node.up').nth(1).waitFor()
  await page.click('.admin-dialog .profile-close')
  await page.goto(base + '#/cpe/cpe-demo-001/overview')
  await page.getByRole("tab", { name: "Diagnóstico" }).waitFor()
  assert.equal(await page.locator('.cpe-action-button').count(), 0)
  await page.getByRole('tab', { name: 'Diagnóstico' }).click()
  await page.goto(base + '#/map')
  await page.locator('.leaflet-container').first().waitFor()
  // Só o navegador recebe respostas simuladas. A API de QA continua bloqueada.
  const detailUrl = base + 'api/cpes/cpe-demo-001'
  const blocked = await page.request.post(detailUrl + '/actions/summon')
  assert.equal(blocked.status(), 403)
  assert.equal((await blocked.json()).status, 'failed')
  let reads = 0
  await page.route(detailUrl, async route => {
    const response = await route.fetch()
    reads++
    await route.fulfill({ response, json: { ...await response.json(), actionsAvailable: true } })
  })
  const posts = []
  const results = [
    { status: 200, json: { status: 'completed', taskId: 'task-1' } },
    { status: 202, json: { status: 'queued', taskId: 'task-2' } },
    { status: 502, json: { status: 'failed', error: 'Falha confirmada.' } },
    { status: 504, json: { status: 'unknown' } }
  ]
  await page.route(detailUrl + '/actions/*', route => {
    posts.push(route.request().url().split('/').pop())
    return results.length ? route.fulfill(results.shift()) : route.abort()
  })
  await page.goto(base + '#/cpe/cpe-demo-001/overview')
  const refresh = page.getByRole('button', { name: 'Atualizar dados', exact: true })
  const reboot = page.getByRole('button', { name: 'Reiniciar CPE' })
  const feedback = page.locator('.cpe-action-feedback')
  await refresh.waitFor()
  const initialReads = reads
  page.once('dialog', dialog => dialog.accept())
  await refresh.click()
  await feedback.filter({ hasText: 'concluída pelo GenieACS. Tarefa task-1' }).waitFor()
  page.once('dialog', dialog => dialog.accept())
  await refresh.click()
  assert.equal(reads, initialReads + 1)
  await feedback.filter({ hasText: 'enfileirada' }).waitFor()
  page.once('dialog', dialog => dialog.accept())
  await refresh.click()
  await feedback.filter({ hasText: 'Falha confirmada' }).waitFor()
  page.once('dialog', dialog => dialog.dismiss())
  await reboot.click()
  assert.equal(posts.length, 3)
  for (let i = 0; i < 2; i++) {
    page.once('dialog', dialog => dialog.accept())
    await reboot.click()
    await feedback.filter({ hasText: 'resultado indeterminado' }).waitFor()
  }
  assert.deepEqual(posts, ['summon', 'summon', 'summon', 'reboot', 'reboot'])
  assert.equal(reads, initialReads + 1)
  console.log('OK ficha com ações simuladas, confirmação, quatro resultados e perda de conexão')
  await page.getByRole('tab',{name:'Operações'}).click()
  await page.getByText('Nenhum comando registrado nesta consulta.').waitFor()
  await page.getByRole('button',{name:'Fila de comandos'}).click()
  await page.getByText('Nenhum comando registrado nesta consulta.').waitFor()
  const items = [1,2].map(i=>({id:String(i).repeat(24),sn:'cpe-demo-001',title:'Reiniciar CPE',
    deviceId:'qa-device',manufacturer:'QA',model:'Router',timestamp:new Date().toISOString(),parameters:['Device.WiFi.Radio.1.Channel'],
    origin:'Externa',status:'queued',action:'cancel',revision:'a'.repeat(64)}))
  const selected=[]
  await page.route(base+'api/inventory/tasks**',route=>{
    const request=route.request()
    if(request.method()==='GET')return route.fulfill({json:{items,total:2,page:1,pages:1,writable:true}})
    selected.push(request.postDataJSON())
    return route.fulfill({json:{status:'cancelled',message:'Cancelamento aceito'}})
  })
  await page.goto(base+'#/inventory/tasks')
  await page.locator('.op-panel').getByRole('button',{name:'cpe-demo-001'}).first().click()
  await page.getByText('Nenhum comando registrado nesta consulta.').waitFor()
  assert.ok(page.url().endsWith('/cpe-demo-001/operations'))
  await page.reload()
  await page.getByText('Nenhum comando registrado nesta consulta.').waitFor()
  await page.locator('.op-tools').getByRole('button',{name:'Tarefas',exact:true}).click()
  const panel=page.locator('.op-panel').last()
  await panel.getByLabel('Selecionar '+items[0].id).check()
  assert.equal(await panel.locator('thead input').evaluate(node=>node.indeterminate),true)
  await panel.getByLabel('Selecionar '+items[1].id).check()
  page.once('dialog',dialog=>dialog.dismiss())
  await panel.getByRole('button',{name:'Cancelar tarefas'}).click()
  assert.equal(selected.length,0)
  page.once('dialog',dialog=>dialog.accept())
  await panel.getByRole('button',{name:'Cancelar tarefas'}).click()
  await panel.getByText(/Cancelamento aceito/).first().waitFor()
  assert.deepEqual(selected.map(row=>row.id),items.map(row=>row.id))
  assert.ok(selected.every(row=>row.confirm==='cancel'&&row.revision===items[0].revision))
  assert.notEqual(selected[0].operationId,selected[1].operationId)
  console.log('OK aba Operações, histórico, seleção individual e múltipla, confirmação e cancelamentos simulados')
  assert.deepEqual(errors, [])
  console.log('OK Chromium, sessão, serviços, ficha, diagnóstico e mapa')
} finally {
  await browser.close()
}
