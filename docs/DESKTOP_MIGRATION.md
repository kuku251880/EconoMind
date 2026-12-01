# EconoMind 桌面端迁移：Tkinter → PyWebView + React

> 当前入口为根目录的 WebView2 正式版 `EconoMind.exe`，构建入口为 `Build-Desktop.ps1`。
> 早期章节保留历史阶段、原始文件名和测量结果。旧客户端、阶段原型和中间发行物已归档为文档记录。

---

## 1. 为什么迁移

现有桌面端（`desktop/`，约 4,300 行 Python）用 tkinter/ttk 实现，视觉能力受限于 Tk 的控件模型：

- 无法使用已有的 React 设计系统（`frontend/src/design/tokens.css`、`src/ui/` 组件）；
- 圆角、阴影、悬停态需要 PIL 生成九宫格贴图，每新增一种控件都要手工渲染；
- 表格、输入框、图表三套视觉语言无法统一；
- 同一产品的 Web 版与桌面版维护着两套完全独立的界面代码。

迁移目标：**一套 React 前端 + 一个 Python 宿主**，桌面端与 Web 版共享设计系统，同时保留 Python 业务核心。

---

## 2. 目标架构

```
┌─────────────────────────────────────────────────────────┐
│  React 前端（frontend/，同一份构建产物）                  │
│  pages / ui / design tokens / charts                      │
├─────────────────────────────────────────────────────────┤
│  前端服务层  src/services/                                │
│    只在库边界判断一次平台，页面不出现 isDesktop 分支        │
├──────────────┬──────────────────────────────────────────┤
│  HTTP 适配器  │  Bridge 适配器                            │
│  (Web 版)     │  (桌面版：window.pywebview.api)            │
├──────────────┴──────────────────────────────────────────┤
│  Python 服务层  desktop_webview/services/                 │
│    catalog / series / forecast / research / reports       │
├─────────────────────────────────────────────────────────┤
│  业务核心（复用，不重写）                                  │
│    store.py · datahub.py · metrics.py · reports.py        │
│    services.py · backend/nbs.py · publication_calendar    │
├─────────────────────────────────────────────────────────┤
│  数据访问层  SQLite（现有 workspace.sqlite3）              │
└─────────────────────────────────────────────────────────┘
```

边界规则：

1. **页面组件不判断平台**。只有 `src/services/` 里的适配器选择器知道运行环境。
2. **Bridge 只暴露白名单方法**。每个方法单独签名、单独校验，不接受路径或命令参数。
3. **业务核心保持纯 Python**，不 import `webview`、不碰任何 UI 对象，可被 CLI 与测试直接调用。

---

## 3. 阶段 0 实测结果

环境：Windows 11 10.0.26300，Python 3.14.3 (MSC v.1944 64-bit)，Edge 157.0.4341.46。

### 3.1 依赖兼容性

| 组件 | 版本 | 结果 |
| --- | --- | --- |
| Python | 3.14.3 | ✅ |
| pywebview | 6.2.1 | ✅ 导入正常，`gui="edgechromium"` 可用 |
| pythonnet | 3.2.1 | ✅ `import clr` 正常 |
| PyInstaller | 6.22.3 | ✅ 成功打包并运行 onefile EXE |
| Pillow | 13.0.0 | ✅ |
| openpyxl / reportlab / xlrd | 3.1.5 / 5.1.2 / 2.0.2 | ✅ 旧版导出模块可导入 |
| WebView2 Runtime | 157.0.4341.42 | ✅ 已安装（HKLM 注册表可查） |

**环境隔离**：全部依赖安装在项目内 `.venv-desktop/`，系统 Python 3.14 **未做任何修改**。

### 3.2 最小原型验证

`desktop_webview/probe.py` 用 PyWebView 打开一个本地 HTML 页面，验证四件事：

| 验证项 | 结果 |
| --- | --- |
| 渲染器 | `EdgeChromium (WebView2)`，UA 含 `Edg/`，Chrome 157 —— **不是 MSHTML 回退** |
| 文档来源 | `about://inline`，无需任何开发服务器 |
| JS → Python Bridge | `window.pywebview.api.ping()` 返回 `{ok: true, python: "3.14.3"}` |
| 真实数据 | 读取 `china-national-accounts.json`，返回 2025-Q4 · 387,911 亿元 · +3.80%（与首页一致） |
| 双向参数 | `echo("bridge round-trip")` → `{"length":17,"upper":"BRIDGE ROUND-TRIP"}` |

Bridge 时序要点：`window.pywebview` 是**异步注入**的，页面必须监听 `pywebviewready` 事件（或检测 `window.pywebview.api` 已存在）。第一次原型正是因为直接调用而失败，修正后通过。

### 3.3 PyInstaller 打包验证

最小原型打包为 onefile EXE，**13.7 MB**，双击后独立弹出窗口，渲染器仍为 EdgeChromium。

打包后暴露一个真实问题：资源用 `__file__` 定位时指向 PyInstaller 的解包目录，读取失败。正式实现必须走 `sys._MEIPASS` 分支（现有 `desktop/typography.py` 已有此模式，可直接照搬）。

### 3.4 静态资源路径验证

Vite 当前构建产物使用 **根路径绝对引用**：

```html
<script src="/assets/index-cK0BMN48.js"></script>
<link rel="stylesheet" href="/assets/index-Dvd1hB5J.css">
```

实测：pywebview 用内置 HTTP 服务加载本地文件（`http://127.0.0.1:<port>/index.html`），**相对路径可访问，根绝对路径 404**。

因此阶段 2 必须为桌面构建设置 `base: './'`，否则资源全部加载失败。这条已写入风险清单。

### 3.5 性能基线（实测，非估算）

