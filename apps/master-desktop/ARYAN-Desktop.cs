// A.R.Y.A.N. 2.0 — Windows-first neural desktop. Native WinForms, no WebView or online UI.
// All operations execute through the installed, authenticated local agent / Master CLI.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace AryanDesktop {
  internal static class Program {
    [STAThread]
    private static void Main() {
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new MainWindow());
    }
  }

  internal static class Palette {
    public static readonly Color Base = Color.FromArgb(7, 10, 22);
    public static readonly Color Panel = Color.FromArgb(13, 21, 40);
    public static readonly Color Card = Color.FromArgb(18, 30, 53);
    public static readonly Color White = Color.FromArgb(230, 246, 255);
    public static readonly Color Soft = Color.FromArgb(128, 154, 185);
    public static readonly Color Cyan = Color.FromArgb(52, 228, 247);
    public static readonly Color Violet = Color.FromArgb(161, 107, 255);
    public static readonly Color Mint = Color.FromArgb(73, 241, 180);
    public static readonly Color Coral = Color.FromArgb(255, 110, 137);

    public static Button Button(string caption, Color color, int height) {
      var b = new Button { Text = caption, Height = height, FlatStyle = FlatStyle.Flat, BackColor = Card,
        ForeColor = color, Cursor = Cursors.Hand, Font = new Font("Segoe UI Semibold", 9.5f),
        TextAlign = ContentAlignment.MiddleCenter, Margin = new Padding(0, 0, 0, 10) };
      b.FlatAppearance.BorderColor = Color.FromArgb(45, color);
      b.FlatAppearance.MouseOverBackColor = Color.FromArgb(35, 57, 84);
      return b;
    }
    public static Label Label(string value, float size, Color color, bool bold) {
      return new Label { Text = value, ForeColor = color,
        Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular),
        AutoSize = false, TextAlign = ContentAlignment.MiddleLeft };
    }
    public static TextBox Input() {
      return new TextBox { BorderStyle = BorderStyle.FixedSingle, BackColor = Color.FromArgb(6, 14, 29),
        ForeColor = White, Font = new Font("Consolas", 12), Height = 39 };
    }
  }

  /** GDI+ orbital scene: concentric rotating arcs, star points and a pulsing core.
   * Runs entirely in this process; animation is independent of network status. */
  internal sealed class NeuralCore : Panel {
    private readonly Timer animation = new Timer();
    private readonly PointF[] stars = new PointF[72];
    private int tick;
    public NeuralCore() {
      DoubleBuffered = true;
      BackColor = Palette.Panel;
      var rnd = new Random(2077);
      for (int i = 0; i < stars.Length; i++) stars[i] = new PointF((float)rnd.NextDouble(), (float)rnd.NextDouble());
      animation.Interval = 32;
      animation.Tick += delegate { if (IsHandleCreated && !IsDisposed) { tick++; Invalidate(); } };
      animation.Start();
    }
    protected override void Dispose(bool disposing) { if (disposing) animation.Dispose(); base.Dispose(disposing); }
    protected override void OnPaint(PaintEventArgs e) {
      base.OnPaint(e);
      Graphics g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
      float w = Width, h = Height, cx = w / 2, cy = h / 2;
      for (int i = 0; i < stars.Length; i++) {
        int alpha = 28 + (int)(44 * (0.5 + 0.5 * Math.Sin(tick * .025 + i)));
        using (var p = new SolidBrush(Color.FromArgb(alpha, Palette.Cyan))) {
          float x = stars[i].X * w, y = stars[i].Y * h;
          g.FillEllipse(p, x, y, 1.6f, 1.6f);
        }
      }
      float radius = Math.Min(w, h) * .39f;
      for (int ring = 0; ring < 5; ring++) {
        float r = radius * (1 - ring * .14f);
        int alpha = ring % 2 == 0 ? 140 : 75;
        using (var pen = new Pen(Color.FromArgb(alpha, ring % 2 == 0 ? Palette.Cyan : Palette.Violet), ring == 0 ? 2.1f : 1.1f)) {
          g.DrawEllipse(pen, cx-r, cy-r, 2*r, 2*r);
        }
      }
      for (int i = 0; i < 6; i++) {
        float r = radius * (1f - i * .115f);
        float start = (tick * (i % 2 == 0 ? 1.2f : -1.65f)) + i * 63;
        using (var pen = new Pen(i % 2 == 0 ? Palette.Cyan : Palette.Violet, i < 2 ? 4 : 2.2f)) {
          pen.StartCap = LineCap.Round; pen.EndCap = LineCap.Round;
          g.DrawArc(pen, cx-r, cy-r, 2*r, 2*r, start, 54 + (i%3)*27);
          g.DrawArc(pen, cx-r, cy-r, 2*r, 2*r, start+190, 22 + i*3);
        }
      }
      float pulse = (float)(1 + .085 * Math.Sin(tick * .095));
      float glow = radius * .47f * pulse;
      using (var brush = new PathGradientBrush(new PointF[] {
        new PointF(cx-glow, cy), new PointF(cx, cy-glow),
        new PointF(cx+glow, cy), new PointF(cx, cy+glow)
      })) {
        brush.CenterPoint = new PointF(cx,cy);
        brush.CenterColor = Color.FromArgb(170, 41, 210, 236);
        brush.SurroundColors = new Color[] { Color.Transparent, Color.Transparent, Color.Transparent, Color.Transparent };
        g.FillEllipse(brush, cx-glow, cy-glow, glow*2, glow*2);
      }
      using (var brush = new SolidBrush(Color.FromArgb(180, Palette.Cyan)))
        g.FillEllipse(brush, cx-15*pulse, cy-15*pulse, 30*pulse, 30*pulse);
      using (var font = new Font("Consolas", 10, FontStyle.Bold))
      using (var brush = new SolidBrush(Palette.Mint)) {
        string state = "NEURAL CORE · ACTIVE";
        var size = g.MeasureString(state, font);
        g.DrawString(state, font, brush, cx - size.Width/2, h - 28);
      }
    }
  }

  internal sealed class MainWindow : Form {
    private readonly RichTextBox feed = new RichTextBox();
    private readonly TextBox prompt = Palette.Input();
    private readonly Button send = Palette.Button("EXECUTE  ↗", Palette.Cyan, 45);
    private readonly Label state = Palette.Label("INITIALIZING LOCAL CORE", 10, Palette.Soft, true);
    private readonly Label remote = Palette.Label("REMOTE RELAY  ·  NOT CHECKED", 9, Palette.Soft, true);
    private readonly Label ai = Palette.Label("CODEX  ·  CHECKING", 9, Palette.Soft, true);
    private readonly Label clock = Palette.Label("", 9, Palette.Soft, false);
    private readonly Timer poll = new Timer();
    private readonly Timer heartbeat = new Timer();
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private string taskId;
    private bool polling;
    private bool asking;
    private bool voice = true;
    private int lastEventCount;

    public MainWindow() {
      Text = "A.R.Y.A.N.  |  ADAPTIVE REASONING, YOUR AUTOMATION NEXUS";
      Icon = SystemIcons.Application;
      BackColor = Palette.Base; ForeColor = Palette.White;
      ClientSize = new Size(1370, 830); MinimumSize = new Size(1050, 655);
      StartPosition = FormStartPosition.CenterScreen;
      Font = new Font("Segoe UI", 10);

      var side = new Panel { Dock = DockStyle.Left, Width = 228, BackColor = Palette.Panel, Padding = new Padding(19) };
      Controls.Add(side);
      var brand = Palette.Label("A.R.Y.A.N.", 24, Palette.Cyan, true);
      brand.SetBounds(18, 26, 203, 45); side.Controls.Add(brand);
      var expansion = Palette.Label("ADAPTIVE REASONING", 9, Palette.Violet, true);
      expansion.SetBounds(20, 73, 206, 19); side.Controls.Add(expansion);
      var tagline = Palette.Label("YOUR AUTOMATION NEXUS", 7.8f, Palette.Soft, false);
      tagline.SetBounds(20, 94, 202, 19); side.Controls.Add(tagline);
      var navtitle = Palette.Label("N A V I G A T I O N", 8, Palette.Soft, true);
      navtitle.SetBounds(20, 155, 192, 22); side.Controls.Add(navtitle);
      var nav = new FlowLayoutPanel { Left = 16, Top = 188, Width = 196, Height = 410,
        FlowDirection = FlowDirection.TopDown, WrapContents = false, BackColor = Palette.Panel };
      side.Controls.Add(nav);
      Nav(nav, "◉   NEURAL CHAT", delegate { prompt.Focus(); });
      Nav(nav, "▣   CONNECTED PCs", async delegate { await RemoteCommand("devices", "REMOTE DEVICES"); });
      Nav(nav, "◇   REA ANALYSIS", async delegate { await ReaDialog(); });
      Nav(nav, "▤   DIAGNOSTICS", async delegate { await Diagnostics(); });
      Nav(nav, "◷   LOCAL SETTINGS", async delegate { await OpenSettings(); });
      Nav(nav, "⬡   REMOTE SIGN IN", async delegate { await RemoteLoginDialog(); });
      var version = Palette.Label("A.R.Y.A.N.  2.0.0\nLOCAL FIRST  ·  WINDOWS", 8.5f, Palette.Soft, true);
      version.SetBounds(19, 735, 200, 46); version.Anchor = AnchorStyles.Left | AnchorStyles.Bottom;
      side.Controls.Add(version);

      var aside = new Panel { Dock = DockStyle.Right, Width = 298, BackColor = Palette.Panel, Padding = new Padding(16) };
      Controls.Add(aside);
      var asideTitle = Palette.Label("LIVE NEURAL SYSTEM", 12, Palette.White, true);
      asideTitle.Dock = DockStyle.Top; asideTitle.Height = 40; aside.Controls.Add(asideTitle);
      var core = new NeuralCore { Dock = DockStyle.Top, Height = 280 };
      aside.Controls.Add(core); core.BringToFront();
      var conn = new Panel { Dock = DockStyle.Top, Height = 94, BackColor = Palette.Panel };
      aside.Controls.Add(conn); conn.BringToFront();
      ai.SetBounds(8, 6, 264, 30); conn.Controls.Add(ai);
      remote.SetBounds(8, 42, 264, 32); conn.Controls.Add(remote);
      var controls = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown,
        WrapContents = false, AutoScroll = true, Padding = new Padding(5, 14, 5, 10) };
      aside.Controls.Add(controls); controls.BringToFront();
      Quick(controls, "CONNECT LOCAL CODEX", Palette.Cyan, async delegate { await RemoteCommand("ai-login", "LOCAL CODEX SIGN IN"); });
      Quick(controls, "TOGGLE HEY ARYAN", Palette.Violet, async delegate { await ToggleVoice(); });
      Quick(controls, "LOCAL PERMISSIONS + VAULT", Palette.Cyan, async delegate { await OpenSettings(); });
      Quick(controls, "REMOTE SCREEN (CONSENT)", Palette.Cyan, async delegate { await RemoteScreen(); });
      Quick(controls, "REMOTE FILE BROWSER", Palette.Violet, async delegate { await RemoteFiles(); });
      Quick(controls, "DOWNLOAD FROM PC", Palette.Cyan, async delegate { await RemoteDownload(); });
      Quick(controls, "UPLOAD TO PC", Palette.Cyan, async delegate { await RemoteUpload(); });
      Quick(controls, "MESSAGE ANOTHER PC", Palette.Mint, async delegate { await RemoteMessage(); });
      Quick(controls, "REMOTE POWER CONTROL", Palette.Coral, async delegate { await RemotePower(); });
      Quick(controls, "CHECK REA ENGINE", Palette.Mint, async delegate { await RemoteCommand("rea-info", "BUILT-IN REA"); });
      Quick(controls, "CANCEL CURRENT TASK", Palette.Coral, async delegate { await CancelTask(); });

      var center = new Panel { Dock = DockStyle.Fill, BackColor = Palette.Base, Padding = new Padding(30, 22, 30, 24) };
      Controls.Add(center); center.BringToFront();
      var header = new Panel { Dock = DockStyle.Top, Height = 105, BackColor = Palette.Base };
      center.Controls.Add(header);
      var heading = Palette.Label("WELCOME TO THE NEXUS", 21, Palette.White, true);
      heading.SetBounds(0, 0, 750, 49); heading.Anchor = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top;
      header.Controls.Add(heading);
      var detail = Palette.Label("Your machine. Your intelligence. Total local control within your permissions.", 10, Palette.Soft, false);
      detail.SetBounds(1, 51, 760, 26); header.Controls.Add(detail);
      state.SetBounds(1, 81, 510, 24); state.ForeColor = Palette.Mint; header.Controls.Add(state);
      var composer = new Panel { Dock = DockStyle.Bottom, Height = 107, BackColor = Palette.Base };
      center.Controls.Add(composer);
      var hint = Palette.Label("TYPE A REQUEST  /  ENTER TO EXECUTE  /  LOCAL ACTIONS NEVER REQUIRE DASHBOARD LOGIN", 8.2f, Palette.Soft, false);
      hint.SetBounds(2, 1, 890, 23); composer.Controls.Add(hint);
      prompt.SetBounds(0, 36, 500, 45); prompt.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
      prompt.KeyDown += async delegate(object sender, KeyEventArgs e) {
        if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; await Send(); }
      };
      composer.Controls.Add(prompt);
      send.SetBounds(510, 34, 138, 46); send.Click += async delegate { await Send(); };
      composer.Controls.Add(send);
      composer.Resize += delegate {
        send.Left = composer.ClientSize.Width - send.Width;
        prompt.Width = Math.Max(170, send.Left - 14);
      };
      var divider = new Panel { Dock = DockStyle.Top, Height = 1, BackColor = Color.FromArgb(38, 72, 98) };
      center.Controls.Add(divider);
      feed.ReadOnly = true; feed.BorderStyle = BorderStyle.None; feed.Dock = DockStyle.Fill;
      feed.BackColor = Color.FromArgb(9, 16, 31); feed.ForeColor = Palette.White;
      feed.Font = new Font("Consolas", 11); feed.DetectUrls = true;
      feed.ScrollBars = RichTextBoxScrollBars.Vertical;
      center.Controls.Add(feed); feed.BringToFront();

      poll.Interval = 1100; poll.Tick += async delegate { await Poll(); }; poll.Start();
      heartbeat.Interval = 9000; heartbeat.Tick += async delegate { await RefreshState(); }; heartbeat.Start();
      Append("SYSTEM", "A.R.Y.A.N. 2.0 INITIALIZED\nAdaptive Reasoning, Your Automation Nexus\n\nLocal Codex and permissions are handled by this PC. The online relay is used only for other paired devices.\n\nTry: 'Find the document I edited yesterday', 'Open VS Code', or 'Check system health'.", Palette.Cyan);
      Shown += async delegate { prompt.Focus(); await RefreshState(); };
    }

    private void Nav(FlowLayoutPanel panel, string text, Action click) {
      var b = Palette.Button(text, Palette.Cyan, 46); b.Width = 192;
      b.TextAlign = ContentAlignment.MiddleLeft; b.Padding = new Padding(12, 0, 0, 0);
      b.Click += delegate { click(); }; panel.Controls.Add(b);
    }
    private void Quick(FlowLayoutPanel panel, string text, Color color, Action click) {
      var b = Palette.Button(text, color, 43); b.Width = 256;
      b.Click += delegate { click(); }; panel.Controls.Add(b);
    }
    private void Append(string who, string body, Color color) {
      if (IsDisposed || feed.IsDisposed) return;
      feed.SelectionStart = feed.TextLength; feed.SelectionLength = 0;
      feed.SelectionColor = color; feed.SelectionFont = new Font("Consolas", 10, FontStyle.Bold);
      feed.AppendText("\n  [ " + who + " ]    " + DateTime.Now.ToString("HH:mm:ss") + "\n");
      feed.SelectionColor = Palette.White; feed.SelectionFont = new Font("Consolas", 10.8f);
      feed.AppendText("  " + Regex.Replace(body ?? "", "\\x1B\\[[0-9;]*m", "").Replace("\n", "\n  ") + "\n");
      feed.SelectionStart = feed.TextLength; feed.ScrollToCaret();
    }
    private static string Value(Dictionary<string, object> obj, string key) {
      object v; return obj != null && obj.TryGetValue(key, out v) && v != null ? Convert.ToString(v) : "";
    }
    private Dictionary<string, object> Parse(string raw) {
      // Master CLI prints its interactive banner before a machine-readable result.
      string value = (raw ?? "").Trim();
      int lastObject = value.LastIndexOf("\n{");
      if (lastObject >= 0) value = value.Substring(lastObject + 1);
      return json.Deserialize<Dictionary<string, object>>(value);
    }
    private async Task<string> RunCli(string command, string input) {
      return await Task.Run(delegate {
        string dir = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(Application.ExecutablePath), ".."));
        string node = Path.Combine(dir, "runtime", "node.exe");
        string script = Path.Combine(dir, "app", "master.cjs");
        if (!File.Exists(node) || !File.Exists(script)) throw new Exception("A.R.Y.A.N. runtime is incomplete. Reinstall the desktop package.");
        var psi = new ProcessStartInfo { FileName = node, Arguments = "\"" + script + "\" " + command,
          UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true,
          RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = dir };
        using (var proc = new Process { StartInfo = psi }) {
          proc.Start();
          if (input != null) proc.StandardInput.Write(input);
          proc.StandardInput.Close();
          var stdout = proc.StandardOutput.ReadToEndAsync();
          var stderr = proc.StandardError.ReadToEndAsync();
          if (!proc.WaitForExit(120000)) { proc.Kill(); throw new Exception("Command timed out. Check the local task status."); }
          Task.WaitAll(stdout, stderr);
          if (proc.ExitCode != 0) throw new Exception((stderr.Result + "\n" + stdout.Result).Trim());
          return stdout.Result.Trim();
        }
      });
    }

    private async Task Send() {
      var text = prompt.Text.Trim(); if (text.Length == 0) return;
      if (!String.IsNullOrEmpty(taskId)) { Append("BUSY", "Finish or cancel the running request first.", Palette.Coral); return; }
      prompt.Clear(); Append("YOU", text, Palette.Violet);
      send.Enabled = false; state.Text = "LOCAL AI  ·  QUEUING";
      try {
        var reply = Parse(await RunCli("chat --stdin", text));
        taskId = Value(reply, "id");
        if (String.IsNullOrEmpty(taskId)) throw new Exception("Local agent did not return a task ID.");
        lastEventCount = 0; state.Text = "LOCAL AI  ·  WORKING";
      } catch (Exception e) { Append("ERROR", e.Message, Palette.Coral); state.Text = "LOCAL AI  ·  ERROR"; }
      finally { send.Enabled = true; }
    }

    private async Task Poll() {
      if (polling || String.IsNullOrEmpty(taskId) || asking) return;
      polling = true;
      try {
        var task = Parse(await RunCli("local-status " + taskId, null));
        var progress = Value(task, "status");
        state.Text = "LOCAL AI  ·  " + progress;
        object rawEvents;
        if (task.TryGetValue("events", out rawEvents)) {
          var events = rawEvents as System.Collections.ArrayList;
          if (events != null && events.Count > lastEventCount) {
            for (int i = lastEventCount; i < events.Count; i++) {
              var eventItem = events[i] as Dictionary<string, object>;
              if (eventItem == null || Value(eventItem, "type") != "message") continue;
              var data = eventItem["data"] as Dictionary<string, object>;
              if (data != null) Append("THOUGHT", Value(data, "text"), Palette.Soft);
            }
            lastEventCount = events.Count;
          }
        }
        object pending;
        if (progress == "WAITING_FOR_INPUT" && task.TryGetValue("pendingInput", out pending) && pending != null) {
          var details = pending as Dictionary<string, object>;
          if (details != null) {
            asking = true;
            bool isQuestion = Value(details, "kind") == "question";
            string answer = isQuestion ? TextPrompt.Ask(this, Value(details, "action"), Value(details, "details")) : "";
            bool approved = isQuestion ? !String.IsNullOrEmpty(answer) : MessageBox.Show(this,
              Value(details, "action") + "\n\n" + Value(details, "details"), "A.R.Y.A.N. · Permission requested",
              MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes;
            string result = await RunCli("local-respond " + taskId + " " + (approved ? "yes" : "no") + (isQuestion ? " " + QuoteArg(answer) : ""), null);
            Append("PERMISSION", approved ? "Approved locally." : "Declined locally.", approved ? Palette.Mint : Palette.Coral);
            asking = false;
          }
        }
        if (progress == "COMPLETED" || progress == "FAILED" || progress == "CANCELLED") {
          var result = Value(task, "result"); var error = Value(task, "error");
          Append(progress == "COMPLETED" ? "A.R.Y.A.N." : "TASK", result.Length > 0 ? result : error.Length > 0 ? error : progress,
            progress == "COMPLETED" ? Palette.Mint : Palette.Coral);
          taskId = null; state.Text = "LOCAL CORE  ·  READY";
        }
      } catch (Exception e) { Append("ERROR", e.Message, Palette.Coral); taskId = null; asking = false; }
      finally { polling = false; }
    }

    private static string QuoteArg(string str) { return "\"" + (str ?? "").Replace("\"", "\\\"") + "\""; }
    private async Task RemoteCommand(string command, string label) {
      Append(label, "Working…", Palette.Soft);
      try { Append(label, await RunCli(command, null), Palette.Mint); }
      catch (Exception e) { Append("ERROR", e.Message, Palette.Coral); }
    }
    private async Task RefreshState() {
      clock.Text = DateTime.Now.ToString("HH:mm");
      try {
        var info = Parse(await RunCli("local-info", null));
        ai.Text = "CODEX  ·  " + Value(info, "codex").ToUpperInvariant();
        voice = Value(info, "voiceEnabled") == "True";
        bool paired = Value(info, "paired") == "True";
        bool connected = Value(info, "connected") == "True";
        remote.Text = paired ? (connected ? "REMOTE RELAY  ·  LINKED" : "REMOTE RELAY  ·  OFFLINE") : "REMOTE RELAY  ·  OPTIONAL";
        if (String.IsNullOrEmpty(taskId)) state.Text = "LOCAL CORE  ·  READY";
      } catch (Exception e) { state.Text = "LOCAL CORE  ·  " + e.Message; }
    }
    private async Task Diagnostics() {
      await RemoteCommand("local-info", "LOCAL HEALTH");
      await RemoteCommand("rea-info", "REA ENGINE");
    }
    private async Task ToggleVoice() {
      voice = !voice;
      await RemoteCommand("voice " + (voice ? "on" : "off"), "WAKE WORD");
    }
    private async Task CancelTask() {
      if (String.IsNullOrEmpty(taskId)) { Append("STATUS", "No local task is running.", Palette.Soft); return; }
      await RemoteCommand("local-cancel " + taskId, "CANCEL TASK");
    }
    private async Task OpenSettings() {
      try {
        var info = Parse(await RunCli("local-ui", null));
        var url = Value(info, "url");
        if (String.IsNullOrEmpty(url)) throw new Exception("Local settings page is unavailable. Start the agent first.");
        Process.Start(url);
      } catch (Exception e) { Append("ERROR", e.Message, Palette.Coral); }
    }
    private async Task ReaDialog() {
      using (var dlg = new FolderBrowserDialog { Description = "Choose an application folder you own or are authorized to inspect with REA" }) {
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        await RemoteCommand("rea " + QuoteArg(dlg.SelectedPath), "REA · " + dlg.SelectedPath);
      }
    }
    private async Task RemoteLoginDialog() {
      string username = TextPrompt.Ask(this, "Remote relay account", "JARVIS dashboard username (only for controlling other paired PCs)");
      if (String.IsNullOrWhiteSpace(username)) return;
      string password = TextPrompt.Ask(this, "Remote relay password", "Password stored with Windows account protection", true);
      if (String.IsNullOrEmpty(password)) return;
      var payload = "{\"username\":" + json.Serialize(username) + ",\"password\":" + json.Serialize(password) + "}";
      await RemoteCommandInput("remote-login --stdin-json", payload, "REMOTE SIGN IN");
    }
    private async Task RemoteScreen() {
      string device = TextPrompt.Ask(this, "Remote screen", "Name of your paired Windows PC");
      if (String.IsNullOrEmpty(device)) return;
      await RemoteCommand("remote-screen " + QuoteArg(device), "REMOTE SCREEN / " + device);
      Append("NOTICE", "Screen capture is saved in Documents\\ARYAN\\Downloads\\Screenshots. The other PC must explicitly allow viewing.", Palette.Soft);
    }
    private async Task RemoteFiles() {
      string device = TextPrompt.Ask(this, "Remote file explorer", "Name of the paired Windows PC");
      if (String.IsNullOrEmpty(device)) return;
      string folder = TextPrompt.Ask(this, "Approved folder", "Optional path; leave blank for the PC's shared workspace");
      await RemoteCommand("remote-ls " + QuoteArg(device) + (String.IsNullOrEmpty(folder) ? "" : " " + QuoteArg(folder)), "REMOTE FILES");
    }
    private async Task RemoteMessage() {
      string device = TextPrompt.Ask(this, "On-screen messenger", "Name of the paired Windows PC");
      if (String.IsNullOrEmpty(device)) return;
      string message = TextPrompt.Ask(this, "Your message", "Text to show visibly on that PC");
      if (String.IsNullOrEmpty(message)) return;
      await RemoteCommand("message " + QuoteArg(device) + " " + QuoteArg(message), "REMOTE MESSENGER");
    }
    private async Task RemoteDownload() {
      string device = TextPrompt.Ask(this, "Remote download", "Paired PC name");
      if (String.IsNullOrEmpty(device)) return;
      string file = TextPrompt.Ask(this, "Remote file", "Absolute file path in that PC's approved directories");
      if (String.IsNullOrEmpty(file)) return;
      await RemoteCommand("remote-get " + QuoteArg(device) + " " + QuoteArg(file), "FILE DOWNLOAD");
    }
    private async Task RemoteUpload() {
      string device = TextPrompt.Ask(this, "Remote upload", "Paired PC name");
      if (String.IsNullOrEmpty(device)) return;
      string folder = TextPrompt.Ask(this, "Destination", "Absolute folder path approved on that PC");
      if (String.IsNullOrEmpty(folder)) return;
      using (var picker = new OpenFileDialog { Title = "Choose a file to upload (16 MB max)" }) {
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        await RemoteCommand("remote-put " + QuoteArg(device) + " " + QuoteArg(picker.FileName) + " " + QuoteArg(folder), "FILE UPLOAD");
      }
    }
    private async Task RemotePower() {
      string device = TextPrompt.Ask(this, "Remote power", "Name of the paired Windows PC");
      if (String.IsNullOrEmpty(device)) return;
      string action = TextPrompt.Ask(this, "Power action", "shutdown, restart, sleep, lock or cancel").ToLowerInvariant();
      if (action != "shutdown" && action != "restart" && action != "sleep" && action != "lock" && action != "cancel") {
        Append("ERROR", "Choose shutdown, restart, sleep, lock or cancel.", Palette.Coral); return;
      }
      if ((action == "shutdown" || action == "restart") && MessageBox.Show(this,
        "Really " + action + " " + device + "? Unsaved work could be lost. The target PC gets a cancellation window.",
        "A.R.Y.A.N. · Confirm remote power", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
      await RemoteCommand("remote-control " + QuoteArg(device) + " power." + action + " {} --confirm", "REMOTE POWER");
    }
    private async Task RemoteCommandInput(string command, string input, string title) {
      try { Append(title, await RunCli(command, input), Palette.Mint); }
      catch (Exception e) { Append("ERROR", e.Message, Palette.Coral); }
    }
  }

  internal static class TextPrompt {
    public static string Ask(IWin32Window owner, string question, string detail, bool secret = false) {
      using (var form = new Form { Text = "A.R.Y.A.N. · " + question, BackColor = Palette.Panel,
        ForeColor = Palette.White, FormBorderStyle = FormBorderStyle.FixedDialog, ClientSize = new Size(440, 172),
        StartPosition = FormStartPosition.CenterParent, MaximizeBox = false, MinimizeBox = false }) {
        var label = Palette.Label(detail, 10, Palette.Soft, false);
        label.SetBounds(18, 12, 405, 44); form.Controls.Add(label);
        var box = Palette.Input(); box.SetBounds(18, 64, 404, 34); box.UseSystemPasswordChar = secret;
        form.Controls.Add(box);
        var ok = Palette.Button("CONTINUE", Palette.Cyan, 36);
        ok.SetBounds(281, 114, 141, 36); ok.DialogResult = DialogResult.OK; form.Controls.Add(ok);
        form.AcceptButton = ok;
        return form.ShowDialog(owner) == DialogResult.OK ? box.Text.Trim() : "";
      }
    }
  }
}
