# EconoMind

面向学生、研究人员和商业分析用户的数字经济数据分析平台。

MVP 覆盖注册登录、CSV 导入、指标查询与增速计算、图表展示和基础导入管理。技术栈为 React、TypeScript、ECharts、FastAPI 和 PostgreSQL。

- `desktop_webview/` 存放桌面宿主、业务核心和验收脚本。
- `frontend/` 存放 Web 及桌面共享的 React 前端。
- `backend/` 存放 Web 服务和统计局数据接口，`launcher/` 存放 Web 启动器。
- `data/` 存放样例，`docs/` 存放维护文档，`dist/release-validation/` 存放最新桌面验收记录。

本地 MVP 已支持注册登录、CSV 导入和季度指标分析。参见[路线图](ROADMAP.md)和[架构设计](docs/ARCHITECTURE.md)。

## Windows 桌面版

双击项目根目录的 `EconoMind.exe` 运行 Windows 正式版，保留同目录的 `EconoMind.ini`。桌面端使用 Microsoft Edge WebView2 Runtime 和本地 SQLite。离线分析、图表、预测和报告可直接使用。要保存个人数据，在「用户中心」注册本地账号；首位注册者成为桌面管理员。窗口关闭后桌面程序退出。配置项、数据来源和复验命令见[桌面版产品与运行说明](docs/PRODUCT_REQUIREMENTS.md)。

## Web 开发环境

已有网页开发环境可用 PowerShell 运行 `.\Start-EconoMind.ps1` 启动，结束时运行 `.\Stop-EconoMind.ps1`。以下章节记录这套开发环境的操作。

登录后在「数据中心」选择分类或搜索“软件”，预览季度数据并点击「导入并分析」。在「分析工作台」选择对比指标或切换为「占 GDP 比重」，点击季度明细中的季度链接核对官方原表。GDP 与产业专题覆盖 2023-Q1 至 2025-Q4，各季使用国家统计局初步核算表 1 的当季现价金额。

搜索“网上零售”可查看同期实物商品网上零售额及占社会消费品零售总额的比重。在指标选择器中切换累计与当季。累计占比来自发布正文；当季金额由同年累计额差分，当季占比按差分金额相除。工作台零售明细链接到对应发布表。


## 运行后端

在项目根目录运行以下 PowerShell 命令。已有 `.venv` 时可跳过第一行。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\.venv\Scripts\python.exe -m uvicorn backend.main:app
```

服务启动后，访问 `http://127.0.0.1:8000/docs` 查看接口文档，或在另一个 PowerShell 窗口执行 `Invoke-RestMethod http://127.0.0.1:8000/api/v1/indicators/gdp`。停止服务用 Ctrl+C。如果端口已被占用，可在启动命令末尾加 `--port 8001`，并更新访问地址。

运行测试用 `.\.venv\Scripts\python.exe -m pytest -q backend/tests`。若提示缺少模块，请用同一个虚拟环境的 Python 重新安装开发依赖。

## PostgreSQL 数据与季度指标

使用本地 PostgreSQL。用管理员在 `psql` 中创建项目专用账号和数据库，并用 `\password` 的提示交互设置密码。

```sql
CREATE ROLE economind LOGIN;
\password economind
CREATE DATABASE economind OWNER economind;
```

在项目根目录运行以下 PowerShell 命令。连接变量只在当前终端进程及其子进程中生效。

```powershell
$economindPassword = Read-Host 'PostgreSQL password' -MaskInput
$env:ECONOMIND_DATABASE_URL = 'postgresql+psycopg://economind:{0}@127.0.0.1:5432/economind' -f [uri]::EscapeDataString($economindPassword)
Remove-Variable economindPassword
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\.venv\Scripts\python.exe -m backend.data_cli init
.\.venv\Scripts\python.exe -m backend.data_cli import data/sample-quarterly.csv --source 'Synthetic sample'
.\.venv\Scripts\python.exe -m uvicorn backend.main:app
```

导入结果会输出 `dataset_id`。在另一个 PowerShell 窗口查询时，将示例 URL 中的 `1` 换成该值。

```powershell
Invoke-RestMethod 'http://127.0.0.1:8000/api/v1/datasets/1/indicators/gdp/series?start=2025-Q1&end=2025-Q1' | ConvertTo-Json -Depth 5
```

样例为合成数据。GDP 的 2025 年第一季度值为 121，同比为 21%，环比为 10%。精确小数在 JSON 中以字符串表示，缺失或为零的基期对应 `null`。CSV 须为 UTF-8，首行为 `code,period,value`，文件上限为 2 MiB。重复的指标和季度会被拒绝，每次成功导入都会得到独立的数据集编号。若接口返回 503，请检查 PostgreSQL 是否启动、连接变量是否在启动后端的终端中设置，以及是否已执行建表命令。网页上传和账号权限的使用方法见后文。

## 运行前端仪表盘

先按上节启动 PostgreSQL 和后端，再打开另一个 PowerShell 窗口，从项目根目录运行。

```powershell
npm --prefix frontend ci
npm --prefix frontend run dev
```

打开终端显示的地址（默认 `http://127.0.0.1:5173`），注册并登录后，可从导入记录选择数据集，或输入数据集编号。选择 GDP 或 CPI，填写类似 `2025-Q1` 的季度并点击「查询指标」。页面显示原始观测值、同比、环比和数据来源。缺少中间季度时，趋势图保留空档。

