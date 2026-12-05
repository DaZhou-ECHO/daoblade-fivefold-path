# 085 实现与试玩

## 试玩入口

本机候选位于 `work/085-gold-fire-basics`，代码基线为 `7d3d0e0`。本次通过独立 SQLite 在 `http://127.0.0.1:5005/` 启动，2026-12-05 12:53 北京时间复查 HTTP 200。进入游客征程后，在村落本命剑培养保存「金主火副」。点技能卡可试招，尚未解锁的惊鸿可直接预演。一胜后在正式构筑中装配惊鸿。新开的金火试炼冻结此版配置，已有试炼按原快照继续。

## 实现接缝

- 后端 `gold_fire_basic_profile` 与原归宗配置并行冻结；持久化槽位 ID 不变。长锋和轻锋映射到炉火，二胜提高 E 火爆基础伤害。
- 新战斗模块在现有模拟步的移动前、碰撞后和施法推进处接入。普攻锁存仍经过青锋命中链；E 火爆由独立局内记录结算；R 资格经现有输入消费再次校验。共用战斗事件写入施法 ID 和阶段。
- 新增八张本地 RGBA 图集，共 30 帧。用 `python tools/build_gold_basic_clips.py` 从项目本地角色、原调色与绘制骨架重建。独立本命剑取同一握点。火爆使用按有效分带裁切的程序像素效果，命中复用仓库内 PixelFX 金、火火星。新版音效复用原 Web Audio 合成与并发调度，增加落地重击及火爆音色。没有额外引入下载包。
- 首测数值按规格保留。一次新主动技能产生实际命中时沿现有惯例给予一次剑势，E 两段合计只获一次。惊鸿贴墙仍可完成制动并取得折步拔锋。普通后闪继续消耗原闪避充能，惊鸿二段独立。

## 验证

| 实际命令 | 结果 |
|---|---|
| `node --test --test-reporter=spec` | 454 通过，含 12 项新版战斗验证。三个新招组合在 30／60／120 帧结果一致。 |
| `python -m pytest -q -p no:cacheprovider --basetemp <隔离临时目录>` | 177 通过。旧一代技能快照及旧普攻、格挡快照恢复测试通过。 |
| `python tools/check_cultivation_browser.py --basics` | 剑诀树试招、四层普攻、坠剑两段、折步拔锋命中、禁粒子和缺图绘制回退通过。正式高径 3 胜、回廊 1 胜，四条回执由 SQLite 独立复核。第三胜解锁归宗，第四胜战斗中实获剑势并命中归宗。 |
| `python tools/check_cultivation_browser.py --basics --touch` | 390×844、844×390 的真实 Chrome Pointer/Touch 注入通过。惊鸿装进 Q 槽，点按同一按钮后撤并接普攻。 |
| `python tools/check_cultivation_browser.py --mixed-routes` | 旧版技能独立配置四场正式回归通过。旧离火符兑现仍在。 |
| `python tools/check_shanhe_browser.py 1366 768 <scenario>` | feedback、recovery、fallback、acceptance 通过。 |
| `check_character_art.py`、`check_combat_art.py`、`check_world_art.py` | 222 帧主角与独立剑、15 张已有 PixelFX 图集和 50 张世界图集通过。 |

[演武与实战事件数据](evidence/browser.json) · [炉火四式](evidence/forge.png) · [旋锋落地与爆裂](evidence/slam.png) · [惊鸿三动作](evidence/swallow.png) · [PixelFX 来源](../../../third_party/pixelfx/SOURCE.md)

原比例帧和 2× PNG 保存在本工作树的 `work/cultivation-071/run-7894nzzn`，横竖触控数据在 `run-u5ow0w5u`。工作目录中的数据库、Chrome 缓存和原始截图由 Git 忽略。当前需要真人检查键鼠手感、实体触屏和音效听感；GitHub Actions 已加上述新版 Chrome 检查，等待候选发布后运行。