| 指标 | 旧版 Tkinter | WebView 原型 |
| --- | --- | --- |
| 窗口出现 | 0.82 s | 0.80 s |
| 进程树峰值内存 | 55.9 MB | 419.9 MB |
| 打包体积 | 59.7 MB | 13.7 MB（仅原型） |
| 前端资源 | — | 923 KB（当前 dist） |

内存差异来自 WebView2 的多进程架构（浏览器进程 + 渲染进程 + GPU 进程）。这是 WebView 方案的固有成本，**必须在阶段 6 与用户确认是否可接受**。

### 3.6 旧版基线

用 `.venv-desktop` 跑现有 Tk 客户端验收：

```
.\.venv-desktop\Scripts\python.exe -m desktop.app --verify <report.json>
→ passed=89 checks=89
```

89 条断言全部通过（此前记录的 68 条为早期口径，现版本已扩展到 89 条）。这 89 条是**旧版功能基线**，迁移期间必须持续通过，不允许删除。

---

## 4. Tkinter UI 与业务逻辑的耦合分析

`desktop/app.py` 的 `App` 类有 49 个方法、1249 行。按耦合程度分类：

| 类别 | 数量 | 处理方式 |
| --- | --- | --- |
| 纯 UI（页面构建、事件、主题、DPI） | 22 | 丢弃，由 React 重写 |
| 纯业务逻辑 | 8 | 抽到 `desktop_webview/services/`，逻辑原样搬移 |
| 混合（对话框 + 逻辑 / 状态 + 重绘） | 11 | 拆成「服务方法 + React 交互」两部分 |

关键发现：

- **8 个页面方法**（`catalog`/`analysis_page`/`dashboard`/`research`/`forecasts`/`report`/`account`/`admin`）合计约 1,600 行，其中真正的业务计算全部来自 `metrics.py`、`reports.py`、`services.py`，页面方法本身只组装控件。
- **数据层完全无 UI 依赖**：`store.py`(121 行)、`datahub.py`(183)、`metrics.py`(56)、`reports.py`(119) 均不 import tkinter，可直接复用。
- **`services.py`(122 行) 只有文件对话框相关部分耦合**，网络与 DeepSeek 调用是纯逻辑。
- **`window.py`(147 行) 与 `frame.c` 是纯 Win32 窗口管理**，新方案用 WebView2 原生窗口替代，这部分不再需要，但 `DPI 感知` 的经验要保留。

页面索引被验收脚本强依赖（`app.page==1` 等 30 处引用），因此**旧版一行都不改**。

---

## 5. 前端可复用清单

| 资产 | 位置 | 复用方式 |
| --- | --- | --- |
| 设计令牌 | `src/design/tokens.css`（108 行） | 直接复用 |
| 元素基线 | `src/design/base.css`（53 行） | 直接复用 |
| UI 组件 | `src/ui/`（5 个文件，281 行） | 直接复用 |
| 应用外壳 | `src/app/`（7 个文件，669 行） | 直接复用（侧栏、顶栏、命令面板、研究范围） |
| 首页 | `src/pages/OverviewPage.tsx` + `src/overview/` | 直接复用，数据源换成 Bridge |
| 业务面板 | `DataCenter / ComparisonPanel / ForecastPanel / ResearchPanel / PriceAnalysis / RetailAnalysis` | 改写数据获取方式后复用 |
| 图表 | `SeriesChart.tsx`（ECharts 6） | 直接复用 |
| i18n | `i18n.tsx`（82 行） | 直接复用 |

**需要改造的只有数据获取层**：`api.ts` 的 15 个函数要抽象成接口，分别由 HTTP 适配器与 Bridge 适配器实现。

---

## 6. 目标目录结构

```
desktop_webview/
├─ main.py                     # 入口：创建窗口、注册 API、加载前端
├─ window_state.py             # 窗口尺寸/位置/DPI 记忆
├─ bridge/
│  ├─ __init__.py              # 白名单注册
│  ├─ catalog.py               # 目录与观测值
│  ├─ series.py                # 序列查询与增速
│  ├─ forecast.py              # 回测
│  ├─ research.py              # DeepSeek 问答
│  ├─ reports.py               # PDF / Excel / CSV 导出
│  └─ account.py               # 本地账户
├─ services/                   # 从 desktop/app.py 抽出的业务方法（无 UI）
│  ├─ workspace.py             # plan 应用、groups 计算
│  ├─ import_flow.py           # CSV/XLSX 校验与入库
│  └─ scheduler.py             # 定时检查
├─ runtime/
│  ├─ paths.py                 # sys._MEIPASS / 用户目录解析
│  └─ validation.py            # 参数校验工具
└─ assets/                     # 前端构建产物（构建时复制）
```

前端新增：

```
frontend/src/services/
├─ types.ts                    # 服务接口（平台无关）
├─ index.ts                   # 适配器选择：只在模块加载时判断一次
├─ http.ts                    # 现有 api.ts 迁移而来
└─ desktop.ts                 # window.pywebview.api 封装
```

---

## 7. 安全设计

| 风险 | 对策 |
| --- | --- |
| API Key 泄露到前端 | DeepSeek 调用全部留在 Python；前端只传问题与范围 |
| Bridge 暴露任意命令 | 白名单方法，无 `eval`/`exec`/`subprocess`/`open(用户路径)` |
| 任意文件读写 | 导出只接受「保存对话框返回的路径」，且由 Python 侧弹出对话框；前端不能指定路径 |
| 外部网页获得 Bridge | `webview.start()` 只加载本地文件；对外链使用 `webbrowser.open`，不在应用内导航到远程域 |
| 参数注入 | 每个 Bridge 方法做类型、长度、枚举校验，失败抛 `ValueError` |
| 数据库损坏 | 沿用现有 SQLite 文件与 schema，迁移前自动备份 `workspace.sqlite3` |

