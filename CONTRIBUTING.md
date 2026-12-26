# 参与贡献 · Contributing

欢迎反馈复现步骤、文档修改、界面改进和小范围修复。遇到安全问题请走[私密反馈流程](SECURITY.md)。请用虚构的技能和目录复现，提交前检查截图、测试输出与文件差异。

Reports with reproducible steps, documentation changes, UI improvements and focused fixes are welcome. Follow the [security policy](SECURITY.md) for sensitive reports. Reproduce with disposable data and review screenshots, output and diffs before sharing.

## Windows 开发环境 · Development

使用 Windows x64、.NET 10 SDK、Node.js 24 或更高版本、npm 以及 Edge WebView2 Runtime。界面预览需要 Edge 或 Chrome，非标准安装位置可通过 `CHROME_PATH` 指定可执行文件。项目使用 GitHub Actions 在 Windows 上构建并运行下列离线测试。

Use Windows x64, the .NET 10 SDK, Node.js 24 or newer, npm and the Edge WebView2 Runtime. The preview uses Edge or Chrome. Point `CHROME_PATH` at the executable for a custom installation. The Windows workflow runs the following build and offline checks.

```powershell
npm ci --ignore-scripts --no-audit --no-fund
.\publish.ps1
npm test
npm run test:manage
npm run test:preview
.\scripts\package.ps1
```

| 命令 / Command | 检查范围 / Coverage |
| --- | --- |
| `npm run build` | 类型检查并将界面生成到 `app/index.html` / Type-check and embed the UI before a .NET build |
| `.\publish.ps1` | 重新构建界面，发布自带运行时的 `artifacts\win-x64\LumeHarbor.exe` / Build the self-contained executable |
| `npm test` | 诊断、对比所需的快照与汇总报告 / Diagnostics, snapshot storage and report privacy |
| `npm run test:manage` | 隔离的导入、过期清单、损坏来源、备份兼容与恢复 / Isolated imports, stale targets, damaged receipts and recovery |
| `npm run test:preview` | 虚构数据、中英文、窄窗口、受保护目录 / Synthetic catalog, both languages, compact layouts and protected folders |
| `npm run demo` | 构建界面后，录制两种语言的首页动图 / Record both README demos from the built UI |
| `npm run screenshots` | 用当前嵌入页面生成八张示例图 / Regenerate eight public screenshots after building the UI |
| `.\scripts\package.ps1` | 校验清单、版本、包内文件及校验值 / Check the source allowlist, versions, ZIP contents and hashes |

## 本机实测 · Local integration

先构建可执行文件。下面的测试使用本机 Codex，桌面交互需要可用的 Windows 桌面。它们使用临时 `CODEX_HOME`。管理测试会写入临时技能和启停设置。测试结束后不要上传 `artifacts/test` 中的截图。最后一条命令额外访问公开 GitHub 仓库，只预览下载内容。

Build the executable first. These checks use local Codex clients. Desktop tests require an interactive Windows session. The runners use a temporary `CODEX_HOME`. Management tests write disposable skills and switch settings. Keep `artifacts/test` private. The last command also previews an archive from a public GitHub repository.

```powershell
dotnet run --project tests/Checks.csproj -c Release -- --real .
dotnet run --project tests/Checks.csproj -c Release -- --manage --native
npm run test:ui
npm run test:skills
dotnet run --project tests/Checks.csproj -c Release -- --manage --native --github
```

## 提交前 · Before opening a pull request

- 给修复增加能重现问题的测试。记录已运行和未运行的检查，注明与旧备份的兼容性。Add a regression test and state what was tested, skipped and affected in older backups.
- 检查和对比保持只读。写入必须预览并复核目标，修改现有技能前先验证备份。Keep diagnostics read-only. Preview and revalidate changes, verifying a backup before changing an existing skill.
- 不执行导入脚本，不发送模型请求。用虚构输入更新中英文截图。Never execute imported scripts or send prompts. Use synthetic data for public images.
- 增删公开文件时同步更新 `scripts/source-files.txt`。依赖变化时检查锁文件和[第三方声明](docs/THIRD-PARTY-NOTICES.txt)。Maintain the public file list when files change. Review dependency locks and notices for dependency updates.
- 确认贡献可以按本项目的 [MIT 许可证](LICENSE) 分发。Confirm that your contributions may be distributed under this project's MIT license.
