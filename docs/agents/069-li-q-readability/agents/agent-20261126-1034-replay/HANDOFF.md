# 开发交接

## 身份与任务

- 任务ID / AgentID：`069-li-q-readability` / `agent-20261126-1034-replay`。
- 更新时间与时区：2026-11-26 10:42 Asia/Shanghai。
- 接手来源：[本轮任务](../../TASK.md)，参与范围为录像、回放及正式入口验收。
- 当前目标与验收条件：记录离火 Q 的可复现输入、相同的游戏轨迹、释放与命中同步、握点和回退。
- 状态：自动验证通过，盲测待验收。

## 当前代码现场

- 分支 `work/069-li-q-readability`，基线 `43f482e`。本 Agent 只接入测试工具，并保存本目录的证据和开发留痕。
- 远端状态以主交接为准。未使用生产账号或长期服务。隔离 Chrome 与临时 Flask 已退出。
- 可提交内容为新的浏览器和 Node 测试工具、正式入口探针，以及此目录文档和小型摘要。大体积原始帧留于本机 Git 忽略的 `work/069-baseline`、`work/069-candidate`。

## 已完成与未完成

- 24 条 30/60/120 Hz 的战斗轨迹等价。案例包含右/左命中、范围边缘、挥空、背后、受击中断、暂停后重按、释放前换向。
- Chrome 正式入口为 `journey-v1:fire:ridge:v2`，战斗版本 3，实际使用 Q，直接命中一次、观察到灼烧一次。练习夹具对其他细节逐帧验证。
- 两个版本的释放均处于第 8 个采样帧。旧版差分显示前后近似对称，新版提示集中于剑前。材质命中效果在命中时生成一次，在挥空、中断与关闭装饰时无命中图集播放。404 请求仅一次，剑和释放提示均保留。
- 未完成：三名同学的盲测与评分结果。

## 已确认决定与待决定事项

- 旧版证据来自固定归档。Chrome 隔离测试每个案例以固定步长采样 31 张未标记画面，正式火境使用原游戏时间循环。
- 画面差分用于核对方向和可见性。玩家辨识率及真实设备显示时序仍需独立证据。

## 验证与证据

```powershell
Push-Location work/069-baseline/source
node ../../../tools/trace_li_q.cjs ../node-baseline.json
Pop-Location
node tools/trace_li_q.cjs work/069-candidate/node-candidate.json work/069-baseline/node-baseline.json
./.venv/Scripts/python.exe tools/capture_li_q.py work/069-baseline/source work/069-baseline/chrome-off-verified
./.venv/Scripts/python.exe tools/capture_li_q.py . work/069-candidate/chrome-off --candidate
./.venv/Scripts/python.exe tools/capture_li_q.py . work/069-candidate/chrome-on --candidate --effects on
./.venv/Scripts/python.exe tools/capture_li_q.py . work/069-candidate/chrome-fault --fault
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 1366 768 li-q-formal
```

- [量化证据](evidence/validation.json)记录版本、场景、帧、前后空间差分和原始资料位置。

## 下一位 Agent 的行动顺序

1. 沿用主交接的盲测包与判分口径，发布给三位未参与改动的同学。
2. 收集原始结果，再对照隐藏答案判分。记录样本数量、正确率与释放帧误差。
3. 只有相关战斗、动作或素材发生变化才复跑对应自动检查。

## 最小阅读清单

- [本轮任务](../../TASK.md)。
- [量化证据](evidence/validation.json)。
