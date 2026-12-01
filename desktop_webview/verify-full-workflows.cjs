/* Full-workflow acceptance using the packaged desktop and its real file dialogs. */
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const { readFileSync, writeFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { promisify } = require('node:util')
const exec = promisify(execFile)

async function selectFile(hostPid, path) {
  const script = `
import ctypes as c
import os
import time
from ctypes import wintypes as w

import psutil

user32 = c.windll.user32
root = psutil.Process(int(os.environ['ECONOMIND_QA_PID']))
pids = {root.pid, *(p.pid for p in root.children(recursive=True))}
enum_proc = c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
for function in (user32.EnumWindows, user32.EnumChildWindows):
    function.restype = w.BOOL
user32.EnumWindows.argtypes = [enum_proc, w.LPARAM]
user32.EnumChildWindows.argtypes = [w.HWND, enum_proc, w.LPARAM]
user32.GetClassNameW.argtypes = [w.HWND, w.LPWSTR, c.c_int]
user32.GetWindowTextW.argtypes = [w.HWND, w.LPWSTR, c.c_int]
user32.GetWindowThreadProcessId.argtypes = [w.HWND, c.POINTER(w.DWORD)]
user32.GetDlgItem.argtypes = [w.HWND, c.c_int]
user32.GetDlgItem.restype = w.HWND
user32.GetDlgCtrlID.argtypes = [w.HWND]
user32.IsWindowVisible.argtypes = [w.HWND]
user32.IsWindowEnabled.argtypes = [w.HWND]
user32.SendMessageW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM]
user32.SendMessageW.restype = w.LPARAM
user32.PostMessageW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM]

def read(handle, method):
    buffer = c.create_unicode_buffer(512)
    method(handle, buffer, len(buffer))
    return buffer.value

def handles(parent=None):
    result = []
    callback = enum_proc(lambda handle, _: result.append(handle) or True)
    if parent:
        user32.EnumChildWindows(parent, callback, 0)
    else:
        user32.EnumWindows(callback, 0)
    return result

seen = set()
for _ in range(55):
    for handle in handles():
        pid = w.DWORD()
        user32.GetWindowThreadProcessId(handle, c.byref(pid))
        if pid.value not in pids or not user32.IsWindowVisible(handle):
            continue
        kind = read(handle, user32.GetClassNameW)
        title = read(handle, user32.GetWindowTextW)
        seen.add((kind, title))
        if kind != '#32770':
            continue
        submit = user32.GetDlgItem(handle, 1)
        if not submit:
            continue
        edits = [child for child in handles(handle) if read(child, user32.GetClassNameW) == 'Edit'
                 and user32.IsWindowVisible(child) and user32.IsWindowEnabled(child)]
        field = next((child for child in edits if user32.GetDlgCtrlID(child) in (1001, 1148)),
                     edits[0] if len(edits) == 1 else None)
        if field:
            path = c.create_unicode_buffer(os.environ['ECONOMIND_QA_FILE'])
            user32.SendMessageW(field, 0x000C, 0, c.addressof(path))
            user32.PostMessageW(handle, 0x0111, 1, submit)
            raise SystemExit(0)
    time.sleep(0.18)
raise RuntimeError('Preview file dialog unavailable: ' + ascii(seen))
`
  await exec(resolve('.venv-desktop/Scripts/python.exe'), ['-c', script], {
    windowsHide: true,
    timeout: 13_000,
    env: { ...process.env, ECONOMIND_QA_PID: String(hostPid), ECONOMIND_QA_FILE: path },
  })
}

module.exports = async ({ page, check, scratch, hostPid, output }) => {
  const navigate = route => page.locator('nav a[href="#/' + route + '"]').click()
  const fill = (label, value) => page.getByLabel(label, { exact: true }).fill(value)
  const button = name => page.getByRole('button', { name, exact: true })
  const heading = name => page.getByRole('heading', { name, exact: true }).waitFor()
  const email = 'qa-owner@example.invalid'
  const secret = 'preview-isolated-test'
  const member = 'qa-member@example.invalid'
  const originalPwd = 'preview-isolated-member'
  const nextPwd = 'preview-isolated-changed'
  const confirmDialog = async (name, path) => {
    await button(name).click()
    try {
      await selectFile(hostPid, path)
    } catch (failure) {
      console.error('Dialog:', name, 'UI:', (await page.locator('main').innerText()).slice(0, 600), 'Windows:', failure.stdout)
      throw failure
    }
  }
  const bridge = (method, ...args) => page.evaluate(({ method, args }) =>
    window.pywebview.api[method](...args), { method, args })

  await navigate('account')
  await heading('用户中心')
  await fill('邮箱', email)
  await fill('密码', secret)
  await button('注册本地账号').click()
  await button('退出登录').waitFor()
  check('packaged account registration creates the local administrator', (await bridge('account_status')).data.admin === 1)
  await fill('显示名称', 'QA analyst')
  await button('保存姓名').click()
  await page.getByText('显示名称已保存。').waitFor()
  check('account display name persists', (await bridge('account_status')).data.name === 'QA analyst')

  await navigate('data')
  await heading('数据中心')
  const importPath = join(scratch, 'input.csv')
  writeFileSync(importPath, [
    'code,period,value,name,unit,region,source,method,category,tags,kind',
    'private_sales,2024-Q1,10,QA private sales,USD,Test,QA,Nominal,Internal,secret-tag,level',
    'private_sales,2024-Q2,20,QA private sales,USD,Test,QA,Nominal,Internal,secret-tag,level',
  ].join('\n'))
  await confirmDialog('导入文件', importPath)
  await heading('导入数据集')
  await fill('数据集名称', 'QA private dataset')
  await button('校验并预览').click()
  await page.getByText(/2 条有效观测/).waitFor()
  check('native file picker opens CSV and validation precedes publication',
    !(await bridge('catalog', 500)).data.some(item => item.title === 'QA private dataset'))
  await button('确认导入').click()
  await heading('经济分析')
  await heading('QA private sales')
  const identifier = (await bridge('catalog', 500)).data.find(item => item.title === 'QA private dataset').id
  check('confirmed import opens a private immutable version', (await bridge('snapshot', identifier)).data.rows.length === 2)

  await navigate('data')
  const search = page.getByLabel('搜索指标、分类或标签')
  await search.fill('secret-tag')
  await page.locator('main li').first().waitFor()
  check('catalog search finds private tags', (await page.locator('main li').allTextContents()).join(' ').includes('QA private dataset'))
  await button('编辑分类与标签').click()
  await fill('新分类', 'QA revised')
  await fill('标签', 'secret-tag revised')
  await button('保存为新版本').click()
  await page.locator('main p').filter({ hasText: 'QA revised' }).first().waitFor()
  const revised = (await bridge('catalog', 500)).data.find(item => item.title === 'QA private dataset').id
  check('metadata edit adds a version and retains the original', revised > identifier &&
    (await bridge('snapshot', identifier)).data.rows[0].category === 'Internal')
  const template = join(scratch, 'template.csv')
  await confirmDialog('下载导入模板', template)
  await page.getByText('文件已保存。').waitFor()
  check('native save dialog generates an import template', readFileSync(template, 'utf8').includes('code,name,period,value'))

  await navigate('analysis')
  const useCurrent = button('用当前指标研究')
  await page.getByRole('heading', { name: /^国内生产总值 GDP/ }).waitFor()
  if (await useCurrent.count()) await useCurrent.click()
  else await button('多指标分析与研究范围').click()
  await heading('多指标分析与研究范围')
  const scope = page.locator('.desktop-feature-panel').filter({ has: page.getByRole('heading', { name: '多指标分析与研究范围' }) })
  await scope.getByRole('checkbox', { name: /^第一产业增加值\s+中国/ }).check()
  await fill('开始期次', '2024-Q1')
  await button('应用研究范围').click()
  await page.getByText(/2 个序列/).waitFor()
  check('multi-series analysis displays prior-base growth', await scope.getByRole('columnheader', { name: '同比 %' }).count() > 0)
  await fill('保存名称', 'QA comparison')
  await button('存为方案').click()
  await page.getByText('已存入用户中心。').waitFor()

  await navigate('forecast')
  await heading('预测中心')
  await page.getByText(/同批回测点/).waitFor()
  check('forecast shows both original models and a shared evaluation', await page.getByText(/MAE.*RMSE/).count() === 2 &&
    await page.getByLabel('预测序列').locator('option').count() === 2)
  await page.locator('canvas').first().waitFor()
  await page.screenshot({ path: join(output, 'forecast.png'), fullPage: true })

  await navigate('assistant')
  await heading('AI 研究助手')
  await fill('研究问题', '最新数据')
  await button('本地查询').click()
  await page.waitForFunction(() => document.querySelector('main pre')?.textContent.includes('2026-Q3'))
  check('local assistant answers with the applied version evidence', (await page.locator('pre').innerText()).includes('www.stats.gov.cn'))
  await navigate('reports')
  await heading('研究报告')
  await page.getByText(/最新数据/).waitFor()
  await fill('保存名称', 'QA report')
  await button('保存历史报告').click()
  await page.getByText('报告已归档。').waitFor()
  for (const [name, ext, signature] of [['CSV', 'csv', 'code,name,period'], ['Excel', 'xlsx', 'PK'], ['PDF', 'pdf', '%PDF']]) {
    const file = join(scratch, 'report.' + ext)
    await confirmDialog(name, file)
    await page.getByText('文件已导出。').waitFor()
    check('native dialog exports a real ' + name + ' report', readFileSync(file, 'utf8').slice(0, 100).includes(signature))
  }
  await page.screenshot({ path: join(output, 'reports.png'), fullPage: true })

  await navigate('visualization')
  await heading('可视化中心')
  const gdp = (await bridge('catalog', 500)).data.find(item => item.topic === 'gdp')
  await page.getByLabel('指标目录').selectOption(String(gdp.id))
  await page.getByRole('checkbox', { name: /^国内生产总值/ }).uncheck()
  for (const industry of ['第一', '第二', '第三']) await page.getByRole('checkbox', { name: new RegExp('^' + industry + '产业增加值\\s+亿元') }).check()
  await page.getByLabel('图型').selectOption('pie')
  const pie = page.locator('[data-visual-chart="pie"]')
  await pie.locator('canvas').waitFor()
  await pie.getByRole('button', { name: /第一产业/ }).click()
  check('industry composition uses a single release and shows precise source', await pie.getByRole('complementary').getByRole('link').count() === 1)
  await fill('保存名称', 'QA composition dashboard')
  await button('保存仪表盘').click()
  await page.getByText('仪表盘已保存。').waitFor()

  await navigate('account')
  await button('QA report').click()
  await heading('研究报告')
  await page.getByText(/最新数据/).waitFor()
  check('report archive restores scope and notes', await page.getByText(/最新数据/).count() === 1)
  await navigate('account')
  await button('QA composition dashboard').click()
  await pie.locator('canvas').waitFor()
  check('saved dashboard restores chart type and versioned composition', await page.getByLabel('图型').inputValue() === 'pie')

  await navigate('system')
  await heading('系统管理')
  await page.getByText(/SQLite.*ok/).waitFor()
  const auto = page.getByRole('checkbox', { name: '自动更新' }).first()
  await auto.click()
  await page.waitForFunction(async () => {
    const response = await window.pywebview.api.system_status()
    return response.ok && !response.data.topics[0].enabled
  })
  await page.waitForFunction(() => !document.querySelector('main input[type=checkbox]').checked)
  check('administrator changes official source scheduling', !(await bridge('system_status')).data.topics[0].enabled)
  await navigate('account')
  await button('退出登录').click()
  await fill('邮箱', member)
  await fill('密码', originalPwd)
  await button('注册本地账号').click()
  await button('退出登录').waitFor()
  check('another account cannot access imported snapshots or report archive', !(await bridge('snapshot', revised)).ok &&
    (await bridge('saved_items')).data.length === 0)
  await navigate('system')
  await page.getByText('仅管理员可访问。').waitFor()
  check('member is denied by the UI and Python bridge', !(await bridge('system_status')).ok)
  await navigate('account')
  await button('修改密码').click()
  await fill('当前密码', originalPwd)
  await fill('新密码', nextPwd)
  await fill('确认新密码', nextPwd)
  await button('更新密码并退出').click()
  await button('登录').waitFor()
  check('password update revokes active login and old credentials',
    (await bridge('account_status')).data === null && !(await bridge('authenticate', member, originalPwd, false)).ok)
  await fill('邮箱', member)
  await fill('密码', nextPwd)
  await button('登录').click()
  await button('退出登录').waitFor()
  assert.equal((await bridge('account_status')).data.email, member)
}
