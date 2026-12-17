import assert from 'node:assert/strict'

let cookie
async function api(path, body) {
  const headers = cookie ? {cookie} : {}
  if (body) headers['content-type'] = 'application/json'
  const response = await fetch('http://frontend/analytics/api/' + path, {
    headers, method: body ? 'POST' : 'GET', body: JSON.stringify(body),
    redirect: 'error', signal: AbortSignal.timeout(15000)
  })
  assert.equal(response.status, 200)
  if (path === 'auth/login') cookie = response.headers.get('set-cookie').split(';')[0]
  return response.json()
}

try {
  const health = await api('health')
  assert.equal(health.status, 'ok')
  assert.equal(health.database, 'connected')
  assert.equal(health.history, 'postgresql-connected')
  await api('auth/login', {username:'admin', password:process.env.ANALYTICS_DEV_ADMIN_PASSWORD})
  assert.equal((await api('admin/about')).runtimeMode, 'development')
  assert.equal((await api('overview')).inventory.devices, 100)
  for (const panel of ['lifecycle-summary','wifi-summary','stability-summary']) {
    assert(await api('cpes/' + panel))
  }
  for (const sn of ['QA0001','QA0002','QA0100']) {
    assert.equal((await api('cpes/' + sn)).cpe.serial, sn)
  }
  await api('auth/logout', {})
  console.log('QA HTTP OK')
} catch {
  console.error('Falha na validação HTTP de QA')
  process.exitCode = 1
}
