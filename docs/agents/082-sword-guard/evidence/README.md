# 082 · 演武与正式试炼证据

## 运行结果

- 先在 Windows Chrome 158 用独立 Flask、SQLite 和浏览器配置通过[演武阶段记录](guard-drill.json)，然后写入正式局冻结标识。最终复测包括普通挡扣 12、完美挡起手与命中、重挡扣 20 后退 28 并恰在 170ms 接 C，以及远投完美挡只防御。[普通挡](guard-impact-ordinary.png) · [完美挡](guard-impact-light.png) · [回锋](guard-riposte.png) · [两步踉跄](guard-stagger.png)
- 新档由真实入口保存金火构筑和打开火境高径。冻结标识与运行配置吻合，青锋四式依次出招、末式命中，正式冲锋被完美挡并回锋命中原攻击者 20.6925 伤害。同局正常离境结算。[运行 JSON](fresh.json) · [落岳](fresh-finisher.png) · [正式回锋](guard-formal-riposte.png) · [结算](fresh-settlement.png)
- 078 旧档来自 081 Chrome 验收的隔离库副本，同 ID 恢复，普攻顺序 1→2→3→1。冻结字段保持旧规则。独立 SQL 查询读出新局的唯一胜利回执、首胜与试炼关闭，并复核旧局存档。[旧档运行](legacy.json) · [SQLite 核对](sqlite.json)
- 原培养 Chrome 深度回归覆盖四轮胜次、四槽、既有青锋、迁移与桌面/窄屏。深度回归的格挡步骤已从长按等待改为从第二式收招进架剑、验证超时、再贴攻击窗口点按。[旧档迁移](071-legacy.json) · [桌面](071-fresh.json) · [窄屏](071-narrow.json)
- 反馈冒烟覆盖 10 条地图路线、15 个图集，台式视口 1366×768，DPR 1。真人操作与实体触控未验。

## 复跑命令

从 082 根目录执行。Python 使用含 Flask、pytest、Pillow 的隔离环境。Chrome 需要实际本机浏览器和可用的 localhost 端口。

```powershell
node --test
python -m pytest -q -p no:cacheprovider --basetemp work/082-pytest
python tools/check_character_art.py
python tools/check_combat_art.py
python tools/check_world_art.py
python tools/check_agent_docs.py
python tools/check_shanhe_browser.py 1366 768 feedback
python tools/check_cultivation_browser.py
```

实测结果为 420 Node、175 Python、168 角色帧、15 特效图集和 50 世界 PNG；改动的游戏与探针 JS 语法检查通过。

手动复跑浏览器探针时，为 Flask 设置新的 `DAOBLADE_DATABASE`，从根目录运行 `python -m flask --app app run --debug --no-reload --port 5184`。另以 `--headless=new --remote-debugging-port=0` 和独立 `--user-data-dir` 启动 Chrome。读取其 `DevToolsActivePort` 第一行写入 `$cdp`。

```powershell
node --experimental-websocket tools/probes/formal081.cjs $cdp 5184 fresh work/082-evidence --guard
```

复测旧局时，复制一份含原 078 活动试炼的隔离数据库，另启 Flask 端口。将探针模式改为 `legacy`，地址使用旧档服务端口。演武阶段可单独使用 `guard-drill` 模式跑到演武结果并退出。
