# 103 主角色板与局部描边执行报告

日期为 2026-12-12，Asia/Shanghai。本地分支 local/main-playtest-094，HEAD 8771486。以 102 主目录为基线，已把本轮 29 张人物动作 PNG 同步到同一主目录，属于本地未提交成果。

## 执行范围

核查全部 69 张战斗图集、389 帧。共精修 29 张、192 帧，实际调整 30,444 个像素，其中 28,049 个位于裤料。PNG 帧号从 0 起算。逐帧清单含全部已审帧，标出图集、修改部位、像素数及未纳入本轮的相关图集。

- **裤料。** 青锋与旋锋以逐帧合成结果等同运行 PNG 的 Pixelorama 源确认前后腿归属。惊雷与贴锋回斩沿用原分层几何的材质边界，其余扁平施法图集通过源画笔位置和遮挡范围限定裤区。以待机的 #252327、#30252F、#44392F 替换蓝灰裤料与浅蓝竖高光，保留褶皱和腿部体积。
- **衣缘。** 局部降亮胸口的袖缘与布面内线，压回相邻靛蓝衣阶。后肩相贴的蓝线和暗线并回衣色。颈部只调整与肤色相邻的暗点。维持所有帧的原 Alpha 遮罩，因此原有外轮廓、支撑位置和姿态均保留。
- **版本边界。** 攻击、施法、反击及关联回架纳入本轮。格挡、闪避等非攻击动作和兼容旧姿态列在清单中，保留其原图。万剑归宗只调整持剑角色图集的衣料。清单、武器、特效和战斗代码均通过原件校验。

[逐帧核查与修改清单](../../../work/103-hero-palette/evidence/逐帧修改清单.csv) · [像素位置与旧新颜色](../../../work/103-hero-palette/source/pixel-edits.json)

## 验收证据

- **4 倍最近邻。** 每组为待机基准、102 原攻击帧和 103 同帧。四式、旋锋起跳与触地、惊雷前冲、剑气、反击和聚剑均有样本。 [青锋对照](../../../work/103-hero-palette/evidence/青锋-火境-4倍对照.png) · [金火技能对照](../../../work/103-hero-palette/evidence/金火-木境-4倍对照.png)
- **原尺寸 Chrome 画布。** 主目录以 1366×768、DPR 2 复跑，取原尺寸裁剪而不再缩放。核查火境普通落岳 f549、附刃落岳 f1308、惊雷前冲 f1413、旋锋触地 f1572，另核查木境左向一、二式。 [火境对照](../../../work/103-hero-palette/evidence/火境-Chrome-原尺寸对照.png) · [木境对照](../../../work/103-hero-palette/evidence/木境-Chrome-原尺寸对照.png)
- **资源校验。** 候选及主目录通过 401 个人物帧、独立剑及 24 套特效图集校验。逐帧比较 Alpha、清单字节、已声明的全部像素编辑、靴履、前摆下沿、腰带、握点周围与 5 处主要连招接缝。原本逐像素共享的边界帧保持一致。
- **规则验证。** Node 479 项、pytest 181 项通过。102 与 103 使用同一隔离 SQLite 和 Chrome 脚本。原 101 的 1932 帧、82 条战斗事件及 102 六个补充场景与原日志一致，涵盖姿态、输入、位移、伤害与资源。主目录 094 正常培养和试炼探针复跑通过。 [103 主目录回归台账](../../../work/103-hero-palette/evidence/root/audit.json) · [094 探针](../../../work/103-hero-palette/evidence/chrome-094-root.log)

## 复测与回退

原速感知待真人用原显示器复测。建议在主目录剑台试招中，依次比较待机、四连、旋锋上下落和惊雷前冲，再在木境较暗位置看裤腿分离度。

归档以 102 原 PNG 及候选 PNG 为准，另保存生成位置、逐像素差异与部署哈希。回退前须核对所有目标的当前哈希和原件哈希。若发现同一张图集已被后续修改，脚本会停止。

[部署前后 SHA-256](../../../work/103-hero-palette/deployment.json) · [102 原件目录](../../../work/103-hero-palette/baseline/static/sprites/player/combat/)

~~~powershell
.\.venv\Scripts\python.exe -B work/103-hero-palette/source/compare.py root
.\.venv\Scripts\python.exe -B work/103-hero-palette/source/replay.py root
.\.venv\Scripts\python.exe -B tools/check_combat_art.py
.\.venv\Scripts\python.exe -B work/103-hero-palette/source/deploy.py restore102
~~~