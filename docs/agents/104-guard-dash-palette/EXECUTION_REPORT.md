# 104 架剑、前闪与重挡裤装一致性｜执行与审计

2026-12-13，Asia/Shanghai。基线为 VS Code 主目录已部署的 103，分支 `local/main-playtest-094`，HEAD `87714869b0100d530c60fa3f776b07e6aa2c9cb1`。104 的三张人物图集已同步到该主目录，待真人原速验收。

## 复现与修复

用 Chrome 159.0.8154.59 在 1366×768 CSS 视口、DPR 2 下复跑火境和木境，分别覆盖朝右和朝左。在相同姿态、场景和朝向的 103/104 画面对照中，架剑、前闪和重挡踉跄的蓝灰裤料已改为待机的三档深褐灰。腰间深靛前摆、阴影、鞋履、肤色和握剑点保留。

| 图集 | 实际使用的零基帧 | 修改像素 | 裤料定位 |
| --- | ---: | ---: | --- |
| `swordGuard.png` | 0–3 | 502 | .pxo 分层与运行 PNG 逐像素匹配后，按可见前后腿图层取样 |
| `goldDashFront.png` | 0–3 | 522 | 依据原动作腿部画笔范围，排除衣摆、袖口和靴履 |
| `guardStagger.png` | 0–5 | 702 | 依据原踉跄动作腿部画笔范围，排除腰带、前摆、手臂和靴履 |

当前持续格挡配置在空挡与实际轻挡时均读取 `swordGuard`，真实重挡进入 `guardStagger`。本轮实测轻挡于 F0531 消耗 12 点剑意，重挡于 F0597 消耗 20 点。旧版专用的 `guardLight`、`guardMiss`、`goldDashBack` 保留原像素。旧图集与踉跄图集有两组相同的源帧，各自属于不同版本的动作分支。当前启用的前闪接照隙和青锋连招图集保持原有接缝。 [逐帧修改清单](../../../work/104-guard-dash-palette/evidence/逐帧修改清单.csv) · [逐像素变更](../../../work/104-guard-dash-palette/evidence/逐像素变更.json)

## 前后对照

- [14 帧 4× 最近邻三列图](../../../work/104-guard-dash-palette/evidence/104-全14帧-4倍最近邻三列对照.png)按待机基准、103 攻击或防守帧、104 同帧排列。
- [Chrome 原生像素三列图](../../../work/104-guard-dash-palette/evidence/104-Chrome原生像素三列对照.png)包含火境架剑和前闪、木境镜像及真实重挡。核对了 245 组同条件 Canvas 截图，其中 52 组落在本轮改动的姿态。 [原生帧索引](../../../work/104-guard-dash-palette/evidence/原生对照索引.csv)
- 103 的青锋四式、Q/E/R 附加对照仍可使用。本轮从主目录复跑了相应画面。部分有随机装饰的独立采集存在少量像素差异，角色素材、资源引用和战斗证据以 SHA‑256、逐帧姿态及事件记录核验。

## 测试与回退

| 检查 | 结果 |
| --- | --- |
| `node --test tests` | 479 项通过 |
| `python -m pytest -q -p no:cacheprovider --basetemp work/104-guard-dash-palette/evidence/pytest-tmp tests` | 181 项通过 |
| `python -B tools/check_combat_art.py` | 401 个人物帧、独立剑、24 套特效图集通过 |
| `record.py before/candidate/root history` | 三次均匹配 103 的 16 场景、2306 帧、115 条事件 |
| `record.py before/candidate/root target` | 三次均匹配 8 场景、1399 帧、73 条事件。动作、位置、时序、资源、命中及伤害一致 |
| `compare.py` 与部署门禁 | 14 帧差异与像素清单一致，Alpha 遮罩与帧尺寸逐帧相同，锁定的 268 个运行文件中仅三张图集哈希改变 |
| `git diff --check` | 通过 |
| 隔离回退演练 | 三张原 PNG 均恢复为 103 哈希。模拟并行改动时整次操作零写入 |

