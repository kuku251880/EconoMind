/* Verify live providers, monitor transitions, and a mixed-mode long Preview session. */
const assert = require('node:assert/strict')
const { spawn, spawnSync } = require('node:child_process')
const { mkdtempSync, mkdirSync, createWriteStream, writeFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { tmpdir } = require('node:os')
const { chromium } = require('../frontend/node_modules/playwright-core')
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

async function main() {
  const [binary, output, mode = 'session', port = '48768'] = process.argv.slice(2)
  assert.ok(['session', 'online', 'dpi'].includes(mode))
  const results = resolve(output)
  mkdirSync(results, { recursive: true })
  const prefix = mode + '-'
  const scratch = mkdtempSync(join(tmpdir(), 'economind-live-' + prefix))
  const python = resolve('.venv-desktop/Scripts/python.exe')
  const helper = resolve('desktop_webview/observe-live-preview.py')
  const reports = {}
  const save = (name, value) => writeFileSync(join(results, name + '.json'), JSON.stringify(value, null, 2))
  const config = resolve('EconoMind.ini')
  const database = join(scratch, 'qa.sqlite3')
  if (mode === 'online') {
    const fixture = spawnSync(python, ['-m', 'desktop_webview.observe-live-preview', 'seed-stale', database], { encoding: 'utf8' })
    assert.equal(fixture.status, 0, fixture.stderr)
  }
  const program = spawn(resolve(binary), ['--database', database], {
    env: { ...process.env, LOCALAPPDATA: scratch, ECONOMIND_CONFIG: config,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port },
  })
  const native = (action, ...params) => {
    const args = action === 'monitors' ? [] : [String(program.pid), ...params.map(String)]
    const run = spawnSync(python, [helper, action, ...args], { encoding: 'utf8' })
    assert.equal(run.status, 0, run.stderr)
    return JSON.parse(run.stdout)
  }
  let sampler, stream, page, context, browser
  const errors = []
  const checkpoint = (name, out, extra = {}) => {
    out.push({ name, ms: Date.now(), ...extra })
    save('memory-checkpoints', out)
  }
  try {
    if (mode === 'session') {
      sampler = spawn(python, ['-u', helper, 'sample', String(program.pid)])
      stream = createWriteStream(join(results, 'samples.jsonl'))
      sampler.stdout.pipe(stream, { end: false })
    }
    for (let attempt = 0; attempt < 80 && !browser; attempt++) {
      try { browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, { timeout: 450 }) }
      catch { await wait(250) }
    }
    assert.ok(browser, 'Packaged WebView2 CDP is unreachable')
    context = browser.contexts()[0]
    page = context.pages()[0] ?? await context.waitForEvent('page')
    page.on('pageerror', error => errors.push(error.message))
    await page.locator('article').first().waitFor()
    const renderer = await page.evaluate(() => window.pywebview.api.info())
    assert.equal(renderer.data.renderer, 'edgechromium')
    const nav = async route => page.locator('nav a[href="#/' + route + '"]').click()
    if (mode === 'online') {
      await liveProviders(page, nav, reports, save)
    } else {
      await testDpi(page, context, native, nav, results, save)
      if (mode === 'session') await longSession(page, context, native, nav, checkpoint, save)
    }
    assert.deepEqual(errors, [], 'Unexpected React errors')
    await page.locator('[data-action="close"]').click({ timeout: 4000 }).catch(() => {})
    for (let i = 0; i < 50 && program.exitCode === null; i++) await wait(100)
    assert.equal(program.exitCode, 0, 'Packaged Preview should exit cleanly')
  } finally {
    if (program.exitCode === null && page) await page.locator('[data-action="close"]').click({ timeout: 2000 }).catch(() => {})
    if (program.exitCode === null) {
      await wait(750)
      if (program.exitCode === null) spawnSync(python, ['-c',
        'import psutil,sys; p=psutil.Process(int(sys.argv[1])); [c.kill() for c in reversed(p.children(recursive=True)) if c.is_running()]; p.kill()',
        String(program.pid)], { windowsHide: true })
    }
    if (sampler) sampler.kill()
    if (stream) await new Promise((resolve, reject) => { stream.once('error', reject); stream.end(resolve) })
    save(prefix + 'run', { exitCode: program.exitCode, reactErrors: errors })
  }
}

