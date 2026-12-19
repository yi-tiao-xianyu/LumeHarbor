<p align="center"><img src="ui/beacon.svg" width="72" height="72" alt=""></p>
<h1 align="center">LumeHarbor · 灯港</h1>
<p align="center">查清 Codex 为什么没看到某个技能，更新前看清哪些文件会变，改错了还能恢复。</p>
<p align="center"><strong>Windows x64 · 0.2.1 预览版 · MIT</strong></p>
<p align="center"><strong><a href="https://github.com/yi-tiao-xianyu/LumeHarbor/releases/download/v0.2.1/LumeHarbor-v0.2.1-win-x64.zip">下载 Windows 版</a></strong> · <a href="https://github.com/yi-tiao-xianyu/LumeHarbor/releases/tag/v0.2.1">预览版说明</a> · <a href="https://github.com/yi-tiao-xianyu/LumeHarbor/releases/download/v0.2.1/SHA256SUMS.txt">SHA-256 校验值</a></p>
<p align="center"><a href="README.en.md">English</a> · <a href="docs/QUICKSTART.md">动手试用</a> · <a href="CHANGELOG.md">更新记录</a> · <a href="CONTRIBUTING.md">参与贡献</a> · <a href="SECURITY.md">安全反馈</a></p>

![灯港总览，展示本地入口、客户端识别数量、同名分组和检查结果](docs/images/overview-zh.png)

同一个技能在个人目录能用，切到项目里却找不到？选择项目和 Codex 客户端，灯港会把磁盘上的 `SKILL.md` 和客户端返回的清单放在一起。按 **Ctrl+K** 可以直接搜索名称、描述或路径。

- **定位问题**　查同名副本、嵌套入口、文件头、编码和缺失引用。用「环境对比」比较两个工作区、两个本机客户端，或更新前后的快照。
- **管理技能**　从文件夹、单个 `SKILL.md`、ZIP 或公开 GitHub 仓库导入。支持个人和项目范围，能批量启用、禁用、备份与卸载。
- **保护修改**　预览新增、修改、移除的文件。清单过期时先拦截，已有版本通过备份校验后再写入。完成后重新读取 Codex 清单。

## 开始使用

| 拿到的文件 | 运行方式 |
| --- | --- |
| Windows 发行包 `LumeHarbor-v0.2.1-win-x64.zip` | 解压，双击 `LumeHarbor.exe`。无需另装 .NET。 |
| 源码包、GitHub 的 Download ZIP 或克隆目录 | 从项目根目录执行下方的构建命令。源码包里没有 EXE。 |

需要 Windows x64 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。界面可切换中英文。程序尚未签名，建议按[试用指南](docs/QUICKSTART.md)核对下载文件的 SHA-256 校验值。

构建需要 .NET 10 SDK、Node.js 24 或更高版本和 npm。在项目根目录打开 PowerShell。

```powershell
npm ci --ignore-scripts --no-audit --no-fund
.\publish.ps1
.\artifacts\win-x64\LumeHarbor.exe --skills
```

可以把工作目录作为启动参数，或点击窗口上方的文件夹切换工作区。没有可用的 Codex 时，文件检查、导入和文件备份仍可用。实际启停需要能识别该入口的本机 Codex 客户端。

**想先试一下？** 发行包和源码里都有一个只含两份 Markdown 文件的[示例技能](examples/release-digest/SKILL.md)。用[试用指南](docs/QUICKSTART.md)在临时项目里预览安装、更新和恢复。

## 更新时会发生什么

![更新预览，包含个人修改提醒和文件清单](docs/images/update-zh.png)

1. 选择技能并点「更新」。灯港会填入上次导入来源，也可以选另一份同名技能。只有主动读取 GitHub 链接时才下载公开仓库压缩包，支持仓库主页和普通分支的 `tree` 子目录链接。
2. **整包替换**会按所选目录更新，包括移除新版中不存在的文件。**单独更新 `SKILL.md`** 会保留配套文件及其个人修改提醒。导入时若入口存在 UTF-8 BOM，预览会说明如何处理副本，源文件保持原样。
3. 如果其他程序替换了入口，请重新扫描。写入前灯港会再次检查目标，逐项保存备份和报告结果。批量操作中，某一项失败不会撤销其他已成功的项目。
4. 卸载会移除整个独立技能目录，保留 Codex 对原路径的启停设置。覆盖恢复也会先保存当前版本。项目技能请切回原工作区再恢复。

| [技能库](docs/images/library-zh.png) | [备份与恢复](docs/images/backups-zh.png) |
| --- | --- |
| ![区分文件管理、仅启停和只读入口](docs/images/library-zh.png) | ![按时间、原因和状态查找备份](docs/images/backups-zh.png) |

以上截图使用虚构的工作区与示例数据生成。复测步骤见[贡献指南](CONTRIBUTING.md)。

## 哪些内容会改变

- **只读检查**　扫描、对比和历史快照不会修改技能。快照保存工作区、入口路径、名称、大小、内容指纹和检查状态等元数据，不含技能原文。快照无法恢复文件。导出的 Markdown 报告只包含汇总信息和检查说明。
- **文件备份**　更新、卸载、常规启停和覆盖恢复前，保存整套技能目录和已知启停状态。备份包含原文，未加密，不会自动过期。文件权限、时间戳、外部依赖和整个 Codex 配置不在备份内。
- **仅可启停**　带 Git 记录、超出备份限制或含受限子路径的目录，文件操作受保护。对于安全可读、已识别的独立入口，可以只切换 Codex 设置。此时只保存状态记录，恢复时会核对原路径和入口内容。内置、插件、嵌套子入口和链接入口只供查看。
- **识别与调用**　桌面版检查使用其内置命令行程序。客户端列出或启用某个技能，无法证明模型在会话里调用过它。切换后建议另开会话验证，共用个人配置的客户端也可能受到影响。

## 存储位置和限制

| 位置 | 用途 |
| --- | --- |
| `%CODEX_HOME%\skills`，未自定义时为 `%USERPROFILE%\.codex\skills` | 个人安装位置 |
| 当前工作目录的 `.agents\skills` | 项目安装位置 |
| `%LOCALAPPDATA%\LumeHarbor` | 偏好、窗口缓存、`snapshots` 快照、`origins` 来源记录和 `backups` 备份 |

灯港还会检查用户的 `.agents\skills`、项目的 `.codex\skills` 和客户端补充的入口。有 Git 根目录时，会从工作区向上检查到最近的仓库根目录。单个来源或技能目录最多 96 MiB、8,000 项，每批最多 512 个技能。超出总体大小限制时请拆分。没有后台自动更新。

灯港不读取聊天记录、不调用模型、不执行导入的脚本。请只安装可信来源的技能。Codex 和 WebView2 可能自行生成日志和缓存。请勿公开本机快照、来源记录、备份、配置或未经检查的截图。

## 开发与许可

[构建和测试](CONTRIBUTING.md) · [发布检查清单](docs/RELEASING.md) · [设计说明](docs/design.md) · [第三方声明](docs/THIRD-PARTY-NOTICES.txt)

灯港是独立的社区项目，与 OpenAI 无隶属关系。项目采用 [MIT 许可证](LICENSE)。
