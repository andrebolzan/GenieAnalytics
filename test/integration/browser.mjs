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
    'Distribuição de Modelos', 'Estabilidade Global do Parque', 'Qualidade dos Dados TR-069',
    'Fragmentação de Firmware', 'Ciclo de Vida e Presença'
  ])
  await page.getByRole('button', { name: 'Mover Blocos' }).click()
  await page.getByRole('button', { name: 'Restaurar Padrão' }).click()
  assert.equal(await titles.count(), 5)
  assert.equal(await titles.first().textContent(), 'Estabilidade Global do Parque')
  assert.doesNotMatch(await page.locator('.dashboard-widgets').innerText(), /tráfego|vazão|download|upload|consumo/i)
  await page.getByRole('button', { name: 'Concluir Organização' }).click()
  console.log('OK painel de CPEs com ordem anterior e padrão restaurado')
  await page.getByRole('button', { name: 'Serviços', exact: true }).click()
  await page.locator('.service-flow-databases .service-node.up').nth(1).waitFor()
  await page.click('.admin-dialog .profile-close')
  await page.goto(base + '#/cpe/cpe-demo-001/overview')
  await page.getByRole("tab", { name: "Diagnóstico" }).waitFor()
  assert.equal(await page.locator('.cpe-action-button').count(), 0)
  await page.getByRole('tab', { name: 'Diagnóstico' }).click()
  await page.goto(base + '#/map')
  await page.locator('.leaflet-container').first().waitFor()
  assert.deepEqual(errors, [])
  console.log('OK Chromium, sessão, serviços, ficha, diagnóstico e mapa')
} finally {
  await browser.close()
}
