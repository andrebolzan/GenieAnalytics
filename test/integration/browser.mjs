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
  await page.goto(base)
  await page.locator('#auth-source').selectOption('analytics')
  await page.fill('#username', 'admin')
  await page.fill('#password', 'Analytics-QA-123')
  await page.click('.auth-submit')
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
