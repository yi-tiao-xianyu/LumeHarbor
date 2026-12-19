using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace LumeHarbor;

public sealed class ManagementError(string code) : Exception(code);
public sealed record SourceInfo(string Source, string Entry, string Digest, string? CompanionDigest = null);
public sealed record Choice(string Entry, string Name, string Title, int Count, long Bytes);
public sealed record Bundle(string Id, string Source, bool Single, Choice[] Choices);

// A preview and a subsequent write use the same bounded, immutable copy of the selected files.
// Keys are normalized Windows-relative paths. A null payload represents a directory.
internal sealed class Package
{
    internal static readonly StringComparer Eq = StringComparer.OrdinalIgnoreCase;
    internal const int MaxBytes = 96 * 1024 * 1024;
    const int MaxEntries = 8000;
    readonly Dictionary<string, byte[]?> parts = new(Eq);
    public long Size { get; private set; }
    public int Count => parts.Values.Count(v => v != null);
    public bool ExtraSkills => parts.Keys.Any(k => k.Contains('/') && Eq.Equals(Path.GetFileName(k), "SKILL.md"));
    public string[] Paths => parts.Where(p => p.Value != null).Select(p => p.Key).Order(Eq).ToArray();
    public string EntryDigest => parts.TryGetValue("SKILL.md", out var bytes) && bytes != null
        ? Convert.ToHexStringLower(SHA256.HashData(bytes)) : "";
    public string Digest => HashTree(false);
    public string CompanionDigest => HashTree(true);
    string HashTree(bool companionsOnly)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var (key, bytes) in parts.OrderBy(kv => kv.Key, Eq))
        {
            if (companionsOnly && Eq.Equals(key, "SKILL.md")) continue;
            hash.AppendData(Encoding.UTF8.GetBytes(key + "\0"));
            hash.AppendData(BitConverter.GetBytes(bytes?.Length ?? -1));
            if (bytes != null) hash.AppendData(bytes);
        }
        return Convert.ToHexStringLower(hash.GetHashAndReset());
    }

    public static void Segment(string name)
    {
        if (name.Length is 0 or > 220 || name.EndsWith('.') || name.EndsWith(' ') ||
            name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || Eq.Equals(name, ".git") ||
            Regex.IsMatch(name, @"^(con(in\$|out\$)?|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\s*\.|$)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
            throw new ManagementError("unsafe");
    }

    internal static void SafePath(string file)
    {
        if (!Path.IsPathFullyQualified(file) || file.StartsWith(@"\\") || file.StartsWith("//") ||
            !Eq.Equals(Path.TrimEndingDirectorySeparator(Path.GetFullPath(file)), Path.TrimEndingDirectorySeparator(file)))
            throw new ManagementError("unsafe");
        for (string? p = file; p != null; p = Path.GetDirectoryName(p))
        {
            try
            {
                if (File.GetAttributes(p).HasFlag(FileAttributes.ReparsePoint)) throw new ManagementError("unsafe");
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
        }
    }

    void Add(string name, byte[]? bytes)
    {
        var path = name.Split('/');
        if (path.Length > 40 || name.Length > 800 || parts.Count >= MaxEntries || (Size += bytes?.Length ?? 0) > MaxBytes)
            throw new ManagementError("limit");
        foreach (var part in path) Segment(part);
        for (int i = 1; i < path.Length; i++)
        {
            string parent = string.Join('/', path, 0, i);
            if (parts.TryGetValue(parent, out var clash) && clash != null) throw new ManagementError("unsafe");
            parts.TryAdd(parent, null);
        }
        if (!parts.TryAdd(name, bytes) && (bytes != null || parts[name] != null)) throw new ManagementError("unsafe");
        if (parts.Count > MaxEntries) throw new ManagementError("limit");
    }

    void Read(string name, Stream stream, long length)
    {
        if (length < 0 || Size + length > MaxBytes) throw new ManagementError("limit");
        var bytes = new byte[(int)length];
        stream.ReadExactly(bytes);
        if (stream.ReadByte() != -1) throw new ManagementError("stale");
        Add(name, bytes);
    }

    public static Package EntryOnly(string file)
    {
        SafePath(file);
        if (!File.Exists(file)) throw new ManagementError("stale");
        using var stream = File.OpenRead(file);
        if (stream.Length > 4 * 1024 * 1024) throw new ManagementError("stale");
        var tree = new Package();
        tree.Read("SKILL.md", stream, stream.Length);
        return tree;
    }

    // Share the limits and path checks with actual backup reads. At scan time
    // inspect only metadata, never read individual scripts or descend into Git.
    public static string? FileRestriction(string folder)
    {
        try { InspectFolder(folder, false, true); return null; }
        catch (ManagementError e) { return e.Message; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        { return "access"; }
    }

    public static Package DirectoryTree(string folder, bool import = false) => InspectFolder(folder, import, false);
    static Package InspectFolder(string folder, bool import, bool metadataOnly)
    {
        SafePath(folder);
        var tree = new Package();
        void Walk(DirectoryInfo dir, string prefix)
        {
            foreach (var child in dir.EnumerateFileSystemInfos())
            {
                if (Eq.Equals(child.Name, ".git"))
                {
                    if (import) continue;
                    throw new ManagementError("git");
                }
                if (child.Attributes.HasFlag(FileAttributes.ReparsePoint)) throw new ManagementError("unsafe");
                string key = prefix + child.Name;
                if (child is DirectoryInfo sub)
                {
                    tree.Add(key, null);
                    Walk(sub, key + "/");
                }
                else if (metadataOnly)
                {
                    tree.Add(key, []);
                    if ((tree.Size += ((FileInfo)child).Length) > MaxBytes) throw new ManagementError("limit");
                }
                else
                {
                    using var file = File.OpenRead(child.FullName);
                    tree.Read(key, file, file.Length);
                }
            }
        }
        Walk(new DirectoryInfo(folder), "");
        return tree;
    }

    public static Package Archive(Stream input, string? githubFolder = null)
    {
        using var zip = new ZipArchive(input, ZipArchiveMode.Read, true);
        var tree = new Package();
        if (zip.Entries.Count > MaxEntries * 3) throw new ManagementError("limit");
        foreach (var entry in zip.Entries)
        {
            string name = entry.FullName.Replace('\\', '/');
            if (githubFolder != null)
            {
                int end = name.IndexOf('/');
                if (end < 1) throw new ManagementError("unsafe");
                name = name[(end + 1)..];
                if (!name.StartsWith(githubFolder, StringComparison.Ordinal)) continue;
                name = name[githubFolder.Length..];
                if (name == "") continue;
            }
            int mode = (entry.ExternalAttributes >> 16) & 0xf000;
            if (mode is not (0 or 0x4000 or 0x8000) || (entry.ExternalAttributes & (int)FileAttributes.ReparsePoint) != 0)
                throw new ManagementError("unsafe");
            if (name.EndsWith('/')) tree.Add(name[..^1], null);
            else
            {
                using var reader = entry.Open();
                tree.Read(name, reader, entry.Length);
            }
        }
        return tree;
    }

    public void WriteZip(string path)
    {
        using var zip = ZipFile.Open(path, ZipArchiveMode.Create);
        foreach (var (name, bytes) in parts)
        {
            var entry = zip.CreateEntry(name + (bytes == null ? "/" : ""), CompressionLevel.Fastest);
            if (bytes != null) { using var output = entry.Open(); output.Write(bytes); }
        }
    }

    public void Materialize(string folder)
    {
        SafePath(folder);
        if (Path.Exists(folder)) throw new ManagementError("conflict");
        Directory.CreateDirectory(folder);
        foreach (var (name, bytes) in parts)
        {
            string target = Path.Combine(folder, name.Replace('/', '\\'));
            if (bytes == null) Directory.CreateDirectory(target);
            else { using var output = File.Open(target, FileMode.CreateNew, FileAccess.Write); output.Write(bytes); }
        }
    }

    public Package Extract(string entry)
    {
        var result = new Package();
        var prefix = entry.Length == 0 ? "" : entry + "/";
        foreach (var (key, data) in parts)
            if (key.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                result.Add(key[prefix.Length..], data);
        return result;
    }

    // Only normalize imported copies. Existing files and backups stay byte-for-byte intact.
    public bool NormalizeEntryHeaders()
    {
        bool changed = false;
        foreach (string key in Paths.Where(k => Eq.Equals(Path.GetFileName(k), "SKILL.md")))
        {
            var bytes = parts[key]!;
            if (!bytes.AsSpan().StartsWith(Encoding.UTF8.Preamble)) continue;
            parts[key] = bytes[Encoding.UTF8.Preamble.Length..];
            Size -= Encoding.UTF8.Preamble.Length;
            changed = true;
        }
        return changed;
    }

    public Package ReplaceEntry(Package single)
    {
        var result = new Package();
        foreach (var (key, data) in parts)
            if (!Eq.Equals(key, "SKILL.md")) result.Add(key, data);
        result.Add("SKILL.md", single.parts["SKILL.md"]);
        return result;
    }

    public string[] Changed(Package old) => Paths.Where(p => old.parts.TryGetValue(p, out var before) &&
        before != null && !parts[p]!.AsSpan().SequenceEqual(before)).ToArray();

    public Choice[] Choices()
    {
        var list = new List<Choice>();
        foreach (var key in Paths.Where(k => Eq.Equals(Path.GetFileName(k), "SKILL.md")))
        {
            if (list.Count >= 512) throw new ManagementError("limit");
            var s = new Skill();
            Inspector.InspectBytes(s, parts[key]!);
            if (s.Flags.Count != 0) continue;
            var path = key.Contains('/') ? key[..key.LastIndexOf('/')] : "";
            var tree = Extract(path);
            list.Add(new(path, s.Name, s.Title, tree.Count, tree.Size));
        }
        if (list.Count == 0) throw new ManagementError("noSkill");
        return list.ToArray();
    }

    public static async Task<(Package Tree, bool Single)> Load(string source, CancellationToken cancel)
    {
        if (source.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) return (await GitHub(source, cancel), false);
        if (!Path.IsPathFullyQualified(source)) throw new ManagementError("source");
        SafePath(source);
        if (Directory.Exists(source)) return (DirectoryTree(source, true), false);
        if (!File.Exists(source)) throw new ManagementError("source");
        using var file = File.OpenRead(source);
        if (file.Length > MaxBytes) throw new ManagementError("limit");
        if (Eq.Equals(Path.GetExtension(source), ".zip")) return (Archive(file), false);
        if (!Eq.Equals(Path.GetFileName(source), "SKILL.md")) throw new ManagementError("source");
        var single = new Package();
        single.Read("SKILL.md", file, file.Length);
        return (single, true);
    }

    static async Task<Package> GitHub(string url, CancellationToken cancel)
    {
        var match = Regex.Match(url.TrimEnd('/'), @"\Ahttps://github\.com/([a-z0-9_-]+)/([a-z0-9._-]+)(?:/tree/([a-z0-9._-]+)(?:/([^?#\\]+))?)?\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (!match.Success) throw new ManagementError("github");
        string repo = match.Groups[2].Value;
        if (repo.EndsWith(".git", StringComparison.OrdinalIgnoreCase)) repo = repo[..^4];
        string branch = match.Groups[3].Success ? match.Groups[3].Value : "HEAD";
        Segment(repo); Segment(branch);
        var folder = match.Groups[4].Success ? Uri.UnescapeDataString(match.Groups[4].Value).TrimEnd('/') + "/" : "";
        using var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromSeconds(50) };
        http.DefaultRequestHeaders.UserAgent.ParseAdd("LumeHarbor/0.2.1");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        timeout.CancelAfter(TimeSpan.FromSeconds(55));
        using var response = await http.GetAsync($"https://codeload.github.com/{match.Groups[1].Value}/{repo}/zip/{branch}", HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        if (!response.IsSuccessStatusCode) throw new ManagementError("download");
        if (response.Content.Headers.ContentLength > MaxBytes) throw new ManagementError("limit");
        using var input = await response.Content.ReadAsStreamAsync(timeout.Token);
        using var data = new MemoryStream();
        var buffer = new byte[65536];
        while (await input.ReadAsync(buffer, timeout.Token) is int read && read > 0)
        {
            if (data.Length + read > MaxBytes) throw new ManagementError("limit");
            data.Write(buffer, 0, read);
        }
        data.Position = 0;
        return Archive(data, folder);
    }
}