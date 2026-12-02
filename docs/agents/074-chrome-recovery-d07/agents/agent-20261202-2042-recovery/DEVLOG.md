# 开发日志

## 2026-12-02 20:42 Asia/Shanghai — 复现、修复与本地验收

- 目标：恢复 Chrome 续关回归并保留完整结算检查。
- 基线：work/073-phase-1-freeze，1ed7d30，接手时工作区干净。新增修复分支 work/074-chrome-recovery-d07。
- 验证：远端两次运行和本地原脚本均在目标 570,412 处失败。角色实际站在 D07 平台 y=406。首次适配尝试误将贴图碰撞框顶边作为祭坛高度，改用地图原始锚点后通过。
- 操作：tools/probes/recovery059.js 从运行中的地图读取祭坛、跳台、捷径和剑碑，单一固定步进推进战斗。真实浏览器继续推进倒地动画。
- 验证：node --check tools/probes/recovery059.js 与 git diff --check 通过。python tools/check_shanhe_browser.py 1366 768 recovery 三次通过，其中 DPR 1 两次、DPR 2 一次。
- 下一步：推送修复分支并回读新作业结果。