Vite 将 `/api` 请求转发给本地 FastAPI。若后端改用其他端口，在启动 Vite 的终端设置 `$env:ECONOMIND_API_TARGET = 'http://127.0.0.1:8001'`。若页面提示数据集不存在，请使用当前数据库导入时输出的编号。

运行 `npm --prefix frontend run build` 可执行 TypeScript 检查并生成 `frontend/dist/`。部署时由同一站点提供构建产物并将 `/api` 转发到后端。

## 完成一次 MVP 操作

如果从第四阶段升级，请先更新后端依赖，并在设置了数据库连接变量的 PowerShell 中重新执行建表命令。命令会补齐账号和会话结构，保留已有数据。

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\.venv\Scripts\python.exe -m backend.data_cli init
.\.venv\Scripts\python.exe -m uvicorn backend.main:app
```

打开前端后，先注册并登录。在「导入记录」填写来源，通过网页上传 `data/sample-quarterly.csv`。导入成功后页面会打开对应图表。以后可从导入记录点击「查看指标」。网页导入默认仅上传账号可见，命令行导入适用于可公开查询的共享数据。若复制了 PostgreSQL 命令行样例，建议用合成数据验证。

本地使用 HTTP，部署到 HTTPS 时为后端配置 `ECONOMIND_SECURE_COOKIES=1`。运行普通测试用 `.\.venv\Scripts\python.exe -m pytest -q backend/tests`。要运行 PostgreSQL 集成测试，请把 `ECONOMIND_TEST_DATABASE_URL` 指向允许创建和清理临时 schema 的测试数据库。

## 试用 AI 研究助手

在启动 FastAPI 的 PowerShell 窗口安装依赖并设置 DeepSeek API Key。输入不会显示在终端，也无需把密钥写入文件。保留原有的 PostgreSQL 连接变量。

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
$env:DEEPSEEK_API_KEY = Read-Host 'DeepSeek API Key' -MaskInput
.\.venv\Scripts\python.exe -m uvicorn backend.main:app
```

默认模型为 `deepseek-flash`。可用 `ECONOMIND_DEEPSEEK_MODEL` 指定支持 Responses 函数调用和结构化输出的模型。启动前端，登录后选择数据集和季度范围。在趋势图下方的「AI 研究助手」选择「数据问答」或「研究报告初稿」。可同时选择 GDP 和 CPI，每次最多覆盖 40 个季度。用示例数据询问「最新 GDP 同比和环比是多少？」可以对照表格与引用链接复核。

生成时，后端将问题和选定指标的观测值发送给 DeepSeek。数据来源标签和账号信息由本平台保留。缺少观测值时直接反馈，缺少密钥时显示配置提示。普通指标仪表盘仍可使用。

## 回测季度预测基线

在项目根目录运行以下命令。输入沿用 CSV 导入格式，命令从文件读取数据。

```powershell
.\.venv\Scripts\python.exe -m backend.forecast_cli data/sample-quarterly.csv --indicator gdp
```

基线用紧邻的上一季度实际值预测下一季度。输出每个可回测季度的实际值、预测值和绝对误差，以及合计的 MAE（平均绝对误差）和 RMSE（均方根误差）。两项指标与原始观测值使用同一单位。找不到上一季度观测值时跳过该期。若没有任何可回测的季度，两项误差为 `null`。样例只有一个有效 GDP 回测点，误差为 11 亿元。

用连续的合成样例比较两种方法时，加上 `--compare`。

```powershell
.\.venv\Scripts\python.exe -m backend.forecast_cli data/sample-forecast.csv --indicator gdp --compare
```

也可以登录仪表盘，上传 `data/sample-forecast.csv` 并查看「季度预测比较」。线性趋势模型用目标季度之前连续四期拟合直线，并预测下一期。基线沿用上一季度的实际值。回测仅使用所选范围中的数据，两个方法共用同一批目标季度。遇到缺口，需要重新累积四个连续季度。

合成样例上有六个可比较季度，基线 MAE 为 4、RMSE 约为 4.041452，趋势模型 MAE 为 0.5、RMSE 约为 0.645497，单位均为亿元。2025-Q3 的估计分别为 136 和 140 亿元，它未纳入历史回测。结果用于复核计算和比较流程，实际使用时须在目标数据上重新评估。

## 在本机用 Docker 运行

Windows 先启动 Docker Desktop，并确认 `docker version` 有 Server 信息，`docker compose version` 能返回版本。在项目根目录用 PowerShell 运行以下命令。

```powershell
$env:ECONOMIND_POSTGRES_PASSWORD = Read-Host '设置本地容器数据库密码' -MaskInput
docker compose config --quiet
docker compose up --build --detach --wait
docker compose ps
```

打开浏览器访问 `http://127.0.0.1:8088`。注册并登录，在「导入记录」上传 `data/sample-quarterly.csv`。GDP 的 2025-Q1 应显示 121 亿元、同比 21%、环比 10%。

Compose 会先等待 PostgreSQL 可用，再由后端自动初始化数据库，然后启动前端。只有前端端口绑定到本机环回地址，浏览器访问前端同源的 `/api/` 由 Nginx 转发。PostgreSQL 数据保存在 `postgres-data` 命名卷中。再次使用同一数据卷时请输入原来的数据库密码。若本机端口被占用，可在启动前设置 `$env:ECONOMIND_HTTP_PORT = '8089'`，并用对应地址打开页面。

查看日志用 `docker compose logs --tail 100`。停止容器并保留数据库卷用 `docker compose down`。本地注册、导入和指标查询只需要数据库密码。要调用 AI 功能，可在启动 Compose 前另外设置 `DEEPSEEK_API_KEY`。
