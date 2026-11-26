# 开发日志

## 2026-11-26 11:45 Asia/Shanghai — 接手与占用
- 目标：核对 069 基线，登记 070，并只推进阶段 01 的隔离入口与关闭实验基线。
- 基线：`work/069-li-q-readability` / `5ccf86a`；接手时工作区干净。
- 操作与文件：读取根 `AGENTS.md`、Agent 索引、实施索引、069 任务与交接；11:46 在 Git 公共目录原子取得 `daoblade-wood-fire-20261126.lock`。
- 决定与依据：本地编号已到 069，故专项使用 070；用户明确禁止阶段 01 实现木印或其他新机制。
- 验证：`git status --short --branch`、`git log -5 --oneline`、`git rev-parse HEAD` 均已实跑；远端分支清单只读核对，未 fetch。
- 未完成或阻塞：无。
- 下一步：建立 `work/070-wood-fire-prototype`，实现仅演武可用的显式入口和固定震 Q/离 E 夹具。

## 2026-11-26 11:51 Asia/Shanghai — 入口与基线夹具
- 目标：让实验严格 opt-in，并将关闭实验行为固化为可复跑数据。
- 基线：`work/070-wood-fire-prototype` / `5ccf86a`；本阶段修改尚未提交。
- 操作与文件：在 `static/js/game.js` 增加固定夹具和隔离守卫；在 `static/js/sword-ui.js` 增加默认关闭、离场清零的显式按钮；在 `tests/fixtures/wood-fire-disabled-baseline.json` 固定旧战果；在 `tests/sword-combat.test.cjs` 增加入口、隔离和关闭实验回归。
- 决定与依据：入口状态不写 localStorage 或服务端；固定夹具复用现有基础震/离数值；本阶段不增加木印、燃枝或伤害分支。
- 验证：修改前 `node --test tests/sword-combat.test.cjs` 为 21/21；新增测试首次暴露 VM 跨 realm 深比较问题，数据本身相同，已改用 JSON 普通化后再验证。
- 未完成或阻塞：需复跑定向测试和项目检查，更新共享进度与交接。
- 下一步：运行语法检查、专项 Node 测试和项目统一检查。

## 2026-11-26 11:53 Asia/Shanghai — 阶段 01 验证完成
- 目标：确认实验入口隔离、固定构筑及关闭实验基线可交付。
- 基线：`work/070-wood-fire-prototype`，起点 `5ccf86a`；本条适用于提交前最终工作区。
- 操作与文件：完成代码、测试夹具、共享进度、任务登记和交接；未修改正式试炼、存档、原合招或素材。
- 决定与依据：阶段 01 到此结束；后续最早可执行项为阶段 02 木印与 4 秒模拟时效。
- 验证：语法检查通过；`node --test tests/sword-combat.test.cjs` 23/23；`tools/check-project.ps1` 为 163 Python / 344 Node，JS/探针语法、三类素材、Agent 文档链接和 Git 空白检查全部通过。
- 未完成或阻塞：浏览器人工按钮交互、真人、实体设备和听感未验；不属于阶段 01 自动基线完成的冒充项。
- 下一步：提交本轮明确文件，核对干净工作区，再释放本轮公共占用。
