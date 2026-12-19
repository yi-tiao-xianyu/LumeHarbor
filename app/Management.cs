using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using static LumeHarbor.Package;

namespace LumeHarbor;

public sealed record Backup(string Id, string Name, string File, DateTimeOffset Time, string Reason,
    int Count, long Bytes, string Digest, bool? Enabled, SourceInfo? Origin, bool StateOnly = false);
public sealed record BackupList(List<Backup> Items, int Invalid, string Folder);
public sealed record PreviewItem(string Name, string File, bool? Enabled, bool? Desired, int Count, long Bytes,
    string[] Added, string[] Changed, string[] Removed, bool LocalEdits, bool Nested, bool Duplicate, bool SaveFirst, bool Normalized,
    bool StateOnly, bool OriginInvalid, bool CompanionsUnverified);
public sealed record Plan(string Id, string Operation, PreviewItem[] Items);
public sealed record Outcome(string Name, string File, string? Error, string? BackupId);
public sealed record Completed(Outcome[] Items, Inspection Scan);

public sealed class SkillManager(string dataRoot)
{
    readonly string vault = Path.Combine(dataRoot, "backups");
    readonly string origins = Path.Combine(dataRoot, "origins");
    Package? sourceTree;
    Bundle? bundle;
    Plan? pending;
    Inspection? basis;
    readonly List<Change> changes = [];
    sealed record Change(PreviewItem Info, string? Before, Package? After, SourceInfo? Origin, SourceInfo? Previous);
    static string Token() => Guid.NewGuid().ToString("N");
    static string Entry(string dir) => Path.Combine(dir, "SKILL.md");
    static string Parent(string file) => Path.GetDirectoryName(file)!;

    static IEnumerable<string> Roots(string cwd)
    {
        yield return Path.Combine(Codex.LocalHome, "skills");
        yield return Path.Combine(Codex.Home, ".agents", "skills");
        var project = new DirectoryInfo(cwd);
        var roots = new List<string>();
        for (var p = project; p != null; p = p.Parent)
        {
            roots.Add(Path.Combine(p.FullName, ".agents", "skills"));
            roots.Add(Path.Combine(p.FullName, ".codex", "skills"));
            if (Path.Exists(Path.Combine(p.FullName, ".git"))) break;
            if (p.Parent == null) roots = roots.Take(2).ToList();
        }
        foreach (var root in roots) yield return root;
    }

    // Operate on complete, independently owned skill directories only.
    public static bool Allowed(string cwd, string file)
    {
        try
        {
            if (!Eq.Equals(Path.GetFileName(file), "SKILL.md")) return false;
            var dir = Parent(file);
            if (dir == null || dir.StartsWith(@"\\") || !Path.IsPathFullyQualified(file)) return false;
            foreach (var root in Roots(cwd))
            {
                if (!dir.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) continue;
                var relative = Path.GetRelativePath(root, dir);
                foreach (var part in relative.Split(Path.DirectorySeparatorChar))
                {
                    if (part.StartsWith('.')) return false;
                    Segment(part);
                }
                for (var p = Parent(dir); p != null && !Eq.Equals(p, root); p = Parent(p))
                    if (File.Exists(Entry(p))) return false;
                SafePath(file);
                return true;
            }
        }
        catch (Exception e) when (e is IOException or ManagementError or ArgumentException or UnauthorizedAccessException) { }
        return false;
    }

