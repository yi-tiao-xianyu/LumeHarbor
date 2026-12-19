# 安全反馈 · Security policy

## 私下报告

如果你遇到未经确认的写入、越界读写、备份还原错误或敏感信息泄露，请暂停相关操作并保留本机副本。

1. 如果仓库已开启私密报告，请在 GitHub 的 **Security → Report a vulnerability** 中联系维护者。
2. 如果没有这个入口，请仅在普通 Issue 中请求一个私下沟通渠道。公开内容里不要放复现细节、路径、日志、配置、技能、凭据或备份。
3. 在私密渠道说明版本、来源类型、操作步骤、预期与实际影响。尽量提供使用虚构路径和无害文字的最小示例。

当前维护重点是最新预览版。请说明遇到问题的具体版本。不要为复现问题而覆盖仅有的备份或修改日常工作目录。

## 本机数据

灯港的备份和来源记录保存在当前用户的 `%LOCALAPPDATA%\LumeHarbor`，未加密。备份可能含有实际技能内容。来源记录可能含有本机路径或公开仓库地址。预览和备份校验无法判断技能指令是否可信，请在实际使用前检查来源。仅启停记录不含文件副本。

## Private reporting

Stop the affected operation and preserve local copies if you see an unconfirmed write, unexpected path access, a restore mismatch or exposure of private information.

Use **Security → Report a vulnerability** if private reporting is enabled for the repository. If that option is unavailable, open a neutral issue requesting a private contact channel. Keep details, paths, logs, credentials, configurations, skills and backups out of public issues.

In private, include the affected version, source type, minimal steps, expected result and actual impact. Reproduce with disposable files and synthetic data where possible. Maintenance focuses on the latest preview. Preserve your only backup and keep reproduction work out of active projects.

Backups and source records are stored unencrypted in `%LOCALAPPDATA%\LumeHarbor`. They can contain actual skill contents, local paths and repository URLs. Switch-only records contain no file copies. Archive checks do not assess trust in the instructions inside a skill. Review content before using it.
