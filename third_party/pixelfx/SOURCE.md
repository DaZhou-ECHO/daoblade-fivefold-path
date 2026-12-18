# pixelfx素材来源
- 上游：https://github.com/patch-gg/pixelfx
- 固定提交：5294518ce7c72e48b6100a744596e0acf57f2826
- MIT；版权和例外见本目录LICENSE、NOTICE.md。未复制字体、演示角色、Skill或运行库。
- 实际使用：melee/sword-slash、impacts/hit-spark、impacts/parry。
- 导出：node tools/render.mjs melee/sword-slash impacts/hit-spark impacts/parry --sheet --no-actor --bg none
- 处理：RGBA保持透明；Pillow生成金木水火土调色版本。只保存PNG与必要帧矩形/原点，舍弃act战斗数据。
- 原PNG/JSON可从该提交用上述命令再生；游戏运行不依赖Node或网络。
- 五行图集使用统一调色；Canvas额外绘制金芒、叶纹、水纹、上升火星、下落碎石。独立大型五行技能图集未引入。

## 088 旋锋震炉
- 同一锁定提交导出 `impacts/ground-slam`（0–7）与 `fire/fire-ring`（9–20），保留透明 RGBA 与原始落点锚。使用 `--sheet --no-actor --bg none` 输出到 `work/pixelfx-088`，再运行 `tools/build_blade_trail_art.py` 重排短图集。
- 上游模拟、角色和判伤数据不进入运行时。程序按真实触地、延迟爆发与遮挡区域裁切。

## 102 旋锋震炉触地调色
- 以库内 furnace-ground.png 为原件，用 tools/build_blade_trail_art.py --warm-ground 生成炉庭暖金版。保留八帧的 Alpha、矩形、枢轴、帧率及原 MIT 来源。当前旋锋使用派生版本，旧版继续使用原图集。

## 093 青锋与技能特效
- 金色剑迹沿用资源库中固定提交导出并换色的 sword-slash，使用零基帧 2、4、6、8。
- 金火图集沿用资源库的 sword-slash 与 fire-ring 二值 Alpha 合成版，使用零基帧 2、4、5、7、9、11。两套均以原枢轴重排，由 tools/build_qingfeng_vfx.py 复现。
- 其余四套来自独立的 PVFX Foundry CC0 原包，见 [来源登记](../pvfx-foundry/SOURCE.md)。
