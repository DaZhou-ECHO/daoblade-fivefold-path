# 开发交接

## 身份与任务

- 091-qingfeng-pixel-frames / agent-20261206-1106-pixel
- 更新时间 2026-12-06 11:06 Asia/Shanghai
- 基线为 8771486 加本地 088、089、090，接续 [090 交接](../../../090-qingfeng-silhouette/agents/agent-20261206-1054-silhouette/HANDOFF.md)。状态为待验收。

## 当前代码现场

- 工作区 work/vscode-final，分支 local/vscode-final。改动保留在本地，尚无提交、推送、PR 或远端检查。
- 重绘源在 tools/qingfeng_pixel_layers.py。生成入口为 python tools/build_qingfeng_flow_clips.py --export work/qingfeng-091/frames。原持剑握点、脚底及现行时间表继续使用 manifest。
- 分层源使用 OpenRaster，通过 Pillow 按原尺寸导出。逐帧参照与分层采用 Pixelorama 流程。本机没有用 Pixelorama 编辑或导出。
- Flask 5000 已确认返回相同文件。真人观察待验收。

## 验证与证据

- node --test 468 项通过。python -m pytest -q -p no:cacheprovider 179 项通过。tools/check_combat_art.py、git diff --check 通过。三处接缝逐像素一致，动作图集不含旧灰褐色，合成源与运行图集一致。
- Chrome tools/check_cultivation_browser.py --089 通过。DPR 1 为 run-cvjkf4ku，DPR 2 为 run-jx0vsziv。090 重建基线为 run-25xrt9zb。
- 录像、架势与斩击对照及分层源压缩包在 work/qingfeng-091。录像及原始 PNG 位于本地忽略目录。对照姿态为相近复现，用户两张截图的精确帧未记录。

## 下一位 Agent 的行动顺序

1. 刷新 5000，在金主火副演武检查二式转胯、三式弯膝和四式近身收势。
2. 打开 live-combat.mp4 比对前闪接剑和挥砍留痕。
3. 如仍有灰斑，记录具体招式、朝向和命中状态，先对照透明单帧再检查特效。