最初从根目录裸跑 Node 和 pytest，测试发现递归进入了本地 `work/` 历史副本和第三方工具。Node 的 12 个失败都位于该目录，pytest 在历史副本收集时中止。随后依仓库自检方式限定 `tests`，两套项目测试均通过。 [Node 日志](../../../work/104-guard-dash-palette/evidence/node-project.log) · [pytest 日志](../../../work/104-guard-dash-palette/evidence/pytest-project.log) · [回退演练](../../../work/104-guard-dash-palette/evidence/rollback-rehearsal.log)

素材原件保存在任务 `baseline`。主目录运行下面第一行可恢复三张 103 图集。第二行在确认文件仍匹配 103 时可重新部署。两者都核对源文件与目标文件 SHA‑256。 [部署清单](../../../work/104-guard-dash-palette/deployment.json)

```powershell
.\.venv\Scripts\python.exe -B work/104-guard-dash-palette/source/deploy.py restore103
.\.venv\Scripts\python.exe -B work/104-guard-dash-palette/source/deploy.py apply
```

## 60fps 实机审计视频

[104 架剑前闪与基础技能视频](../../../work/104-guard-dash-palette/104-架剑前闪与基础技能-60fps审计.mp4)为 1920×1080、60 fps、1399 帧、23.316667 秒的静音 H.264 MP4。使用已部署主目录的 Chrome 演武 Canvas 逐帧取原生 PNG 后编码，主画面按物理像素 1:1 裁切，右侧 HUD 显示按键、动作、剑意、前闪次数、技能冷却和事件。视频已用 ffprobe 核对帧数，并完整解码通过。视频表现来自固定步回放，原速真人手感与显示器观感待验。 [视频规格和 SHA‑256](../../../work/104-guard-dash-palette/evidence/视频规格与校验.json)

视频使用零基帧号。章节之间重建演武，两个连续章节内部保持同一场景，按键、受击和动作状态均可用原始台账追溯。

| 视频区间 | 内容 | 优先观察帧 |
| --- | --- | --- |
| F0000–F0215 | 火境右向，待机、移动、空架、普攻转格挡、前闪接照隙和回到待机 | F0057–58、F0112–13、F0157–59 |
| F0216–F0431 | 木境左向，复跑同一连续动作，关闭装饰粒子 | F0273–74、F0372–75 |
| F0432–F0644 | 空挡、实际轻挡与重挡踉跄 | F0530–31、F0596–97、F0611–12 |
| F0645–F0802 | 普通青锋四式 | 四式起手及落岳收势 |
| F0803–F0996 | Q 炉火缠锋、四次耗层 | 附刃与金火终式 |
| F0997–F1132 | E 惊雷回焰 | 前冲、二按和火斩 |
| F1133–F1272 | R 旋锋震炉地面起手 | 真实触地、延迟火爆 |
| F1273–F1398 | R 旋锋震炉空中起手 | 下劈和回稳 |

[视频原始台账](../../../work/104-guard-dash-palette/evidence/root-video/audit.json) · [完整按键表](../../../work/104-guard-dash-palette/evidence/视频-按键时间轴.csv) · [逐帧动作](../../../work/104-guard-dash-palette/evidence/视频-逐帧状态.csv) · [战斗事件](../../../work/104-guard-dash-palette/evidence/视频-战斗事件.csv)

## 复跑入口

```powershell
.\.venv\Scripts\python.exe -B work/104-guard-dash-palette/source/record.py root history
.\.venv\Scripts\python.exe -B work/104-guard-dash-palette/source/record.py root target
.\.venv\Scripts\python.exe -B work/104-guard-dash-palette/source/compare.py
.\.venv\Scripts\python.exe -B work/104-guard-dash-palette/source/record.py root video
```
