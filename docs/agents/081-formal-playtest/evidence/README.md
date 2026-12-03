# 081 · 正式试玩验收证据

## 入口和隔离环境

- Windows 11 环境，VS Code Insiders 1.150.0-insider 打开独立工作树。PowerShell 使用 Python 3.11.9 建立并激活虚拟环境。此机器的 py 启动器未注册解释器，因此用 PATH 中的 python。
- 依次运行 python -m venv .venv、.\.venv\Scripts\Activate.ps1、python -m pip install -r requirements.txt。
- 设 DAOBLADE_DATABASE 为新的 SQLite 文件，并运行 python -m flask --app app run --debug --no-reload --port 5181。旧档服务用 5182 和自己的 SQLite。在 Chrome 从 http://127.0.0.1:5181/ 或 http://127.0.0.1:5182/ 进入。端口 5181/5182 仅用于本轮，正常默认入口仍见[仓库启动说明](../../../../README.md#windows--vs-code-启动)。
- 旧档由 078 提交 42bcf5df24a21e31f22efca3e8c6e69cba6dd1ae 的 journey.transition 在独立库创建。先为 local 槽保存 metal/fire，Q/E 为 metal_thrust 与 fire_brand，再开始 fire:ridge。使用 081 Flask 连接同一旧库，保留 078 原生成的冻结字段。

## 检查命令

```powershell
node --test
node --check static/js/combat-controller.js
node --check static/js/cultivation-ui.js
node --check static/js/game.js
node --check tools/probes/formal081.cjs
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --basetemp work/081-pytest-final
.\.venv\Scripts\python.exe tools/check_shanhe_browser.py 1366 768 feedback
.\.venv\Scripts\python.exe tools/check_cultivation_browser.py
.\.venv\Scripts\python.exe tools/check_agent_docs.py
```

- Node 411 项通过，Python 174 项通过。Python 首次因缺少 Pillow 跳过 1 个文件，给 081 虚拟环境安装后复跑全量。依赖文件无改动。
- Chrome 158 无头模式的 feedback 通过全部 10 条路线、15 张反馈图集和 34 帧动作图；暂停时 draw 采样 p95 为 0.5 ms。培养回归覆盖旧版迁移、桌面和 390×844 窄屏。
- 独立 Chrome 使用 --headless=new、--remote-debugging-port=0 与新 --user-data-dir。读取该目录下 DevToolsActivePort 的首行作为 $cdp。使用以下命令针对实际 Flask 根入口运行。

```powershell
node --experimental-websocket tools/probes/formal081.cjs $cdp 5182 legacy docs/agents/081-formal-playtest/evidence
node --experimental-websocket tools/probes/formal081.cjs $cdp 5181 fresh docs/agents/081-formal-playtest/evidence
```

## 实际结果

- 旧库由游客正式选档进入，构筑显示「本局普攻 · 旧式三连」。经山河图恢复同一试炼，用 J 出招得到 1→2→3→1。旧库仍保留原活动试炼 ID，且其冻结构筑没有四式字段。[构筑截图](legacy-build.png) · [第三式后复位截图](legacy-combo.png) · [运行 JSON](legacy.json)
- 新库由游客进入本命剑培养，保存金主火副与贯锋剑、离火引，查看演武再开火境高径。照隙→回澜→起锋→淬锋落岳，末式命中 enemy-1，事件伤害 20.6925。游戏正常离境并显示已保存。独立查询 journey_results 只有同一试炼的胜利回执，journey_saves 显示火境高径首胜、培养胜次 1、无活动试炼。[构筑截图](fresh-build.png) · [演武截图](fresh-practice.png) · [末式命中截图](fresh-finisher.png) · [结算截图](fresh-settlement.png) · [运行 JSON](fresh.json)
- 战斗探针发出游戏按键事件并按固定步长驱动正常模拟。正式路线敌人、伤害、存档及胜利结算由游戏与服务端生成。此次未做实体设备及真人手感验收。
