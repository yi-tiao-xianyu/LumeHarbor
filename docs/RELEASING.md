# 发布检查清单 · Release checklist

## 准备公开的文件

1. 从干净的 Windows x64 工作区开始。检查 `package.json`、`package-lock.json`、`app/LumeHarbor.csproj`、`app/Codex.cs`、`app/Package.cs`、界面和文档里的版本号。更新 [CHANGELOG](../CHANGELOG.md) 和[双语发布说明](releases/v0.2.1.md)。
2. 检查 npm 和 NuGet 锁文件、运行时版本、[许可证](../LICENSE)和[第三方声明](THIRD-PARTY-NOTICES.txt)。确认署名、依赖版本和授权范围。
3. 逐项核对 `scripts/source-files.txt`。其中包含 GitHub 工作流和模板。排除测试截图、真实技能、个人路径、日志、备份、凭据、编译输出和本地交接记录。构建脚本只读取列入清单的源码。检查脚本还会校验站内链接，并在 Git 仓库里检查是否跟踪了清单以外的文件。
4. 按[贡献指南](../CONTRIBUTING.md)构建并测试。界面有变化时执行 `npm run screenshots` 并逐张审阅。展示图只用合成数据。需要桌面交互和本地 Codex 的检查不在云端自动执行。
5. 用 `.\scripts\package.ps1` 打包。核对 `artifacts\release\SHA256SUMS.txt` 中的两个 SHA-256 值。将源码 ZIP 解压到干净目录，从头构建、测试。用 Windows ZIP 中的程序走一遍[示例操作](QUICKSTART.md)。签名状态有变化时，先更新说明，再对最终文件重新打包和校验。

## 首次放到 GitHub

- 仅在项目所有者明确授权后创建仓库、推送或公开。可以先把源码 ZIP 解压到一个空目录，保留 `.github`、`.gitignore` 和 `.gitattributes`。用这里的文件创建初始提交。若远端已有内容，先检查历史并合并，保留原有工作。
- 检查 `git status --short`、`git diff --cached --stat` 和 `git diff --cached`，确认没有私有内容、源码 ZIP 或 EXE 混入提交。根据维护者选择配置私密漏洞报告并核对 [SECURITY.md](../SECURITY.md)。
- Windows 工作流在推送、拉取请求和手动触发时运行。它只读仓库、执行离线样例检查、生成供审阅的构建产物。发布前检查线上运行结果，另外完成本机验收。
- 授权发布后，在已验证提交上创建对应版本标签和预发布草稿。把 Windows ZIP、源码 ZIP 和 `SHA256SUMS.txt` 作为附件，说明运行条件、未签名状态、备份范围和已知限制。核对附件后由维护者决定公开时间。保留原有发布记录。

## Maintainer notes

Review the version, licenses, notices, lockfiles, changelog and public source list. Follow [the test guide](../CONTRIBUTING.md) and inspect all public images. Build with `.\publish.ps1`, then run `.\scripts\package.ps1`. Verify both SHA-256 sums under `artifacts\release`. Rebuild from the extracted source in a clean directory and test the extracted Windows binary with the [sample](QUICKSTART.md).

Keep the repository private until the owner approves publication. Review the staged diff including dotfiles. The Windows workflow uploads artifacts for review. Desktop integration tests and release publication remain manual. Prepare a pre-release from a verified commit with the two ZIPs, checksum file, signing status, prerequisites and recovery limits. Review the attachments before publishing.
