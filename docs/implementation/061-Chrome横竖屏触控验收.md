# 061 Chrome 横竖屏触控验收

接续 `91b9e3f`，对应原计划 5.1 的浏览器输入与窄屏可读性。使用隔离账号、临时 SQLite 数据库及独立 Chrome 配置。

竖屏修复前，关卡目标与路线提示交叠。横屏修复前，桌面技能卡覆盖了已有触控技能键的战斗画面。两项均由浏览器断言复现。窄屏现将关卡标题与路线提示纵向排列，路径提示使用同一栏宽，保留触控技能键与冷却读数。

## 实际检查

- Windows Chrome 157 的有界面和无头模式均通过 390×844 竖屏及 844×390 横屏 DPR 2。11 个触控按钮均在视口内，可命中，尺寸至少 44×44 CSS 像素。
- 两指同时移动并跳跃、先松跳跃后继续移动、持有格挡时施放主动技能、触点取消蓄力无剑气和扣费、正常松开发出剑气、暂停和恢复清除旧触点，均通过。Chrome 原生触摸事件在火境高径入口运行，角色有短时保护，战斗难度与设备握感另行验收。
- 有界面桌面 Chrome 1366×768 通过原生键盘、四套动作逐帧预览和倒地暂停恢复。
- 战斗、剑气与倒地定向回归 125 项通过。新增横竖屏触控场景已接入本地检查和 CI 配置，远端 CI 待执行。

```powershell
$env:DAOBLADE_DPR = '2'
$env:DAOBLADE_CHROME_HEADED = '1'
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 390 844 touch
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 844 390 touch
Remove-Item Env:DAOBLADE_DPR
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 1366 768 acceptance
Remove-Item Env:DAOBLADE_CHROME_HEADED
$env:DAOBLADE_DPR = '2'
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 390 844 touch
./.venv/Scripts/python.exe tools/check_shanhe_browser.py 844 390 touch
Remove-Item Env:DAOBLADE_DPR
node --test tests/combat.test.cjs tests/sword-combat.test.cjs tests/defeat.test.cjs
```

[浏览器证据摘要](../agents/061-browser-touch-acceptance/agents/agent-20261125-1638-touch/evidence/acceptance.json) · [竖屏截图](../agents/061-browser-touch-acceptance/agents/agent-20261125-1638-touch/evidence/portrait-dpr2.png) · [横屏截图](../agents/061-browser-touch-acceptance/agents/agent-20261125-1638-touch/evidence/landscape-dpr2.png)

实体手机触控、人工完整通关、主观听感和实际设备帧率仍待验收。本地服务恢复在 5064 端口。候选暂存于本地，远端 develop 的只读核对值为 `7331dda`。
