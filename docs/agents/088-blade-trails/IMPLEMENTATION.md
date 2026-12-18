# 088 本地试玩记录

## 实现与代码入口

- `sword_cultivation.py` 和 `journey.py` 编译新修订。087 快照可按原技能恢复。
- `gold-fire-basics.js` 管理在空中开始的旋锋震炉和惊鸿的窗口、冷却以及落地阶段。震炉预警、震波和火爆裁到实际攻击带。
- `blade-trails.js` 管理三格剑气、首碰、易损、灼烧、剑尖采样和视觉。第三发只判一次爆裂。待触发易损和 1 秒生效组独立。一笔非剑气直伤可从首击获得倍率，归宗和回锋也受益。
- `scene-ui.js` 读取剑气、惊鸿二段和 Boss 状态。普通敌人的状态由 Canvas 绘制。
- 两张震炉图集取自项目锁定的 PixelFX 导出。三组独立剑气姿势由本项目脚本生成。见 [素材登记](../../../third_party/pixelfx/SOURCE.md)。

## 实际验证

- `node --test`：464 通过。定向覆盖 R 位移、延后冷却和换槽，E 空中触地两拍，L 三种帧率、跨刷新、撞墙并裁伤、各类易损结算。
- `python -m pytest -q -p no:cacheprovider`：179 通过，包括 087 冻结配置原样恢复和 088 新目录。
- `tools/check_combat_art.py`、`check_world_art.py`、`check_agent_docs.py`、`git diff --check` 通过。资产包括 243 帧角色姿态、17 套 PixelFX 图集、50 张世界图。
- `tools/check_cultivation_browser.py --088` 通过。Chrome 在两个火境路线取得 4 份结算回执，也验证演武和绘制回退。 `--088 --touch` 两种 DPR 2 模拟视口通过。 `--087` 旧版正式路线通过。
- `tools/check_shanhe_browser.py 1366 768 feedback`、`fallback`、`recovery` 通过。真实鼠键手感、实体手机和最终观感待人工核查。

原比例和放大关键帧位于 `work/cultivation-071/run-fhqanxc9/`。同目录的 `088-two-routes.json` 记录动作事件和 SQLite 回执。DPR 2 触控证据位于 `work/cultivation-071/run-u_v8ivdm/`。

## 本机验收

VS Code Insiders 窗口打开 `work/vscode-final`。5000 底层目录接口返回 `blade_trails_v1`，静态资源返回 200。在本命剑培养保存金主火副后，可由技能树进入演武，或新开正式试炼。正进行的旧试炼读取原配置。部署前备份为 `instance/088-pre-deploy-20261205-194050.sqlite3`，SQLite 快检通过。
