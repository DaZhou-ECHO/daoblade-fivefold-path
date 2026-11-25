# 062 有界面 Chrome 性能对照

本轮补充原计划 5.1 的桌面性能证据。使用 Windows 上有界面的 Chrome 157，运行同一台设备、同一场景和同一随机种子。每组用火境高径六个耐久目标、约每 350 毫秒一次斩击请求，预热 10 秒、采样 30 秒。所有有效采样期间页面均可见、战斗未暂停。

基线按既有方法从 7c6f4e8（052）加载六个前端模块并去掉后来新增的图集与反馈模块。两组沿用相同的测试服务器、入口、当前地图和隔离存档。1366×768 先测基线，1920×1080 反向先测候选。候选的产品代码是 b543a85（061）。

| 视口 | 版本 | 画布 | 样本 | P95（毫秒） | 最大间隔（毫秒） | >50ms 长帧 |
|---|---|---|---:|---:|---:|---:|
| 1366×768 / DPR 1 | 052 基线 | 1366×768 | 4320 | 7.00 | 12.50 | 0（0.000%） |
| 1366×768 / DPR 1 | 061 候选 | 1366×768 | 4320 | 7.00 | 12.60 | 0（0.000%） |
| 1920×1080 / DPR 2 | 052 基线 | 3840×2160 | 4320 | 7.10 | 10.30 | 0（0.000%） |
| 1920×1080 / DPR 2 | 061 候选 | 3840×2160 | 4318 | 7.10 | 20.80 | 0（0.000%） |

1366×768 P95 增量 +0.00 毫秒，达到门槛、1920×1080 P95 增量 +0.00 毫秒，达到门槛。门槛为 P95 增量不超过 2 毫秒，且超过 50 毫秒的长帧比例不增加。

样本为浏览器 requestAnimationFrame 的相邻回调间隔。两版本实际发起的攻击数、推进的模拟时间及长帧比例随摘要保存。真实显示器的呈现帧和 GPU 合成耗时仍需专项测量，完整人工通关、听感和实体手机继续待验。

## 复测命令

~~~powershell
$env:DAOBLADE_CHROME_HEADED='1'
$env:DAOBLADE_PERF_COMMIT='7c6f4e8'
$env:DAOBLADE_DPR='1'
$env:DAOBLADE_PERF_BASELINE='1'
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 1366 768 performance
Remove-Item Env:DAOBLADE_PERF_BASELINE
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 1366 768 performance
$env:DAOBLADE_DPR='2'
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 1920 1080 performance
$env:DAOBLADE_PERF_BASELINE='1'
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 1920 1080 performance
Remove-Item Env:DAOBLADE_PERF_BASELINE,Env:DAOBLADE_DPR,Env:DAOBLADE_PERF_COMMIT,Env:DAOBLADE_CHROME_HEADED
~~~

[执行与数据摘要](../agents/062-headed-performance/agents/agent-20261125-1727-perf/evidence/performance.json)
