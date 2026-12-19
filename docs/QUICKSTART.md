# 用一个示例试试灯港 · Try LumeHarbor

## 中文

Windows x64 需要 Microsoft Edge WebView2 Runtime。把 Windows 发行包解压到普通文件夹，双击 `LumeHarbor.exe`。这个预览版尚未签名，请先核实来源。可在下载目录运行以下命令，将结果与通过可信渠道获得的 `SHA256SUMS.txt` 对照。

```powershell
Get-FileHash .\LumeHarbor-v0.2.1-win-x64.zip -Algorithm SHA256
```

### 从预览到恢复

1. 新建一个空的本地试用目录。打开灯港，在窗口上方把工作目录切到这里。把随附的 `examples\release-digest` 复制到试用目录外，作为临时来源。它只有两个 Markdown 文件。
2. 在「技能库」点「安装技能」，用「本地文件夹」选中刚才复制的 `release-digest`。把安装位置从「个人技能」改为 **「项目技能」**。点「读取并预览」，核对目标位于试用目录下的 `.agents\skills\release-digest`。此时取消不会安装任何文件。
3. 在预览中核对两份文件，勾选确认并安装。搜索 `release-digest`，打开详情并点「备份」。在「备份与恢复」可以找到这份手动备份。
4. 在临时来源的 `SKILL.md` 末尾另起一行加一句测试文字，保留顶部名称。回到详情点「更新」，选择临时来源文件夹。预览应该只列出 `SKILL.md` 发生修改。确认后，试用目录内的副本也会有这句话。
5. 在「备份与恢复」找到第 3 步的手动备份，核对原路径再恢复。刚加的文字应当消失，更新后的版本也会保留在恢复前自动生成的备份中。
6. 试完可在技能库里卸载 **试用目录里的** `release-digest`。卸载会先备份，再移除该技能文件夹。本机备份不会随卸载自动删除。

### 看到这些提示时

- **未验证**　文件操作可能已经成功。先看目标文件，再确认所选 Codex 能否列出它。只有已识别的入口可以调整开关。共用配置的客户端可能同时受影响。
- **仅可启停**　灯港只改变 Codex 开关。状态记录不能找回文件，需保留原始技能目录。
- **需要重新扫描**　关闭操作窗口，点「重新扫描」，核对名称、路径和变化后重新预览。
- **本地修改或来源异常**　先核对文件清单。整包更新会删掉新版中移除的文件。单独选择 `SKILL.md` 只更新入口。

备份可能含有私有脚本和资料。不要分享 `%LOCALAPPDATA%\LumeHarbor`、真实技能、Codex 配置或未处理的截图。灯港不执行导入脚本，仍应检查技能的内容和来源。

## English

On Windows x64, install the Microsoft Edge WebView2 Runtime if needed. Check the unsigned download against `SHA256SUMS.txt` from a trusted source with the PowerShell command above. Extract the Windows archive and open `LumeHarbor.exe`. The language switch changes the interface to English.

1. Make an empty local workspace and select it at the top of the window. Copy `examples\release-digest` somewhere outside that workspace as a disposable source. It contains two Markdown files.
2. In the library choose **Install skills → Local folder** and select the copied folder. Change the destination to **Project**. Choose **Read & preview**. The target should be `.agents\skills\release-digest` inside the empty workspace. Cancel here to leave the target untouched.
3. Review both files, acknowledge and install. Search for `release-digest`, open the details and choose **Back up**. Find the manual backup under **Backup & restore**.
4. Append a line to the disposable source's `SKILL.md`, keeping its name. Choose **Update** and select that source folder. The preview should list one modified file. Confirm, then check for the new line in the installed copy.
5. Restore the manual backup from step 3 at its original path. The added line should disappear. The version you just replaced has its own automatic backup.
6. Uninstall only the sample in your disposable workspace. Its folder is removed after backup. Backups remain on disk.

If a result is **Unverified**, check the files first. Switching requires a Codex client that lists the skill and may affect other clients using the same configuration. **Switch only** records restore the switch, so keep the original folder. Rescan if a target changed. Review file warnings before accepting a folder update as files missing from the new source will be removed. Select just `SKILL.md` for an entry-only update.

Keep `%LOCALAPPDATA%\LumeHarbor`, real skills, Codex configuration and unredacted screenshots private. Review imported content before using it with Codex.
