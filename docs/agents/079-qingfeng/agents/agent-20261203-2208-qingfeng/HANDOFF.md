# 开发交接

## 身份与任务

- 任务ID / AgentID：079-qingfeng / agent-20261203-2208-qingfeng。
- 更新时间：2026-12-03 22:27 Asia/Shanghai。
- 接手：[078 当前基线交接](../../../078-gold-action-cycle/agents/agent-20261203-2103-gold-recovery/HANDOFF.md)。从 42bcf5d 创建独立工作树。
- 状态：代码、浏览器自动验收已完成。真人盲辨、手感与实体手机待验。

## 当前代码现场

- 仓库：项目根目录下 work/079-qingfeng。分支 work/079-qingfeng，历史基线 42bcf5d。
- 可回溯提交：a54593a 为旧版浏览器对照，159e621 为四式全身素材与回架。f11a7d3 为四式玩法与正式冻结规则；验收归档见本分支最新提交。
- 远端：本轮未核对或同步，PR 无。
- 试玩：本地 5003，独立 SQLite 和服务日志在工作树的 work/079-play 下。原 078 服务和个人存档保留。

## 已完成与未完成

- 照隙、回澜、起锋、淬锋落岳分别使用独立阶段、目标上限、距离与高度。墙体同时裁切有效剑路和主剑迹。
- 角色使用逐帧脚底、握点、空手和独立本命剑。前三式各 6 帧、落岳 9 帧、独立回架与前闪照隙。演武有明暗逐帧页、四种靶位、剑迹开关和剑谱。
- 前三式收势可转防，第四式有可中断前摇和完整收势。真实命中事件带剑式、终结标记及触点，第四式金刃火花只做一次伤害，既有灼烧继续独立结算。
- 新金火试炼冻结 normal_sword_profile=qingfeng_v1。基线的冻结档继续三连，旧技能与空中派生保留。
- 人工验收待补：三位未参与制作的同学静音识别四式，目标 10/12；听感、手感和实体手机单独记录。

## 已确认规则及资料

- [执行范围与验收](../../TASK.md)。
- [《九日》开发商资料](https://shop.redcandlegames.com/zh-CN/projects/ninesols) 的横版攻防节奏作为游戏参考。
- [《写真青萍剑》馆藏影印](https://commons.wikimedia.org/wiki/File:NLC416-16jh001646-81028_%E5%AF%AB%E7%9C%9F%E9%9D%92%E8%90%8D%E5%8A%8D.pdf) 提供照隙、落岳的招名取意。[国家体育总局资料](https://www.sport.gov.cn/n20001280/n20067662/n20067613/c25814024/content.html) 记录苍龙探爪平斩，供回澜参考。起锋采用通用撩剑意象。四式体动作与排列为本项目原创，沿用既有本地资源和许可。

## 实际验收

- Node：对 tests 下的全部 *.test.cjs 执行 node --test，411 例通过，其中七项青锋专项；14 个改动 JS 文件通过语法检查。
- Python：python -m pytest -q --basetemp work/079-pytest，174 例通过，含冻结旧三连的恢复测试。
- 资源：python tools/check_combat_art.py，角色 143 帧、15 套现有 pixelfx 图集通过 RGBA、尺寸、握点和边界检查。
- Chrome：python tools/check_cultivation_browser.py，旧档、1366×768、390×844 三组通过。桌面与窄屏各完成 4 次正式路线结算，独立 SQLite 复核对应回执。
- Chrome 触控：加 --touch 后，390×844 和 844×390 均通过四次单点、按住第一剑只出一次、暂停和继续试炼。
- [基线对照](../../evidence/baseline.json) · [测试事件与回执](../../evidence/checks.json) · [明底逐帧](../../evidence/079-preview-light.png) · [暗底逐帧](../../evidence/079-preview-dark.png)。
- 正式对战：[二式后挡住攻击](../../evidence/079-formal-guard.png) · [三式收势接后闪](../../evidence/079-formal-dodge.png) · [敌人收招窗口打出第四式](../../evidence/079-formal-finisher.png)。

## 下一步

1. 打开 5003，进「本命剑培养」保存主金副火，打开当前构筑试招。
2. 先对远桩和近桩试一、二式，再对高桩试起锋，最后在正式路线比较第三式后停手和接落岳。
3. 组织真人静音盲辨。记录哪一式读不清、哪个收势手感别扭，再决定要调哪一处。

## 最小阅读清单

- [战斗控制](../../../../../static/js/combat-controller.js)、[战斗入口](../../../../../static/js/game.js)、[专项回归](../../../../../tests/qingfeng.test.cjs)。
