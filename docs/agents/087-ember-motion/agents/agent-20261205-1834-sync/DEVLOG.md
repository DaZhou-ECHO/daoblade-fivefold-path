# 087 GitHub 与 VS Code 同步记录

## 2026-12-05 18:34 Asia/Shanghai — 交付核对

- 基线：087 候选基于 `0fe52bf`，GitHub `develop` 为 `d4a82f6` 且没有候选遗漏的提交。VS Code 部署工作树干净。
- 操作与文件：登记每轮交付同步规则。核对显式提交清单与素材许可，087 工作分支保留 081–086 历史和已验收改动。
- 验证：验证结论见 [实施报告](../../IMPLEMENTATION_REPORT.md)。发布以 GitHub 远端 SHA、本地验收 SHA 和 5000 的实际配置复核。
- 下一步：推送后快进现有 `work/vscode-final`，并通过 GitHub PR 留存审查入口。

## 2026-12-05 18:46 Asia/Shanghai — GitHub 与 VS Code 验收

- 087 已上传，VS Code Insiders 的 `work/vscode-final` 从 GitHub 快进同步并跟踪候选分支。5000 首页、新精灵及培养配置通过 HTTP 核对。原部署存档单独备份，SQLite 快检通过。
- GitHub Windows 首次失败于 Python 打印中文诊断的默认编码。修正后查明真实原因是 087 第三场自动路线在首领斩击期间被击败。
- 测试脚本从游戏首帧持有模拟时钟，按首领的近战预警调整守势方向。仍由正常战斗和服务器结算，未调整游戏招式或敌人伤害。
- 本机新版四份战斗回执、旧 085 正式流程以及新版竖横模拟触控重新通过。最终远端 Chrome 状态以对应提交上的 Actions 结果为准。
- GitHub 连接器无法创建 PR，浏览器要求额外验证。候选分支已推送，可继续本机试玩。
