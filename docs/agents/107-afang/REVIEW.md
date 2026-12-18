# 阿房宫·焦土幻境 107 阶段审查

2026-12-14 14:11 Asia/Shanghai · VS Code 主目录 local/main-playtest-094，8771486 加本地 106 及本轮差异。未提交与推送。工程复测与人工验收分开记录。

## 试玩

在 VS Code 主目录运行 `.\.venv\Scripts\python.exe -m flask --app app run --debug`，访问 http://127.0.0.1:5000/ 。先在设置中打开声音，再从青云新手村赋境台进入阿房宫，选择临时满配。前三室各两阵，向右进入幕影厅。面向傀儡在金光出现时按 K，F 可跳过演练。按键随重绑变化。击打两侧线轴制造 2.4 秒破绽。拾金会扣除最大气血的 8%。焚宫结束后留意高位火息和双侧红区，获胜向右按 F 离境。

## 新旧差异

- 根据追加要求，幕前君王和幕后投影恢复 106 的 king、raise、gift 图集与倍率。只保留牵线、受击、教学和焚宫转场。万剑归宗新编译金火收剑基础伤害 34→170，其他基础配置 24→120。旧快照不改，离火、剑势和阈值保护不变。牵丝轮仍可击破。保留原室内镜头约束，未另做强推镜。
- 原四秒火带替换为六秒演出。0–1 秒跪倒断线，1–2 秒四角起火，2–3.5 秒烧穿，3.5–4 秒残梁坠落，4–6 秒显形及保护。新旧建筑按实例混合，4 秒换名，6 秒提交真身实体，保留回血和 0.55 秒保护。主角可移动，暂停冻结。
- 真身沿用原图集。加载时处理轮廓内两像素的浅色杂边，去掉另绘的八段尾链，固定姿态火息从上身朝原伤害区展开。保留原有受击区和伤害倍率。低扫、突进、落点、双侧区采用不同形状。伤害数字只调整副本敌方反馈层。
- 教学使用控制器真实格挡判定，仅演练时无损，不计入战斗格挡数。除万剑归宗基础伤害外，其余主角技能、掉落和成长未改。剧情采取帝王操偶与自身受困的方向，沿用既有四室。未新增图鉴、怪物或地图。
- 音频采用 Web Audio 原创程序配乐、事件音和 17 条本机 Microsoft Kangkang 合成试听语音。修复 106 副本音效缺少事件编号的问题。字幕、语音压低音乐、音效开关、重试释放。原通用战斗声保留原播放路径。音色、正式混音、独立配乐母带、素材外发及商用许可未封版。
 
## 录像说明

- 107-full.mp4 为隔离 Chrome 正常入口的脚本实机采集。头尾入口、详情和成绩、回村为截图定格，战斗 6266 帧，按 1/60 秒步进采 Canvas，叠加基于实际状态的审计信息。音轨按事件在浏览器离线重放合成，不能用于判断扬声器响应或实机音频延迟。完整 DOM 界面见 PNG。
- 正片时间为教学 49.95s、开场 61.95s、金玉 70.67s、焚宫 84.32s、结束 106.27s。获胜计时 97.74s，击破 11、受击 21、完美格挡 1。录制中教学结果 miss。正片出现 H1、H2、H3、H5 和 S1–S4，未覆盖 H4。五倍伤害可能令战斗提前进入下一阶段，未强制延长。
- 107-boss.mp4 从君王开场截取。106-107.mp4 为阶段定位的左右比较，106 原始采样 30 fps，107 原始采样 60 fps，双方战斗结果独立。107-guard-retry.mp4 为独立无声探针片段，包含演练、跳过、真身与强制致死、重试定格，非正常通关流程。教学命中 perfect，焚宫暂停冻结 True，木态检查点恢复 True。
- sequence.json 列依次是零基帧号、战斗模拟秒、演出、实体、招式、攻击状态、Boss 气血、玩家气血、玩家 X、教学金光。track.json 为输出帧、音频类别、事件。录像来自哈希相同的候选游戏文件。

## 验收数据

