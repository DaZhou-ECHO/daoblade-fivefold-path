# pixelfx素材来源
- 上游：https://github.com/patch-gg/pixelfx
- 固定提交：5294518ce7c72e48b6100a744596e0acf57f2826
- MIT；版权和例外见本目录LICENSE、NOTICE.md。未复制字体、演示角色、Skill或运行库。
- 实际使用：melee/sword-slash、impacts/hit-spark、impacts/parry。
- 导出：node tools/render.mjs melee/sword-slash impacts/hit-spark impacts/parry --sheet --no-actor --bg none
- 处理：RGBA保持透明；Pillow生成金木水火土调色版本。只保存PNG与必要帧矩形/原点，舍弃act战斗数据。
- 原PNG/JSON可从该提交用上述命令再生；游戏运行不依赖Node或网络。
- 五行图集使用统一调色；Canvas额外绘制金芒、叶纹、水纹、上升火星、下落碎石。独立大型五行技能图集未引入。
