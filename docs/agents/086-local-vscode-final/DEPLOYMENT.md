# 《本命剑：八荒五行》086 本地 VS Code 整合版

## 入口

- VS Code Insiders 当前打开的目录是项目下的 `work/vscode-final`，分支 `local/vscode-final`。窗口标题已核对为「欢迎 - vscode-final - Visual Studio Code - Insiders」。
- 浏览器入口是 `http://127.0.0.1:5000/`。从村落「本命剑培养」保存金主火副后，可以从剑诀树试招。炉火缠锋和旋锋震炉入门取得，惊鸿折锋在正式一胜后可装配，也可先预演。
- 服务器停止后，可在该窗口运行 VS Code 任务「DaoBlade 启动最新版 · 5000」，或在「运行和调试」选择「DaoBlade 最新本地版 · 5000」按 F5。两种入口都使用项目已有虚拟环境与同一个部署存档路径。只需启动其中一个入口。

同一部署目录的 PowerShell 启动命令如下。

```powershell
$env:DAOBLADE_DATABASE = Join-Path (Get-Location) 'instance/daoblade.sqlite3'
& ../../.venv/Scripts/python.exe -m flask --app app run --no-reload --host 127.0.0.1 --port 5000
```

## 整合关系

| 来源 | 整合结果 |
|---|---|
| GitHub develop `d4a82f6` 与 080 | 保留青锋四式、五境 D07 与既有测试修复。 |
| 081–084 | 以原 Git 提交历史包含正式入口、架锋回锋、金火四槽、人物与读招改进。084 未提交的审查文件亦纳入部署。 |
| 085 `bfae7c4` | 已归档三招逻辑、全身动画、音效、测试与证据。 |
| 主目录 076 | 已提交成果仍在祖先中。未提交的熔锋草稿保留在原主目录，单独接续。 |

部署用的是以上候选的组合版本。远端与原主工作树没有切换或覆盖。

## 存档

用 SQLite 的在线备份接口以只读方式读取原主目录 `instance/daoblade.sqlite3`，把一致性快照放到部署目录的同名路径。副本通过 `PRAGMA quick_check` 和表计数核对。后续 5000 的进度写入部署副本。独立试玩端口的临时存档未作为部署来源。

原游客档仍处于旧培养规则，界面提示时先完成已有的存档升级，再新建金主火副试炼。进行中的旧试炼始终按冻结配置恢复。旧帐号可能因本地会话重新签发而需要重新登录。

## 已执行的验证

- 服务首页返回 HTTP 200。页面实际加载 `gold-fire-basics.js`，培养接口返回 `gold_fire_basics_v2` 和新版三个名称。
- 新目录通过 Python 177 项、Node 454 项。Chrome 新档正式高径三场和回廊一场全胜，临时 SQLite 实际读回四条回执，第四场实战获得剑势并命中归宗。
- 实际 Chrome 回归使用独立测试数据库，原存档副本未用于脚本战斗。部署工作树包含 VS Code 配置和部署说明。
- 重新启动时请使用此文件夹。真人键鼠手感、实体触控与听感仍按 085 的待验记录处理。

[机器验证摘要](evidence/deployment-check.json) · [085 玩法与验收](../085-gold-fire-basics/IMPLEMENTATION.md) · [084 审查](../084-gold-fire-readability/PROJECT_PHASE_AUDIT_AND_DEPTH_REVIEW.md)
