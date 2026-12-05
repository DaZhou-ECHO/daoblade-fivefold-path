# 087 剑身火焰与金火三招表现实施报告

## 代码范围

| 目标 | 接入 |
|---|---|
| 落岳 | `gold-fire-basics.js` 从真实普攻计时读蓄势和退火阶段。程序焰沿握剑点局部坐标绘制，PNG 角色和程序回退共用。事件播放已有火属性命中图集。 |
| 炉火缠锋 | 已附刃状态点亮剑身并显示余量。最后一层扣除后，当剑仍保留附刃。原有四层、时限与判伤分别由既有规则处理。 |
| 旋锋震炉 | 金波和赤线取真实落点及冻结的裁墙攻击带，延迟到达后画火爆。上升、下斩和两次结算继续由原战斗时钟决定。 |
| 惊鸿折锋 | 新配置把位移上限从 58 调为 96 像素，推进从 100 调为 125 毫秒。补 6 帧前蹬突刺、5 帧后仰和落脚制动，独立剑仍接手部锚点。实位移驱动残影，脚底颜色区分制动。 |
| 闪避与兼容 | 新金火局保留一次输入对应的前闪。重挡在两步踉跄后兑现一次预先锁向的前闪，暂停、受击及触点取消清掉相应输入。085 及更早的冻结配置保留原动作。万剑归宗的配置和结算维持原规则。 |

图集由项目内的 `tools/build_gold_basic_clips.py` 生成，沿用原剑客调色板与握点。火花复用仓库固定的 PixelFX 资产，来源和许可见 [PixelFX 登记](../../../third_party/pixelfx/SOURCE.md)。火焰、金波和火爆以程序绘制对齐现有战斗坐标。无需额外下载图集。

## 实际验证

- `node --test`，458 通过，0 失败。包括 30／60／120 帧下 96 像素位移、远桩、隔墙、重挡缓冲与匹配触点取消。
- `python -m pytest -q -p no:cacheprovider`，178 通过，0 失败。确认旧 085 冻结配置原样加载、新配置可编译、归宗配置相同。
- `tools/check_character_art.py`、`check_combat_art.py`、`check_world_art.py`、`check_agent_docs.py` 与 `git diff --check` 均通过。角色校验覆盖 233 帧，现有 15 套 PixelFX 图集仍通过。
- Windows Chrome 158.0.8127.89。运行 `tools/check_cultivation_browser.py --087`，验证三招事件、关掉粒子仍可确认附刃、角色绘制故障回退、火境两路线四份正式回执和归宗。对应 `work/cultivation-071/run-aydt6wpo/087-two-routes.json`，同目录保存原尺寸及放大关键帧。
- 运行 `tools/check_cultivation_browser.py --087 --touch`，390×844、844×390 均通过。将惊鸿换到首槽后触发命中、同槽再按、后撤、拔锋和前闪。对应 `work/cultivation-071/run-7dfvikkq/`。
- `tools/check_cultivation_browser.py --basics` 旧 085 正式路线通过。 `tools/check_shanhe_browser.py 1366 768 feedback`、`recovery`、`fallback` 均通过。
- 对照 Chrome 关键画面，确认附刃剑身仍可辨，火爆与脚底同面，惊鸿的突刺前倾和后撤后仰能区分。真实键鼠手感、听感和实体触屏待验收，未采样新版真实游戏的 GPU 帧率。

## 试玩

分支 `work/087-ember-motion`，独立试玩 `http://127.0.0.1:5007/`。在本命剑培养将主行设为金、副行设为火，保存后通过技能卡试招。惊鸿折锋在演武可直接试，正式装配需一胜。旧试炼恢复时保留旧版本，从村落新开试炼可运行 087。

本机试玩使用独立 SQLite。独立试玩数据保存在本机。GitHub 交付分支为 `work/087-ember-motion`，VS Code 验收入口为 `work/vscode-final` 和 5000，详见 [本地部署说明](../086-local-vscode-final/DEPLOYMENT.md)。以远端分支提交与本地工作树的实际状态确认同步。
