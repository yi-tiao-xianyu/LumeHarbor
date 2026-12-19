# 更新记录 · Changelog

## 0.2.1 · 预览版 / Preview

[下载与升级说明 · Release notes](docs/releases/v0.2.1.md)

### 修复

- 扫描后同一路径的 `SKILL.md` 被替换，旧清单可能把另一份技能当成原技能操作。现在打开预览时检查入口内容，提交时重新核对目录和已知启停状态。遇到变动会要求重新扫描。
- 损坏的来源记录会挡住备份、恢复、启停或卸载。现在会提示来源不可用，替换来源时另存损坏记录。文件备份本身仍要通过完整性检查。
- 单独更新 `SKILL.md` 曾让下一次整包更新漏报对脚本和资源的本地修改。现在分开记录配套文件的内容指纹。旧记录无法证明内容未变时，预览会提醒核对。
- 含 `.git` 的技能之前能选中却无法完成操作。现在区分「可管理文件」「仅可启停」「仅供查看」。受保护目录中可启停的入口只保存状态记录，恢复前核对原路径和入口内容。
- 更新窗口等上一次来源读取完成再开放编辑，避免晚到的结果覆盖刚输入的内容。

继续支持 0.2.0 文件备份。新增 MIT 许可证、双语说明、示例技能、公开展示图、贡献及反馈模板、Windows 构建检查和带 SHA-256 校验值的打包脚本。

### Fixes

- Detect entry replacement between scan and preview. Revalidate the target and known switch state before applying changes.
- Treat damaged source records as optional. Preserve a broken record when replacing it and continue to verify file backups independently.
- Retain local edit warnings for companion files across entry-only updates. Flag uncertain legacy baselines for review.
- Separate file management, switch-only and view-only access. A protected Git folder stays intact. Restoring its switch requires the original path and matching entry.
- Wait for the previous source before accepting input in the update dialog.

Version 0.2.0 file backups remain readable. This preview adds the MIT license, bilingual guides, a sample skill, synthetic screenshots, contribution templates, Windows CI and a packaging script with SHA-256 checksums.

## 0.2.0

加入个人和项目技能的安装、更新、批量启停、备份、卸载与恢复。支持文件夹、单个入口、ZIP 与公开 GitHub 仓库。

Added personal and project installs, updates, batch switches, backups, uninstall and restore from local or public GitHub sources.

## 0.1.0

引入本机技能检查、环境对比、历史快照和汇总报告。

Introduced skill discovery, diagnostics, environment comparisons, snapshots and summary reports.
