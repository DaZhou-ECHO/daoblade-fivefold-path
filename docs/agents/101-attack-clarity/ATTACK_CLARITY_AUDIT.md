# 101 攻击画面清晰度执行与审计

核查日期为 2026-12-12，Asia/Shanghai。交付位置为 VS Code 项目主目录，分支 local/main-playtest-094，HEAD 8771486。版本基线包含 094 战斗和 100 动作美术的本地未提交改动。

## 结论

已修正桌面 DPR 2 培养演武弹窗的 Canvas 显示误差。旧版画布的 CSS 边框与小数位置使 Chrome 将 1832×1031 的缓冲区映射到更小的内容区域。新版保留 916×515.25 CSS 像素的逻辑容器，单独对齐画布显示区域，使缓冲区和实际显示均为 1832×1031 物理像素。原边框由容器绘制，输入继续交给 Canvas。

Chrome/159.0.8154.59 的 Canvas 无损 PNG 与浏览器合成无损截图直接对照。1366×768 和 1920×1080 两种布局下，DPR 2 的三个样本得到相同结果。数值为人物区域每通道 RGB 平均绝对误差，量程 0–255。对照允许最多两个物理像素的整数平移用于校准截图裁剪起点。

| 同一姿态 | 原版截图对原始 Canvas | 新版截图对原始 Canvas |
| --- | ---: | ---: |
| 待机 f0 | 7.1134 | 0 |
| 落岳首个有效姿态 f549 | 9.3574 | 0 |
| 落岳收势 f559 | 9.3622 | 0 |

DPR 1、1.25 和 DPR 2 模拟触屏的画布位置、逻辑视口及裁剪画面与基线一致。正式关卡保留原画布入口。

## 分层证据

- 64×96 原始人物帧与 Canvas PNG 来自实际角色绘制，保留原像素与透明通道。角色校验覆盖 401 帧与独立本命剑。人物素材、选帧、命中停顿与特效沿用 100。
- 旧 H.264 录像解码帧与同构图无损 PNG 对照，f0、f517、f549 的人物区域误差分别为 5.368、7.098、6.368，说明原录像采集与编码链存在可测量的差异。原录像经过 JPEG 中间帧和 4:2:0 编码，本轮未量化各工序的独立贡献。
- f549 首次命中时使用 qingfengFlow4Forging 的第 4 帧。f550 和 f551 在命中停顿期间保持同一姿态。其余样本包括照隙、起锋、反向挥空、L 第三发、Q 附刃落岳、E 前冲和 R 地面／空中落地。
- 高速剑位变化和实际显示器响应仍需原速观察。现有证据没有确认新的图集、选帧或特效故障。

[人物区域原尺寸对照](../../../work/101-attack-clarity/evidence/dpr2-composition.png) · [最近邻两倍对照](../../../work/101-attack-clarity/evidence/dpr2-composition-2x.png) · [浏览器矩阵](../../../work/101-attack-clarity/evidence/browser-comparison.json) · [录像逐帧误差](../../../work/101-attack-clarity/evidence/recording-comparison.csv)

[12 个代表姿态的原始图、Canvas PNG 与 Chrome PNG](../../../work/101-attack-clarity/evidence/after/1366-dpr1/) · [旧 H.264 解码帧](../../../work/101-attack-clarity/evidence/f100-mp4-decoded/) · [60 FPS 无损自动演武片段](../../../work/101-attack-clarity/evidence/native-60fps.mkv) · [片段帧号映射](../../../work/101-attack-clarity/evidence/native-60fps-index.csv) · [可转发的短片](../../../work/101-attack-clarity/evidence/attack-clarity-60fps.mp4)

## 改动与验证

| 文件 | 本轮作用 |
| --- | --- |
| templates/index.html | 培养试招画布增加测量容器。 |
| static/css/cultivation.css | 仅桌面 DPR 2 启用独立画布定位和容器边框。 |
| static/js/cultivation-ui.js | 测量容器并对齐画布显示区域，试招重置复用同一入口，布局数值发生变化时才写 CSS。 |
| static/js/game.js | 绘制允许使用试招提供的测量回调。其他入口继续测量原画布。 |

- Node 476、pytest 181、角色与特效校验通过，相关文件的 git diff --check 通过。
- 30／60／120 Hz 共 12 个同频率前后对照。地面旋锋、空中旋锋、附刃四连和待接第四式的位移、相位、剑意、冷却、命中及事件序列一致。
- 复跑 100 的 1932 帧、82 个战斗事件、66 次键盘事件和 10 个演武场景，均与原日志一致。对照排除每次运行生成的局号和事件标识前缀。
- 候选的 Chrome 094 在 DPR 1／2 通过，覆盖构筑、演武、当前金火 R 和正式试炼冻结配置。旧试炼恢复及横竖屏模拟触控通过。同步后由主目录使用隔离数据库再复跑 DPR 2 的 094。
- 浏览器测试使用临时 SQLite。个人存档未参与。真人原速观察、显示器动态响应和实体触控待确认。

## 复跑与回退

以下命令均从 VS Code 主目录执行。归档包含独立候选、四个原文件、复跑脚本和媒体证据。100 原录像及台账留在原目录供解码对照。

~~~powershell
.\.venv\Scripts\python.exe -B work/101-attack-clarity/source/audit.py before
.\.venv\Scripts\python.exe -B work/101-attack-clarity/source/audit.py after
.\.venv\Scripts\python.exe -B work/101-attack-clarity/source/compare.py
node work/101-attack-clarity/source/parity.cjs
$env:DAOBLADE_DPR = '2'
.\.venv\Scripts\python.exe -B tools/check_cultivation_browser.py --094
~~~

真人试玩从主目录正常启动，进入本命剑培养试招。用桌面 Chrome 与实际 DPR 2，在原尺寸原速看照隙、落岳首击和收势。若在正式关卡仍看到模糊，记录窗口缩放、DPR 和动作，再按正式 Canvas 的链路核对。

[部署 SHA-256](../../../work/101-attack-clarity/deployment.json)记录四个文件的前后哈希。需要回退时执行下列命令。脚本先核对全部目标与备份，发现文件已被后续修改即停止。

~~~powershell
.\.venv\Scripts\python.exe -B work/101-attack-clarity/source/deploy.py restore100
~~~