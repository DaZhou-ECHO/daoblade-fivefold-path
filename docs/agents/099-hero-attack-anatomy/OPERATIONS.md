# 《本命剑：八荒五行》099 攻击姿态精修操作文档

**适用版本**　2026-12-11 交付的本地 099。VS Code 主目录为 `D:\acode\xju_code\daoblade-fivefold-path`，分支 `local/main-playtest-094`，Git HEAD `8771486`。099 在 094 战斗与 098 美术之上交付，文件当时保留在本地工作区。仅看提交号无法识别这次图集更新。

## 1. 我这次如何操作

| 顺序 | 做法 | 对应产物 |
| --- | --- | --- |
| 1. 核对录像与游戏状态 | 按原始 30 fps 检查起跳、空中举剑、下斩和收势。用演武记录实际接地、竖直速度和选帧。确认旋锋真实离地后的折腿属于姿势问题，另复现空中施放仍取地面前摇的问题。 | [任务范围](TASK.md)、[开发日志](agents/agent-20261211-2004-anatomy/DEVLOG.md) |
| 2. 备份当前主目录 | 备份实际使用的 098 图集、配置与相关源码，记录文件 SHA-256。以该备份作为改前对照和回退原件。 | [原件目录](../../../work/hero-attack-anatomy/baseline/)、[备份哈希](../../../work/hero-attack-anatomy/baseline-sha256.json) |
| 3. 精修角色帧 | 沿用深靛衣剑客及 64×96 绘制规格。旋锋分开地面和空中前摇，调整前后腿与手臂的轮廓，俯冲由两帧补至三帧，重画触地卸力。青锋调整回澜转胯、起锋收重心及落岳举剑、下劈与回架。 | [对照预览](../../../work/hero-attack-anatomy/review.html)、[Pixelorama 分层工程](../../../work/hero-attack-anatomy/099-pixelorama-sources.zip) |
| 4. 接入画面 | `gold-fire-basics.js` 根据接地状态选择前摇图，俯冲三帧约在下降开始后 0／33／67 毫秒显示。`character-art.js` 读取落岳两张扶柄帧的 `assistHand`，绘制柄尾的指节。主手握点继续决定剑的转轴。 | [选帧入口](../../../static/js/gold-fire-basics.js)、[角色渲染](../../../static/js/character-art.js)、[角色清单](../../../static/sprites/player/manifest.json) |
| 5. 验证后部署 | 校验图集，逐像素检查五处青锋接缝。将候选图集同步到主目录，用固定输入和隔离存档复验，再记录本轮 19 个部署文件的新旧哈希。 | [部署记录](../../../work/hero-attack-anatomy/deployment.json)、[完整交接](agents/agent-20261211-2004-anatomy/HANDOFF.md) |

## 2. 在 VS Code 里试玩

