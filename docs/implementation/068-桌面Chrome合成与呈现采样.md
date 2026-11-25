# 068 桌面 Chrome 合成与呈现采样

在 Windows `10.0.26340`、有界面 Chrome `157.0.8103.80`、1366×768、DPR 1 下，Chrome 呈现间隔 P95 由 **7.016 ms** 变为 **7.015 ms**，变化 **−0.001 ms**。两组超过 50 ms 的间隔均为零，达到此场景 P95 增量 ≤2 ms、长帧比例不增加的门槛。每版只有一组有效样本，微小差值只用于判定门槛。

## 方法与结果

沿用 [062 对照方法](062-有界面Chrome性能对照.md)。基线加载 `7c6f4e8` 的六个前端模块并去掉后来新增的图集和反馈模块，两组共用当前地图、入口及各自的隔离 SQLite 库。候选为 `cf9f052`。火境高径摆放六个耐久目标，种子 12345，每约 350 ms 请求一剑，预热 10 秒、采样 30 秒。两组各发起 113 个请求，实际起手 97、98 次，采样内均无隐藏或暂停帧。Chrome 报告 GPU 合成启用，并枚举到 NVIDIA GeForce RTX 3050 Ti Laptop GPU（驱动 `31.0.15.4630`）和 Microsoft Basic Render Driver。

| 指标 | 历史基线 | 候选 |
|---|---:|---:|
| 游戏页与 Viz 匹配的呈现时间点 | 4,319 | 4,319 |
| 相邻呈现间隔样本 | 4,318 | 4,318 |
| 呈现反馈平均频率 | 143.96 Hz | 143.96 Hz |
| 呈现间隔 P95 | 7.016 ms | 7.015 ms |
| 最大呈现间隔 | 11.740 ms | 13.878 ms |
| 超过 50 ms 的间隔 | 0（0%） | 0（0%） |
| Viz 绘制与交换步骤墙钟耗时 P95 | 0.393 ms | 0.353 ms |

用游戏页的两个时间标记限定采样窗口，把该渲染进程动画图层的 `STATE_PRESENTED_ALL` 时间点与 Viz `Display::FrameDisplayed` 匹配并去重，再通过 `display_trace_id` 关联 `STEP_DRAW_AND_SWAP`。每组 4,318 条合成切片。呈现频率来自浏览器反馈，Viz 切片采用 CPU 进程的墙钟耗时。屏幕实际扫描和 GPU 硬件执行时间待验。DPR 2 仍沿用 062 的回调采样证据，真人火境、听感、实体 Android 也仍待验。[Chromium 帧管线](https://github.com/chromium/chromium/blob/main/docs/life_of_a_frame.md) · [Viz 呈现反馈实现](https://chromium.googlesource.com/chromium/src/%2B/244acf8420cce5efd4a697b1b06fd30b88895b74/components/viz/service/display/display.cc)

## 复测

PowerShell 依次运行并保持测试窗口可见。初次基线未通过工作量检查，已排除。直接从 CDP 导出曾超时，或缺少采样标记。有效数据来自 Chrome 启动跟踪文件，控制台会显示对应目录。[Chromium 启动跟踪](https://www.chromium.org/developers/how-tos/trace-event-profiling-tool/recording-tracing-runs/)

```powershell
$env:DAOBLADE_CHROME_HEADED='1'
$env:DAOBLADE_COMPOSITOR_TRACE='1'
$env:DAOBLADE_DPR='1'
$env:DAOBLADE_PERF_COMMIT='7c6f4e8'
Remove-Item Env:DAOBLADE_PERF_BASELINE -ErrorAction SilentlyContinue
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 1366 768 performance
$env:DAOBLADE_PERF_BASELINE='1'
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 1366 768 performance
# 将下面两个引号内的路径替换为各次运行实际打印的目录和跟踪文件
./.venv/Scripts/python.exe tools/summarize_compositor_trace.py '基线跟踪路径' '候选跟踪路径'
Remove-Item Env:DAOBLADE_CHROME_HEADED,Env:DAOBLADE_COMPOSITOR_TRACE,Env:DAOBLADE_DPR,Env:DAOBLADE_PERF_COMMIT,Env:DAOBLADE_PERF_BASELINE
```

JS 和 Python 语法、无跟踪的 `battle` 冒烟与无标记跟踪拒绝检查均通过。原始跟踪和截图保存在 Git 忽略的 `work/`。证据摘要记录精确路径、哈希、环境及数值。[量化证据](../agents/068-chrome-presentation/agents/agent-20261125-2020-trace/evidence/compositor.json)