async function liveProviders(page, nav, report, save) {
  const api = (name, ...args) => page.evaluate(({ name, args }) => window.pywebview.api[name](...args), { name, args })
  const ok = result => {
    assert.ok(result?.ok, result?.error?.message)
    return result.data
  }
  await nav('account')
  await page.getByLabel('邮箱', { exact: true }).fill('qa-live@example.invalid')
  await page.getByLabel('密码', { exact: true }).fill('econ-audit-' + require('node:crypto').randomUUID())
  await page.getByRole('button', { name: '注册本地账号', exact: true }).click()
  await page.getByRole('button', { name: '退出登录', exact: true }).waitFor()
  const catalog = ok(await api('catalog', 500))
  const gdp = catalog.find(item => item.topic === 'gdp')
  const rows = ok(await api('snapshot', gdp.id)).rows.filter(row => row.code === 'gdp')
  report.deepseek = { sourceVersion: gdp.id, periods: rows.map(row => row.period), requests: [] }
  await nav('assistant')
  const box = page.getByLabel('研究问题', { exact: true })
  const questions = ['请用所选公开GDP序列概括最近几个季度的变化，只引用本次证据。',
    '接着上一个问题，比较最近两个季度走势，并指出名义现价数据的局限。']
  for (const question of questions) {
    await box.fill(question)
    await page.getByRole('button', { name: '询问 DeepSeek', exact: true }).click()
    await page.waitForFunction(question => {
      const main = document.querySelector('main')
      return main.querySelector('pre')?.textContent.includes(question) || Boolean(main.querySelector('[role=alert]'))
    }, question, { timeout: 100_000 })
    const reply = await page.locator('main').evaluate((node, question) => ({
      error: node.querySelector('[role=alert]')?.textContent,
      answer: node.querySelector('pre')?.textContent.split(question + '\n').at(-1),
    }), question)
    const references = (reply.answer ?? '').split('\n').filter(line => /^\[S\d+\]/.test(line))
    const validated = references.length > 0 && references.every(line =>
      rows.some(row => line.includes(row.period) && line.includes(row.url) && line.includes(String(row.value))))
    report.deepseek.requests.push({ question, ...reply, references: references.length, verifiedPublicReleaseReferences: validated })
    save('deepseek-live', report.deepseek)
    console.log('DeepSeek:', reply.error ?? (validated ? 'verified public references' : 'reference check failed'))
    if (reply.error) break
  }

  report.deepseek.passed = report.deepseek.requests.length === questions.length &&
    report.deepseek.requests.every(request => request.verifiedPublicReleaseReferences && !request.error)
  save('deepseek-live', report.deepseek)

  report.nbs = []
  await nav('system')
  await page.getByText(/SQLite.*ok/).waitFor()
  const before = ok(await api('system_status'))
  for (const [index, topic] of before.topics.entries()) {
    const current = catalog.find(item => item.topic === topic.key)
    const versions = catalog.filter(item => item.topic === topic.key).map(item => item.id)
    const original = ok(await api('snapshot', current.id))
    const started = Date.now()
    await page.getByRole('button', { name: '立即检查', exact: true }).nth(index).click()
    let status = null
    let event = null
    for (let attempt = 0; attempt < 220; attempt++) {
      status = ok(await api('system_status'))
      event = status.events.find(item => item.detail.startsWith(topic.key + ' ·') &&
        Date.parse(item.time) >= started - 1000)
      if (event) break
      await wait(1000)
    }
    await page.waitForFunction(() => !document.querySelector('main h1')?.parentElement?.querySelector('p[role=status]')?.textContent.match(/正在处理/),
      undefined, { timeout: 6000 }).catch(() => {})
    const newCatalog = ok(await api('catalog', 500)).filter(item => item.topic === topic.key)
    const latest = ok(await api('snapshot', newCatalog[0].id))
    const oldCopy = ok(await api('snapshot', current.id))
    const record = { topic: topic.key, previous: { version: current.id, latestPeriod: current.lastPeriod, versions },
      current: { version: latest.id, latestPeriod: newCatalog[0].lastPeriod, versions: newCatalog.map(item => item.id),
        release: latest.rows.at(-1)?.url }, priorVersionUnchanged: JSON.stringify(original) === JSON.stringify(oldCopy),
      checked: status.topics.find(item => item.key === topic.key).checked,
      restoredRelease: newCatalog[0].lastPeriod > current.lastPeriod && latest.id > current.id &&
        /^https:\/\/www\.stats\.gov\.cn\//.test(latest.rows.at(-1)?.url),
      event: event ?? null,
      error: await page.locator('main [role=alert]').first().textContent({ timeout: 500 }).catch(() => null),
      elapsedSeconds: Math.round((Date.now() - started) / 1000) }
    report.nbs.push(record)
    save('nbs-live', report.nbs)
    console.log('NBS', topic.key, record.event?.kind ?? 'timed out', record.previous.latestPeriod, '->', record.current.latestPeriod)
  }
  save('online-result', { deepseek: report.deepseek.passed, nbs: report.nbs.every(item =>
    item.event?.kind === 'update' && item.restoredRelease && item.priorVersionUnchanged) })
}

