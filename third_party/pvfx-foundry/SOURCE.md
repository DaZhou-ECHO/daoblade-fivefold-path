# PVFX Foundry 1.3.0

来源为 [PVFX Foundry 作者发布页](https://nerijs.itch.io/pvfx-foundry)。素材取自本机官方包的 Strict / Grid 层。CC0 范围见 LICENSE.txt。原包和可选依赖由美术资源库保存。游戏仅加载下列派生 PNG 和帧信息。

| 游戏图集 | 上游路径 | 零基帧 |
|---|---|---|
| qingfeng-ember | melee/greatsword-sweep/variants/ember | 2–9 |
| qingfeng-point | melee/spear-thrust | 1–6 |
| qingfeng-fire-hit | fire/fireball-impact | 5–12 |
| qingfeng-skid | movement/skid-dust | 0、2、4、6 |

使用 `tools/build_qingfeng_vfx.py` 以原枢轴重排。游戏的动作阶段与命中事件控制播放。上游演示逻辑、碰撞及特效落点提示不进入运行时。
