# 开发日志

## 2026-12-03 22:55 Asia/Shanghai · 创建归档候选

- 目标为封存玩家已认可的 5003 并推送候选。
- 从 079 的 aa5db53 创建 work/080-qingfeng-archive。核对远端 develop 为 9fed224，已包含在候选历史。保留根目录 076 熔锋草稿。
- 保存阶段说明、启动指引和 13 项历史证据。三份历史交接只修订证据链接。
- 本地首次执行 Python、Node、素材与 feedback 已通过。Chrome 旧档迁移等待曾超时，独立复跑与 GitHub CI 待记录。

## 2026-12-03 22:58 Asia/Shanghai · 本地验证

- 确认旧档预览失败与档案同步期间按钮可点击有关，统一村落和山河图禁用规则，补充回归。
- 全量 Node、Python、美术和文档检查通过，Chrome 旧档、新档、D07 正式四式、两种触控和 feedback 均通过。
- 下一步将候选推送到 GitHub，核对 PR 的 CI。

## 2026-12-04 12:02 Asia/Shanghai · 远端 CI 与缺图探针

- e9634f0 已推送并开 PR #11。首次 CI 的 feedback 步骤通过，缺图步骤失败。
- 更新测试夹具覆盖首式的实际候选图。真实缺图仍出招和造成伤害，重进同局恢复，本机 Chrome asset-recovery、fallback、readability 通过。
- 重新推送，用 PR 上该提交的 GitHub Actions 结果决定合并。

## 2026-12-04 12:07 Asia/Shanghai · PR 复查

- 五境浏览器断言现在按普攻配置校验元素，本机五境通过。
- PR CI 确认冷素材和缺图恢复通过，随后在 DevToolsActivePort 的 Windows 文件共享锁上停止。回归脚本等待端口可读，正常与故障注入各通过一次。
- 等待该提交的完整 PR CI 后按合并提交发布。
