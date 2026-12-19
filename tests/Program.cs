using LumeHarbor;
using System.Text;
using System.Text.Json;

int passed = 0;
void Verify(bool condition, string desc)
{
    if (!condition) throw new InvalidOperationException(desc);
    passed++;
}
var root = Directory.CreateTempSubdirectory("LumeHarbor-checks-").FullName;
try
{
    if (args.Contains("--manage"))
    {
        await ManagementChecks.Run(root, args.Contains("--native"), args.Contains("--github"));
        return;
    }
    Environment.SetEnvironmentVariable("CODEX_HOME", Directory.CreateDirectory(Path.Combine(root, "codex-test-home")).FullName);
    var user = Path.Combine(root, "测试用户");
    var home = Path.Combine(user, ".codex");
    var dir = Path.Combine(root, "project");
    Directory.CreateDirectory(Path.Combine(dir, ".git"));
    var job = Directory.CreateDirectory(Path.Combine(dir, "feature")).FullName;
    string Fixture(string path, string content, bool bom = false)
    {
        var file = Path.Combine(path, "SKILL.md");
        Directory.CreateDirectory(path);
        File.WriteAllText(file, content, new UTF8Encoding(bom));
        return file;
    }
    const string meta = "---\nname: alpha\ndescription: |\n  TEST-PRIVATE-SECRET\n  local\nmetadata:\n  role: demo\n---\nBody text";
    var alpha = Fixture(Path.Combine(home, "skills", "a"), meta);
    var second = Fixture(Path.Combine(home, "skills", "a", "nested"), meta + "2");
    var third = Fixture(Path.Combine(user, ".agents", "skills", "other"), meta.Replace("alpha", "third") + "\n[link](references/nowhere.md)");
    var broken = Fixture(Path.Combine(home, "skills", "b"), "no header");
    var yaml = Fixture(Path.Combine(home, "skills", "c"), "---\nname: test\ndescription: [\n---\n");
    var project = Fixture(Path.Combine(dir, ".agents", "skills", "shared"), meta.Replace("alpha", "shared"));
    var mark = Fixture(Path.Combine(home, "skills", "mark"), meta.Replace("alpha", "marked"), true);
    var original = File.ReadAllBytes(alpha);
    var message = JsonSerializer.SerializeToElement(new
    {
        data = new[]{new{cwd=job,skills=new[]{
         new{name="alpha",scope="user",enabled=true,path=alpha},
         new{name="alpha",scope="user",enabled=false,path=second},
         new{name="shared",scope="repo",enabled=true,path=project}},
         errors=new[]{new {path=broken,message="missing YAML frontmatter delimited by ---"},
                      new {path=mark,message="missing YAML frontmatter delimited by ---"}}}}
    });
    var cat = Codex.Parse(message, job, home);
    var scan = Inspector.Read(job, null, cat, home, user);
    Skill Get(string f) => scan.Items.Single(x => x.File == f);
    Verify(scan.Local == 7 && scan.Listed == 3 && scan.Enabled == 2, "totals");
    Verify(scan.Errors == 2 && scan.Failure == null, "server errors");
    Verify(Get(alpha).Title.Contains("TEST-PRIVATE-SECRET"), "multiline YAML");
    Verify(Get(second).Flags.Contains("nested") && Get(second).Flags.Contains("disabled"), "nested disabled");
    Verify(scan.Groups == 1 && Get(alpha).Flags.Contains("changed"), "duplicate divergence");
    Verify(Get(project).Enabled == true, "ancestor discovery");
    Verify(Get(third).Flags.Contains("absent") && Get(third).Missing.Contains("references/nowhere.md"), "links");
    Verify(Get(yaml).Flags.Contains("yaml"), "invalid yaml");
    Verify(Get(broken).Flags.Contains("header") && !Get(broken).Flags.Contains("absent"), "error not absent");
    Verify(Get(mark).Flags.Contains("bom") && !Get(mark).Flags.Contains("header"), "BOM diagnosis");
    Verify(File.ReadAllBytes(alpha).SequenceEqual(original), "file unchanged");
    Verify(Codex.Parse(message, dir, home).Failure == "workspace", "reject wrong workspace");
    var offline = Inspector.Read(job, null, Catalog.Unavailable("missing"), home, user);
    Verify(offline.Items.All(s => s.Enabled == null && !s.Flags.Contains("absent")), "file-only status");
    Verify(Storage.Report(offline, false).Contains("Unverified"), "offline report");
    foreach (bool cn in new[] { true, false })
    {
        var report = Storage.Report(scan, cn);
        Verify(!new[] { user, dir, "alpha", "TEST-PRIVATE-SECRET", Get(alpha).Digest, "nowhere.md", "Body text", "shared", root }.Any(report.Contains), "anonymous report");
    }
    string filename = "LumeHarbor-20010101-121212.md";
    var reportPath = Storage.Export(scan, true, root, filename);
    Verify(File.ReadAllText(reportPath) == Storage.Report(scan, true), "export to disk");
    try { Storage.Export(scan, false, root, filename); Verify(false, "overwrite"); } catch (ReportExistsException) { passed++; }
    try { Storage.Export(scan, false, root, "../out.md"); Verify(false, "traversal"); } catch (ArgumentException) { passed++; }
    Verify(File.ReadAllText(reportPath) == Storage.Report(scan, true), "report preserved");
    var dest = Path.Combine(root, "data");
    var storage = new Storage(dest);
    storage.Remember(new Preferences(dir, "en", ""));
    Verify(storage.Settings().Lang == "en", "language preference");
    var saved = storage.Save(scan, "演示");
    Verify(storage.List().Snapshots.Single().Id == saved.Id, "stable id");
    Verify(storage.Load(saved.Id).Items.Count == 7, "reload snapshot");
    var json = File.ReadAllText(Path.Combine(dest, "snapshots", saved.Id + ".json"));
    Verify(!json.Contains("TEST-PRIVATE-SECRET") && !json.Contains("nowhere.md"), "snapshot minimal");
    try { storage.Remove("../bad"); Verify(false, "traversal"); } catch (InvalidDataException) { passed++; }
    storage.Remove(saved.Id);
    Verify(storage.List().Snapshots.Count == 0, "remove selected");
    File.WriteAllText(Path.Combine(dest, "snapshots", Guid.NewGuid().ToString("N") + ".json"), "{");
    Verify(storage.List().Invalid == 1, "corrupted snapshot");
    if (args.Contains("--real"))
    {
        var clients = await Codex.Clients();
        Verify(clients.Length > 0, "available clients");
        var demo = Path.Combine(root, "bom-case");
        Directory.CreateDirectory(Path.Combine(demo, ".git"));
        var specimen = Fixture(Path.Combine(demo, ".agents", "skills", "lh-test-entry"), meta.Replace("alpha", "lh-test-entry"), true);
        var bomScan = await Inspector.Scan(demo, clients[0]);
        var x = bomScan.Items.Single(x => x.File == specimen);
        Console.WriteLine("header with BOM: " + string.Join(',', x.Flags));
        File.WriteAllText(specimen, File.ReadAllText(specimen), new UTF8Encoding(false));
        var plain = await Inspector.Scan(demo, clients[0]);
        var y = plain.Items.Single(x => x.File == specimen);
        Console.WriteLine($"without BOM: listed={y.Enabled} flags={string.Join(',', y.Flags)}");
        Verify(y.Enabled == true, "real client discovers isolated skill");
        var workspace = args.Length > 1 ? Path.GetFullPath(args[1]) : Environment.CurrentDirectory;
        foreach (var c in clients)
        {
            var observed = await Inspector.Scan(workspace, c);
            Console.WriteLine($"{c.Kind} {c.Version} local={observed.Local} listed={observed.Listed} enabled={observed.Enabled} errors={observed.Errors} groups={observed.Groups} skipped={observed.Skipped}");
            Console.WriteLine(string.Join(", ", observed.Items.SelectMany(s => s.Flags).GroupBy(f => f).Select(g => g.Key + "=" + g.Count())));
            Verify(observed.Failure == null, "query actual Codex");
        }
    }
    Console.WriteLine($"PASS {passed} checks");
}
finally
{
    var temp = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.GetTempPath()));
    if (Directory.GetParent(root)?.FullName.Equals(temp, StringComparison.OrdinalIgnoreCase) == true &&
        Path.GetFileName(root).StartsWith("LumeHarbor-checks-"))
    {
        for (int i = 0; Directory.Exists(root); i++)
        {
            try { Directory.Delete(root, true); }
            catch (IOException) when (i < 40) { await Task.Delay(500); }
        }
    }
}