async function testDpi(page, context, native, nav, output, save) {
  const monitors = native('monitors')
  const origin = native('window')
  const initialMonitor = monitors.findIndex(screen => screen.handle === origin.monitor)
  const unique = new Set(monitors.map(screen => screen.dpi).filter(Boolean))
  const visits = []
  await nav('analysis')
  await page.locator('canvas').first().waitFor()
  const inspect = async () => ({ native: native('window'), web: await page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    const bounds = canvas.getBoundingClientRect()
    return { viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, scrollWidth: document.documentElement.scrollWidth,
      canvases: document.querySelectorAll('canvas').length, canvasCss: [bounds.width, bounds.height],
      canvasPixels: [canvas.width, canvas.height] }
  }) })
  visits.push({ label: 'origin', ...await inspect() })
  for (const [index, monitor] of monitors.entries()) {
    if (monitor.handle === origin.monitor) continue
    native('move', index)
    const state = await inspect()
    visits.push({ label: 'cross-to-' + index, expected: monitor, ...state })
    await page.screenshot({ path: join(output, 'dpi-display-' + index + '.png') })
  }
  if (monitors.length > 1 && initialMonitor >= 0) {
    native('move', initialMonitor)
    visits.push({ label: 'return', expected: monitors[initialMonitor], ...await inspect() })
  }
  for (const visit of visits) {
    const { native: state, web, expected } = visit
    const fitsClient = state.client.every((dimension, index) => Math.abs(dimension - web.viewport[index] * web.dpr) <= 2)
    const canvasMatches = web.canvasCss.every((dimension, index) => Math.abs(web.canvasPixels[index] - dimension * web.dpr) <= 2)
    visit.checks = { perMonitorV2: state.perMonitorV2, fitsClient, canvasMatches,
      monitorMatched: !expected || expected.handle === state.monitor,
      dpiMatched: !expected || !expected.dpi || expected.dpi === state.dpi,
      webScaleMatches: Math.abs(web.dpr - state.dpi / 96) <= 0.01,
      noHorizontalOverflow: web.scrollWidth <= web.viewport[0],
      canvasVisible: web.canvases === 1 && web.canvasCss.every(value => value > 0) }
  }
  const matches = visits.every(visit => Object.values(visit.checks).every(Boolean))
  const status = monitors.length < 2 ? 'single-display' : unique.size < 2 ? 'same-scale-only' : matches ? 'passed' : 'failed'
  save('dpi', { monitors, visits, status })
  console.log('DPI:', monitors.length, 'display(s),', status)
}

async function longSession(page, context, native, nav, checkpoint, save) {
  const cdp = await context.newCDPSession(page)
  const marks = []
  const failures = []
  let cycles = 0
  const windowMeasure = async label => {
    const heap = await cdp.send('Runtime.getHeapUsage')
    const dom = await cdp.send('Memory.getDOMCounters')
    checkpoint(label, marks, { cycles, jsHeapMiB: Number((heap.usedSize / 2**20).toFixed(2)), nodes: dom.nodes,
      window: native('window'), surface: await page.evaluate(() => ({
        route: location.hash, canvas: document.querySelectorAll('canvas').length, visibility: document.visibilityState,
      })) })
  }
  async function exercise() {
    for (const route of ['data', 'analysis', 'assistant', 'forecast', 'reports', 'visualization']) {
      await nav(route)
      if (['analysis', 'forecast', 'visualization'].includes(route)) await page.locator('canvas').first().waitFor()
      else if (route === 'assistant') await page.getByLabel('研究问题', { exact: true }).waitFor()
      else if (route === 'reports') await page.getByRole('button', { name: 'CSV', exact: true }).waitFor()
      else await page.locator('main li').first().waitFor()
    }
    const type = page.getByLabel('图型')
    await type.selectOption('bar')
    await type.selectOption('area')
    await type.selectOption('line')
    assert.equal(await page.locator('canvas').count(), 1)
    await nav('analysis')
    await page.locator('canvas').first().waitFor()
    cycles++
  }
  await exercise()
  await wait(9000)
  await windowMeasure('warm-analysis')
  const start = Date.now()
  async function activeUntil(deadline, next, label) {
    while (Date.now() + 10000 < deadline) {
      try { await exercise() }
      catch (failure) { failures.push({ stage: label, message: String(failure) }); break }
      await wait(8000)
      if (Date.now() >= next) {
        await windowMeasure(label + '-' + cycles)
        next += 60000
      }
    }
    await wait(Math.max(0, deadline - Date.now()))
    await windowMeasure(label + '-end')
  }
  await activeUntil(start + 180000, start + 60000, 'foreground-before')
  console.log('Long session: first three minutes of navigation complete, minimizing test window')
  await page.locator('[data-action="minimize"]').click()
  await wait(30000)
  assert.ok(native('window').minimized, 'Preview should remain minimized')
  await windowMeasure('minimized-30s')
  await wait(120000)
  await windowMeasure('minimized-150s')
  await wait(150000)
  await windowMeasure('minimized-300s')
  native('restore')
  assert.equal(native('window').minimized, false)
  await page.locator('canvas').first().waitFor()
  await wait(10000)
  await windowMeasure('restored-analysis')
  console.log('Long session: five-minute minimized interval complete, resuming navigation')
  await activeUntil(start + 900000, Date.now() + 60000, 'foreground-after')
  save('session-result', { cycles, durationSeconds: Math.round((Date.now() - start) / 1000), failures })
  assert.deepEqual(failures, [])
  console.log('Long session:', cycles, 'navigation cycles completed')
}

main().then(() => process.exit(0), error => { console.error(error); process.exit(1) })
