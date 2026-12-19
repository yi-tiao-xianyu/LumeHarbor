using System.Text;
using System.Text.Json;
using System.Reflection;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace LumeHarbor;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new HarborWindow(args));
    }
}

sealed class HarborWindow : Form
{
    static readonly string DataRoot = Guid.TryParse(Environment.GetEnvironmentVariable("LUMEHARBOR_TEST_PROFILE"), out var testId)
        ? Path.Combine(Path.GetTempPath(), "LumeHarbor-test-" + testId.ToString("N"))
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LumeHarbor");
    readonly WebView2 browser = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(247, 249, 250) };
    readonly Storage storage = new(DataRoot);
    readonly SkillManager manager = new(DataRoot);
    readonly bool startSkills;
    bool writing;
    readonly CancellationTokenSource shutdown = new();
    readonly string initial;
    Client[] clients = [];
    Preferences prefs;
    Inspection? active;
    bool busy;
    public HarborWindow(string[] args)
    {
        Text = "LumeHarbor  ·  灯港";
        AutoScaleMode = AutoScaleMode.Dpi;
        StartPosition = FormStartPosition.CenterScreen;
        using var ico = Resource("harbor.ico");
        Icon = new Icon(ico);
        var work = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1440, 900);
        var scale = DeviceDpi / 96.0;
        MinimumSize = new Size(Math.Min((int)(800 * scale), work.Width), Math.Min((int)(575 * scale), work.Height));
        Size = new Size(Math.Min((int)(1320 * scale), work.Width - 24), Math.Min((int)(872 * scale), work.Height - 22));
        if (work.Height < 790 * scale || work.Width < 1120 * scale) WindowState = FormWindowState.Maximized;
        prefs = storage.Settings();
        startSkills = args.Contains("--skills");
        args = args.Where(x => x != "--skills").ToArray();
        initial = args.Length == 1 && Directory.Exists(args[0]) ? Path.GetFullPath(args[0]) :
            !string.IsNullOrEmpty(prefs.Dir) && !prefs.Dir.StartsWith(@"\\") && Directory.Exists(prefs.Dir) ? prefs.Dir : Environment.CurrentDirectory;
        Controls.Add(browser);
        Shown += async (_, _) => await Init();
        FormClosing += (_, e) => { if (writing) { e.Cancel = true; return; } shutdown.Cancel(); };
    }
    static Stream Resource(string filename) => Assembly.GetExecutingAssembly().GetManifestResourceStream("LumeHarbor." + filename)!;
    async Task Init()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(DataRoot, "WebView"));
            await browser.EnsureCoreWebView2Async(env);
            var web = browser.CoreWebView2;
            browser.AllowExternalDrop = false;
            web.Settings.AreBrowserAcceleratorKeysEnabled = false;
            web.Settings.AreDefaultContextMenusEnabled = false;
            web.Settings.IsStatusBarEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.IsPasswordAutosaveEnabled = false;
            web.Settings.IsGeneralAutofillEnabled = false;
            web.Settings.IsZoomControlEnabled = true;
            web.Settings.IsSwipeNavigationEnabled = false;
            web.NewWindowRequested += (_, e) => e.Handled = true;
            bool loadingPage = true;
            web.NavigationCompleted += (_, e) => { if (e.IsSuccess) loadingPage = false; };
            web.NavigationStarting += (_, e) =>
            {
                if (!loadingPage || e.Uri != "about:blank" && !e.Uri.StartsWith("data:text/html", StringComparison.OrdinalIgnoreCase))
                    e.Cancel = true;
            };
            web.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            web.DownloadStarting += (_, e) => e.Cancel = true;
            web.WebMessageReceived += Message;
            using var reader = new StreamReader(Resource("index.html"));
            web.NavigateToString(reader.ReadToEnd());
        }
        catch (Exception e)
        {
            MessageBox.Show(this, "无法打开窗口，请检查 Microsoft Edge WebView2 运行时。\nCould not open the app. Check the WebView2 runtime.\n" + e.GetType().Name, "LumeHarbor");
            Close();
        }
    }
    void Reply(int id, object? value, string? error = null)
    {
        if (shutdown.IsCancellationRequested || IsDisposed) return;
        browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id, value, error }, Storage.Json));
    }
    void UpdateSettings(Preferences next)
    {
        storage.Remember(next); prefs = next;
    }
    string? Pick(string title)
    {
        using var picker = new FolderBrowserDialog
        {
            Description = title,
            UseDescriptionForTitle = true,
            ShowNewFolderButton = false,
            InitialDirectory = active?.Dir ?? initial
        };
        return picker.ShowDialog(this) == DialogResult.OK ? picker.SelectedPath : null;
    }
    static string ReportFolder => Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
    string Export(string path, string filename)
    {
        if (active == null) throw new InvalidOperationException();
        return Storage.Export(active, prefs.Lang == "zh", path, filename);
    }
    async void Message(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        int id = 0;
        try
        {
            if (e.Source != "about:blank") return;
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var input = doc.RootElement;
            id = input.GetProperty("id").GetInt32();
            string Arg(string key) => input.TryGetProperty(key, out var el) ? el.GetString() ?? "" : "";
            string action = Arg("action");
            if (busy && action is not ("copy" or "lang")) { Reply(id, null, "busy"); return; }
            switch (action)
            {
                case "init":
                    Reply(id, new { dir = initial, startSkills, lang = prefs.Lang == "en" ? "en" : "zh", preferred = prefs.Client, state = storage.List() });
                    return;
                case "lang":
                    UpdateSettings(prefs with { Lang = Arg("lang") == "en" ? "en" : "zh" }); Reply(id, true); return;
                case "clients":
                    busy = true;
                    try { clients = await Task.Run(Codex.Clients); Reply(id, clients); }
                    finally { busy = false; }
                    return;
                case "choose": Reply(id, Pick(prefs.Lang == "zh" ? "选择本地工作目录" : "Select a local workspace")); return;
                case "scan":
                case "compare":
                    string dir = Arg("dir");
                    var client = clients.FirstOrDefault(c => c.Exe == Arg("exe")) ?? clients.FirstOrDefault();
                    busy = true;
                    try
                    {
                        var result = await Task.Run(() => Inspector.Scan(dir, client, shutdown.Token));
                        bool remembered = true;
                        if (action == "scan")
                        {
                            manager.Reset();
                            active = result;
                            try { UpdateSettings(prefs with { Dir = result.Dir, Client = client?.Exe ?? "" }); }
                            catch (IOException) { remembered = false; }
                            catch (UnauthorizedAccessException) { remembered = false; }
                        }
                        Reply(id, new { result, remembered });
                    }
                    finally { busy = false; }
                    return;
                case "pickSource":
                    if (Arg("kind") == "folder") Reply(id, Pick(prefs.Lang == "zh" ? "选择技能文件夹" : "Choose a skill folder"));
                    else
                    {
                        using var picker = new OpenFileDialog { Filter = "ZIP / SKILL.md|*.zip;SKILL.md|ZIP|*.zip|SKILL.md|SKILL.md", RestoreDirectory = true, CheckFileExists = true };
                        Reply(id, picker.ShowDialog(this) == DialogResult.OK ? picker.FileName : null);
                    }
                    return;
                case "discard": manager.Reset(); Reply(id, true); return;
                case "origin":
                    Reply(id, active?.Items.Any(s => s.Manageable && s.File == Arg("file")) == true ? manager.Source(Arg("file")) : null);
                    return;
                case "backups":
                case "import":
                case "preview":
                case "apply":
                    if (active == null) throw new ManagementError("stale");
                    busy = true;
                    try
                    {
                        switch (action)
                        {
                            case "backups":
                                Reply(id, await Task.Run(manager.List));
                                break;
                            case "import":
                                Reply(id, await Task.Run(() => manager.Import(Arg("source"), shutdown.Token)));
                                break;
                            case "preview":
                                var files = input.TryGetProperty("files", out var paths) ? paths.Deserialize<string[]>() ?? [] : [];
                                var selected = input.TryGetProperty("selected", out var indexes) ? indexes.Deserialize<int[]>() : null;
                                Reply(id, await Task.Run(() => manager.Preview(active, Arg("operation"), files, Arg("sourceId"), selected, Arg("scope"), Arg("backupId"))));
                                break;
                            case "apply":
                                writing = true;
                                var progress = new Progress<int>(index =>
                                {
                                    if (!IsDisposed && writing)
                                        browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id, progress = index }));
                                });
                                var completed = await Task.Run(() => manager.Apply(active, Arg("token"), progress));
                                active = completed.Scan;
                                Reply(id, completed);
                                break;
                        }
                    }
                    finally { busy = false; writing = false; }
                    return;
                case "save":
                    if (active == null) throw new InvalidOperationException();
                    storage.Save(active, Arg("label")); Reply(id, storage.List()); return;
                case "history": Reply(id, storage.List()); return;
                case "load": Reply(id, storage.Load(Arg("key"))); return;
                case "remove": storage.Remove(Arg("key")); Reply(id, storage.List()); return;
                case "report": Reply(id, new { folder = ReportFolder, filename = "LumeHarbor-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".md" }); return;
                case "export": Reply(id, Export(Arg("dir"), Arg("filename"))); return;
                case "copy":
                    var text = Arg("text"); if (text.Length > 0 && text.Length < 8192) Clipboard.SetText(text);
                    Reply(id, true); return;
                default: Reply(id, null, "invalid"); return;
            }
        }
        catch (ManagementError ex) { Reply(id, null, ex.Message); }
        catch (HttpRequestException) { Reply(id, null, "download"); }
        catch (OperationCanceledException) { Reply(id, null, "timeout"); }
        catch (DirectoryNotFoundException) { Reply(id, null, "directory"); }
        catch (UnauthorizedAccessException) { Reply(id, null, "access"); }
        catch (InvalidDataException) { Reply(id, null, "data"); }
        catch (ArgumentException) { Reply(id, null, "filename"); }
        catch (ReportExistsException) { Reply(id, null, "exists"); }
        catch (JsonException) { Reply(id, null, "data"); }
        catch (IOException) { Reply(id, null, "io"); }
        catch (Exception) { Reply(id, null, "unknown"); }
    }
}
