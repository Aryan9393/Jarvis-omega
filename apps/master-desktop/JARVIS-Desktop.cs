// JARVIS OMEGA Master Desktop — real native WinForms application (.NET Framework 4.8).
// All actions call the authenticated Master CLI; no simulated devices or AI replies.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace JarvisOmegaDesktop {
  internal static class Program {
    [STAThread]
    private static void Main() {
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new MainWindow());
    }
  }

  internal sealed class MainWindow : Form {
    private readonly Color canvas = Color.FromArgb(6, 13, 25);
    private readonly Color panel = Color.FromArgb(12, 25, 43);
    private readonly Color cyan = Color.FromArgb(48, 224, 244);
    private readonly Color muted = Color.FromArgb(130, 154, 178);
    private readonly RichTextBox transcript = new RichTextBox();
    private readonly TextBox prompt = new TextBox();
    private readonly TextBox username = new TextBox();
    private readonly TextBox password = new TextBox();
    private readonly Label status = new Label();
    private readonly Button send = new Button();
    private readonly Panel orb = new Panel();
    private readonly Timer pulse = new Timer();
    private int frame = 0;

    private static Button MakeButton(string label, Color text, Color background) {
      return new Button { Text = label, Font = new Font("Segoe UI Semibold", 10), ForeColor = text,
        BackColor = background, FlatStyle = FlatStyle.Flat, Height = 42, Cursor = Cursors.Hand, Margin = new Padding(0, 0, 0, 10) };
    }
    private static Label Caption(string value, int size, Color color) {
      return new Label { Text = value, ForeColor = color, Font = new Font("Segoe UI", size, FontStyle.Bold), AutoSize = false,
        TextAlign = ContentAlignment.MiddleLeft };
    }

    public MainWindow() {
      Text = "JARVIS OMEGA — Master Command Center";
      Icon = SystemIcons.Application;
      ClientSize = new Size(1180, 735);
      MinimumSize = new Size(930, 620);
      StartPosition = FormStartPosition.CenterScreen;
      BackColor = canvas;
      ForeColor = Color.FromArgb(218, 240, 250);
      Font = new Font("Segoe UI", 10);

      var sidebar = new Panel { Dock = DockStyle.Left, Width = 218, BackColor = panel, Padding = new Padding(20) };
      Controls.Add(sidebar);
      var brand = Caption("J.A.R.V.I.S.", 21, cyan);
      brand.Location = new Point(20, 20); brand.Size = new Size(190, 38);
      sidebar.Controls.Add(brand);
      var byline = Caption("OMEGA  /  MASTER", 9, muted);
      byline.Location = new Point(21, 57); byline.Size = new Size(180, 26);
      sidebar.Controls.Add(byline);

      var nav = new FlowLayoutPanel { Location = new Point(18, 115), Width = 185, Height = 375, FlowDirection = FlowDirection.TopDown, WrapContents = false };
      sidebar.Controls.Add(nav);
      AddNav(nav, "COMMAND CENTER", () => ShowIntro());
      AddNav(nav, "CONNECTED DEVICES", () => Execute("devices", null, "Connected devices"));
      AddNav(nav, "SYSTEM DIAGNOSTICS", () => Execute("doctor", null, "Diagnostics"));
      AddNav(nav, "REA DEVELOPER TOOLS", () => Append("REA analysis runs only on explicitly selected files through the separately installed REA CLI. In a terminal: jarvis rea <path>."));
      AddNav(nav, "ONLINE DASHBOARD", () => OpenDashboard());

      var bottom = Caption("Device control: authenticated\nCapture: local consent required", 9, muted);
      bottom.Location = new Point(20, 575); bottom.Size = new Size(185, 65); bottom.Anchor = AnchorStyles.Left | AnchorStyles.Bottom;
      sidebar.Controls.Add(bottom);

      var right = new Panel { Dock = DockStyle.Right, Width = 252, BackColor = panel, Padding = new Padding(17) };
      Controls.Add(right);
      var intelligence = Caption("INTELLIGENCE", 13, cyan);
      intelligence.Location = new Point(17, 20); intelligence.Size = new Size(210, 32);
      right.Controls.Add(intelligence);
      orb.Location = new Point(44, 78); orb.Size = new Size(164, 164); orb.BackColor = panel;
      orb.Paint += DrawOrb;
      right.Controls.Add(orb);
      pulse.Interval = 90; pulse.Tick += (s, e) => { frame++; orb.Invalidate(); };
      pulse.Start();

      var authLabel = Caption("CLOUD DASHBOARD SESSION", 9, muted);
      authLabel.Location = new Point(18, 285); authLabel.Size = new Size(224, 28);
      right.Controls.Add(authLabel);
      username.Location = new Point(18, 324); username.Size = new Size(215, 28); username.PlaceholderTextSafe("Username");
      right.Controls.Add(username);
      password.Location = new Point(18, 366); password.Size = new Size(215, 28); password.UseSystemPasswordChar = true;
      right.Controls.Add(password);
      var login = MakeButton("SIGN IN SECURELY", cyan, Color.FromArgb(19, 52, 72));
      login.Location = new Point(18, 412); login.Width = 215;
      login.Click += async (s, e) => {
        var body = "{\"username\":" + Json(username.Text) + ",\"password\":" + Json(password.Text) + "}";
        password.Clear();
        await Execute("login --stdin-json", body, "Master sign-in");
      };
      right.Controls.Add(login);
      status.Location = new Point(18, 467); status.Size = new Size(218, 75);
      status.ForeColor = muted; status.Font = new Font("Segoe UI", 9);
      status.Text = "Backend configured in CLI:\njarvis config <Supabase URL>";
      right.Controls.Add(status);

      var work = new Panel { Dock = DockStyle.Fill, Padding = new Padding(28, 22, 28, 24) };
      Controls.Add(work);
      work.BringToFront();
      var title = Caption("NEURAL COMMAND CENTER", 19, Color.FromArgb(219, 241, 248));
      title.Dock = DockStyle.Top; title.Height = 50;
      work.Controls.Add(title);
      var subtitle = Caption("Live commands to Supabase · verified results · authorized devices", 10, muted);
      subtitle.Dock = DockStyle.Top; subtitle.Height = 32;
      work.Controls.Add(subtitle);
      var inputArea = new Panel { Dock = DockStyle.Bottom, Height = 86, BackColor = canvas };
      work.Controls.Add(inputArea);
      prompt.Location = new Point(0, 10); prompt.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
      prompt.Width = 530; prompt.Height = 39; prompt.BackColor = panel;
      prompt.ForeColor = Color.White; prompt.BorderStyle = BorderStyle.FixedSingle;
      prompt.Font = new Font("Consolas", 12); prompt.KeyDown += async (s, e) => {
        if (e.KeyCode == Keys.Enter && !e.Shift) { e.SuppressKeyPress = true; await SendPrompt(); }
      };
      inputArea.Controls.Add(prompt);
      send.Text = "SEND"; send.BackColor = Color.FromArgb(12, 96, 116); send.ForeColor = cyan;
      send.FlatStyle = FlatStyle.Flat; send.Width = 95; send.Height = 41;
      send.Anchor = AnchorStyles.Right | AnchorStyles.Top;
      send.Location = new Point(inputArea.Width - send.Width - 3, 8);
      send.Click += async (s, e) => await SendPrompt();
      inputArea.Controls.Add(send);
      inputArea.Resize += (s, e) => { send.Left = inputArea.ClientSize.Width - send.Width; prompt.Width = Math.Max(150, send.Left - 14); };

      transcript.Dock = DockStyle.Fill; transcript.ReadOnly = true; transcript.BorderStyle = BorderStyle.None;
      transcript.BackColor = Color.FromArgb(3, 11, 21); transcript.ForeColor = Color.FromArgb(198, 225, 236);
      transcript.Font = new Font("Consolas", 10.5f); transcript.ScrollBars = RichTextBoxScrollBars.Vertical;
      transcript.DetectUrls = true;
      work.Controls.Add(transcript);
      transcript.BringToFront();
      ShowIntro();
    }

    private void AddNav(FlowLayoutPanel parent, string text, Action handler) {
      var b = MakeButton(text, cyan, Color.FromArgb(14, 35, 56));
      b.Width = 182; b.TextAlign = ContentAlignment.MiddleLeft; b.Click += (s, e) => handler();
      parent.Controls.Add(b);
    }
    private void ShowIntro() {
      Append("J.A.R.V.I.S. OMEGA  /  MASTER ONLINE\n\nThe desktop uses the same authenticated central backend as your InfinityFree dashboard.\nNo local Codex sign-in is required for hosted cloud AI.\n\nCommands and model responses are genuine; unavailable integrations report errors.\n\nConfigure API: jarvis config https://PROJECT.supabase.co/functions/v1/jarvis-api");
    }
    private void OpenDashboard() {
      Append("Open your deployed InfinityFree URL in a browser. This native desktop intentionally does not embed a web page.");
    }
    private void Append(string message) {
      if (IsDisposed) return;
      transcript.AppendText("\n" + Regex.Replace(message ?? "", "\\x1B\\[[0-9;]*m", "") + "\n");
      transcript.SelectionStart = transcript.TextLength; transcript.ScrollToCaret();
    }
    private async Task SendPrompt() {
      var value = prompt.Text.Trim(); if (value.Length == 0) return;
      prompt.Clear();
      await Execute("chat --stdin", value, "You: " + value);
    }
    private async Task Execute(string command, string input, string heading) {
      send.Enabled = false; status.Text = "Executing authenticated request…";
      Append(heading);
      try {
        var output = await Task.Run(() => RunCli(command, input));
        Append(output);
        status.Text = "Last action completed. Check output for real status.";
      } catch (Exception e) {
        Append("ERROR: " + e.Message);
        status.Text = "Action failed. Inspect the transcript.";
      } finally { send.Enabled = true; }
    }
    private static string Json(string value) {
      return "\"" + (value ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "\\r").Replace("\n", "\\n") + "\"";
    }
    private static string RunCli(string command, string input) {
      var root = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(Application.ExecutablePath), ".."));
      var node = Path.Combine(root, "runtime", "node.exe");
      var master = Path.Combine(root, "app", "master.cjs");
      if (!File.Exists(node) || !File.Exists(master)) throw new Exception("Master runtime is missing. Reinstall JARVIS Master.");
      var psi = new ProcessStartInfo { FileName = node, Arguments = "\"" + master + "\" " + command,
        UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true,
        RedirectStandardOutput = true, RedirectStandardError = true };
      using (var proc = new Process { StartInfo = psi }) {
        proc.Start();
        if (input != null) proc.StandardInput.Write(input);
        proc.StandardInput.Close();
        var output = proc.StandardOutput.ReadToEndAsync();
        var errors = proc.StandardError.ReadToEndAsync();
        if (!proc.WaitForExit(90000)) { proc.Kill(); throw new Exception("Timed out. Check the dashboard Tasks page for ongoing work."); }
        Task.WaitAll(output, errors);
        var combined = output.Result + (errors.Result.Length == 0 ? "" : "\n" + errors.Result);
        if (proc.ExitCode != 0) throw new Exception(combined.Trim());
        return combined.Trim();
      }
    }

    private void DrawOrb(object sender, PaintEventArgs e) {
      var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
      int extent = 150, x = (orb.Width - extent) / 2, y = (orb.Height - extent) / 2;
      int alpha = 80 + (int)(30 * Math.Sin(frame / 8.0));
      using (var glow = new SolidBrush(Color.FromArgb(alpha, 4, 87, 117))) g.FillEllipse(glow, x - 5, y - 5, extent + 10, extent + 10);
      using (var ring = new Pen(cyan, 2.5f)) g.DrawEllipse(ring, x + 8, y + 8, extent - 16, extent - 16);
      using (var ring = new Pen(Color.FromArgb(90, 93, 125, 246), 1.5f)) g.DrawEllipse(ring, x + 27, y + 27, extent - 54, extent - 54);
      using (var core = new SolidBrush(Color.FromArgb(145, 25, 142, 178))) g.FillEllipse(core, x + 52, y + 52, extent - 104, extent - 104);
    }
  }

  internal static class TextBoxHint {
    // Native Windows Forms target keeps hints out of the password field.
    public static void PlaceholderTextSafe(this TextBox box, string text) {
      box.AccessibleDescription = text;
    }
  }
}
