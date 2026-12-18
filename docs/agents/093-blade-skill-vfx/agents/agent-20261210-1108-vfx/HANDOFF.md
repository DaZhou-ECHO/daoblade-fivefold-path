# 开发交接

- 任务 093-blade-skill-vfx，执行时间 2026-12-10 Asia/Shanghai。
- 现场为 local/vscode-final 的 8771486 以上未提交 092，保留原工作树。无 Git 提交或推送。
- 普通落岳使用单次火弧。Q 第四层与落岳重合由同一份合成记录表现。E 在原后撤出剑点发布火刃，R 按真实前后位移采样，落脚进入制动时记录碎屑锚点。特效放在人物绘制之前，命中火花走既有前景层。
- 六套派生图集保留原枢轴，由 Pillow 重排，能用 `tools/build_qingfeng_vfx.py` 复跑。此轮采用脚本处理同尺寸图集，未用 Pixelorama 手工改帧。来源见 third_party 下的 PVFX Foundry 与 PixelFX 文档。
- Node 473 项、pytest 180 项、角色和 23 套特效图集校验通过。Chrome 通过 092 演武探针，新增无 Q 落岳挥空、重复绘制状态一致、R 突刺与回撤制动。证据在本地 `work/cultivation-071/run-q0g_9pfc`。
- 人工连招手感、实体触控和同机长时间帧率对照待验。首次打开请刷新浏览器，从金火演武或新开的金火正式试炼体验。
- 最终 Chrome 截图在 `work/cultivation-071/run-ses5708l`。DPR 2 和图集缺失回退在 `work/cultivation-071/run-mktumuc3` 已验证。与 092 证据比较，Q 与 E 的事件顺序、坐标、效果数值和相对时点一致，时间容差为一个固定模拟步。
