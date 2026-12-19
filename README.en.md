<p align="center"><img src="ui/beacon.svg" width="72" height="72" alt=""></p>
<h1 align="center">LumeHarbor · 灯港</h1>
<p align="center">Find out why Codex missed a skill, review an update file by file, and recover an earlier version.</p>
<p align="center"><strong>Windows x64 · 0.2.1 preview · MIT</strong></p>
<p align="center"><strong><a href="https://github.com/yi-tiao-xianyu/LumeHarbor/releases/download/v0.2.1/LumeHarbor-v0.2.1-win-x64.zip">Download for Windows</a></strong> · <a href="https://github.com/yi-tiao-xianyu/LumeHarbor/releases/tag/v0.2.1">Preview release notes</a> · <a href="https://github.com/yi-tiao-xianyu/LumeHarbor/releases/download/v0.2.1/SHA256SUMS.txt">SHA-256 checksums</a></p>
<p align="center"><a href="README.md">简体中文</a> · <a href="docs/QUICKSTART.md">Try the sample</a> · <a href="CHANGELOG.md">Changes</a> · <a href="CONTRIBUTING.md">Contribute</a> · <a href="SECURITY.md">Security</a></p>

![Overview with disk and client inventories, duplicate groups and diagnostics](docs/images/overview-en.png)

A skill works in one project and disappears in another. Select a working directory and a local Codex client to compare the `SKILL.md` files on disk with the entries the client lists. Press **Ctrl+K** to search names, descriptions or paths.

- **Diagnose** duplicate names, nested entries, front matter, encoding and missing references. Compare workspaces, local clients and saved snapshots.
- **Manage** personal and project skills from folders, individual `SKILL.md` files, ZIPs or public GitHub repositories. Enable, disable, back up or uninstall a selection.
- **Review** added, changed and removed files. LumeHarbor checks for a stale inventory, verifies a backup before changing an existing skill and reads the client catalog again after the operation.

## Get started

| Download | How to run |
| --- | --- |
| `LumeHarbor-v0.2.1-win-x64.zip` from a release | Extract the archive and open `LumeHarbor.exe`. The .NET runtime is bundled. |
| Source archive, GitHub Download ZIP or a clone | Build the executable from the project root with the commands below. |

Use Windows x64 and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). The interface supports English and Simplified Chinese. The executable is unsigned. Follow the [walkthrough](docs/QUICKSTART.md) to check the SHA-256 of your download.

For a source build, install the .NET 10 SDK, Node.js 24 or later and npm. Run these commands in PowerShell.

```powershell
npm ci --ignore-scripts --no-audit --no-fund
.\publish.ps1
.\artifacts\win-x64\LumeHarbor.exe --skills
```

Pass a directory as an additional argument or choose the workspace in the window. File inspection, imports and file backups work without Codex. Enabling or disabling a skill requires a local client that lists it.

**Try it with two Markdown files.** The [sample skill](examples/release-digest/SKILL.md) ships with both archives. Follow the [walkthrough](docs/QUICKSTART.md) to install, update and restore it in a throwaway project.

## How updates work

![Update preview with an edit warning and a list of affected files](docs/images/update-en.png)

1. Select a skill and choose **Update**. Reuse its previous source or choose another skill with the same name. LumeHarbor downloads an archive only when you request a GitHub import. Public repository pages and `tree` links with single-segment branch names are supported.
2. **Folder and archive updates** replace the whole skill, including removal of files absent from the new version. **An individual `SKILL.md` update** preserves adjacent files and their local edit warnings. If an entry has a UTF-8 byte order mark, the preview explains how the imported copy changes.
3. If another tool replaces the entry, rescan before continuing. LumeHarbor rechecks the target, backs up each existing skill and reports results individually. Successful changes in a batch survive a failure in another item.
4. Uninstall removes the standalone skill folder. Codex may retain switch settings for that path. Restore backs up any current copy first. Switch back to the original workspace before restoring a project skill.

| [Library](docs/images/library-en.png) | [Backup & restore](docs/images/backups-en.png) |
| --- | --- |
| ![File, switch-only and view-only entries](docs/images/library-en.png) | ![Backups by time, reason and state](docs/images/backups-en.png) |

All screenshots show a fictional workspace and sample data. The [contributing guide](CONTRIBUTING.md) explains how to reproduce the checks.

## What changes on disk

- **Inspections and comparisons** leave skills alone. Snapshots retain metadata such as paths, names, sizes, fingerprints and discovery status. They cannot restore contents. Markdown reports contain summary counts and diagnostic guidance.
- **File backups** store the skill folder and known switch state before updates, uninstall, regular switches and replacement restores. Backups are local, unencrypted and have no automatic expiry. They omit file permissions, timestamps, external dependencies and the full Codex configuration.
- **Switch only** protects folders containing Git metadata, unsupported paths or content exceeding backup limits. A readable standalone entry listed by Codex can still be switched. Its state record restores only at the original path with matching entry content. Built-in, plugin, nested child and linked entries are view-only.
- **Discovery and actual use** are separate observations. Desktop checks use the bundled Codex CLI. A listed skill may never be invoked. Check in a fresh session after switching. Clients sharing the same configuration may see the same change.

## Storage and limits

| Location | Purpose |
| --- | --- |
| `%CODEX_HOME%\skills` or `%USERPROFILE%\.codex\skills` by default | Personal installs |
| `.agents\skills` in the selected working directory | Project installs |
| `%LOCALAPPDATA%\LumeHarbor` | Preferences, WebView cache, `snapshots`, `origins` and `backups` |

Discovery also covers the user's `.agents\skills`, project `.codex\skills` and entries surfaced by the client. Inside a Git repository, the scan checks ancestors up to the nearest repository root. Each package or skill folder is limited to 96 MiB and 8,000 entries. Split batches that exceed 512 skills or the combined size limit.

LumeHarbor does not read chats, send model prompts, execute imported scripts or update skills in the background. Import only skills you trust. Codex and WebView2 can create their own logs and caches. Keep snapshots, source records, backups, configuration and unreviewed screenshots private.

## Development and license

[Build and test](CONTRIBUTING.md) · [Release checklist](docs/RELEASING.md) · [Design](docs/design.md) · [Third-party notices](docs/THIRD-PARTY-NOTICES.txt)

LumeHarbor is an independent community project unaffiliated with OpenAI. Licensed under [MIT](LICENSE).
