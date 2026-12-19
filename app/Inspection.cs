using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using YamlDotNet.Core;
using YamlDotNet.Core.Events;

namespace LumeHarbor;

public sealed class Skill
{
    public string File { get; init; } = "";
    public string Name { get; set; } = "";
    public string Title { get; set; } = "";
    public string Scope { get; set; } = "other";
    public string Digest { get; set; } = "";
    public long Bytes { get; set; }
    public List<string> Missing { get; init; } = [];
    public bool Local { get; set; }
    public bool Manageable { get; set; }
    public bool Switchable { get; set; }
    public string? Restriction { get; set; }
    public bool? Enabled { get; set; }
    public List<string> Flags { get; init; } = [];
    public void Flag(string f) { if (!Flags.Contains(f)) Flags.Add(f); }
}

public sealed record Inspection(string Dir, DateTimeOffset Time, Client? Client, string? Failure,
    int Listed, int Errors, int Skipped, List<Skill> Items)
{
    public int Enabled => Items.Count(s => s.Enabled == true);
    public int Local => Items.Count(s => s.Local);
    public int Groups => Items.Where(s => s.Flags.Contains("duplicate")).Select(s => s.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count();
}

public static class Inspector
{
    private static readonly StringComparer Paths = StringComparer.OrdinalIgnoreCase;
    private const int FileLimit = 12000;
    private const int MaxRead = 4 * 1024 * 1024;
    private static readonly HashSet<string> Ignore = new(Paths) { ".git", "node_modules", ".venv", "__pycache__" };
    static bool Restricted(string path) => path.StartsWith(@"\\") || path.StartsWith("//");

    public static string Workspace(string input)
    {
        if (!Path.IsPathFullyQualified(input) || Restricted(input) || !Directory.Exists(input)) throw new DirectoryNotFoundException();
        return Path.TrimEndingDirectorySeparator(Path.GetFullPath(input));
    }

    public static async Task<Inspection> Scan(string path, Client? client, CancellationToken cancel = default)
    {
        string dir = Workspace(path);
        var catalog = await Codex.Query(client, dir, cancel);
        var home = catalog.Home;
        if (home == null || !Path.IsPathFullyQualified(home) || Restricted(home)) home = Codex.LocalHome;
        return Read(dir, client, catalog, home, Codex.Home, cancel);
    }

    public static Inspection Read(string dir, Client? client, Catalog catalog, string codexHome, string userHome, CancellationToken cancel = default)
    {
        int skipped = 0;
        var files = new Dictionary<string, Skill>(Paths);
        var roots = new Dictionary<string, string>(Paths)
        {
            [Path.Combine(codexHome, "skills")] = "user",
            [Path.Combine(userHome, ".agents", "skills")] = "user"
        };
        var project = new DirectoryInfo(dir);
        var ancestors = new List<DirectoryInfo>();
        for (var it = project; it != null; it = it.Parent)
        {
            ancestors.Add(it);
            if (Path.Exists(Path.Combine(it.FullName, ".git"))) break;
            if (it.Parent == null) ancestors = [project];
        }
        foreach (var folder in ancestors)
        {
            roots.TryAdd(Path.Combine(folder.FullName, ".agents", "skills"), "repo");
            roots.TryAdd(Path.Combine(folder.FullName, ".codex", "skills"), "repo");
        }

        Skill Get(string file)
        {
            if (!files.TryGetValue(file, out var s))
            {
                s = new Skill { File = file, Name = Path.GetFileName(Path.GetDirectoryName(file)) ?? "" };
                files.Add(file, s);
            }
            return s;
        }
        int visited = 0;
        void Walk(string folder, string scope, int depth)
        {
            cancel.ThrowIfCancellationRequested();
            if (Restricted(folder) || depth > 24 || ++visited > 30000 || files.Count >= FileLimit) { skipped++; return; }
            try
            {
                // Don't recurse into junctions or directory links; native discoveries can still be compared.
                var di = new DirectoryInfo(folder);
                if (di.Attributes.HasFlag(FileAttributes.ReparsePoint)) { skipped++; return; }
                foreach (var item in di.EnumerateFileSystemInfos())
                {
                    if (visited > 30000 || files.Count >= FileLimit) { skipped++; break; }
                    if (item is DirectoryInfo && !Ignore.Contains(item.Name))
                        Walk(item.FullName, scope, depth + 1);
                    else if (item is FileInfo && Paths.Equals(item.Name, "SKILL.md"))
                    {
                        var s = Get(item.FullName);
                        s.Scope = scope;
                        if (item.Name != "SKILL.md") s.Flag("case");
                    }
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { skipped++; }
        }
        foreach (var (root, scope) in roots)
            if (!Restricted(root) && Directory.Exists(root)) Walk(root, scope, 0);
        foreach (var native in catalog.Skills)
        {
            var s = Get(native.Path);
            s.Enabled = native.Enabled;
            s.Name = native.Name;
            s.Scope = native.Scope;
            if (!native.Enabled) s.Flag("disabled");
        }
        foreach (var issue in catalog.Errors)
            if (issue.Path.Length > 0) { var s = Get(issue.Path); s.Flag("error"); s.Flag(issue.Code); }
        var byFolder = files.Values.Select(s => Path.GetDirectoryName(s.File)!).ToHashSet(Paths);
        foreach (var s in files.Values)
        {
            cancel.ThrowIfCancellationRequested();
            InspectEntry(s);
            if (s.Local && s.Scope is "user" or "repo" or "project" && SkillManager.Allowed(dir, s.File))
            {
                s.Restriction = s.Digest.Length == 0 ? "entry" : s.Flags.Contains("stale") ? "stale" :
                    Package.FileRestriction(Path.GetDirectoryName(s.File)!);
                s.Manageable = s.Restriction == null;
                s.Switchable = s.Restriction is not ("entry" or "stale") && s.Enabled.HasValue && catalog.Failure == null && client != null;
            }
            if (catalog.Failure == null && s.Enabled == null && !s.Flags.Contains("error")) s.Flag("absent");
            var par = Directory.GetParent(Path.GetDirectoryName(s.File)!);
            for (; par != null; par = par.Parent)
                if (byFolder.Contains(par.FullName)) { s.Flag("nested"); break; }
        }
        foreach (var group in files.Values.Where(s => s.Name.Length > 0).GroupBy(s => s.Name, Paths).Where(g => g.Count() > 1))
        {
            bool different = group.Where(s => s.Digest != "").Select(s => s.Digest).Distinct().Count() > 1;
            foreach (var s in group)
            {
                s.Flag("duplicate"); if (different) s.Flag("changed");
            }
        }
        return new Inspection(dir, DateTimeOffset.Now, client, catalog.Failure, catalog.Skills.Count, catalog.Errors.Count,
            skipped, files.Values.OrderBy(s => s.Name, Paths).ThenBy(s => s.File, Paths).ToList());
    }

    internal static void InspectEntry(Skill s)
    {
        try
        {
            if (Restricted(s.File) || !Paths.Equals(Path.GetFileName(s.File), "SKILL.md")) { s.Flag("unreadable"); return; }
            var fi = new FileInfo(s.File);
            if (!fi.Exists || fi.Attributes.HasFlag(FileAttributes.ReparsePoint)) { s.Flag("unreadable"); return; }
            s.Local = true; s.Bytes = fi.Length;
            if (s.Bytes > MaxRead) { s.Flag("large"); return; }
            using var stream = fi.Open(FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            byte[] bytes = new byte[s.Bytes]; stream.ReadExactly(bytes);
            InspectBytes(s, bytes, fi.DirectoryName!);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { s.Flag("unreadable"); }
    }

    internal static void InspectBytes(Skill s, byte[] bytes, string? folder = null)
    {
        try
        {
            if (bytes.Length > MaxRead) { s.Flag("large"); return; }
            s.Digest = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
            var raw = new UTF8Encoding(false, true).GetString(bytes).TrimStart('\uFEFF').TrimStart();
            using var reader = new StringReader(raw);
            if (reader.ReadLine()?.TrimEnd() != "---") { s.Flag("header"); return; }
            var head = new StringBuilder();
            string? line;
            while ((line = reader.ReadLine()) != null && line.TrimEnd() != "---")
            {
                if (head.Length + line.Length > 65536) { s.Flag("yaml"); return; }
                head.AppendLine(line);
            }
            if (line == null) { s.Flag("header"); return; }
            if (bytes.AsSpan().StartsWith(Encoding.UTF8.Preamble) && s.Flags.Remove("header")) s.Flag("bom");
            var meta = Header(head.ToString());
            if (!meta.TryGetValue("name", out var name) || string.IsNullOrWhiteSpace(name)) s.Flag("name");
            else if (s.Enabled == null) s.Name = name.Trim();
            else if (!Paths.Equals(s.Name, name.Trim()) && s.Scope is "repo" or "user" or "project") s.Flag("stale");
            if (!meta.TryGetValue("description", out var description) || string.IsNullOrWhiteSpace(description)) s.Flag("description");
            else s.Title = description.Trim()[..Math.Min(640, description.Trim().Length)];
            if (folder != null) CheckLinks(reader.ReadToEnd(), folder, s);
        }
        catch (YamlException) { s.Flag("yaml"); }
        catch (DecoderFallbackException) { s.Flag("encoding"); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { s.Flag("unreadable"); }
    }

    // Only scalar metadata is retained. No object construction, alias expansion or template evaluation.
    static Dictionary<string, string> Header(string text)
    {
        var result = new Dictionary<string, string>();
        var input = new Parser(new StringReader(text));
        input.Consume<StreamStart>(); input.Consume<DocumentStart>(); input.Consume<MappingStart>();
        while (!input.TryConsume<MappingEnd>(out _))
        {
            var key = input.Consume<Scalar>().Value;
            if (input.TryConsume<Scalar>(out var value))
            {
                if (!result.TryAdd(key, value.Value)) throw new YamlException("duplicate key");
            }
            else input.SkipThisAndNestedEvents();
        }
        input.Consume<DocumentEnd>(); input.Consume<StreamEnd>();
        return result;
    }

    private static readonly Regex Ref = new(@"\]\((?<link>(?:\./)?(?:scripts|references|assets|templates)/[^\s)#?]+)\)",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.NonBacktracking);
    static void CheckLinks(string body, string folder, Skill s)
    {
        foreach (Match m in Ref.Matches(body).Take(100))
        {
            string link = m.Groups["link"].Value;
            if (link.Length > 500 || link.Contains("..") || link.Contains(':') || link.Contains('\\')) continue;
            if (!Path.Exists(Path.Combine(folder, link))) { s.Flag("link"); if (!s.Missing.Contains(link)) s.Missing.Add(link); if (s.Missing.Count >= 8) return; }
        }
    }
}
