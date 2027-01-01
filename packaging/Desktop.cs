using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

sealed class Workbench : Form
{
    readonly bool smoke;
    readonly WebView2 view = new WebView2();
    readonly Label status = new Label();
    Process server;
    int result = 1;

    Workbench(bool test)
    {
        smoke = test;
        Text = "Probe  ·  电路调试工作台";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(246,247,249);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1480, 960);
        MinimumSize = new Size(740, 540);
        if (smoke) { Opacity = 0; ShowInTaskbar = false; }
        else if (Screen.PrimaryScreen.WorkingArea.Width < Width ||
                 Screen.PrimaryScreen.WorkingArea.Height < Height)
            WindowState = FormWindowState.Maximized;
        status.Text = "Probe";
        status.Dock = view.Dock = DockStyle.Fill;
        status.TextAlign = ContentAlignment.MiddleCenter;
        status.Font = new Font("Segoe UI", 22, FontStyle.Bold);
        status.ForeColor = Color.FromArgb(45,55,67);
        Controls.Add(view);
        Controls.Add(status);
        status.BringToFront();
        Shown += Start;
        FormClosed += delegate { StopService(); };
    }

    async void Start(object sender, EventArgs args)
    {
        try
        {
            string folder = AppDomain.CurrentDomain.BaseDirectory;
            string port = smoke ? "8746" : "8740";
            string origin = "http://127.0.0.1:" + port + "/";
            var launch = new ProcessStartInfo(Path.Combine(folder, "runtime", "python.exe"),
                "-I -B -u run.py --managed --port " + port);
            launch.WorkingDirectory = folder;
            launch.UseShellExecute = false;
            launch.CreateNoWindow = true;
            launch.RedirectStandardOutput = launch.RedirectStandardInput = true;
            server = Process.Start(launch);
            // Only navigate after our own child has bound its exclusive socket.
            var ready = server.StandardOutput.ReadLineAsync();
            if (await Task.WhenAny(ready, Task.Delay(15000)) != ready ||
                !(await ready ?? "").StartsWith("Probe  " + origin + "  ", StringComparison.Ordinal))
                throw new Exception("无法启动本地服务。请确认端口 " + port + " 可用。");
            string profile = smoke ? Path.Combine(Path.GetTempPath(), "Probe-smoke-" + Guid.NewGuid())
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                               "Probe", "WebView");
            var environment = await CoreWebView2Environment.CreateAsync(null, profile);
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed || server.HasExited) throw new Exception("本地服务已停止。");
            var core = view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.NavigationStarting += (o,e) => {
                e.Cancel = !(e.Uri.StartsWith(origin, StringComparison.Ordinal) ||
                             e.Uri.StartsWith("blob:" + origin, StringComparison.Ordinal));
            };
            core.NewWindowRequested += (o,e) => {
                e.Handled = true;
                if (e.Uri == "https://github.com/LinZzzzJ/Probe/releases/latest")
                    Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true });
            };
            core.NavigationCompleted += (o,e) => {
                if (e.IsSuccess) { status.Hide(); result = 0; }
                else { status.Text = "无法载入工作台"; status.Show(); }
                if (smoke) BeginInvoke(new Action(Close));
            };
            core.Navigate(origin);
            if (smoke) { await Task.Delay(25000); if (!IsDisposed) Close(); }
        }
        catch (Exception e)
        {
            if (IsDisposed) return;
            if (!smoke) MessageBox.Show(e.Message + "\n请检查 WebView2 运行时，或改用文件夹内的 Probe.cmd。",
                                         "Probe", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            Close();
        }
    }

    void StopService()
    {
        if (server == null) return;
        try {
            if (!server.HasExited) {
                server.StandardInput.Close();
                server.WaitForExit(2500);
            }
        } catch (InvalidOperationException) { }
        finally { server.Dispose(); }
    }

    [STAThread]
    static int Main(string[] args)
    {
        bool smoke = Array.IndexOf(args, "--smoke") >= 0;
        bool created;
        using (var unique = new Mutex(true, "Local\\ProbeWorkbench" + (smoke ? "Test" : ""), out created)) {
            if (!created) {
                if (!smoke) MessageBox.Show("工作台已在运行，请从任务栏切换至 Probe。", "Probe");
                return 2;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var form = new Workbench(smoke)) { Application.Run(form); return form.result; }
        }
    }
}
