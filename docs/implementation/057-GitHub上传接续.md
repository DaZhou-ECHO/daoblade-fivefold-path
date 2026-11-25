# 057 GitHub上传接续

## 实际状态
- 本地集成分支work/057-chrome-handoff，代码提交46df2e5及后续交接提交。
- 053—057五个本地阶段分支已存在；代码与文档已提交，工作区应干净。
- 2026-11-25：git fetch成功，origin/develop仍7331dda。git push失败：Invalid username or token。
- 已连接GitHub账户能读取仓库，但写Git对象返回403 Resource not accessible by integration。
- 没有创建远端阶段分支或PR，没有更新main/develop；禁止把本地提交当成已上传。

## 恢复上传
本机已验证Git Credential Manager提供github login命令。由账户持有人完成浏览器登录，不在聊天或仓库保存令牌。

```powershell
Set-Location D:\acode\xju_code\daoblade-fivefold-path
git status
git credential-manager github login
git fetch origin
git push -u origin work/053-feedback-foundation work/054-character-clips work/055-impact-feedback work/056-pixelfx-elements work/057-chrome-handoff
```

如果远端develop有新提交，先比较差异并按团队规则合并或rebase自己的候选，不强推、不覆盖队友提交。
GitHub连接账户的集成403需要在GitHub App授权中授予该仓库Contents写入能力，或者使用已恢复的本机Git认证。不要尝试从应用中提取连接令牌。

## PR顺序
按053、054、055、056、057依次向develop提交PR；上一阶段合入后再处理下一阶段，使每次差异独立。
057包含最终综合修正、自动化、CI和完整交接。先保持Draft，人工体验未验收前不作为稳定发布，也不自动合并main。
每个PR应引用docs/implementation/053-战斗表现升级.md与对应Agent交接。

## 离线交接
work/053-057-candidate.bundle保留本地提交与五个分支，不包含个人数据库、密钥、缓存或视频。
包依赖7331dda，适用于已有该基线的团队仓库：

```powershell
git bundle verify D:\acode\xju_code\daoblade-fivefold-path\work\053-057-candidate.bundle
```

归档是备份与转交手段，不表示GitHub已上传；不要直接覆盖其他人的工作目录。