---

## 8. 风险清单

| # | 风险 | 影响 | 缓解 |
| --- | --- | --- | --- |
| R1 | WebView2 Runtime 缺失（Win7/Server/精简版） | 应用无法启动 | 启动时检测 `GetAvailableBrowserVersionString()`，缺失则提示下载 Evergreen Bootstrapper |
| R2 | 内存占用约为旧版 7.5 倍 | 低配机器体验下降 | 阶段 6 实测并确认；必要时减少预加载 |
| R3 | Vite 根路径资源在桌面端 404 | 白屏 | 桌面构建强制 `base: './'`，CI 断言产物中无 `src="/assets` |
| R4 | pywebview 注入 `window.pywebview` 是异步的 | 首次调用失败 | 统一等待 `pywebviewready`，封装成 Promise |
| R5 | Bridge 序列化只支持 JSON 类型 | 日期/Decimal 丢失精度 | Python 侧统一返回字符串，复用 `reports.fmt` |
| R6 | PyInstaller 打包后资源路径失效 | 启动即崩 | 统一 `runtime/paths.py`，区分 frozen/开发 |
| R7 | 89 条旧版断言无法直接复用 | 功能回归失守 | 旧版断言保留在旧代码上继续跑；新版另建测试，业务层共用 |
| R8 | pythonnet 与 PyInstaller 的 hook 不稳定 | 打包后加载不到 WebView2 | 阶段 6 用真实干净环境验证；必要时改用 `--add-data` 显式带 DLL |
| R9 | 前端 `fetch('/api/…')` 在桌面端无后端 | 请求失败 | 适配层拦截：桌面端走 Bridge，不发起 HTTP |
| R10 | 双份前端构建（Web / 桌面）配置漂移 | 两端不一致 | 同一 `vite.config.ts`，用 `--mode desktop` 区分 base |

---

## 9. 验收标准

### 阶段 0（本轮）

- [x] Git 分支 `feature/desktop-webview-migration` 建立
- [x] 原版 EXE 归档至 `dist/legacy/`
- [x] Python 3.14 + pywebview + pythonnet + PyInstaller 兼容性实测
- [x] WebView2 Runtime 存在性检查
- [x] 最小原型运行、Bridge 往返、真实数据读取
- [x] PyInstaller 打包并运行
- [x] 静态资源路径实测
- [x] 旧版 89 条断言基线通过
- [x] 性能基线测量
- [x] 本文档

### 后续阶段（未开始）

- 阶段 1：最小 PyWebView 宿主 + React 加载 + Bridge 骨架
- 阶段 2：设计系统、布局、首页
- 阶段 3：服务抽离与适配层
- 阶段 4：八页迁移
- 阶段 5：窗口管理、DPI、文件、导出
- 阶段 6：性能、回归、打包、发布

每阶段必须独立验收，旧版 89 条断言持续通过。

---

## 10. 回滚方案

| 场景 | 操作 |
| --- | --- |
| 迁移失败 | `git checkout main`，旧版 `desktop/` 与 `EconoMind.exe` 完全未动 |
| 新 EXE 有问题 | 直接运行根目录的正式版 `EconoMind.exe` |
| 数据库异常 | 迁移前备份 `%LOCALAPPDATA%\EconoMind\Desktop\workspace.sqlite3`，回滚时还原 |
| 依赖污染 | 所有新依赖在 `.venv-desktop/`，删除该目录即可完全复原 |

---

## 11. 阶段 0 交付物

| 文件 | 说明 |
| --- | --- |
| `desktop_webview/probe.py` | 最小可行性原型（窗口 + Bridge + 真实数据） |
| `desktop_webview/_measure.py` | 启动时间与内存测量脚本 |
| `desktop_webview/file-probe/` | 静态资源路径验证页 |
| `docs/design/webview-probe.png` | 原型运行截图 |
| `docs/design/webview-probe-exe.png` | 打包后运行截图 |
| `docs/design/file-probe.png` | 资源路径验证截图 |
| `docs/DESKTOP_MIGRATION.md` | 本文档 |
| `.venv-desktop/` | 隔离环境（未提交，已加入 .gitignore） |
| `EconoMind.exe` | 根目录正式版，可直接运行 |
---

## 12. 阶段 0 实测数据附录

记录时间：2026-11-30。机器：Windows 11 10.0.26300，Edge 157.0.4341.46。

### 启动与资源

| 项目 | 旧版 Tkinter | WebView 原型 | 测量方式 |
| --- | --- | --- | --- |
| 窗口可见耗时 | 0.82 s | 0.80 s | `EnumWindows` 检测到进程树首个 ≥300×200 可见窗口 |
| 进程树峰值 RSS | 55.9 MB | 419.9 MB | psutil 递归子进程，窗口出现后 5 秒内取峰值 |
| onefile EXE 体积 | 59.7 MB | 13.7 MB | 原型仅含宿主，不含业务模块，不能直接对比 |
| 前端静态资源 | — | 923 KB（5 文件） | 当前 `frontend/dist` |

### 依赖版本（`.venv-desktop`，已验证）

```
pywebview==6.2.1      pythonnet==3.2.1      pyinstaller==6.22.3
pillow==13.0.0        openpyxl==3.1.5       reportlab==5.1.2
xlrd==2.0.2           clr_loader==0.3.1     bottle==0.13.5
```

### 回归基线（全部通过）

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 旧版桌面验收 | `python -m desktop.app --verify` | **89 / 89 通过** |
| 后端测试 | `python -m pytest -q backend/tests` | 22 passed, 8 skipped |
| 前端构建 | `npm --prefix frontend run build` | 通过 |