1. 打开上面的**主目录**。如果旧 Flask 服务还占用 5000，先在它原来的终端结束进程。按 `F5` 启动 **「DaoBlade 最新本地版 · 5000」**，在 Chrome 打开 [本地游戏](http://127.0.0.1:5000/)。也可以从主目录的 PowerShell 启动。

   ```powershell
   .\.venv\Scripts\python.exe -m flask --app app run --no-reload --host 127.0.0.1 --port 5000
   ```

2. 进入青云新手村，通过 **「八宫」→「本命剑培养」** 打开构筑。选择金主火副，在 **「四个出战槽」** 确认「旋锋震炉」所在键位，再点 **「试当前招式」**。默认键是 `R`，换槽后按画面显示的键。如果旋锋尚未解锁，可在剑诀树用该招式卡的试招按钮单独预演。
3. 点击练习画面使键盘输入生效。多次试招可点 **「重置木桩和资源」**。继续旧试炼时游戏会按该局已冻结的招式与普攻规则运行，核查 099 的青锋四式和旋锋优先用演武或新试炼。

| 试玩用例 | 操作 | 重点观察 |
| --- | --- | --- |
| 地面旋锋 | 站稳后按旋锋槽位键 | 能看出蹬地、离地、下斩、落脚屈膝。木桩命中时先见触地效果，再见火爆。 |
| 空中旋锋 | 按空格跳起，分别在上升和临近落地时施放 | 悬空前摇时双腿有前后层次。近地短落会随真实接地切到卸力。 |
| 青锋完整四连 | 连续点按 `J` 四次，左右各试一遍 | 回澜转胯、起锋收重心和落岳下劈能看出不同发力方向。举剑时两手和剑柄能辨认。 |
| 收势与转防 | 第二式、第三式分别停手；另试第二式收势时按住 `K` | 回架和转格挡时关注支撑脚、空手及剑柄有没有明显跳位。 |
| 附刃对照 | 先放炉火缠锋，再打四连，与未附刃的落岳对照 | 火焰出现时仍能看清落岳的肩臂发力和剑柄。 |

如果你录制评审片段，保留出招前的站姿和出招后的回架，并注明按键、朝向、是否附刃和大致时间点，便于对照动作相位。

## 3. 查看源工程或复跑验证

- **看素材。** 打开[对照预览](../../../work/hero-attack-anatomy/review.html)，先看原尺寸，再看 3× 逐帧图和动画。页面同时收录 Chrome 实战静帧。
- **编辑素材。** 解压[分层工程](../../../work/hero-attack-anatomy/099-pixelorama-sources.zip)，用 Pixelorama 打开 `.pxo`。`slamAirWindup.pxo` 对应空中前摇，`slamDive.pxo` 对应俯冲，`qingfengFlow4Forging.pxo` 对应现行落岳。保持 64×96 单帧尺寸，检查近远肢遮挡和脚底参考点 `[32,90]`。涉及手部位置时，同步复核角色清单里的握点和剑角。先导出到候选目录，校验后再更新运行图集。
- **工程记录。** [制作脚本](../../../work/hero-attack-anatomy/source/refine_099.py) 从归档的 098 和现有分层源生成候选图集；[导出检查记录](../../../work/hero-attack-anatomy/pixelorama/checks.txt) 列出 8 份经 Pixelorama 重开、导出且 RGBA 逐像素一致的样本。`work` 是本机归档目录，Git 普通拉取无法带出这些证据和可编辑源文件。

从仓库主目录运行以下命令。Chrome 对照脚本使用隔离 SQLite，运行前备份原件应仍在 `work/hero-attack-anatomy/baseline`。

```powershell
$tests = @(Get-ChildItem tests -Recurse -File -Filter '*.test.cjs' |
    ForEach-Object { $_.FullName })
node --test @tests
.\.venv\Scripts\python.exe -B -m pytest tests -p no:cacheprovider
.\.venv\Scripts\python.exe -B tools/check_character_art.py
.\.venv\Scripts\python.exe -B tools/check_combat_art.py
node work/hero-attack-anatomy/source/parity.cjs
$env:DAOBLADE_DPR = '1'
.\.venv\Scripts\python.exe -B work/hero-attack-anatomy/source/chrome_099.py
$env:DAOBLADE_DPR = '2'
.\.venv\Scripts\python.exe -B work/hero-attack-anatomy/source/chrome_099.py
Remove-Item Env:DAOBLADE_DPR
git diff --check
```

交付时 Node **474 项**、Python **181 项**通过。角色图集校验覆盖 **401 帧**，战斗特效校验覆盖 **23 套图集**。固定输入在 30／60／120 Hz 下共比较 **9 组**，分别核对地面旋锋、空中旋锋和附刃四连改前改后的位移、命中、伤害和资源。Chrome 在两种 DPR 下通过正式入口及青锋、旋锋对照。原速手感留给真人试玩确认。 [Node 日志](../../../work/hero-attack-anatomy/node-project.log) · [pytest 日志](../../../work/hero-attack-anatomy/pytest-project.log) · [模拟对照](../../../work/hero-attack-anatomy/parity.json) · [Chrome DPR 1](../../../work/hero-attack-anatomy/chrome-dpr1/formal-and-art.json) · [Chrome DPR 2](../../../work/hero-attack-anatomy/chrome-dpr2/formal-and-art.json)

## 4. 需要回到 098 时

1. 结束正在运行的本地 Flask。打开[部署哈希表](../../../work/hero-attack-anatomy/deployment.json)，按相对路径逐项核对本轮文件。可用 `Get-FileHash -Algorithm SHA256 -LiteralPath <文件路径>` 查看哈希。
2. 对有 `old` 值的文件，先确认主目录文件等于 `new`，再确认 `baseline` 下同路径的备份等于 `old`。完成整组核对且全部相符后，再把备份复制回主目录。若有不符，保留当前文件并检查后续改动。
3. `slamAirWindup.png` 是本轮新增文件，`old` 为 `null`。恢复旧角色清单后，这份 PNG 可以留档。随后重启 Flask 并刷新 Chrome，复查地面旋锋和青锋连招。

回退针对哈希表里的代码、素材及测试。个人数据库位于 `instance/daoblade.sqlite3`，不在覆盖清单内。
