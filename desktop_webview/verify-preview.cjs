/* Independent React and integration acceptance against the actual onefile build. */
const { spawn, spawnSync } = require('node:child_process')
const assert = require('node:assert/strict')
const { dirname, join, resolve } = require('node:path')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { chromium } = require('../frontend/node_modules/playwright-core')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main() {
  const [binary, resultFile, port = '48764', full] = process.argv.slice(2)
  const scratch = mkdtempSync(join(tmpdir(), 'economind-verify-'))
  const program = spawn(resolve(binary), ['--database', join(scratch,'qa.sqlite3')], {
    env: { ...process.env, LOCALAPPDATA:scratch, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port },
  })
  const passed = []
  const check = (name, value) => { assert.ok(value, name); passed.push(name) }
  const python = resolve('.venv-desktop/Scripts/python.exe')
  const native = (restore=false, resize=false) => {
    const code = [
      'import ctypes as c,json,sys,psutil', 'from ctypes import wintypes as w',
       'u=c.windll.user32; u.SetProcessDpiAwarenessContext(c.c_void_p(-4))',
      'root=psutil.Process(int(sys.argv[1])); owners={root.pid,*(p.pid for p in root.children(recursive=True))}',
      'handles=[]',
      '@c.WINFUNCTYPE(w.BOOL,w.HWND,w.LPARAM)',
      'def find(handle,_):',
      ' pid=w.DWORD(); u.GetWindowThreadProcessId(w.HWND(handle),c.byref(pid))',
      ' if pid.value in owners:',
      '  title=c.create_unicode_buffer(128); u.GetWindowTextW(w.HWND(handle),title,128)',
      '  if title.value=="EconoMind": handles.append(handle)',
      ' return True',
      'u.EnumWindows(find,0); h=w.HWND(handles[0])',
      'r=w.RECT();p=w.POINT();client=w.RECT();u.GetWindowRect(h,c.byref(r));u.GetClientRect(h,c.byref(client));u.ClientToScreen(h,c.byref(p))',
       'u.SendMessageW.argtypes=[w.HWND,w.UINT,w.WPARAM,w.LPARAM]',
      'def hit(x,y): return u.SendMessageW(h,0x84,0,((y & 65535)<<16) | (x & 65535))',
      'top=[hit(r.left+2,r.top+2),hit((r.left+r.right)//2,r.top+2),hit(r.right-3,r.top+2)]',
      'print(json.dumps([u.GetWindowLongW(h,-16),u.IsZoomed(h),u.IsIconic(h),p.y-r.top,r.left,r.top,client.right,client.bottom,u.GetDpiForWindow(h),top]))',
      ...(restore ? ['u.ShowWindow(h,9)'] : []),
      ...(resize ? ['u.SetWindowPos(h,None,0,0,r.right-r.left+96,r.bottom-r.top+48,0x16)'] : []),
    ].join('\n')
    const result = spawnSync(python,['-c',code,String(program.pid)],{encoding:'utf8'})
    assert.equal(result.status,0,result.stderr)
    return JSON.parse(result.stdout)
  }
  let browser, page
  try {
    for (let i=0;i<100&&!browser;i++) {
      try { browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:400}) }
      catch { await wait(250) }
    }
    assert.ok(browser, 'packaged WebView2 unreachable')
    const context=browser.contexts()[0]
    page=context.pages()[0] ?? await context.waitForEvent('page')
    const errors=[], failedResources=[], seenScripts=new Set()
    page.on('pageerror',error=>errors.push(error.message))
    page.on('response',response=>{
      if (response.status()>=400 && new URL(response.url()).origin===new URL(page.url()).origin) failedResources.push(response.url())
      if (response.request().resourceType()==='script') seenScripts.add(response.url())
    })
    await page.locator('article').first().waitFor()
    const info=await page.evaluate(()=>window.pywebview.api.info())
    check('packaged WebView2 reports the renderer',info.ok && info.data.renderer==='edgechromium')
    check('React overview renders four live metric cards',await page.locator('article').count()===4)
    if (full === '--features-only') {
      const output = dirname(resolve(resultFile))
      await require('./verify-full-workflows.cjs')({ page, check, scratch, hostPid: program.pid, output })
      await page.locator('[data-action="close"]').click({timeout:1500}).catch(()=>{})
      for (let i=0; i<40 && program.exitCode===null; i++) await wait(100)
      check('packaged app exits cleanly',program.exitCode===0)
      writeFileSync(resolve(resultFile),JSON.stringify({passed},null,2))
      console.log(passed.length+' Preview workflow checks passed')
      return
    }
    const initialResources=await page.evaluate(()=>performance.getEntriesByType('resource').map(entry=>entry.name))
    check('overview does not load SeriesChart',!initialResources.some(url=>url.includes('/SeriesChart-')))
    const start=native()
    check('native caption removed and sizing border retained',(start[0]&0xc00000)===0 && (start[0]&0x40000)!==0 && start[3]===0)
    check('native top edge and corners accept resizing without padding',JSON.stringify(start[9])==='[13,12,14]')
    const drag=await page.locator('.pywebview-drag-region').boundingBox()
    await page.mouse.move(drag.x+120,drag.y+18);await page.mouse.down()
    await page.mouse.move(drag.x+180,drag.y+55,{steps:5});await page.mouse.up();await wait(260)
    const moved=native()
    check('application top bar moves the window',moved[4]!==start[4]||moved[5]!==start[5])
    const max=page.locator('[data-action="toggle-maximize"]')
    await max.click();await page.waitForFunction(()=>/还原|Restore/.test(document.querySelector('[data-action="toggle-maximize"]').ariaLabel))
    check('native maximize',native()[1]===1)
    await max.click();await page.waitForFunction(()=>/最大化|Maximize/.test(document.querySelector('[data-action="toggle-maximize"]').ariaLabel))
    check('native restore',native()[1]===0)
    await page.locator('[data-action="minimize"]').click();await wait(250)
    check('native minimize',native(true)[2]===1);await wait(300)
    await page.locator('a[href="#/data"]').click();await page.locator('main li').first().waitFor()
    check('React catalog renders real datasets',await page.locator('main li').count()>=7)
    // A disconnected internet connection leaves the embedded loopback server reachable.
    const localOrigin=new URL(page.url()).origin
    await page.route('**/*',route=>new URL(route.request().url()).origin===localOrigin ? route.continue() : route.abort())
    await page.locator('a[href="#/analysis"]').click()
    await page.locator('canvas').first().waitFor()
    check('analysis fetches chart chunk on demand without public network',[...seenScripts].some(url=>url.includes('/SeriesChart-')))
    check('GDP latest and table agree',await page.getByText('375,367',{exact:false}).count()>=2 && await page.locator('tbody tr').count()===15)
    check('evidence starts collapsed',await page.locator('#desktop-evidence').count()===0)
    const canvas=await page.locator('canvas').first().elementHandle()
    await page.locator('tbody button').nth(1).click()
    check('row opens exact evidence',/2026-Q2/.test(await page.locator('#desktop-evidence').innerText()) &&
        /^https:\/\/www\.stats\.gov\.cn\//.test(await page.locator('#desktop-evidence a').getAttribute('href')))
    check('React evidence update keeps chart instance',await canvas.evaluate(node=>node===document.querySelector('canvas')))
    const beforeWidth=await page.evaluate(()=>innerWidth)
    const beforeResize=native(false,true)
    await page.waitForFunction(previous => innerWidth > previous, beforeWidth)
    const afterResize=native()
    check('native resize updates WinForms and chart viewport',afterResize[6]>beforeResize[6] &&
      afterResize[7]>beforeResize[7] && afterResize[8]===beforeResize[8])
    const tools = await context.newCDPSession(page)
    const viewport = () => page.evaluate(() => ({
      width: innerWidth, height: innerHeight, scale: devicePixelRatio,
    }))
    const matchesHost = async () => {
      const bounds = native()
      const view = await viewport()
      return Math.abs(view.width * view.scale - bounds[6]) <= 3 &&
        Math.abs(view.height * view.scale - bounds[7]) <= 3
    }
    for (let i=0;i<5 && !(await matchesHost());i++) await wait(200)
    check('normal resize fills native client width and height',await matchesHost())
    const scale=(await viewport()).scale
    await tools.send('Emulation.setDeviceMetricsOverride',{width:960,height:600,deviceScaleFactor:scale,mobile:false})
    await page.waitForFunction(()=>innerWidth===960&&innerHeight===600)
    check('narrow desktop has no horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    check('test viewport lock reproduces the empty right and bottom area',!(await matchesHost()))
    await tools.send('Emulation.clearDeviceMetricsOverride')
    for (let i=0;i<5 && !(await matchesHost());i++) await wait(200)
    check('clearing the test viewport lock restores native coverage',await matchesHost())
    const theme=page.locator('header button[title]').first()
    const previousTheme=await page.locator('html').getAttribute('data-theme')
    await page.emulateMedia({reducedMotion:'reduce'})
    await theme.press('Enter')
    const switched=await page.locator('html').getAttribute('data-theme')
    check('keyboard toggles theme without animation in reduced motion',switched!==previousTheme &&
      await page.locator('html').getAttribute('data-theme-reveal')===null)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await theme.click()
    await page.waitForFunction(()=>document.documentElement.hasAttribute('data-theme-reveal'))
    await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-theme-reveal'))
    check('theme reveal returns to original palette',await page.locator('html').getAttribute('data-theme')===previousTheme)
    const actualTokens=await page.locator('canvas').first().evaluate(node=>[
      getComputedStyle(node).getPropertyValue('--eco-chart-series').trim(),
      getComputedStyle(node).getPropertyValue('--eco-card').trim(),
    ])
    check('chart and surfaces inherit shared tokens',actualTokens.every(Boolean))
    const rss = {}
    const sample = name => {
      const code = 'import json,sys,psutil; from desktop_webview.measure_processes import sample; print(json.dumps(sample(psutil.Process(int(sys.argv[1])))[0]))'
      const result = spawnSync(python,['-B','-c',code,String(program.pid)],{encoding:'utf8'})
      assert.equal(result.status,0,result.stderr)
      rss[name] = JSON.parse(result.stdout)
    }
    sample('beforeOpeningVisualization')
    const link = page.locator('a[href="#/visualization"]')
    await link.click()
    const panels = page.locator('[data-visual-chart]')
    await panels.first().locator('canvas').waitFor()
    check('visualization opens real GDP trend',await panels.first().getByRole('heading',{name:/GDP/}).count()===1)
    sample('singleLine')
    const type = page.getByLabel('图型')
    const renderId = () => panels.first().getByRole('img').getAttribute('_echarts_instance_')
    const instance = await renderId()
    for(const kind of ['bar','area','line']) {
      await type.selectOption(kind)
      await panels.first().locator('canvas').waitFor()
      check(kind+' chart reuses the ECharts instance',await panels.first().getAttribute('data-visual-chart')===kind && await renderId()===instance)
    }
    sample('afterChartTypes')
    await page.getByRole('checkbox',{name:/第一产业增加值.*亿元/}).first().check()
    check('compatible GDP and primary industry share one chart',await panels.first().getAttribute('data-series-count')==='2')
    const catalog = await page.evaluate(()=>window.pywebview.api.catalog(500))
    const browse = page.getByLabel('指标目录')
    for(const [topic, matcher] of [['cpi',/核心 CPI 官方同比/],['annual',/PPI 同比/]]) {
      await browse.selectOption(String(catalog.data.find(dataset=>dataset.topic===topic).id))
      await page.getByRole('checkbox',{name:matcher}).check()
    }
    await page.waitForFunction(()=>document.querySelectorAll('[data-visual-chart] canvas').length===3)
    check('GDP CPI PPI use separate axes for incompatible frequencies',await panels.count()===3)
    await page.getByLabel('结束期次').fill('2025')
    await page.getByLabel('起始期次').fill('2015')
    const summaryOptions = await panels.locator('details select option').allTextContents()
    check('one period filter updates all panels',summaryOptions.some(text=>text.includes('2025')) &&
      summaryOptions.every(text=>!text.includes('2026')))
    await page.getByLabel('数据频率').selectOption('monthly')
    check('frequency filter limits charts to CPI',await panels.count()===1 && /CPI/.test(await panels.first().innerText()))
    await page.getByLabel('数据频率').selectOption('')
    await page.getByLabel('地区').selectOption('中国')
    check('region filter keeps the selected Chinese indicators',await panels.count()===3)
    const source = page.getByLabel('数据来源')
    await source.selectOption('国家统计局')
    const sourceLabels = await panels.locator('summary').allTextContents()
    check('source filters every visible series',sourceLabels.length>0 && sourceLabels.every(label=>label.trim().endsWith('· 国家统计局')))
    await source.selectOption('')
    sample('linkedPanels')
    await panels.first().locator('summary').first().click()
    await panels.first().locator('details select').first().selectOption({index:1})
    const evidence = panels.first().getByRole('complementary')
    const href = await evidence.getByRole('link',{name:'打开原表'}).getAttribute('href')
    const originalLinks = [href]
    const periodText = await evidence.innerText()
    check('evidence ties an observation to official release',/^https:\/\/www\.stats\.gov\.cn\//.test(href)&&/v\d+/.test(periodText))
    await type.selectOption('area')
    await page.getByLabel('布局').selectOption('stack')
    await page.getByRole('checkbox',{name:/显示图例/}).uncheck()
    await page.getByLabel('模板名称').fill('宏观指标验收')
    await page.getByRole('button',{name:'保存模板'}).click()
    await page.getByText('模板已保存。').waitFor()
    sample('afterSavingTemplate')
    await page.locator('a[href="#/analysis"]').click()
    await page.getByRole('heading',{name:'经济分析'}).waitFor()
    check('leaving visualization removes all chart panels',await panels.count()===0)
    await link.click()
    await page.getByLabel('图表模板').selectOption('宏观指标验收')
    await page.getByRole('button',{name:'加载模板'}).click()
    await page.waitForFunction(()=>document.querySelectorAll('[data-visual-chart="area"] canvas').length===3)
    check('saved template restores configuration and selected versions',await page.getByLabel('布局').inputValue()==='stack' &&
      await page.getByLabel('起始期次').inputValue()==='2015' && await page.getByLabel('地区').inputValue()==='中国' &&
      !await page.getByRole('checkbox',{name:/显示图例/}).isChecked())
    sample('afterRestoringTemplate')
    const output = dirname(resolve(resultFile))
    await page.emulateMedia({reducedMotion:'reduce'})
    for(const mode of ['light','dark']){
      if(await page.locator('html').getAttribute('data-theme')!==mode) await theme.click()
      await page.locator('html[data-theme="'+mode+'"]').waitFor()
      await page.screenshot({path:join(output,'visualization-'+mode+'.png'),fullPage:true})
    }
    check('offline visualization survives theme change',await panels.locator('canvas').count()===3)
    await tools.send('Emulation.setDeviceMetricsOverride',{width:960,height:600,deviceScaleFactor:1,mobile:false})
    await page.waitForFunction(()=>innerWidth===960)
    check('visualization fits narrow width',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.screenshot({path:join(output,'visualization-narrow.png'),fullPage:true})
    await tools.send('Emulation.clearDeviceMetricsOverride')
    const interactionMemory = []
    const settledMemory = async rounds => {
      await wait(4000)
      const key = 'settledAfter' + rounds
      sample(key)
      const heap = await tools.send('Runtime.getHeapUsage')
      const dom = await tools.send('Memory.getDOMCounters')
      interactionMemory.push({rounds, rssMiB:rss[key], heapUsedBytes:heap.usedSize,
        domNodes:dom.nodes, activeCanvases:await panels.locator('canvas').count()})
    }
    await settledMemory(0)
    for (let batch=0;batch<4;batch++) {
      for (let cycle=0;cycle<9;cycle++) {
        await type.selectOption(['line','bar','area'][cycle%3])
        await page.getByLabel('数据频率').selectOption(cycle%2 ? '' : 'monthly')
      }
      await page.getByLabel('数据频率').selectOption('')
      await page.waitForFunction(()=>document.querySelectorAll('[data-visual-chart="area"] canvas').length===3)
      await settledMemory((batch+1)*9)
    }
    await tools.send('HeapProfiler.collectGarbage')
    await settledMemory('36AfterDiagnosticGC')
    writeFileSync(join(output,'interaction-memory.json'),JSON.stringify(interactionMemory,null,2))
    await page.getByLabel('起始期次').fill('1900')
    await page.getByLabel('结束期次').fill('1901')
    await page.getByText('所选范围没有观测。').first().waitFor()
    check('empty time range shows no fabricated points',await panels.locator('canvas').count()===0)
    await page.getByLabel('起始期次').fill('2050')
    check('reversed time range gives a visible error',await page.getByRole('alert').filter({hasText:'期次格式'}).count()===1)
    await page.evaluate(()=>{
      window.qaOriginalSnapshot = window.pywebview.api.snapshot
      window.pywebview.api.snapshot = () => Promise.reject(new Error('QA SQLite unavailable'))
    })
    const unavailable=catalog.data.find(dataset=>dataset.topic==='retail') ?? catalog.data.find(dataset=>!['gdp','annual','cpi'].includes(dataset.topic))
    await browse.selectOption(String(unavailable.id))
    await page.getByRole('alert').filter({hasText:'QA SQLite unavailable'}).waitFor()
    check('snapshot failure offers retry',await page.getByRole('button',{name:'重试'}).count()===1)
    await page.evaluate(() => { window.pywebview.api.snapshot = window.qaOriginalSnapshot; delete window.qaOriginalSnapshot })
    if (full === '--full') {
      await require('./verify-full-workflows.cjs')({ page, check, scratch, hostPid: program.pid, output })
    }
    writeFileSync(join(output,'memory-checkpoints.json'),JSON.stringify(rss,null,2))
    check('no React errors or local asset failures',!errors.length&&!failedResources.length)
    await page.locator('[data-action="close"]').click({timeout:1500}).catch(()=>{})
    for(let i=0;i<40&&program.exitCode===null;i++) await wait(100)
    check('packaged app exits cleanly',program.exitCode===0)
    writeFileSync(resolve(resultFile),JSON.stringify({passed, originalLinks},null,2))
    console.log(passed.length+' Preview checks passed')
  } finally {
    if (program.exitCode===null) {
      if (page) await page.locator('[data-action="close"]').click({timeout:1000}).catch(()=>{})
      await wait(700)
      if(program.exitCode===null) spawnSync(python,['-c','import psutil,sys; p=psutil.Process(int(sys.argv[1])); [c.kill() for c in reversed(p.children(recursive=True)) if c.is_running()]; p.kill()',String(program.pid)])
    }
  }
}
main().then(()=>process.exit(0),error=>{console.error(error);process.exit(1)})