### 阶段 0 期间的踩坑记录

1. **Bridge 是异步注入的**。直接调用 `window.pywebview.api` 抛 `TypeError`；正确做法是监听 `pywebviewready`。
2. **PyInstaller 下 `__file__` 指向解包目录**，读数据文件失败。必须走 `sys._MEIPASS`。
3. **Vite 默认产出根绝对路径**（`/assets/...`）。桌面端由 pywebview 内置服务器提供文件，根绝对路径 404；相对路径正常。阶段 2 必须 `base: './'`。
4. **`MainWindowHandle` 不可靠**。Tk 与 WebView2 都可能返回 0；用 `EnumWindows` 按 PID 匹配才准确。
5. **WebView2 的 .NET 程序集不在 GAC**，`clr.AddReference("Microsoft.Web.WebView2.Core")` 失败；需从 `site-packages/webview/lib` 显式加载。pywebview 内部已处理，自建宿主时要注意。


### 阶段 1 桌面预览

使用 `Build-WebView.ps1` 生成 `EconoMind-WebView-Preview.exe`。桌面构建将 React 静态资源写入 `frontend/dist-desktop`，通过哈希路由加载。启动时连接 Python Bridge 读取 SQLite 总览、数据目录与观测值。经济分析提供指标切换、最新值、趋势及逐期证据。其余模块入口标注待接入。

测试可使用 `--database <独立文件路径>`。运行 `python -m unittest desktop_webview.test_bridge` 验证播种、参数校验、官方来源及桥接方法白名单。正式版继续由根目录 `EconoMind.exe` 提供。


## 2026-11-30 · 经济分析 Preview 阶段验收

**范围**。本轮仅验收 WebView2 Preview 的总览、数据中心到经济分析的路径，以及经济分析首屏、逐期来源证据和故障状态。其他业务模块仍待迁移。经济分析通过 React 与 ECharts 渲染，由异步 pywebview 桥接读取独立 SQLite 中的公开快照。桌面与 Web 分别构建，桌面用相对静态资源和哈希路由。数据集及指标可切换，首屏展示指标名、最新期次、数值和趋势。计数在图下，来源证据按需展开。本轮仅更新文档与验收材料。

### 同源数据与真实画面对照

- 旧版截图来自运行中的原 Tk 客户端源码，新版截图来自打包后的独立 Preview EXE。两者客户区均为 1682 × 950 物理像素，Windows 缩放为 125%。新版 WebView 按 CSS 像素取整导出时比客户区多 1 像素，交付图只裁掉最右 1 像素。
- 两份隔离数据库的 GDP v2 全部 15 条原始观测逐字段一致，覆盖 2023-Q1 至 2026-Q3。末期均为 375,367 亿元。按期排序后的序列 SHA-256 为 `0b2f514c81491be848b66e11269c27ab1ef52ab54cc2dc7f51f9d11738e0166f`。
- 截图与原始测量输出位于本次机器的 `%TEMP%/EconoMind-analysis-comparison-v2/`，分别为 `analysis-before-light.png`、`analysis-preview-light.png`、`analysis-preview-dark.png`、`performance.json`、`preview-checks.json` 和 `release-http.json`。

### 启动与内存

沿用阶段 0 的脚本口径。从启动进程至 EnumWindows 找到进程树内首个大于 300 × 200 的可见窗口，启动前约每 120 ms 采样，窗口可见后约每 250 ms 采样至第 5 秒。RSS 为 psutil 汇总进程树工作集，可能包含共享页。稳定值取第 3 至 5 秒间最多 8 个采样点的中位数。三组各启动四次，首轮使用空白隔离数据库，随后复用对应数据库。下表为本轮实测中位数及最高峰值。历史值沿用阶段 0 记录，未记录稳定期。

| 对比对象 | 阶段 0 历史窗口可见 / 峰值 | 本轮窗口可见 | 本轮稳定 RSS | 本轮峰值 RSS 中位数 / 最高 |
| --- | --- | ---: | ---: | ---: |
| Tkinter 源码入口 | 0.82 s / 55.9 MiB | 1.10 s | 71.1 MiB | 71.1 / 71.2 MiB |
| WebView 原型源码入口 | 0.80 s / 419.9 MiB | 1.09 s | 436.5 MiB | 436.5 / 437.4 MiB |
| 打包 Preview EXE | — | 1.71 s | 487.8 MiB | 488.1 / 494.4 MiB |

Preview 四次窗口可见分别为 1.79、1.78、1.64、1.52 秒。首轮峰值 486.8 MiB。单文件 EXE 的结果包含解包开销，两个基准采用阶段 0 的源码入口。Preview 窗口可见和最高峰值低于参考门槛 2 秒及 500 MiB，稳定 RSS 高于参考门槛 350 MiB。本轮未测量首次可交互时间、长时间内存增长或连续窗口操作的流畅度。

### Preview 独立验收

| 项目 | 结果 |
| --- | --- |
| 打包启动与真实数据 | 从发布目录启动，独立 SQLite 载入真实 GDP。WebView2 桥接、ECharts、首屏和指标切换通过。 |
| 空观测 | 在测试进程注入空快照，显示「没有观测记录」，图表隐藏。 |
| 读取失败与桥接拒绝 | 分别注入失败返回值与 Promise 拒绝，页面显示 alert。恢复真实桥接后切换数据集，图表恢复。 |
| 离线 | WebView 模拟断网时，从数据中心切回经济分析，SQLite 观测与趋势仍可读。外部官网页面依赖网络。 |
| 逐期证据 | 点击全部 15 条明细，展开期次与快照逐条吻合，URL 与对应原始记录完全一致。15 个国家统计局 URL 均返回 HTTP 200，页面标题与对应季度匹配。 |
| 深浅模式 | 实测切换及重绘，并检查顶栏、侧栏及当前项、卡片、两个选择器、表格、证据与链接、按钮和趋势图。两种模式均可读，颜色仍有下述不一致。 |
| 预留 | 加载失败当前显示桥接原始消息，没有显式重试按钮。已注入方法长时间无返回、打包资源缺失、长时间内存增长未验收。 |

