# 开发交接

## 身份与任务

- 084 / agent-20261204-1233-gold-read，2026-12-04 12:47 Asia/Shanghai。状态待验收。
- 接手 [083 实施报告](../../../083-gold-fire-v1/SKILL_IMPLEMENTATION_REPORT.md) 与 [任务范围](../../TASK.md)。本轮实现读招、全身帧和两路线验证。

## 当前代码现场

- 本地分支 work/084-gold-fire-readability，合并基线 d6c2c1e，父提交 d4a82f6、dfb9894。根目录仍为 076 工作树。080 的 CI 修改已保留。
- 本轮开工时 GitHub develop 核实为 d4a82f6。本候选仅本地提交，无 PR。
- 5004 本地试玩使用 work/084-play 下的独立 SQLite。启动方式为仓库虚拟环境 python -m flask --app app run --no-reload --port 5004，日志和数据库均在该目录。

## 已完成与未完成

- 贯锋、退斩与归宗接入独立整身帧；火符、分带及共用技能提示已通过浏览器验证。没有改变既有伤害、冷却、存档或剑阵窗口。
- 未验证真人动作和声音反馈、实体触屏。未制作新的镜头演出，也未改自动收剑时长。

## 已确认决定与待决定事项

- 保留 083 的四招、两段归宗、站位门槛和四式／架锋规则。076 草稿作为独立候选。只在真实手收证据不足时研究是否放宽时间。

## 验证与证据

- [阶段说明及结果](../../IMPLEMENTATION.md) · [浏览器数据](../../evidence/browser-checks.json)。
- 主要命令 node --test、python -m pytest -q -p no:cacheprovider --basetemp work/084-final、python tools/check_cultivation_browser.py，以及同脚本 --touch 和 --mixed-routes。两路线试打由独立 SQLite 核验回执。
- Chrome 实际验证了图集选帧、退斩常规和贴墙、正式触控收剑。实体触控和真人辨识待补。

## 下一位 Agent 的行动顺序

1. 检查 084 本地提交与 5004 的实际监听，沿 083 的三档兼容测试。
2. 在定点演武对比贴墙退斩、远桩剑尖、移动木偶进入剑阵三项，再在火境实打。至少记录触发条件、误操作原因和两类有效起手。
3. 若新版提示仍读不准，先改动反馈，不需要重复合并本轮提交。只有证据支持时启动单变量数值原型。

## 最小阅读清单

- [任务与范围](../../TASK.md) · [阶段说明](../../IMPLEMENTATION.md) · [开发日志](DEVLOG.md)。
