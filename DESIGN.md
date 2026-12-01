# EconoMind 桌面设计规范

桌面正式版采用青绿色画布、靛蓝图表和年鉴式左侧目录。顶栏提供深浅主题、语言和 Windows 原生窗体控制。总览与八个模块共享基础字体、颜色、间距和交互令牌。

数据中心、分析、可视化、预测及报告用具体期次、发布版本和原表提供证据。宽窗采用多面板，窄窗将面板沿单列排布。单图沿用 ECharts 实例，离开图表页释放图表、事件和尺寸观察。

桌面令牌与维护入口见 [桌面设计令牌](docs/DESKTOP_DESIGN_TOKENS.md)。正式版构建与实机回归见 [桌面产品与运行说明](docs/PRODUCT_REQUIREMENTS.md)。

# EconoMind Web · 设计系统（2026-11-30）

本节描述浏览器端界面。上文「经济统计年鉴」仍是 Windows 桌面版的规范，两者是不同的产品面：
桌面版由 WebView2 托管，Web 版是研究者在浏览器中使用的数据工作台。两套界面共用一部分 React 组件和官方数据快照，
但视觉语言不同，修改其中一套不影响另一套。

## 方向

「研究级数据终端」。克制的深蓝/纸白表面、等宽数字、1px 细线分隔、充足但不等距的留白。
视觉重量集中在首页的指标带上，其余信息层级依次退后。

产品世界的词汇：统计年鉴、发布日历、初步核算与最终核实、基期、可比口径、原始表、修订痕、证据链。

签名元素：**数据带 + 出处行**。四个核心指标共用一块被 1px 线分割的连续表面，每个数值下方固定
一条出处行（期次 · 口径 在左，原表链接在右）。任何数字都能回到发布表。

明确拒绝：渐变 Hero、发光卡片、大圆角彩色投影、Emoji 图标、选中项实心色块、装饰性入场动画。

## 设计令牌

令牌定义在 [frontend/src/design/tokens.css](frontend/src/design/tokens.css)，通过 Tailwind 4 的
`@theme inline` 映射为 `bg-card` / `text-muted` / `border-line` 等语义工具类。组件内不写十六进制色值。

| 令牌 | 深色 | 浅色 | 用途 |
| --- | --- | --- | --- |
| canvas | #0B1120 | #F8FAFC | 页面底色 |
| surface | #111827 | #FFFFFF | 顶栏、抽屉 |
| card | #151E2E | #FFFFFF | 卡片、数据带 |
| raised | #1B2637 | #F1F5F9 | 表头、次级分区 |
| line / line-strong | #263244 / #33415A | #E2E8F0 / #CBD5E1 | 唯一分隔线 / 悬停与输入框 |
| text / text-2 | #F1F5F9 / #CBD5E1 | #0F172A / #475569 | 主文字 / 次级正文 |
| muted / faint | #94A3B8 / #7C8AA0 | #64748B / #7C8AA0 | 说明 / 极弱信息 |
| brand | #818CF8 | #4F46E5 | 图形、焦点环 |
| brand-text | #A5B4FC | #4338CA | 品牌色文字 |
| brand-fill | #5B57E8 | #4F46E5 | 主按钮底色 |
| positive / negative / warning | #34D399 / #F87171 / #FBBF24 | #047857 / #B91C1C / #B45309 | 语义状态 |

品牌色拆成三支的原因：用户给定的 `#6366F1` 用作文字时对比度只有 4.47:1，
用作按钮底色时白字同样不足 4.5:1。因此图形、文字与填充各用一支，观感不变但达到 WCAG AA。

排版：拉丁字母与数字使用自托管的 Inter Variable，中文走系统无衬线栈（不打包思源黑体，避免 10MB 字体）。
字阶 1.25（11 / 14 / 17 / 21 / 27 / 34），首页品牌字单独使用 30。所有数字启用 `tabular-nums`。

间距基数 4px；圆角 4 / 6 / 8 / 10，不使用 12px 以上；深度只用边框，浅色附加一层极淡阴影，深色无阴影。
动效 120–160ms，仅颜色与边框，`cubic-bezier(0.23,1,0.32,1)`，并尊重 `prefers-reduced-motion`。

## 布局

- 桌面 ≥1024：244px 侧栏 + 内容区（最大 1264px）。侧栏可收起到 64px，状态存入 localStorage。
- 平板 768–1023：侧栏隐藏为抽屉，指标带 2 列、模块 2 列。
- 手机 <768：全部单列，抽屉导航带遮罩、Esc 关闭与焦点归还。
- 路由使用 History API（`/data`、`/analysis` …），部署时需要 `try_files … /index.html` 回退。
  nginx 配置已满足，Vite 开发服务器默认满足。

## 组件

可复用组件在 [frontend/src/ui](frontend/src/ui)：`Page`、`PageHeader`、`SectionHeader`、`Card`、
`EmptyState`、`Button`、`ButtonLink`、`Field`、`TextInput`、`Select`、`TextArea`、`Badge`、`Status`、`ScopeBar`。
业务组件（`DataCenter`、`ComparisonPanel`、`ForecastPanel`、`ResearchPanel` 等）保持原有 API 与逻辑，
只替换外观。尚未迁移的页面通过 `styles.css` 中的过渡层读取同一套令牌，逐页替换后删除。

## 数据真实性

首页四个指标全部来自项目内已有快照：

- GDP：`china-national-accounts.json` 2025-Q4 的 387,911 亿元，同比由同一张表的 2024-Q4 计算。
- CPI：`china-monthly-cpi.json` 2025-12 官方同比 0.8%，指数按 100＋同比推算并在界面标注。
- PPI 与工业增加值：新增的 `china-annual-bulletin.json`，来自 2024、2025 年统计公报，附原表链接与发布日期。
- PPI 与工业增加值只有相邻两年观测，因此趋势线是两点连线，不做插值。

## 已知限制

Web 端与桌面端的数据源暂时分离：`china-annual-bulletin.json` 与 `desktop/datahub.py` 中的
`figures` 字典保存同一批年度数值，但互不引用。修改其中一处必须同步另一处，重新构建 EXE 后才在桌面端生效。
统一的读取层见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 中「Web 与桌面数据源」一节。
