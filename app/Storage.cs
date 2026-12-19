using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace LumeHarbor;

public sealed class ReportExistsException : IOException { }
public record Snapshot(string Id, string Label, DateTimeOffset Time, string Dir, int Local, int Listed, int Errors, int Groups, string? Failure, string? Version);
public record Preferences(string Dir = "", string Lang = "zh", string Client = "");
public record State(List<Snapshot> Snapshots, int Invalid);
public class Storage(string root)
{
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly string folder = Path.Combine(root, "snapshots");
    private readonly string preferences = Path.Combine(root, "preferences.json");

    public Preferences Settings()
    {
        try { return JsonSerializer.Deserialize<Preferences>(File.ReadAllText(preferences), Json) ?? new(); }
        catch { return new(); }
    }
    public void Remember(Preferences settings)
    {
        Directory.CreateDirectory(root);
        var temp = Path.Combine(root, Guid.NewGuid().ToString("N") + ".tmp");
        File.WriteAllText(temp, JsonSerializer.Serialize(settings, Json));
        File.Move(temp, preferences, true);
    }

    string Filename(string id)
    {
        if (!Regex.IsMatch(id, @"\A[0-9a-f]{32}\z")) throw new InvalidDataException();
        return Path.Combine(folder, id + ".json");
    }
    public State List()
    {
        List<Snapshot> records = []; int invalid = 0;
        if (Directory.Exists(folder)) foreach (var f in Directory.EnumerateFiles(folder, "*.json"))
        {
            if (!Regex.IsMatch(Path.GetFileNameWithoutExtension(f), @"\A[0-9a-f]{32}\z")) continue;
            try
            {
                using var sr = File.OpenText(f);
                var meta = JsonSerializer.Deserialize<Snapshot>(sr.ReadLine()!, Json)!;
                if (Filename(meta.Id) != f) throw new InvalidDataException();
                records.Add(meta);
            }
            catch (Exception) { invalid++; }
        }
        return new State(records.OrderByDescending(s => s.Time).ToList(), invalid);
    }
    public Snapshot Save(Inspection scan, string label)
    {
        Directory.CreateDirectory(folder);
        var id = Guid.NewGuid().ToString("N");
        label = label.Trim();
        if (label.Length > 64) label = label[..64];
        var meta = new Snapshot(id, label, scan.Time, scan.Dir, scan.Local, scan.Listed, scan.Errors, scan.Groups, scan.Failure, scan.Client?.Version);
        string path = Filename(id);
        // Never persist the description, raw contents of skills, native messages or session data.
        using (var stream = new FileStream(path + ".tmp", FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            JsonSerializer.Serialize(stream, meta, Json);
            stream.WriteByte(10);
            JsonSerializer.Serialize(stream, scan with
            {
                Items = scan.Items.Select(s => new Skill
                {
                    File = s.File,
                    Name = s.Name,
                    Scope = s.Scope,
                    Bytes = s.Bytes,
                    Digest = s.Digest,
                    Enabled = s.Enabled,
                    Local = s.Local,
                    Flags = s.Flags
                }).ToList()
            }, Json);
        }
        File.Move(path + ".tmp", path);
        return meta;
    }
    public Inspection Load(string id)
    {
        string path = Filename(id);
        if (new FileInfo(path).Length > 64 * 1024 * 1024) throw new InvalidDataException();
        using var reader = File.OpenText(path);
        var meta = JsonSerializer.Deserialize<Snapshot>(reader.ReadLine()!, Json);
        var scan = JsonSerializer.Deserialize<Inspection>(reader.ReadToEnd(), Json);
        if (scan == null || meta?.Id != id || scan.Dir != meta.Dir || scan.Items == null || scan.Items.Any(s => s?.File == null || s.Flags == null || s.Name == null)) throw new InvalidDataException();
        return scan;
    }
    public void Remove(string id) => File.Delete(Filename(id));

    public static string Export(Inspection scan, bool chinese, string directory, string filename)
    {
        var dir = Inspector.Workspace(directory);
        if (!Regex.IsMatch(filename, @"\ALumeHarbor-\d{8}-\d{6}\.md\z", RegexOptions.CultureInvariant))
            throw new ArgumentException(nameof(filename));
        string path = Path.Combine(dir, filename);
        if (File.Exists(path)) throw new ReportExistsException();
        var report = Report(scan, chinese);
        using var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        using var writer = new StreamWriter(file, new UTF8Encoding(true));
        writer.Write(report);
        return path;
    }

    public static string Report(Inspection scan, bool chinese)
    {
        string T(string cn, string en) => chinese ? cn : en;
        var r = new StringBuilder();
        r.AppendLine("# LumeHarbor · " + T("Codex 环境统计", "Codex environment summary"));
        r.AppendLine();
        r.AppendLine(T("检查日期", "Checked") + " · " + scan.Time.ToString("yyyy-MM-dd"));
        r.AppendLine();
        r.AppendLine(T("此报告只包含汇总数量，不含技能名称、路径、配置、正文和原始日志。", "This report contains aggregate counts only. No skill names, paths, configuration, contents or logs."));
        r.AppendLine();
        r.AppendLine(T("| 检查项 | 数量 |", "| Check | Count |"));
        r.AppendLine("| --- | ---: |");
        void Row(string cn, string en, int? n) => r.AppendLine($"| {T(cn, en)} | {n?.ToString() ?? T("未验证", "Unverified")} |");
        bool ok = scan.Failure == null;
        Row("本地入口文件", "Local entries", scan.Local);
        Row("客户端列出", "Listed by Codex", ok ? scan.Listed : null);
        Row("已启用", "Enabled", ok ? scan.Enabled : null);
        Row("客户端报错", "Client errors", ok ? scan.Errors : null);
        Row("文件头缺失", "Missing headers", scan.Items.Count(s => s.Flags.Contains("header")));
        Row("文件头前有 BOM 且读取报错", "Header errors with BOM", ok ? scan.Items.Count(s => s.Flags.Contains("bom")) : null);
        Row("清单未列出", "Not listed", ok ? scan.Items.Count(s => s.Flags.Contains("absent")) : null);
        Row("同名组", "Duplicate name groups", scan.Groups);
        Row("同名且入口不同的组", "Groups with differing entry files", scan.Items.Where(s => s.Flags.Contains("changed")).Select(s => s.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count());
        Row("嵌套入口", "Nested entries", scan.Items.Count(s => s.Flags.Contains("nested")));
        Row("可能缺少的相对引用", "Entries with potentially missing links", scan.Items.Count(s => s.Flags.Contains("link")));
        Row("跳过的目录", "Skipped directories", scan.Skipped);
        r.AppendLine();
        r.AppendLine(T("客户端列出或启用技能不能证明某次会话实际调用了它。同一入口可能出现在多个分类。", "Being listed or enabled does not confirm use in a session. Categories may overlap."));
        return r.ToString();
    }
}
