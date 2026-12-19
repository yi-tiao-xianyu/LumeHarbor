using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace LumeHarbor;

public record Client(string Kind, string Exe, string Version, string? Package = null);
public record NativeSkill(string Path, string Name, string Scope, bool Enabled);
public record NativeIssue(string Path, string Code);
public record Catalog(string? Home, List<NativeSkill> Skills, List<NativeIssue> Errors, string? Failure = null)
{
    public static Catalog Unavailable(string reason) => new(null, [], [], reason);
}
public static partial class Codex
{
    public static readonly string Home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
    public static readonly string LocalHome = Environment.GetEnvironmentVariable("CODEX_HOME") is string path
        && Path.IsPathFullyQualified(path) ? Path.GetFullPath(path) : Path.Combine(Home, ".codex");

    // Never search the selected project or start a .bat/.cmd shim.
    public static async Task<Client[]> Clients()
    {
        var candidates = new List<string> {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\OpenAI\Codex\bin\codex.exe"),
            Path.Combine(Home, @".local\bin\codex.exe"), Path.Combine(Home, @".cargo\bin\codex.exe")
        };
        // The Store app's private CLI usually isn't on Explorer's PATH.
        try
        {
            using var packages = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(
                @"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages");
            if (packages != null) foreach (string key in packages.GetSubKeyNames())
            {
                if (!Regex.IsMatch(key, @"^OpenAI\.Codex_[\d.]+_(?:x64|arm64)__2p2nqsd0c76g0$", RegexOptions.IgnoreCase)) continue;
                using var package = packages.OpenSubKey(key);
                if (package?.GetValue("PackageRootFolder") is string folder &&
                   Path.IsPathFullyQualified(folder) && !folder.StartsWith(@"\\") &&
                   Path.GetFileName(folder).Equals(key, StringComparison.OrdinalIgnoreCase))
                    candidates.Add(Path.Combine(folder, @"app\resources\codex.exe"));
            }
        }
        catch (Exception e) when (e is UnauthorizedAccessException or IOException or System.Security.SecurityException) { }
        foreach (var segment in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';'))
        {
            var dir = segment.Trim(' ', '"');
            if (!Path.IsPathFullyQualified(dir) || dir.StartsWith(@"\\") || dir.Contains('"')) continue;
            try
            {
                candidates.Add(Path.GetFullPath(Path.Combine(dir, "codex.exe")));
                foreach (var arch in new[] { "x86_64-pc-windows-msvc", "aarch64-pc-windows-msvc" })
                {
                    var platform = arch.StartsWith('x') ? "x64" : "arm64";
                    var pkg = Path.Combine(dir, @"node_modules\@openai\codex");
                    candidates.Add(Path.Combine(pkg, "vendor", arch, "codex", "codex.exe"));
                    candidates.Add(Path.Combine(pkg, @"node_modules\@openai", "codex-win32-" + platform, "vendor", arch, "codex", "codex.exe"));
                }
            }
            catch (ArgumentException) { }
        }
        var files = candidates.Distinct(StringComparer.OrdinalIgnoreCase).Where(File.Exists).Take(12);
        var tasks = files.Select(async file =>
        {
            var desktop = Regex.Match(file, @"[\\/]OpenAI\.Codex_(\d+(?:\.\d+)+)_", RegexOptions.IgnoreCase);
            string version = "";
            try
            {
                using var timeout = new CancellationTokenSource(4500);
                using var process = Start(file, "--version");
                using var registration = timeout.Token.Register(() => Stop(process));
                var output = await process.StandardOutput.ReadLineAsync(timeout.Token);
                version = Regex.Match(output ?? "", @"\bcodex(?:-cli)?\s+v?([0-9]+[.][0-9]+[.][0-9]+[\w.+-]*)", RegexOptions.IgnoreCase).Groups[1].Value;
                await process.WaitForExitAsync(timeout.Token);
            }
            catch (Exception) { /* Keep path visible if version discovery is unsupported. */ }
            return new Client(desktop.Success ? "desktop" : "cli", file, version, desktop.Success ? desktop.Groups[1].Value : null);
        });
        return (await Task.WhenAll(tasks)).OrderBy(x => x.Kind).ToArray();
    }

    private static Process Start(string file, params string[] args)
    {
        var start = new ProcessStartInfo(file)
        {
            WorkingDirectory = Environment.SystemDirectory,
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = Encoding.UTF8,
            CreateNoWindow = true
        };
        foreach (var arg in args) start.ArgumentList.Add(arg);
        var child = Process.Start(start) ?? throw new IOException("spawn");
        child.BeginErrorReadLine(); // Drain without retaining Codex logs or credentials.
        return child;
    }
    private static void Stop(Process process)
    {
        try { if (!process.HasExited) process.Kill(entireProcessTree: true); } catch (Exception) { }
    }

    public static async Task<Catalog> Query(Client? client, string cwd, CancellationToken cancel = default, string? skillPath = null, bool enabled = false)
    {
        if (client == null) return Catalog.Unavailable("missing");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        timeout.CancelAfter(TimeSpan.FromSeconds(20));
        try
        {
            using var p = Start(client.Exe, "app-server", "--listen", "stdio://");
            using var registration = timeout.Token.Register(() => Stop(p));
            try
            {
                async Task Send(object payload)
                {
                    await p.StandardInput.WriteLineAsync(JsonSerializer.Serialize(payload));
                    await p.StandardInput.FlushAsync();
                }
                async Task<JsonElement> Response(int id)
                {
                    while (await p.StandardOutput.ReadLineAsync(timeout.Token) is string line)
                    {
                        if (string.IsNullOrWhiteSpace(line)) continue;
                        using var doc = JsonDocument.Parse(line);
                        var root = doc.RootElement;
                        if (!root.TryGetProperty("id", out var n) || n.ValueKind != JsonValueKind.Number || n.GetInt32() != id) continue;
                        if (root.TryGetProperty("result", out var data)) return data.Clone();
                        throw new InvalidDataException();
                    }
                    throw new EndOfStreamException();
                }
                await Send(new { id = 1, method = "initialize", @params = new { clientInfo = new { name = "lumeharbor", title = "LumeHarbor", version = "0.2.1" } } });
                var hello = await Response(1);
                string? home = hello.TryGetProperty("codexHome", out var h) ? h.GetString() : null;
                await Send(new { method = "initialized", @params = new { } });
                if (skillPath != null)
                {
                    if (home == null || !StringComparer.OrdinalIgnoreCase.Equals(Key(home), Key(LocalHome)))
                        return Catalog.Unavailable("home");
                    await Send(new { id = 3, method = "skills/config/write", @params = new { path = skillPath, enabled } });
                    var ack = await Response(3);
                    if (ack.TryGetProperty("effectiveEnabled", out var effective) && effective.GetBoolean() != enabled)
                        return Catalog.Unavailable("toggle");
                }
                await Send(new { id = 2, method = "skills/list", @params = new { cwds = new[] { cwd }, forceReload = true } });
                return Parse(await Response(2), cwd, home);
            }
            finally
            {
                try { p.StandardInput.Close(); if (!p.HasExited && !p.WaitForExit(500)) Stop(p); } catch (Exception) { Stop(p); }
            }
        }
        catch (Exception) { return Catalog.Unavailable(timeout.IsCancellationRequested ? "timeout" : "protocol"); }
    }

    private static string Key(string path) => Path.TrimEndingDirectorySeparator(Path.GetFullPath(path)).Replace(@"\\?\", "");
    public static Catalog Parse(JsonElement result, string cwd, string? home)
    {
        foreach (var entry in result.GetProperty("data").EnumerateArray())
        {
            if (!string.Equals(Key(entry.GetProperty("cwd").GetString()!), Key(cwd), StringComparison.OrdinalIgnoreCase)) continue;
            var skills = new List<NativeSkill>();
            foreach (var s in entry.GetProperty("skills").EnumerateArray())
            {
                var file = s.GetProperty("path").GetString();
                if (string.IsNullOrWhiteSpace(file) || !Path.IsPathFullyQualified(file)) throw new InvalidDataException();
                skills.Add(new NativeSkill(Key(file), s.GetProperty("name").GetString() ?? "",
                    s.TryGetProperty("scope", out var scope) ? scope.GetString() ?? "other" : "other", s.GetProperty("enabled").GetBoolean()));
            }
            List<NativeIssue> errors = [];
            if (entry.TryGetProperty("errors", out var issues))
                foreach (var e in issues.EnumerateArray())
                {
                    var message = e.GetProperty("message").GetString() ?? "";
                    var path = e.GetProperty("path").GetString() ?? "";
                    var code = message.Contains("missing YAML frontmatter", StringComparison.OrdinalIgnoreCase) ? "header" :
                        message.Contains("description", StringComparison.OrdinalIgnoreCase) ? "description" :
                        message.Contains("name", StringComparison.OrdinalIgnoreCase) ? "name" :
                        message.Contains("yaml", StringComparison.OrdinalIgnoreCase) ? "yaml" : "rejected";
                    errors.Add(new NativeIssue(Path.IsPathFullyQualified(path) ? Key(path) : "", code));
                }
            return new Catalog(home, skills, errors);
        }
        return Catalog.Unavailable("workspace");
    }
}