    string Receipt(string file) => Path.Combine(origins, Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(file.ToUpperInvariant()))) + ".json");
    static bool IsDigest(string? value) => value is { Length: 64 } && value.All(char.IsAsciiHexDigit);

    // A source is an optional hint for the next update. It is never authority
    // for a target path, for backup integrity, or for permission to overwrite.
    static SourceInfo? ParseOrigin(JsonNode? node)
    {
        try
        {
            var info = node?.Deserialize<SourceInfo>(Storage.Json);
            return info != null && !string.IsNullOrWhiteSpace(info.Source) && info.Entry != null &&
                IsDigest(info.Digest) && (info.CompanionDigest == null || IsDigest(info.CompanionDigest)) ? info : null;
        }
        catch (JsonException) { return null; }
    }

    (SourceInfo? Value, bool Invalid) ReadOrigin(string file)
    {
        var path = Receipt(file);
        SafePath(path);
        if (!File.Exists(path)) return (null, false);
        try
        {
            if (new FileInfo(path).Length > 512 * 1024) return (null, true);
            var info = ParseOrigin(JsonNode.Parse(File.ReadAllBytes(path)));
            return (info, info == null);
        }
        catch (Exception e) when (e is JsonException or IOException or UnauthorizedAccessException or ArgumentException)
        { return (null, true); }
    }

    public SourceInfo? Source(string file) => ReadOrigin(file).Value;
    void Remember(string file, SourceInfo? info)
    {
        var path = Receipt(file);
        SafePath(path);
        if (ReadOrigin(file).Invalid && File.Exists(path))
            File.Move(path, path + ".invalid-" + Token());
        if (info == null) { if (File.Exists(path)) File.Delete(path); return; }
        Directory.CreateDirectory(origins);
        string temp = path + "." + Token();
        File.WriteAllText(temp, JsonSerializer.Serialize(info, Storage.Json));
        File.Move(temp, path, true);
    }

    string BackupPath(string id, string ext)
    {
        if (!Guid.TryParseExact(id, "N", out _)) throw new ManagementError("backup");
        var path = Path.Combine(vault, id + ext);
        SafePath(path);
        return path;
    }
    Backup Metadata(string id)
    {
        var path = BackupPath(id, ".json");
        try
        {
            if (new FileInfo(path).Length > 1024 * 1024 || JsonNode.Parse(File.ReadAllBytes(path)) is not JsonObject node)
                throw new ManagementError("backup");
            node.Remove("origin", out var origin);
            var item = node.Deserialize<Backup>(Storage.Json);
            if (item == null || item.Id != id || !IsDigest(item.Digest) || string.IsNullOrWhiteSpace(item.File) ||
                string.IsNullOrWhiteSpace(item.Name) || (item.StateOnly
                    ? item.Count != 0 || item.Enabled == null || item.Bytes != 0
                    : !File.Exists(BackupPath(id, ".zip"))))
                throw new ManagementError("backup");
            return item with { Origin = ParseOrigin(origin) };
        }
        catch (Exception ex) when (ex is IOException or JsonException or ArgumentException)
        { throw new ManagementError("backup"); }
    }
    public BackupList List()
    {
        var records = new List<Backup>();
        int invalid = 0;
        SafePath(vault);
        if (Directory.Exists(vault))
            foreach (var file in Directory.EnumerateFiles(vault, "*.json"))
            {
                try { records.Add(Metadata(Path.GetFileNameWithoutExtension(file))); }
                catch (Exception e) when (e is IOException or ManagementError or JsonException or UnauthorizedAccessException) { invalid++; }
            }
        return new(records.OrderByDescending(b => b.Time).ToList(), invalid, vault);
    }
    Package Recover(Backup backup)
    {
        try
        {
            using var stream = File.OpenRead(BackupPath(backup.Id, ".zip"));
            var tree = Package.Archive(stream);
            if (tree.Digest == backup.Digest && tree.Paths.Contains("SKILL.md", Eq)) return tree;
        }
        catch (Exception e) when (e is IOException or InvalidDataException or ManagementError) { }
        throw new ManagementError("backup");
    }
    string Save(Change change, Package tree, string reason)
    {
        string id = Token();
        var info = change.Info;
        var meta = new Backup(id, info.Name, info.File, DateTimeOffset.Now, reason,
            info.StateOnly ? 0 : tree.Count, info.StateOnly ? 0 : tree.Size,
            info.StateOnly ? tree.EntryDigest : tree.Digest, info.Enabled, change.Previous, info.StateOnly);
        SafePath(vault);
        Directory.CreateDirectory(vault);
        if (!info.StateOnly)
        {
            tree.WriteZip(BackupPath(id, ".zip"));
            _ = Recover(meta);
        }
        var temp = BackupPath(id, ".tmp");
        File.WriteAllText(temp, JsonSerializer.Serialize(meta, Storage.Json));
        File.Move(temp, BackupPath(id, ".json"));
        if (Metadata(id) != meta) throw new ManagementError("backup");
        return id;
    }
    public void Reset()
    {
        sourceTree = null; bundle = null; pending = null; basis = null; changes.Clear();
    }

    public async Task<Bundle> Import(string source, CancellationToken cancel = default)
    {
        Reset();
        source = source.Trim().Trim('"').Replace('/', Path.DirectorySeparatorChar);
        if (source.StartsWith("https:", StringComparison.OrdinalIgnoreCase)) source = source.Replace('\\', '/');
        var (tree, single) = await Package.Load(source, cancel);
        var choices = tree.Choices();
        sourceTree = tree;
        return bundle = new(Token(), source, single, choices);
    }

    public Plan Preview(Inspection scan, string operation, string[] files, string sourceId = "", int[]? selected = null,
        string scope = "user", string backupId = "")
    {
        pending = null; basis = null; changes.Clear();
        if (operation is not ("install" or "update" or "enable" or "disable" or "backup" or "uninstall" or "restore"))
            throw new ManagementError("invalid");
        var active = scan.Items.ToDictionary(x => x.File, Eq);
        long total = 0;
        void Prepare(string name, string file, Package? after, SourceInfo? origin, bool? desired, bool single = false, bool normalized = false, string? restoreEntryDigest = null)
        {
            if (!Allowed(scan.Dir, file)) throw new ManagementError("protected");
            if (changes.Any(c => Eq.Equals(c.Info.File, file))) throw new ManagementError("conflict");
            string dir = Parent(file);
            active.TryGetValue(file, out var skill);
            bool toggle = operation is "enable" or "disable";
            bool stateOnly = restoreEntryDigest != null || toggle && skill is { Manageable: false };
            if (stateOnly && (skill?.Switchable != true || scan.Client == null)) throw new ManagementError("unlisted");
            if (skill != null && !skill.Manageable && !stateOnly) throw new ManagementError("protected");
            if (operation == "restore" && skill != null && !Eq.Equals(skill.Name, name)) throw new ManagementError("identity");
            if (operation == "install" && Path.Exists(dir)) throw new ManagementError("conflict");
            if (Path.Exists(dir) && (!File.Exists(file) || skill == null)) throw new ManagementError("conflict");
            if (operation is not ("install" or "restore") && skill == null) throw new ManagementError("stale");
            var before = stateOnly ? EntryOnly(file) : Directory.Exists(dir) ? DirectoryTree(dir) : null;
            // Protect both intervals: inventory -> preview and preview -> commit.
            // Compare the bytes we just captured, not a second read of the same path.
            if ((before != null) != (skill != null) || before != null &&
                (!IsDigest(skill!.Digest) || before.EntryDigest != skill.Digest))
                throw new ManagementError("stale");
            if (restoreEntryDigest != null && before?.EntryDigest != restoreEntryDigest)
                throw new ManagementError("stateMismatch");
            var previous = stateOnly ? default : ReadOrigin(file);
            var receipt = previous.Value;
            if (single && before != null && after != null) after = before.ReplaceEntry(after);
            var beforeHash = before?.Digest;
            // v0.2 receipts tracked the full package only. A receipt for a single
            // file cannot establish whether the sibling files match their source.
            string? companions = receipt?.CompanionDigest;
            if (companions == null && before != null && receipt != null && receipt.Digest == beforeHash &&
                !Eq.Equals(Path.GetFileName(receipt.Source), "SKILL.md"))
                companions = before.CompanionDigest;
            bool uncertain = !stateOnly && before is { Count: > 1 } && companions == null;
            bool localEdits = before != null && receipt != null &&
                (beforeHash != receipt.Digest || companions != null && before.CompanionDigest != companions);
            if (operation == "update" && after?.Digest == beforeHash) throw new ManagementError("same");
            if (toggle || stateOnly)
            {
                if (skill?.Switchable != true || skill.Enabled == null || scan.Client == null || scan.Failure != null) throw new ManagementError("unlisted");
                if (desired == skill.Enabled) return;
            }
            if (operation is "install" or "update" && origin != null)
                origin = origin with
                {
                    Digest = after!.Digest,
                    CompanionDigest = single && before != null && (before.Count > 1 || companions != null)
                        ? companions : after.CompanionDigest
                };
            var oldPaths = before?.Paths ?? [];
            var newPaths = after?.Paths ?? (operation == "uninstall" ? [] : oldPaths);
            var payload = after ?? before ?? throw new ManagementError("stale");
            total += payload.Size + (after == null ? 0 : before?.Size ?? 0);
            if (total > MaxBytes * (after == null ? 12L : 2L) || changes.Count >= 512) throw new ManagementError("limit");
            var info = new PreviewItem(name, file, skill?.Enabled, desired, stateOnly ? 0 : payload.Count, stateOnly ? 0 : payload.Size,
                newPaths.Except(oldPaths, Eq).ToArray(), after != null && before != null ? after.Changed(before) : [],
                oldPaths.Except(newPaths, Eq).ToArray(), localEdits,
                before?.ExtraSkills == true || after?.ExtraSkills == true,
                scan.Items.Any(s => Eq.Equals(s.Name, name) && !Eq.Equals(s.File, file)), before != null, normalized,
                stateOnly, previous.Invalid, uncertain);
            changes.Add(new(info, beforeHash, after, origin, receipt));
        }

        if (operation is "install" or "update")
        {
            if (bundle == null || sourceTree == null || bundle.Id != sourceId || selected == null || selected.Length == 0 ||
                (operation == "update" && (files.Length != 1 || selected.Length != 1))) throw new ManagementError("stale");
            foreach (int index in selected)
            {
                if (index < 0 || index >= bundle.Choices.Length) throw new ManagementError("stale");
                var candidate = bundle.Choices[index];
                string file;
                if (operation == "update")
                {
                    file = files[0];
                    if (!active.TryGetValue(file, out var existing) || !Eq.Equals(existing.Name, candidate.Name))
                        throw new ManagementError("identity");
                }
                else
                {
                    Segment(candidate.Name);
                    string root = scope == "project" ? Path.Combine(scan.Dir, ".agents", "skills") : Path.Combine(Codex.LocalHome, "skills");
                    file = Entry(Path.Combine(root, candidate.Name));
                }
                var payload = sourceTree.Extract(candidate.Entry);
                bool normalized = payload.NormalizeEntryHeaders();
                Prepare(candidate.Name, file, payload, new(bundle.Source, candidate.Entry, ""), null, bundle.Single, normalized);
            }
        }
        else if (operation == "restore")
        {
            var backup = Metadata(backupId);
            if (backup.StateOnly)
                Prepare(backup.Name, backup.File, null, null, backup.Enabled, restoreEntryDigest: backup.Digest);
            else
                Prepare(backup.Name, backup.File, Recover(backup), backup.Origin, backup.Enabled);
        }
        else foreach (var file in files.Distinct(Eq))
        {
            if (!active.TryGetValue(file, out var skill)) throw new ManagementError("stale");
            Prepare(skill.Name, file, null, null, operation is "enable" or "disable" ? operation == "enable" : null);
        }
        if (changes.Count == 0) throw new ManagementError("same");
        basis = scan;
        return pending = new(Token(), operation, changes.Select(c => c.Info).ToArray());
    }

    static Package? ReadCurrent(string cwd, Change c)
    {
        var file = c.Info.File;
        if (!Allowed(cwd, file)) throw new ManagementError("protected");
        var dir = Parent(file);
        var before = c.Info.StateOnly ? EntryOnly(file) : Directory.Exists(dir) ? DirectoryTree(dir) : null;
        if (before?.Digest != c.Before || File.Exists(dir)) throw new ManagementError("stale");
        return before;
    }

    // A scratch directory is always outside the skill search root, on its own volume.
    static string Stage(string cwd, string destination)
    {
        var root = Roots(cwd).First(r => destination.StartsWith(r + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase));
        string stage = Path.Combine(Parent(root), ".lumeharbor-" + Token());
        SafePath(stage);
        if (Path.Exists(stage)) throw new ManagementError("conflict");
        Directory.CreateDirectory(stage);
        return stage;
    }

    static void Discard(string stage, string part, string? expected)
    {
        var folder = Path.Combine(stage, part);
        if (expected == null || !Directory.Exists(folder)) return;
        if (!Path.GetFileName(stage).StartsWith(".lumeharbor-", StringComparison.Ordinal) ||
            !Eq.Equals(Parent(Path.GetFullPath(folder)), stage) || DirectoryTree(folder).Digest != expected)
            throw new ManagementError("cleanup");
        Directory.Delete(folder, true);
    }

    static async Task<bool> Switch(Inspection scan, string file, bool enabled)
    {
        var result = await Codex.Query(scan.Client, scan.Dir, default, file, enabled);
        return result.Failure == null && result.Skills.Any(x => Eq.Equals(x.Path, file) && x.Enabled == enabled);
    }

    async Task<Outcome> ApplyOne(Inspection scan, string operation, Change change)
    {
        var info = change.Info;
        string? backup = null, stage = null, error = null;
        var dest = Parent(info.File);
        bool moved = false, replaced = false, receiptTouched = false, switched = false;
        bool? original = info.Enabled;
        try
        {
            var before = ReadCurrent(scan.Dir, change);
            if (before != null) backup = Save(change, before, operation);
            if (info.StateOnly || operation is "enable" or "disable")
            {
                ReadCurrent(scan.Dir, change);
                switched = true;
                if (!await Switch(scan, info.File, info.Desired!.Value)) throw new ManagementError("toggle");
            }
            else if (operation != "backup")
            {
                stage = Stage(scan.Dir, dest);
                var next = Path.Combine(stage, "new");
                var previous = Path.Combine(stage, "previous");
                if (change.After != null)
                {
                    change.After.Materialize(next);
                    if (DirectoryTree(next).Digest != change.After.Digest) throw new ManagementError("verify");
                }
                ReadCurrent(scan.Dir, change);
                if (before != null)
                {
                    Directory.Move(dest, previous);
                    moved = true;
                    if (DirectoryTree(previous).Digest != change.Before) throw new ManagementError("stale");
                }
                if (change.After != null)
                {
                    Directory.CreateDirectory(Parent(dest));
                    Directory.Move(next, dest);
                    replaced = true;
                    if (DirectoryTree(dest).Digest != change.After.Digest) throw new ManagementError("verify");
                }
                receiptTouched = true;
                Remember(info.File, change.Origin);
                if (info.Desired is bool desired)
                {
                    var query = await Codex.Query(scan.Client, scan.Dir);
                    var now = query.Skills.FirstOrDefault(s => Eq.Equals(s.Path, info.File));
                    if (now == null) error = "stateUnknown";
                    else if (now.Enabled != desired)
                    {
                        original = now.Enabled;
                        switched = true;
                        if (!await Switch(scan, info.File, desired)) throw new ManagementError("toggle");
                    }
                }
            }
        }
        catch (Exception ex)
        {
            error = ex is ManagementError e ? e.Message : ex is UnauthorizedAccessException ? "access" : "io";
            try
            {
                bool switchOk = !switched || original == null || await Switch(scan, info.File, original.Value);
                if (replaced)
                {
                    if (DirectoryTree(dest).Digest != change.After!.Digest) throw new ManagementError("stale");
                    Directory.Move(dest, Path.Combine(stage!, "new"));
                }
                if (moved) Directory.Move(Path.Combine(stage!, "previous"), dest);
                if (receiptTouched) Remember(info.File, change.Previous);
                if (!switchOk) error = "rollback";
            }
            catch (Exception) { error = "rollback"; }
        }
        if (stage != null && error != "rollback")
        {
            try
            {
                Discard(stage, "previous", change.Before);
                Discard(stage, "new", change.After?.Digest);
                Directory.Delete(stage);
            }
            catch (Exception) { error ??= "cleanup"; }
        }
        return new(info.Name, info.File, error, backup);
    }

    public async Task<Completed> Apply(Inspection scan, string token, IProgress<int>? progress = null)
    {
        if (pending == null || pending.Id != token || !ReferenceEquals(basis, scan)) throw new ManagementError("stale");
        var plan = pending;
        pending = null;
        try
        {
            SafePath(dataRoot);
            Directory.CreateDirectory(dataRoot);
            using var exclusive = File.Open(Path.Combine(dataRoot, "manage.lock"), FileMode.OpenOrCreate, FileAccess.Write, FileShare.None);
            if (scan.Client != null && scan.Failure == null)
            {
                var latest = await Codex.Query(scan.Client, scan.Dir);
                if (latest.Failure != null) throw new ManagementError("unlisted");
                if (latest.Home != null && !Eq.Equals(Path.TrimEndingDirectorySeparator(latest.Home.Replace(@"\\?\", "")), Path.TrimEndingDirectorySeparator(Codex.LocalHome)))
                    throw new ManagementError("home");
                foreach (var c in changes)
                {
                    var current = latest.Skills.FirstOrDefault(x => Eq.Equals(x.Path, c.Info.File));
                    if (current?.Enabled != c.Info.Enabled || current != null && !Eq.Equals(current.Name, c.Info.Name))
                        throw new ManagementError("stale");
                }
            }
            foreach (var c in changes) ReadCurrent(scan.Dir, c);
            List<Outcome> results = [];
            foreach (var c in changes)
            {
                progress?.Report(results.Count + 1);
                results.Add(await ApplyOne(scan, plan.Operation, c));
            }
            var fresh = await Inspector.Scan(scan.Dir, scan.Client);
            for (int i = 0; i < results.Count; i++)
            {
                var result = results[i];
                if (result.Error != null || plan.Operation == "backup") continue;
                var skill = fresh.Items.FirstOrDefault(s => Eq.Equals(s.File, result.File));
                string? fault = plan.Operation == "uninstall" ? skill == null ? null : "verify" :
                    skill?.Local != true ? "verify" : skill.Enabled == null ? "stateUnknown" :
                    plan.Items[i].Desired is bool expected && skill.Enabled != expected ? "stateUnknown" : null;
                if (fault != null) results[i] = result with { Error = fault };
            }
            return new(results.ToArray(), fresh);
        }
        finally { Reset(); }
    }
}