### 视觉一致性

当前结构沿用同一套令牌与圆角，但桌面配色与深蓝＋靛蓝设计系统存在差异。亮色画布为 `#E0F1E9`、暗色画布为 `#141C1B`，对应共享画布 `#F8FAFC`、`#0B1120`。导航、证据链接和来源按钮分别用深青与浅青，图表主线、焦点色仍继承共享靛蓝。证据背景和侧栏选中态复用了同一暖色。暗色下主题按钮边框仍取共享蓝灰 `#33415A`，其余面板多取桌面灰绿 `#42534E`。本轮记录差异，待决定统一采用深蓝靛蓝还是建立完整的桌面青绿令牌。

### 独立回归与后端跳过

- 正式 Tk 客户端自带验收的 89 条断言属于旧版。根目录 `EconoMind.exe` 与交接基线、旧版备份的 SHA-256 均为 `898EE23092B5F3717DCAF0C24B5F006B34B8D527C7E3DC715012D918EFAD140F`。
- Preview 验收使用上表独立用例，桥接单元测试、Web 和 Desktop 构建也各自通过。当前 Preview SHA-256 为 `A2B7BB2C8697D92EEC5C2E1CEA2744E02454C8B0FEC5616393C5C1635DE8294B`。
- 后端复跑结果为 22 通过、8 跳过。8 项共用 PostgreSQL fixture，环境未配置 `ECONOMIND_TEST_DATABASE_URL`。该环境变量指向可创建和清理临时 schema 的隔离 PostgreSQL 实例。跳过项为：账号与私有数据导入、网上零售增长与跨年口径、月度价格及官方涨跌幅导入、目录修订和归档引用、定时窗口幂等发布、密码修改与会话撤销、按筛选范围和数据权限预测、AI 研究的账号范围与数据库证据。


### 构建产物整理

根目录提供当前正式版与最新 WebView Preview。与正式版哈希一致的历史归档已清理。Web 和 Desktop 的前端输出可分别通过 `npm --prefix frontend run build` 和 `npm --prefix frontend run build:desktop` 重新生成。


## 阶段 1 收口

总览、数据中心与经济分析已在独立 WebView2 Preview 上完成只读闭环。SQLite 快照、官方来源、离线导航、深浅主题与窗体交互继续作为本阶段的功能基线。可视化中心、AI 助手、预测、报告、用户中心与系统管理仍待迁移；正式客户端可继续承担这些工作。

- 基线位于 `dist/stage1-baseline/`，含基线 EXE、Git HEAD、工作区状态、两个 EXE 的 SHA-256、三页截图与隔离验收数据。基线是工作区快照所产出的现有二进制。Git HEAD 只记录已提交基点。
- 统一的设计令牌见 [桌面设计令牌](DESKTOP_DESIGN_TOKENS.md)，可视化中心的边界和计划见 [可视化中心迁移方案](VISUALIZATION_MIGRATION_PLAN.md)。
- ECharts 在首次进入经济分析时才加载。点选来源时复用已挂载图表实例，避免重复初始化。图表渲染规格及 GPU 配置沿用现有设置。
- 顶部白边修复曾移除 Windows 上沿和上角的缩放热区。Preview 现在在原生窗体中恢复这些命中区域，WebView 的顶边背景继续延伸到窗沿。
- 旧版 EXE 独立通过 89 项回归，旧断言未修改。新版有 3 个 Bridge／SQLite 单测和 25 项独立打包检查。两者的统计范围各自独立。
- 性能和验收样本均使用隔离数据库或 EXE 自带临时数据库。Preview 测量同时使用临时本地应用数据目录。根目录正式 EXE 的 SHA-256 为 `898EE23092B5F3717DCAF0C24B5F006B34B8D527C7E3DC715012D918EFAD140F`。

### 独立验收与测量入口

| 层 | 命令 | 检查内容 |
| --- | --- | --- |
| Bridge／SQLite | `.venv-desktop/Scripts/python.exe -m unittest desktop_webview.test_bridge` | 白名单、参数验证、目录与快照一致性、私有记录隔离、只读查询 |
| React、页面与打包 | `node desktop_webview/verify-preview.cjs <Preview.exe> <report.json> [port]` | 指标卡、目录、图表按需加载、证据面板、深浅主题、滚动边界、模拟外网断开、原生窗口状态、真实 EXE 渲染与退出 |
| 测量 | `node desktop_webview/measure-preview.cjs <Preview.exe> <output> [port] [0或600]` | 真实截图、进程树采样、窗口出现、首屏指标、页面切换、空闲 5 与 10 分钟 |
| 汇总 | `.venv-desktop/Scripts/python.exe desktop_webview/summarize-measurement.py <output> [<output2>]` | 稳态窗口、阶段采样与每种进程角色的中位数 |

测量依赖安装在项目本地虚拟环境中，可从 `desktop_webview/requirements-dev.txt` 安装。端到端验收使用前端已有 Playwright Core。实际缩放验收覆盖当前 Windows 显示比例的窗口调整和 960 × 600 CSS 窄窗。跨物理显示器切换 DPI 仍需专项实测。


### 交付与遗留问题

