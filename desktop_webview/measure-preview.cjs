/* Run against a packaged Preview and a disposable profile. */
const { spawn, spawnSync } = require('node:child_process')
const { mkdtempSync, mkdirSync, createWriteStream, writeFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { tmpdir } = require('node:os')
const readline = require('node:readline')
const { chromium } = require('../frontend/node_modules/playwright-core')
const assert = require('node:assert/strict')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main() {
  const [binary, output, port = '48762', idleOption = '600'] = process.argv.slice(2)
  const idleSeconds = Number(idleOption)
  assert.ok(idleSeconds === 0 || idleSeconds === 600, "Idle interval must be 0 or 600 seconds")
  const results = resolve(output)
  mkdirSync(results, { recursive: true })
  const scratch = mkdtempSync(join(tmpdir(), 'economind-measure-'))
  const python = resolve('.venv-desktop/Scripts/python.exe')
  // Match database/profile freshness across builds. Keep the common startup seed cost.
  const started = Date.now()
  const profile = { LOCALAPPDATA: scratch }
  const program = spawn(resolve(binary), ['--database', join(scratch,'benchmark.sqlite3')], {
    env: { ...process.env, ...profile, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port },
  })
  const sampler = spawn(python, ['-u', 'desktop_webview/measure_processes.py', String(program.pid)])
  const stream = createWriteStream(join(results,'samples.jsonl'))
  const samples = [], marks = { started }
  const lines = readline.createInterface({ input: sampler.stdout })
  lines.on('line', line => { samples.push(JSON.parse(line)); stream.write(line+'\n') })
  let browser, page
  try {
    for (let i=0; i<100 && !browser; i++) {
      try { browser = await chromium.connectOverCDP('http://127.0.0.1:'+port, {timeout:400}) }
      catch { await wait(200) }
    }
    assert.ok(browser, 'WebView2 CDP connection failed')
    const context = browser.contexts()[0]
    page = context.pages()[0] ?? await context.waitForEvent('page')
    await page.locator('article').first().waitFor()
    marks.usable = Date.now()
    marks.viewport = await page.evaluate(() => ({ width:innerWidth, height:innerHeight, scale:devicePixelRatio }))
    await wait(5200)
    await page.screenshot({ path:join(results,'overview.png') })
    marks.overview = Date.now()
    await page.locator('a[href="#/data"]').click()
    await page.locator('main li').first().waitFor()
    await wait(2800)
    await page.screenshot({ path:join(results,'data.png') })
    marks.data = Date.now()
    await page.locator('a[href="#/analysis"]').click()
    await page.locator('canvas').first().waitFor()
    await wait(2800)
    await page.screenshot({ path:join(results,'analysis.png') })
    marks.analysis = Date.now()
    await page.locator('a[href="#/"]').first().click()
    await page.locator('article').first().waitFor()
    await wait(2800)
    marks.returnOverview = Date.now()
    await page.locator('a[href="#/analysis"]').click()
    await page.locator('canvas').first().waitFor()
    marks.idle = Date.now()
    if (idleSeconds) {
      const exited = new Promise((_, reject) => {
        program.once('exit', code => reject(new Error('Preview exited during idle measurement: ' + code)))
      })
      console.log('measuring idle 5 and 10 minutes:', results)
      await Promise.race([wait(300000),exited])
      marks.idle5 = Date.now()
      console.log('five-minute sample recorded')
      await Promise.race([wait(Math.max(0, marks.idle+600000-Date.now())),exited])
      marks.idle10 = Date.now()
    }
    writeFileSync(join(results,'marks.json'),JSON.stringify(marks,null,2))
  } finally {
    if (page) await page.locator('[data-action="close"]').click({timeout:1500}).catch(()=>{})
    if (program.exitCode === null) {
      await wait(900)
      const command = 'import psutil,sys; p=psutil.Process(int(sys.argv[1])); [c.kill() for c in reversed(p.children(recursive=True)) if c.is_running()]; p.kill()'
      if (program.exitCode === null) spawnSync(python,['-c',command,String(program.pid)])
    }
    sampler.kill()
    lines.close()
    await new Promise((resolve, reject) => {
      stream.once('error', reject)
      stream.end(resolve)
    })
  }
  console.log('measurement complete:', samples.length)
}
main().then(()=>process.exit(0),error=>{ console.error(error);process.exit(1) })
