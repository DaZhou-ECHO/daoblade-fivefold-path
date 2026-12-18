# 开发交接

## 身份与任务

- 095-main-local-playtest / agent-20261210-2250-main。
- 2026-12-10 22:57 Asia/Shanghai。
- 从本地 094 独立试玩树接续，将同一版本部署到用户在 VS Code 打开的项目根目录。部署通过，真人测评可开始。

## 当前现场

- 根目录当前为 local/main-playtest-094，提交基线 8771486，带 088–094 的工作树修改，以及本轮路径修订和文档。未新建发布提交或推送。
- 两个 Git 工作树原先的补丁、未跟踪文件和两份数据库副本位于 work/main-deployment/094-20261210-2250。SQLite 在线备份均通过 quick_check。076 草稿在 stash 和本地持久引用 refs/archive/main-076-before-094-20261210，可在隔离的 076 工作树执行 git stash apply <引用>；该引用的第三父提交保存了未跟踪日志。
- 原试玩树 work/vscode-final 及它的数据库仍保留。当前端口 5000 的 Flask 从项目根目录启动，数据库为该目录的 instance/daoblade.sqlite3。服务日志位于本轮备份目录。

## 验证与后续

- 根目录通过 Node 473 项、pytest 181 项、角色与世界资源清单和 git diff --check。两套测试完整范围均限定在根目录 tests，避免递归进入备份工作树。
- 根目录隔离 Chrome --094 通过，证据在 work/cultivation-071/run-8ha8fgiu。线上本地地址首页返回 200，培养接口确认 forge_crossing_slam_v1 和 R 旋锋震炉。
- 从 VS Code 根目录直接启动可用任务「DaoBlade 启动最新版 · 5000」，或执行 .\.venv\Scripts\python.exe -m flask --app app run --no-reload。若已有端口服务，直接打开浏览器。旧活动局沿用原冻结配置，验收 094 用演武或新开正式试炼。
