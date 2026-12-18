# 099 主角攻击姿态精修交接

## 身份与任务

- 任务与 Agent 为 `099-hero-attack-anatomy` 与 `agent-20261211-2004-anatomy`，2026-12-11 20:19 Asia/Shanghai。
- 从 [098 美术交接](../../../098-hero-flow-polish/agents/agent-20261211-1840-flow/HANDOFF.md) 接续。当前状态待真人验收。
- 目标是修正旋锋人体起落、前后臂和青锋二三四式的发力与回架。

## 当前代码现场

- 更改已在 VS Code 主目录，分支 `local/main-playtest-094`，HEAD `8771486`。基于已有未提交的 094 战斗和 098 美术。
- 本轮文件见部署表。活动范围是 `static/sprites/player/manifest.json` 与其 15 套动作图集、`static/js/gold-fire-basics.js` 的只读姿态、`static/js/character-art.js` 的握柄、`tests/gold-fire-basics.test.cjs` 的回归用例与本任务文档。
- 工作证据位于仓库忽略区 `work/hero-attack-anatomy`。本轮未提交 Git、未核对远端或建立 PR。隔离 Flask、Chrome 测试已退出。

## 已完成与待验收

- 地面与空中前摇分图，真实接地可切回准备姿态。俯冲按模拟经过时间显示三张姿态，近地短落由接地事实切到卸力。收势接回既有架势。
- 回澜重排支撑腿、肩胯和腕部路径，起锋末段逐步收重心，落岳重画蓄势、下劈和卸力。主手继续控制独立武器转轴，落岳两张扶柄帧以可选 `assistHand` 标出柄尾。五处连招接缝以及两种落岳起手的有效段与收势共享逐像素校验。
- 真人原速手感和实际录屏由用户完成。自动场景与像素素材已有证据。

## 已确认决定

- 使用 098 深靛衣、脚底和原战斗机制。造型、姿态与握柄产生的视觉差异随 099 图集，战斗入口继续读当前冻结构筑。
- 原录像较早一段的招式身份没有输入日志。后续问题定位优先看同一帧的动作、握点及实际事件。

## 验证与证据

- 项目 Node 检查用 `Get-ChildItem tests -Recurse -File -Filter '*.test.cjs'` 收集，然后 `node --test @files`，474 通过。
- `python -B -m pytest tests -p no:cacheprovider`，181 通过。角色校验 401 帧，特效校验 23 图集，Agent 文档和 `git diff --check` 通过。
- 从项目根目录运行 `node work/hero-attack-anatomy/source/parity.cjs`，验证 30、60、120 三种频率中归档与当前版的轨迹、命中、伤害、资源、落地与火爆记录一致。
- 设置 `DAOBLADE_DPR` 为 1 或 2，运行 `python -B work/hero-attack-anatomy/source/chrome_099.py`。采用隔离存档。通过正式 094 与冻结旧试炼检查、7 个青锋和 6 个旋锋对照场景。
- [对照预览与证据索引](../../../../../work/hero-attack-anatomy/review.html) 含原尺寸、3×、动画预览、Chrome 静帧及事件时间轴。 [Pixelorama 源工程](../../../../../work/hero-attack-anatomy/099-pixelorama-sources.zip) 含 15 份工程及共享色板。8 份代表源经 Pixelorama 1.2.3 重开导出，RGBA 与运行图集一致。

## 下一位 Agent 的行动顺序

1. 在主目录启动本地 Flask，从演武分别用地面、跳起和近地下降发动旋锋，再看二式收势接格挡与三接四。
2. 用用户实拍画面和当次战斗记录定位后续返修。优先修正可复现的手部遮挡、支撑脚和收势问题。
3. 回退时逐项比对 [部署哈希](../../../../../work/hero-attack-anatomy/deployment.json)。仅当目标当前哈希等于表里的 `new`，且 `baseline` 原件等于 `old` 时，将原件复制回对应路径。新增的空中前摇 PNG 的 `old` 为 null，复原清单后原图仍可留档。

## 最小阅读清单

- [任务](../../TASK.md) 说明范围和验收。
- [开发日志](DEVLOG.md) 说明实际验证与开发过程。
- [预览入口](../../../../../work/hero-attack-anatomy/review.html) 汇总证据与本地资源。
