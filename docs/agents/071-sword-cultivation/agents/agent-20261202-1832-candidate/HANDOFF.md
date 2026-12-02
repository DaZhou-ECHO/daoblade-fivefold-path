# 071 候选版验收与交接

## 身份与任务

- 071-sword-cultivation / agent-20261202-1832-candidate
- 更新时间：2026-12-02 18:35 Asia/Shanghai。
- 接手来源：[Chrome 四槽触控交接](../agent-20261202-1813-touch/HANDOFF.md)。
- 目标：保留前几轮未提交实现，综合核对账号开局、金火四槽成长、存档、触控和地图联验。
- 状态：候选自动验收通过，整体待验收（真人及远端）。

## 当前代码现场

- 项目路径 `D:/acode/xju_code/daoblade-fivefold-path`，分支 `work/071-sword-cultivation`，HEAD `12e4c41`。上一阶段的存档与退斩回归、界面和浏览器探针均保留。
- 2026-12-02 候选复测开始前只读核对，远端 `develop` 为 `9fed224`，`main` 为 `b283433`，未发现远端 071 分支，PR 未另行核对。
- 本轮改动为旧 048 探针的正式构筑准备、触控探针可见目标断言、本 Agent 记录与索引。工作区变更未提交、推送或合并。
- 浏览器用临时 SQLite 和独立 Chrome 配置。测试服务随检查关闭。该轮未启动长期运行服务，没有写入玩家存档。

## 已完成与未完成

- 旧 048 冒烟脚本现从本命剑台装配贯锋剑、离火引并确认，读正式档响应核对主动技能后进入山河图。路线按钮不可用时输出真实挡路原因。触控探针按旧 11 控件与新版 13 控件分别校验。
- 以隔离账号在 390×844 打开五境十条正式路线，原触控六项全部过关。该用例逐条开图，通关证据见 071 主路径用例。
- Chrome 默认 071 三场通过。旧档保持珠数据并关闭升级前的旧挑战。1366×768 和 390×844 两个独立新档分别完成四场正式火境高径并落盘，剑诀回执均为 1、2、3、3；第四局由实际命中攒满并消耗剑势。焰纹三件套、单宫被动、待完成组合和切回金火复原已复测。
- Chrome 多指 390×844、844×390 六项各通过。两视口均有 13 个可触达按钮，第三槽和终极各产生一次命中，且通过松手、取消、暂停及返回后恢复。
- 尚须真人确认难度、实际通关时间、动作手感和声音，实体手机实体多指、远端 CI 均待验。旧 048 此次只复跑了 `touch` 场景，其他历史场景未重新认证。

## 已确认决定与待决定事项

- 改动限于测试及交接。继续维持手选主副、本命剑数值与套装、单宫被动、金火四槽及其它 24 组占位。
- 071 触控的技能解锁与满剑势采用隔离测试夹具；默认 071 的两个新档使用正式输入走完整关卡并自然攒剑势。模拟视口和自动加速不用于评估真人体验。
- 回溯代码可参照合并前归档 `archive/071-before-d07-integration`（`34168d9`）。旧版不识别 D07 布局，用独立测试库或合并前备份回溯。保留当前候选工作区，具体边界见 [072 合并审查](../../../../implementation/072-阶段总结与合并审查.md)。

## 验证与证据

| 实际命令 | 结果 | 本机证据路径 |
| --- | --- | --- |
| `pwsh -NoProfile -File tools/check-project.ps1` | 173 项 Python、390 项 Node，全通过；素材、语法、文档及 Git 格式通过 | `work/cultivation-071/071-candidate-project.txt` |
| `.venv/Scripts/python.exe tools/check_cultivation_browser.py` | 旧档 1 场、新档 2 场通过，Chrome 158.0.8127.89 | `work/cultivation-071/run-pstbtdt_/` 及 `071-candidate-chrome.txt` |
| `.venv/Scripts/python.exe tools/check_cultivation_browser.py --touch` | 模拟竖屏、横屏各 6 项过关 | `work/cultivation-071/run-34dhyv_c/` 及 `071-candidate-touch.txt` |
| `.venv/Scripts/python.exe tools/check_shanhe_browser.py 390 844 touch` | 10 张正式路线开图，原触控六项通过 | `work/shanhe048-390x844-touch.png` 及 `work/cultivation-071/071-candidate-048-touch.txt` |

## 下一位 Agent 的行动顺序

1. 现场核对分支和未提交修改。使用独立测试档，可在项目根目录运行 `pwsh -NoProfile -File tools/start-local.ps1 -Port 5071 -DatabasePath work/071-human-playtest.sqlite3`，然后访问 `http://127.0.0.1:5071/`。
2. 游客开新档，在本命剑台选金主火副并保存，把贯锋剑、离火引装到 Q、E。山河图进入火境高径，打完主路与首领后在出口按 F。每胜回村查看技能树，依次装掠锋退斩、选择贯锋强化、装万剑归宗。第四局记录退斩可用站位、实际攒满剑势的时点和技能音效。
3. 记录设备、四局耗时与失败次数。单独试实体手机移动＋第三招和大招，核对误触与听感。只修复可复现的阻断。用复测结果决定是否进入发布和评审。
- 需用户决定的事项：目前无新增玩法规则待定。

## 最小阅读清单

- [071 任务](../../TASK.md)
- [四槽 Chrome 入口](../../../../../tools/check_cultivation_browser.py)
- [旧 048 冒烟](../../../../../tools/check_shanhe_browser.py)
- [开发日志](DEVLOG.md)