- [性能验收报告](DESKTOP_PERFORMANCE.md)记录两个窗口口径的完整前后测、逐进程 RSS、切页与第 5、10 分钟空闲。原生顺序补测显示首屏 renderer RSS 从 81.63 MiB 降至 77.43 MiB。稳定进程树工作集从 490.09 MiB 降至 486.08 MiB。分析页持平。
- 用户截图中的留黑可通过验收工具锁定 WebView 视口复现。清除同一调试会话的设备尺寸覆盖后，真实页面宽高与 Windows 客户区重新吻合。性能脚本已改为原生尺寸拍摄。窗口上沿命中修复、原生宽高跟随和清除视口覆盖都有独立断言。
- 当前发布为根目录 `EconoMind-WebView-Preview.exe`。发布 SHA-256 为 `76E2F835EFA63043561E85E302C88A40D8B11379FF78B9AEEF6C62FF8B404159`。基线 Preview SHA-256 为 `5741BEDE51DF5BE654502E2367060D224D493F89A4B302697F285DC9AE98384F`。
- 截图以 `dist/stage1-baseline/before-native/` 和 `after-native/` 为准，各有 `overview.png`、`data.png`、`analysis.png`。前后为相同尺寸与 DPR。对应原始日志位于相同目录。
- 遗留事项为长时间与前后台混合场景的私有内存、跨物理显示器 DPI 验收、Bridge 已注入后长期无返回的恢复入口，以及其余业务模块迁移。

### 修改文件清单

| 类别 | 文件 |
| --- | --- |
| 页面与图表 | `frontend/src/pages/DesktopWorkspace.tsx`、`frontend/src/SeriesChart.tsx` |
| 令牌与样式 | `frontend/src/design/tokens.css`、`frontend/src/design/desktop.css`、`frontend/src/styles.css` |
| 原生窗框 | `desktop_webview/runtime/frame.c` |
| 新版测试 | `desktop_webview/test_bridge.py`、`desktop_webview/verify-preview.cjs` |
| 性能工具 | `desktop_webview/measure_processes.py`、`desktop_webview/measure-preview.cjs`、`desktop_webview/summarize-measurement.py`、`desktop_webview/requirements-dev.txt` |
| 文档 | `docs/DESKTOP_MIGRATION.md`、`docs/DESKTOP_PERFORMANCE.md`、`docs/DESKTOP_DESIGN_TOKENS.md`、`docs/VISUALIZATION_MIGRATION_PLAN.md`、`ROADMAP.md`、`docs/ARCHITECTURE.md`、`docs/LEARNING_LOG.md`、`docs/CHANGELOG.md` |
| 发布与基线 | `EconoMind-WebView-Preview.exe`、`dist/stage1-baseline/` |

Git 工作区位于 `feature/desktop-webview-migration`。本轮保留已有未提交改动及源码，未提交或推送。阶段验收停在此处，等待可视化中心开发方向确认。

### 可视化中心 · 第一步

Preview 已接通 `#/visualization`。可视化中心与经济分析共用序列工作区、只读 SQLite 查询、ECharts 折线图、明细和逐期证据。点击折线图上的观测点或明细行可核对对应版本、期次、口径和官方原表。切换数据集或指标会清除上一条证据。

从打包 Preview 实测季度 GDP、月度核心 CPI、图点和表格证据、深浅主题及 960 × 600 CSS 像素窄窗。共 32 项 Preview 检查通过。两条国家统计局原表得到 HTTP 200，Web 构建和 3 个 Bridge／SQLite 单测通过。截图和测试位于 `dist/visualization-v1/`。

本阶段开放单指标折线。多指标比较、柱状图、面积图、构成图及导出属于后续阶段。


## 可视化中心 · 第二阶段

以第一步打包版为回滚基线，Preview 新增独立可视化工作台。页面沿用淡青绿色画布、靛蓝图表及既有深浅色令牌。业务数据来自既有 SQLite 目录和发布快照。总览、数据中心、经济分析保留原入口，AI 助手等后续页面维持上一阶段的状态。

| 批次 | 实现 | 验收 |
| --- | --- | --- |
| 1 · 共享图表 | 在现有 ECharts 6 组件内共享折线、柱状、面积、同口径多序列和缺期留空的时间轴。按需加载、原实例更新、ResizeObserver 响应尺寸、卸载释放。 | 2 项前端模型检查通过。打包版三种图型沿用同一实例。 |
| 2 · 筛选与联动 | 指标及发布版本可跨目录选取。统一期间、地区、频率、来源。使用同一观察范围，各图保留年、季、月粒度。同频率、单位、统计口径与度量类型才可共用纵轴。 | 验证 GDP 与第一产业同图，月度核心 CPI 及年度 PPI 各自分图。2015–2025 筛选同步作用于全部图表，超出实际发布范围处留空。 |
| 3 · 模板 | 模板只存配置和发布版本标识，放在与 Preview 数据库相邻的独立 SQLite 文件。配置可保存、更新和加载。 | 4 项 Bridge／SQLite 单测通过。回到工作台恢复图型、时间、地区、布局、图例和指标。 |
| 4 · 工作台 | 提供网格、单列、筛选、图表配置、模板和逐期证据。点击图点或使用期次选择器可核对原值、单位、来源、统计口径和原表。 | 打包 EXE 独立验收 43 项。覆盖桌面原生窗口、960 × 600 CSS 窄窗、主题、模拟断外网、空日期范围、错误区间、Bridge 失败、退出及三个已有页面。 |

缓存最多 16 个不可变版本请求，失败可重试。模板服务使用 SQLite 事务，并用隔离测试库验证写模板时业务库字节保持不变。已有数据集及正式客户端配置仅沿已有逻辑使用，验收启动使用独立本地数据目录。