|运行|获胜|回村或重试|触控按下释放|均值 / P95 / 最大（ms）|
|---|---|---|---|---|
|base|True|True|—|0.59 / 0.90 / 1.50|
|king|True|True|—|0.70 / 1.10 / 3.10|
|redemo|专项|True|—|—|
|check107|True|True|—|1.76 / 3.40 / 5.50|
|phone107|True|True|True|1.53 / 2.30 / 3.60|
|wide107|True|True|—|1.33 / 1.90 / 5.90|
|land107|True|True|True|1.63 / 2.70 / 6.00|
|main-live|专项|—|—|7.14 / 7.10 / 48.60|

live 项采浏览器真实帧间隔，其他项为脚本内抽样绘制耗时，不能直接等同 FPS。base 为 106。实时运行出现长帧，最大值见 main-live 行，复测期间并行编码录像可能影响耗时，提前等待过门资源试验仍可复现，已撤回该实验。未证明全部运行都满足 200ms 上限。真人长时 60fps、实体手机、角色弱点可读性、焚宫试听与教学效果待验。无真实存档写入。测试命令与日志见证据包。

## 工程与回退

部署清单 35 项，SHA256 两列依次为修改前和部署后，空值表示新增。源码由 afang-theatre.js 绘制操偶与烧幕，afang-score.js 控制节拍和语音，afang-stage.js 接入图集与提示，afang-challenge.js 处理状态。美术复用 106 原始图集和 105 木焦舞台，未覆盖旧 PNG。投影、牵丝与烧幕使用可编辑绘制代码。原始配音及生成脚本仅供本地审阅。
 
停止服务后，核对 work/107/deployment.json 现值与第二列。仅对一致的文件，从 work/107/baseline106 同名路径恢复旧件，新增件移入独立备份。若有漂移，保留现场做三方核对。不重置工作树，不操作数据库。

### 复测

从主目录使用虚拟环境，浏览器检查自动建立临时库。

```powershell
node --test (Get-ChildItem tests/*.test.cjs).FullName
.\.venv\Scripts\python.exe -m pytest -q tests
.\.venv\Scripts\python.exe tools/check_afang106.py work/107/new-audit
.\.venv\Scripts\python.exe tools/check_afang106.py work/107/new-capture --record
```

录制目录请使用全新空目录。probe 文件名保留 106 以兼容现有调用。录像合成使用 work/107/kingfilm.py，默认从 king 和 base 读取。原始 106 回放与 107 因教学和战斗时长不同，只作分阶段对照。死亡探针仅在隔离库、无敌及闪避结束后人工注入致死伤害。正式测试未改玩家及敌方气血。


- node # tests 502 / # suites 0 / # pass 502 / # fail 0 / # cancelled 0 / # skipped 0 / # todo 0 / # duration_ms 13774.7383
- pytest 182 passed in 36.72s
- character PASS: 401 player frames + separate jian; RGBA, alpha, palette, bounds and grip.
- combat PASS: 24 local effect PNG atlases; PixelFX upstream 5294518ce7c72e48b6100a744596e0acf57f2826
- world PASS: 50 PNGs; 10 scene pairs, 20 families, 16 animations per family; dimensions/alpha/palette/frames/paths/anchors.
- 106-107.mp4 [{'codec_name': 'h264', 'r_frame_rate': '60/1', 'duration': '21.000000', 'nb_frames': '1260', 'side_data_list': [{}]}]
- 107-boss.mp4 [{'codec_name': 'h264', 'r_frame_rate': '60/1', 'duration': '46.483333', 'nb_frames': '2789'}, {'codec_name': 'aac', 'r_frame_rate': '0/0', 'duration': '46.483000', 'nb_frames': '2180'}]
- 107-full.mp4 [{'codec_name': 'h264', 'r_frame_rate': '60/1', 'duration': '114.433333', 'nb_frames': '6866'}, {'codec_name': 'aac', 'r_frame_rate': '0/0', 'duration': '114.432000', 'nb_frames': '5365'}]
- 107-guard-retry.mp4 [{'codec_name': 'h264', 'r_frame_rate': '60/1', 'duration': '16.266667', 'nb_frames': '976', 'side_data_list': [{}]}]