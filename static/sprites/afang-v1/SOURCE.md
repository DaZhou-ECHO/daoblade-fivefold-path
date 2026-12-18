# 阿房宫样板素材来源

- 岭峦、宫阙、柱梁、长桥、复道、木焦厅和地面为《本命剑：八荒五行》本轮原创项目素材。生成与重建入口为 tools/build_afang_art.py。cover.png 来源为本轮 R2 游戏 Canvas 预览，缩为 640×360。
- lantern-flame.png 派生自 PVFX Foundry 1.3.0 的 effects/ambient/wall-torch/strict/grid/sprite-sheet.png，保留原帧格和枢轴。
- airborne-ash.png 派生自同版本 effects/smoke/ash-drift/strict/grid/sprite-sheet.png，以最近邻缩小 1/2，同步转换帧格与枢轴。环境动画数据在 art.json。
- 原包 SHA-256 为 fc3f4233210d29dc0459b40795d6c18597736f2b2dc30ae5a9c0546acb63be60。上游许可将上述发布包 PNG 及帧数据纳入 CC0 1.0，详见同目录 PVFX-LICENSE.txt。 [PVFX Foundry](https://nerijs.itch.io/pvfx-foundry)


## 105 M3.2 增量

2026-12-13。复用初版三套 OpenRaster 的柱身、台座、复道支撑与旧模块框。工具 tools/afang_refinement.py 配合 tools/build_afang_art.py，用 Pillow 本地重建建筑、门洞、青绿山水、焦宫破跨与分层。参考包仅用于美术方向，未贴入合成稿。幕布无人影。80 个清单 PNG 含兼容屋檐及 PVFX 两个既有派生图集，木焦各 28 个配对实例。cover.png 由 M3.2 的 960×540 桥心实机图最近邻导出。原始及当前 ORA 与重建说明见 105 本地审查包。