独立通过 Vite Web、PyInstaller Desktop 构建。旧 Tkinter 正式客户端的 89 条断言单独保留并执行。其 SHA-256 为 `898EE23092B5F3717DCAF0C24B5F006B34B8D527C7E3DC715012D918EFAD140F`。回滚 Preview 的 SHA-256 为 `FD3B16C39C997C033D91F166DF92ED0D47751BE55442A2ABBC91AED0AAC7F298`。

`dist/visualization-stage2/` 保存回滚 EXE、全页截图 `visualization-light.png`、`visualization-dark.png`、`visualization-narrow.png`、分别记录的 `preview-tests.json` 和 `legacy-tests.json`，以及性能原始数据。由 Preview 逐期证据取得的 [2023 年一季度 GDP 国家统计局原表](https://www.stats.gov.cn/sj/zxfb/202304/t20230419_1938791.html) 返回 HTTP 200。

### 性能与发布检查

| 本次同口径顺序短测 | 第一版工作台基线 | 第二阶段候选版 |
| --- | ---: | ---: |
| 窗口出现 | 1.626 秒 | 1.313 秒 |
| 总览首屏可用 | 2.892 秒 | 2.520 秒 |
| 启动五秒峰值进程树 RSS | 474.39 MiB | 473.94 MiB |
| 首屏稳定进程树 RSS | 474.13 MiB | 473.85 MiB |
| 数据中心 | 487.85 MiB | 486.84 MiB |
| 经济分析 | 504.92 MiB | 503.51 MiB |

以上是同一机器、隔离目录下的单次顺序短测。进程树 RSS 是各进程工作集之和，可能重复计入共享页。此前 486.08 MiB 稳态值使用独立长测口径，350 MiB 参考目标仍未达到。完整进程分项见 `performance-summary.json`。三个图表全开、保留对比序列与已加载页面后会增加占用。跨物理显示器的 DPI 切换仍待正式发布前实测。

### 修改文件

- 共享组件和布局：`frontend/src/SeriesChart.tsx`、`frontend/src/ChartState.tsx`、`frontend/src/pages/DesktopWorkspace.tsx`、`frontend/src/pages/DesktopVisualization.tsx`、`frontend/src/design/desktop.css`。
- 图表数据与服务：`frontend/src/visualization/{model,periods,useTemplates,useVisualData}.ts`、`frontend/src/services/{desktop,types,visualization}.ts`、`desktop_webview/bridge/api.py`、`desktop_webview/services/visualization_templates.py`。
- 验收：`frontend/visualization.test.cjs`、`desktop_webview/test_bridge.py`、`desktop_webview/verify-preview.cjs`。
- 记录：本文、`VISUALIZATION_MIGRATION_PLAN.md`、`ROADMAP.md`、`ARCHITECTURE.md`、`LEARNING_LOG.md`、`CHANGELOG.md`。


### 连续交互内存

以同一组 GDP、CPI、PPI 图表在每 9 轮切换图型和频率后回到相同配置，静置 4 秒再采样。完整进程树 RSS 分别为 638.91（截图、缩放后初值）、610.71、606.89、614.76、614.75 MiB。画布始终为 3 张。第 9–36 轮的渲染器 JS 堆约为 19.3–19.6 MiB，渲染进程 RSS 从 156.12 升至 172.95 MiB。诊断时主动触发一次 GC 后，JS 堆为 9.78 MiB，渲染进程 RSS 为 139.74 MiB，进程树 RSS 为 588.90 MiB。短测中进程树未持续上涨，长会话仍待验证。

按操作记录的内存分别为打开前 542.48 MiB、单图 551.03 MiB、三种图型切换后 553.75 MiB、完成联动 572.86 MiB、保存模板 584.60 MiB、跨页恢复模板 596.20 MiB。取样原始分项见 `memory-checkpoints.json` 和 `interaction-memory.json`。

本阶段通过验收的 Preview SHA-256 为 `011D1E36D29150733EC23F72FAAB05AB0D8564B1196A6F8AA4873B5F26ACA53F`。上一版回滚文件位于 `dist/visualization-stage2/EconoMind-WebView-Preview-baseline.exe`。


## 原版业务工作流迁移

Preview 沿用既有 WebView2、React、Python Bridge 和 SQLite，把正式版八个业务模块接入新版外壳。总览仍读取公开指标。经济分析中的研究范围传给可视化、问答、预测和报告。跨页保存引用具体数据集版本与序列。

| 模块 | 本次接入的工作流 |
| --- | --- |
| 数据中心 | 搜索、分类、发布历史、原表证据、CSV 下载、模板、CSV／XLS／XLSX 导入、质量预览、私有分类与标签修订 |
| 经济分析 | 最多六个跨集序列、期次筛选、统计摘要、同比和环比、图表与逐期证据、分析方案和收藏 |
| 可视化中心 | 三次产业同表同期间构成图、单图类型覆盖、账号仪表盘与恢复，继续支持已有公共图表模板 |
| AI 研究助手 | 本地查询、针对公开数据的 DeepSeek 多轮对话、原数据引用和研究笔记 |
| 预测中心 | 月、季、年数据的同批次回测、上期值与四期线性趋势、MAE／RMSE、下一期估计和回测原表 |
| 研究报告 | 正文、逐期来源、AI 初稿、带笔记与版本的归档，以及 PDF／Excel／CSV 导出 |
| 用户中心 | 注册、登录、退出、改名、改密，查看和恢复账号保存的方案、收藏、仪表盘和报告 |
| 系统管理 | 管理员访问控制、账号角色与启停、数据库完整性、官方源手动检查和定时检查开关、运行日志 |

本轮继续使用 Preview 独立数据库 `workspace-webview.sqlite3` 及既有模板库。旧版 Tkinter 的 SQLite 工作区与 Preview 各自保存数据。已有 Tk 格式的保存记录在兼容数据库副本上可以恢复。DeepSeek 从 Python 宿主读取环境变量或 INI 指定的 DPAPI 文件。原生对话框由窗口线程打开，导入先校验再提交，导出写入同目录临时文件后替换目标。

### 复验入口

- 隔离工作区单测运行 `.venv-desktop/Scripts/python.exe -m unittest desktop_webview.test_bridge desktop_webview.test_desktop_features`。
- 前端图表模型运行 `node --test frontend/visualization.test.cjs`。
- 打包应用通过 `node desktop_webview/verify-preview.cjs <Preview.exe> <report.json> <port> --full` 执行窗口、页面和模块验收。测试使用自建 SQLite、合成导入档和原生文件对话框。
- 旧版通过 `EconoMind.exe --verify <report.json>` 在隔离工作区验证。

### 构建与验收结果

- Web 与 Desktop 构建通过。打包版在实际 Windows 和 WebView2 上通过 63 项检查，包含既有四页回归、新用户注册、私有 CSV 导入、版本修订、多序列分析、回测、研究笔记、三种报告文件、产业构成、保存恢复和管理员权限。
- Bridge／SQLite 的 11 项检查覆盖 CSV、XLS、XLSX 校验、旧格式兼容、DeepSeek 公共证据与多轮上下文，以及官方更新成功、失败与退避。图表模型的 2 项检查通过。DeepSeek 响应和统计局更新结果使用模拟输入。正式版 EXE 独立通过原有 89 项断言。
- `dist/desktop-full-migration/` 包含 `full-preview-tests.json`、`legacy-tests.json`、预测和报告截图、可视化截图及回滚 Preview。
- 根目录 Preview 与实测包 SHA-256 均为 `C275098107B407AF603CA969063AF8DBCE97D607A872D27E2610D2F24970EB93`。回滚 Preview 的 SHA-256 为 `011D1E36D29150733EC23F72FAAB05AB0D8564B1196A6F8AA4873B5F26ACA53F`。正式版 SHA-256 为 `898EE23092B5F3717DCAF0C24B5F006B34B8D527C7E3DC715012D918EFAD140F`。
- 发布级长会话内存和跨物理屏幕 DPI 仍待实测。此次业务回归使用独立数据库，变更保存在本地工作区。

## 正式验收补测 · 真实联网与 DPI

真实联网验收从已发布的 Bridge/React 入口发起，使用临时配置目录、临时本地管理员和独立 SQLite。联网用例使用正式数据的上一期快照，刻意省去每类最新一期。每次补齐后重新读取原版本，与补齐前逐字段对照。

| 用例 | 实测结果 |
| --- | --- |
| DeepSeek 公开 GDP 两轮问答 | 同一研究范围连续两轮通过。返回的 10 条和 5 条引用均能对应测试快照的期次、原值与国家统计局原表。 |
| 国家统计局 GDP | 由 2026-Q2 补到 2026-Q3，生成 v14，旧版快照保持一致。 |
| 国家统计局网上零售 | 由 2026-Q2 补到 2026-Q3，生成 v15，旧版快照保持一致。 |
| 国家统计局 CPI／核心 CPI | 由 2026-09 补到 2026-10，生成 v16，旧版快照保持一致。 |

当前本机代理访问 DeepSeek 时 TLS 握手中断。无凭据网络探测确认直连可以到达接口，此次成功的两轮请求仅在验收进程为 DeepSeek 域名设置 `NO_PROXY`。系统、Codex 和应用的持久代理配置沿用原值。国家统计局验收继续使用原网络环境。结果见 [联网验收记录](../dist/release-validation/online/)。

单屏验收发现旧包窗口 DPI awareness 为系统感知。构建脚本沿用已在 Tk 正式版验证的 manifest，将候选包窗口切到 Windows Per-Monitor V2。实际单屏是 2560 × 1440、125%（120 DPI）。候选包原生客户区为 1784 × 1117 物理像素，WebView 为 1428 × 894 CSS 像素、DPR 1.25，画布像素尺寸与 CSS 尺寸乘 DPR 的取整一致，页面无横向溢出。原候选包的测量见 [长会话 DPI 记录](../dist/release-validation/long-session/dpi.json)。

候选包完成 [15 分钟混合会话测量](DESKTOP_PERFORMANCE.md) 和 63 项完整打包回归后，将同一二进制发布到根目录。SHA-256 为 `EC55F42C4FD455636BD6356501B0EF340F6E368F456C2229AE8225FFB3028976`，该哈希用于区分该阶段的候选包。

当前 Windows 会话在验收前后都只识别到一块显示器。跨不同 DPI 的物理双屏往返还有待验证。双屏就绪后，可用 `node desktop_webview/verify-live-preview.cjs EconoMind.exe dist/release-validation/physical-dpi dpi 48769` 单独复验。

## WebView2 1.0.0 正式发行

`EconoMind.exe` 是当前 Windows 正式入口。共用 SQLite、数据导入、预测和报告模块位于 `desktop_webview/core/`，构建使用根目录的 `Build-Desktop.ps1`。正式二进制与发布清单的 SHA-256 一致，通过 63 项打包回归和 Per-Monitor V2 单屏检查。

`dist/` 集中保留最新版验收资料，包括发布清单、打包回归与截图、单屏 DPI、真实联网记录，以及 457 个长会话原始采样点。历史阶段目录和回滚包已清理。Web、Docker、旧 Tkinter SQLite 和当前桌面 SQLite 均保留。

[正式版发布与验收记录](../dist/release-validation/)
