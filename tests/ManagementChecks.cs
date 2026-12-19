using LumeHarbor;
using System.IO.Compression;
using System.Text.Json.Nodes;

internal static class ManagementChecks
{
    internal static async Task Run(string root, bool native, bool github)
    {
        var home = Path.Combine(root, ".codex");
        Directory.CreateDirectory(home);
        Environment.SetEnvironmentVariable("CODEX_HOME", home);
        if (Codex.LocalHome != home) throw new Exception("test isolation failed");
        int passed = 0;
        void Check(bool condition, string name)
        {
            if (!condition) throw new Exception(name);
            passed++;
        }
        async Task Reject(string code, Func<Task> action)
        {
            try { await action(); throw new Exception("expected " + code); }
            catch (ManagementError e) { Check(e.Message == code, "unexpected error " + e.Message + " vs " + code); }
        }
        string Put(string dir, string name, string body)
        {
            Directory.CreateDirectory(dir);
            string path = Path.Combine(dir, "SKILL.md");
            File.WriteAllText(path, $"---\nname: {name}\ndescription: Local preview fixture\n---\n{body}");
            return path;
        }
        var work = Directory.CreateDirectory(Path.Combine(root, "工作目录")).FullName;
        Directory.CreateDirectory(Path.Combine(work, ".git"));
        var repo = Path.Combine(root, "source");
        var src = Path.Combine(repo, "one");
        var single = Put(src, "lh-verify", "first");
        var other = Put(Path.Combine(repo, "two"), "lh-another", "other");
        Directory.CreateDirectory(Path.Combine(src, "emptydir"));
        File.WriteAllBytes(Path.Combine(src, "b.bin"), [3, 2, 1, 0]);
        var data = Path.Combine(root, "data");
        var manager = new SkillManager(data);
        var zip = Path.Combine(root, "demo.zip");
        ZipFile.CreateFromDirectory(repo, zip);
        var scan = await Inspector.Scan(work, null);
        var pack = await manager.Import(zip);
        Check(pack.Choices.Length == 2, "two zip entries");
        var plan = manager.Preview(scan, "install", [], pack.Id, [0, 1]);
        string path = plan.Items[0].File;
        var folder = Path.GetDirectoryName(path)!;
        var bin = Path.Combine(folder, "b.bin");
        Check(path == Path.Combine(home, "skills", "lh-verify", "SKILL.md") && !Directory.Exists(folder), "dry run");
        manager.Reset();
        await Reject("stale", () => manager.Apply(scan, plan.Id));
        async Task<Outcome[]> Commit(Plan p)
        {
            Check(p.Items.All(i => i.File.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)), "scope");
            var done = await manager.Apply(scan, p.Id);
            scan = done.Scan;
            foreach (var item in done.Items)
                Check(item.Error == null || scan.Client == null && item.Error == "stateUnknown", "apply " + p.Operation + " " + item.Error);
            return done.Items;
        }
        pack = await manager.Import(zip);
        await Commit(manager.Preview(scan, "install", [], pack.Id, [0, 1]));
        Check(File.ReadAllText(path).EndsWith("first") && File.Exists(bin) && Directory.Exists(Path.Combine(folder, "emptydir")), "zip payload");
        Check(manager.Source(path)?.Source == zip, "source receipt");
        pack = await manager.Import(zip);
        await Reject("conflict", () => Task.FromResult(manager.Preview(scan, "install", [], pack.Id, [0])));
        await Reject("identity", () => Task.FromResult(manager.Preview(scan, "update", [path], pack.Id, [1])));
        await Reject("same", () => Task.FromResult(manager.Preview(scan, "update", [path], pack.Id, [0])));
        plan = manager.Preview(scan, "uninstall", [path]);
        File.AppendAllText(path, " local");
        await Reject("stale", () => manager.Apply(scan, plan.Id));
        Check(File.ReadAllText(path).EndsWith("local"), "kept edit");
        // The first scan can grow stale even before the preview dialog opens.
        await Reject("stale", () => Task.FromResult(manager.Preview(scan, "backup", [path])));
        Put(folder, "lh-replacement", "a different skill");
        foreach (var op in new[] { "uninstall", "backup", "disable" })
            await Reject("stale", () => Task.FromResult(manager.Preview(scan, op, [path])));
        await Reject("stale", () => Task.FromResult(manager.Preview(scan, "update", [path], pack.Id, [0])));
        Check(manager.List().Items.Count == 0 && File.ReadAllText(path).Contains("lh-replacement"), "no stale write or mislabeled backup");
        Put(folder, "lh-verify", "first local");
        scan = await Inspector.Scan(work, null);
        File.WriteAllBytes(bin, [9, 2, 1, 0]);
        Put(src, "lh-verify", "second");
        pack = await manager.Import(single);
        plan = manager.Preview(scan, "update", [path], pack.Id, [0]);
        Check(plan.Items[0].LocalEdits && plan.Items[0].Changed.Length == 1 && plan.Items[0].Removed.Length == 0, "update diff");
        var outcome = await Commit(plan);
        var original = outcome[0].BackupId!;
        Check(File.ReadAllText(path).EndsWith("second") && File.ReadAllBytes(bin).Length == 4, "keep companions");
        manager = new SkillManager(data);
        pack = await manager.Import(src);
        plan = manager.Preview(scan, "update", [path], pack.Id, [0]);
        Check(plan.Items.Single().LocalEdits && plan.Items.Single().Changed.SequenceEqual(["b.bin"]), "single update preserved companion warning across restart");
        File.Delete(Path.Combine(src, "b.bin"));
        File.WriteAllText(Path.Combine(src, "third.txt"), "third");
        pack = await manager.Import(src);
        plan = manager.Preview(scan, "update", [path], pack.Id, [0]);
        Check(plan.Items[0].Removed.Single() == "b.bin" && plan.Items[0].Added.Single() == "third.txt", "folder diff");
        Check(plan.Items.Single().LocalEdits, "removing locally edited files warns too");
        await Commit(plan);
        Check(!File.Exists(bin), "removed as previewed");
        Check(!manager.Preview(scan, "backup", [path]).Items.Single().LocalEdits, "full install establishes a new baseline");
        await Commit(manager.Preview(scan, "backup", [path]));
        await Commit(manager.Preview(scan, "uninstall", [path]));
        Check(!Directory.Exists(folder) && manager.List().Items.Count == 4, "four backups");
        // Version 0.2.0 stored neither stateOnly nor a separate companion digest.
        var originalMeta = Path.Combine(manager.List().Folder, original + ".json");
        var legacy = JsonNode.Parse(File.ReadAllText(originalMeta))!.AsObject();
        legacy.Remove("stateOnly");
        legacy["origin"]!.AsObject().Remove("companionDigest");
        File.WriteAllText(originalMeta, legacy.ToJsonString());
        manager = new SkillManager(data);
        Check(manager.List().Items.Single(b => b.Id == original) is { StateOnly: false, Origin.CompanionDigest: null }, "read v0.2.0 file backup");
        await Commit(manager.Preview(scan, "restore", [], backupId: original));
        Check(File.ReadAllText(path).EndsWith("first local") && File.ReadAllBytes(bin)[2] == 1, "cold restore");
        var originFiles = Directory.GetFiles(Path.Combine(data, "origins"), "*.json");
        var origin = originFiles.Single(f => File.ReadAllText(f).Contains("\"entry\":\"one\""));
        Check(manager.Preview(scan, "backup", [path]).Items.Single().CompanionsUnverified, "legacy mismatched receipt requires review");
        File.WriteAllText(origin, "{");
        Check(manager.Source(path) == null, "damaged receipt is optional");
        var restore = manager.Preview(scan, "restore", [], backupId: original);
        Check(restore.Items.Single().OriginInvalid, "damaged receipt shown before restore");
        await Commit(restore);
        Check(manager.Source(path)?.Source == zip, "recover source from backup despite corrupted receipt");
        Check(manager.List().Items.Count == 5, "saved prior version on restore");
        Check(Directory.GetFiles(Path.Combine(data, "origins"), "*.invalid-*").Length == 1, "saved broken receipt separately");
        legacy["origin"] = 12;
        File.WriteAllText(originalMeta, legacy.ToJsonString());
        Check(manager.List().Items.Single(b => b.Id == original).Origin == null, "ignore malformed optional backup origin");
        Check(manager.Preview(scan, "restore", [], backupId: original).Items.Single().File == path, "validated ZIP still usable");
        File.WriteAllText(origin, "{\"source\":false}");
        foreach (var op in new[] { "backup", "uninstall" })
            Check(manager.Preview(scan, op, [path]).Items.Single().OriginInvalid, $"damaged receipt permits {op}");
        await Commit(manager.Preview(scan, "backup", [path]));
        Check(File.ReadAllText(origin).Contains("false"), "backup does not alter receipt");
        File.WriteAllText(Path.Combine(manager.List().Folder, original + ".zip"), "bad backup");
        await Reject("backup", () => Task.FromResult(manager.Preview(scan, "restore", [], backupId: original)));
        Check(!SkillManager.Allowed(work, Path.Combine(home, "skills", ".system", "x", "SKILL.md")) && !SkillManager.Allowed(work, other), "protected roots");
        foreach (var entry in new[] { "../escape", "/absolute", "C:/other", "x:s", "a/b.", "COM1", "Z/../a" })
        {
            var bad = Path.Combine(root, Guid.NewGuid() + ".zip");
            using (var archive = ZipFile.Open(bad, ZipArchiveMode.Create)) archive.CreateEntry(entry);
            await Reject("unsafe", () => manager.Import(bad));
        }
        File.WriteAllText(other, File.ReadAllText(other), new System.Text.UTF8Encoding(true));
        pack = await manager.Import(other);
        plan = manager.Preview(scan, "install", [], pack.Id, [0], "project");
        var projectPath = plan.Items.Single().File;
        Check(projectPath.StartsWith(work) && plan.Items[0].Duplicate, "scope and duplicate warning");
        await Commit(plan);
        Check(plan.Items.Single().Normalized && File.ReadAllBytes(other)[0] == 0xef && File.ReadAllBytes(projectPath)[0] == 45, "BOM fixed in imported copy only");
        await Commit(manager.Preview(scan, "uninstall", [projectPath]));
        await Reject("github", () => manager.Import("https://github.com.evil.invalid/org/test"));
        var gitDir = Path.Combine(home, "skills", "lh-git");
        string gitPath = Put(gitDir, "lh-git", "managed elsewhere");
        string marker = Path.Combine(gitDir, ".git");
        scan = await Inspector.Scan(work, null);
        plan = manager.Preview(scan, "uninstall", [gitPath]);
        File.WriteAllText(marker, "gitdir: ../metadata");
        await Reject("git", () => manager.Apply(scan, plan.Id));
        scan = await Inspector.Scan(work, null);
        Check(scan.Items.Single(x => x.File == gitPath) is { Manageable: false, Switchable: false, Restriction: "git" }, "Git worktree marker requires a client to switch");
        File.Delete(marker);
        Directory.CreateDirectory(marker);
        File.WriteAllText(Path.Combine(marker, "HEAD"), "ref: refs/heads/main\n");
        scan = await Inspector.Scan(work, null);
        Check(!scan.Items.Single(x => x.File == gitPath).Manageable, "Git protected at scan");
        foreach (var op in new[] { "uninstall", "backup" })
            await Reject("protected", () => Task.FromResult(manager.Preview(scan, op, [gitPath])));
        if (github)
        {
            var gh = await manager.Import("https://github.com/anthropics/skills/tree/main/skills/algorithmic-art");
            Check(gh.Choices.Any(x => x.Name == "algorithmic-art"), "GitHub public skill");
            Console.WriteLine($"GitHub preview, {gh.Choices.Length} candidate(s)");
        }
        if (native)
        {
            var clients = await Codex.Clients();
            Check(clients.Length > 0, "Codex installed");
            foreach (var client in clients)
            {
                var hello = await Codex.Query(client, work);
                Check(hello.Home == home && hello.Skills.Any(s => s.Path == path && s.Enabled), "isolated real Codex");
                scan = await Inspector.Scan(work, client);
                var files = new[] { path, Path.Combine(home, "skills", "lh-another", "SKILL.md") };
                await Commit(manager.Preview(scan, "disable", files));
                Check(scan.Items.Count(x => files.Contains(x.File) && x.Enabled == false) == 2, "batch disabled");
                var off = (await Commit(manager.Preview(scan, "backup", [path])))[0].BackupId!;
                await Commit(manager.Preview(scan, "enable", files));
                Check(scan.Items.Count(x => files.Contains(x.File) && x.Enabled == true) == 2, "batch enabled");
                await Commit(manager.Preview(scan, "restore", [], backupId: off));
                Check(scan.Items.Single(x => x.File == path).Enabled == false, "restored disabled");
                await Commit(manager.Preview(scan, "enable", [path]));
                var git = scan.Items.Single(x => x.File == gitPath);
                Check(!git.Manageable && git.Enabled == true, "listed, no file actions");
                var gitOff = (await Commit(manager.Preview(scan, "disable", [gitPath])))[0].BackupId!;
                Check(scan.Items.Single(x => x.File == gitPath).Enabled == false, "Git switch off");
                Check(manager.List().Items.Single(b => b.Id == gitOff).Count == 0, "saved state only");
                Check(!File.Exists(Path.Combine(manager.List().Folder, gitOff + ".zip")), "no sources archived for switch-only backup");
                File.AppendAllText(gitPath, " changed");
                scan = await Inspector.Scan(work, client);
                await Reject("stateMismatch", () => Task.FromResult(manager.Preview(scan, "restore", [], backupId: gitOff)));
                Put(gitDir, "lh-git", "managed elsewhere");
                scan = await Inspector.Scan(work, client);
                await Commit(manager.Preview(scan, "restore", [], backupId: gitOff));
                Check(scan.Items.Single(x => x.File == gitPath).Enabled == true, "Git switch restored");
                Check(File.ReadAllText(Path.Combine(marker, "HEAD")) == "ref: refs/heads/main\n" && File.ReadAllText(gitPath).EndsWith("managed elsewhere"), "Git worktree untouched");
                Console.WriteLine($"PASS {client.Kind} {client.Version} real switch and restore");
            }
            await Task.Delay(1200);
        }
        Console.WriteLine($"PASS {passed} management checks");
    }
}