# EconoMind Windows 桌面版

面向希望核对原始数据、比较经济指标并导出研究结果的学生和研究者。发行物为 Windows x64 的 EconoMind.exe 和同目录的 EconoMind.ini。核心工作流可以离线使用。表格、图形和报告通过同一个版本号、序列和期间读取观测。

| 模块 | 用户可以做什么 | 可核对的结果 |
| --- | --- | --- |
| 数据中心 | 搜索、分类、查看逐期口径与来源、切换历史版本、下载 CSV、导入 CSV/XLS/XLSX | 重复行合并、冲突值拒绝、缺失行与空缺期单独计数。确认预览后整体入库 |
| 经济分析 | 按月、季、年查询；选择至多六个序列跨集比较，查看摘要、环比与同比 | 基期按日历定位，范围外基期参与计算。零基期及不可比口径显示破折号 |
| 可视化中心 | 折线、柱状、面积和三次产业构成饼图，按单位和频率组合面板 | 同一坐标轴保留单位；缺期断线；指向观测点查看值；支持保存并重开组合 |
| AI 研究助手 | 用公开数据或教学样例多轮提问、比较指标、生成带证据的研究笔记；私人数据可做本地查询 | 逐段验证来源编号，程序从本地版本附上数值、期次和原表。问题或资料不足时说明局限 |
| 预测中心 | 对月度、季度或年度连续序列拟合过去四期线性趋势，比较上期值基线 | 两模型共享按时间向前滚动的回测点；显示样本数、MAE、RMSE、实际与预测、下一期估计 |
| 研究报告 | 汇集研究范围、统计摘要、图表、逐期观测、来源与研究笔记 | 导出含图表的 PDF、Excel 及可再导入的 CSV；历史报告固定其版本和笔记 |
| 用户中心 | 本地注册、登录、修改密码及姓名、收藏、保存分析方案和仪表盘、重开报告 | 首个账号是管理员，密码至少八字符，采用随机盐与 PBKDF2-SHA256。私人数据按账号查询 |
| 系统管理 | 管理三个官方源的自动检查，手动检查，查看质量与错误日志、数据库完整性及账号状态 | 普通成员无管理入口；可启停其他账号、变更角色；每个内容版本按哈希去重 |

## 离线数据与口径

- 国家统计局 GDP 与产业、网上零售、CPI 各保留历史种子及更新后的快照。桌面使用已校验发布表中的现价金额、累计差分、官方涨跌幅及指明基准的推算指数。
- 年度公报覆盖 PPI、就业、城镇调查失业率、工业增加值与增长、粗钢产量、投资、软件业务收入与增长。跨年度首次公布的金额可能涉及修订，官方同比另列。[2024 年统计公报](https://www.stats.gov.cn/zwfwck/sjfb/202502/t20250228_1958817.html) · [2025 年统计公报](https://www.stats.gov.cn/sj/zxfb/202602/t20260228_1962662.html)
- 2015–2025 年中国制造业来自世界银行 WDI，含现价本币增加值（折合亿元）和占 GDP 比重，保留 API 原始序列链接与版本更新时间。该样本未收录实际增速序列。[制造业增加值](https://data.worldbank.org/indicator/NV.IND.MANF.CN?locations=CN) · [制造业占比](https://data.worldbank.org/indicator/NV.IND.MANF.ZS?locations=CN)
- 两套教学数据明确标为合成。个人导入支持代码、期次、数值和逐行来源、单位、地区、口径、分类、标签。下载模板可查看列名。
- 在线更新适用于 GDP、网上零售和月度 CPI。年度公报、WDI 和教学样例随桌面版发布。2026 年使用官方日历窗口，其他年份使用近似窗口，实际期次以发布表为准。

## 运行与复验

将 `EconoMind.exe` 和 `EconoMind.ini` 放在同一目录。正式版需要 Windows x64 和 Microsoft Edge WebView2 Runtime。默认继续使用 `%LOCALAPPDATA%\EconoMind\Desktop\workspace-webview.sqlite3`，图表模板库位于同一目录。可用 `--database` 指定隔离工作区，通过环境变量 `ECONOMIND_CONFIG` 指定另一份 INI。首位注册用户创建管理员账号。历史 Tkinter 工作区仍保存在 `workspace.sqlite3`，两套数据各自保存。

INI 的 `update_hours` 控制官方源的常规复查间隔，设为 0 可关闭自动检查。中英文可用窗口顶栏切换。DeepSeek 从环境变量 `DEEPSEEK_API_KEY` 或 INI 指定的 Windows DPAPI 文件读取密钥。点击 DeepSeek 按钮后，程序发送问题与所选公开观测。私人文件的本地查询、预测及报告可离线使用。桌面 SQLite 与 Web PostgreSQL 各自保存数据。

在开发机的 `.venv-desktop` 安装 `desktop_webview/requirements.txt` 与 `desktop_webview/requirements-dev.txt`，用 `npm --prefix frontend ci` 安装前端依赖，并准备 Windows x64 MinGW-w64 GCC。运行 `PowerShell -File Build-Desktop.ps1` 构建正式 EXE。可传入 `-Destination` 将候选包写入独立目录。

使用 `node desktop_webview/verify-preview.cjs EconoMind.exe dist/release-validation/desktop-regression.json 48764 --full` 在隔离数据库复验正式版。实机报告见 [桌面迁移记录](DESKTOP_MIGRATION.md)。
