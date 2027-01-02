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
    readonly bool verifySpace;
    readonly WebView2 view = new WebView2();
    readonly Label status = new Label();
    Process server;
    Spatial spatial;
    ProcessGroup group;
    bool updating, closing, spatialRecordVerified, spatialPanelsVerified, spatialExportsVerified;
    string origin;
    string profile;
    string python;
    readonly ProgressBar bar = new ProgressBar { Dock=DockStyle.Bottom, Style=ProgressBarStyle.Marquee, Height=4 };
    int result = 1;

    Workbench(bool test)
    {
        smoke = test;
        verifySpace = test && Environment.GetEnvironmentVariable("PROBE_TEST_SPACE") == "1";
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
        Controls.Add(bar);
        FormClosing += (o,e) => {
            if(updating){e.Cancel=true;return;}
            if(!smoke && result==0 && server!=null && !server.HasExited && Busy() &&
                MessageBox.Show(this,"有仪器任务或由 Probe 启动的 openEXP 窗口。退出将中止任务并关闭关联窗口，设备输出可能保持。请先确认设备状态并保存工作。继续退出？","Probe",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){
                e.Cancel=true;return;
            }
            closing=true;
        };
        Shown += Start;
        FormClosed += delegate { StopService(); };
    }

    async void Start(object sender, EventArgs args)
    {
        try
        {
            string port=smoke?"8746":"8740";
            origin="http://127.0.0.1:"+port+"/";
            status.Text="正在检查运行环境…";
            python=smoke?Environment.GetEnvironmentVariable("PROBE_TEST_PYTHON"):LocalSetup.Saved;
            if(smoke && String.IsNullOrEmpty(python))python=LocalSetup.Embedded;
            bool pick=!smoke && (python=="" || (ModifierKeys&Keys.Shift)!=0 ||
                Array.IndexOf(Environment.GetCommandLineArgs(),"--settings")>=0);
            if(!pick) {
                try{await Task.Run(()=>LocalSetup.Validate(python));}
                catch(Exception err){
                    if(smoke)throw;
                    if(closing)return;
                    MessageBox.Show(this,err.Message,"Probe · 请重新选择环境");
                    pick=true;
                }
            }
            if(closing)return;
            if(pick)using(var dialog=new EnvironmentPicker(python,true)){
                if(dialog.ShowDialog(this)!=DialogResult.OK){Close();return;}
                python=dialog.Python;
            }
            status.Text="正在打开工作台…";
            if(!smoke)Shortcut();
            string gate="import sys,os,runpy;assert sys.stdin.buffer.readline().strip()==b'start';sys.path.insert(0,os.environ['PROBE_PROJECT_HOME']);runpy.run_module('run',run_name='__main__')";
            var launch=LocalSetup.Command(python,"-I -B -X utf8 -u -c \""+gate+"\" --managed --port "+port);
            group=new ProcessGroup();
            server=group.Launch(launch);
            server.BeginErrorReadLine();
            // Only navigate after our own child has bound its exclusive socket.
            var ready = server.StandardOutput.ReadLineAsync();
            if (await Task.WhenAny(ready, Task.Delay(15000)) != ready ||
                !(await ready ?? "").StartsWith("Probe  " + origin + "  ", StringComparison.Ordinal))
                throw new Exception("无法启动本地服务。请确认端口 " + port + " 可用。");
            if(closing)return;
            server.EnableRaisingEvents=true;
            server.Exited+=delegate {
                if(!IsHandleCreated || closing)return;
                try{BeginInvoke(new Action(()=>{
                    if(closing)return;
                    result=1;
                    if(!smoke)MessageBox.Show(this,"本地服务已停止，请重新打开 Probe。","Probe");
                    Close();
                }));}catch(InvalidOperationException){}
            };
            profile = smoke ? Path.Combine(Path.GetTempPath(), "Probe-smoke-" + Guid.NewGuid())
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                               "Probe", "WebView");
            var environment = await CoreWebView2Environment.CreateAsync(null, profile);
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed || server.HasExited) throw new Exception("本地服务已停止。");
            var core = view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = true;
            core.WebMessageReceived += Message;
            await core.AddScriptToExecuteOnDocumentCreatedAsync("if(location.href==='"+origin+"')window.probeSpatial=true;if(location.href==='"+origin+"')window.probeSpatialTest="+(verifySpace?"true":"false")+";if(location.href==='"+origin+"')window.probeDesktop='"+(LocalSetup.Checkout?"source":"portable")+"';");
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.NavigationStarting += (o,e) => {
                if(e.Uri == origin) CloseSpace();
                e.Cancel = !(e.Uri.StartsWith(origin, StringComparison.Ordinal) ||
                             e.Uri.StartsWith("blob:" + origin, StringComparison.Ordinal));
            };
            core.NewWindowRequested += (o,e) => {
                e.Handled = true;
                if (e.Uri == "https://github.com/LinZzzzJ/Probe/releases/latest")
                    Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true });
            };
            core.NavigationCompleted += async (o,e) => {
                if (e.IsSuccess) { status.Hide(); bar.Hide(); if(!smoke)result=0; }
                else { status.Text = "无法载入工作台"; status.Show(); }
                if(smoke) {
                    try {
                        bool requestedSpace=false;
                        for(int i=0;!closing && e.IsSuccess && i<150;i++){
                            if (verifySpace) {
                                if(!requestedSpace) {
                                    string opened = await core.ExecuteScriptAsync(@"(() => {
                                        const button=document.querySelector('.spatialToggle');
                                        if(!button)return false;
                                        button.click();return true;
                                    })()");
                                    requestedSpace = opened == "true";
                                }
                                if (spatialRecordVerified && spatialPanelsVerified) {
                                    spatialExportsVerified = await core.ExecuteScriptAsync("window.probeSpatialExports?.csv===true && window.probeSpatialExports?.excel===true") == "true";
                                    if(spatialExportsVerified) { result=0; break; }
                                }
                            } else if(await core.ExecuteScriptAsync("!!(window.probeDesktop && document.querySelector('#root main, #root button'))")=="true"){result=0;break;}
                            await Task.Delay(100);
                        }
                        if(verifySpace && result!=0) result=spatialRecordVerified ? (spatialPanelsVerified?(spatialExportsVerified?7:6):5) : 4;
                    } catch(Exception) {result=1;}
                    if(!closing)Close();
                }
            };
            core.Navigate(origin);
            if (smoke) { await Task.Delay(25000); if (!IsDisposed) Close(); }
        }
        catch (Exception e)
        {
            if (closing || IsDisposed) return;
            if (!smoke) MessageBox.Show(e.Message + "\n请检查 WebView2 运行时。按住 Shift 启动可重新选择环境。",
                                         "Probe", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            Close();
        }
    }

    static void Shortcut() {
        try {
            string target=Path.Combine(LocalSetup.Root,"Probe.exe"), path=Path.Combine(LocalSetup.Root,"Probe.lnk");
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic link=shell.CreateShortcut(path);
            if(File.Exists(path)){
                string old=link.TargetPath;
                if(!old.Equals(Path.Combine(LocalSetup.Root,"Probe.cmd"),StringComparison.OrdinalIgnoreCase))return;
            }
            link.TargetPath=target;
            link.WorkingDirectory=LocalSetup.Root;
            link.Arguments="";
            link.WindowStyle=1;
            link.IconLocation=target+",0";
            link.Save();
        } catch(Exception) { /* Read-only checkouts can still launch. */ }
    }

    bool Busy() {
        try {
            var req=System.Net.WebRequest.Create(origin+"api/desktop-state");
            req.Timeout=1000;req.Proxy=null;
            using(var response=req.GetResponse())
            using(var reader=new StreamReader(response.GetResponseStream()))
                return !reader.ReadToEnd().Replace(" ","").Contains("\"busy\":false");
        }catch{return true;}
    }

    void CloseSpace() {
        if (spatial == null) return;
        spatial.Dispose();
        spatial = null;
    }

    void SpaceRequest(string action) {
        if (action == "space:close") { CloseSpace(); return; }
        try {
            if (action.StartsWith("space:open:")) {
                CloseSpace();
                Spatial source = null;
                source = new Spatial(verifySpace, reply => {
                    if (closing || !IsHandleCreated) return;
                    try {
                        BeginInvoke(new Action(() => {
                            if (closing || spatial != source) return;
                            if (reply == "return") { Activate(); reply = "closed"; }
                            if (reply == "closed" || reply.StartsWith("failed")) CloseSpace();
                            else if (reply == "verified:record") {
                                spatialRecordVerified = true;
                            }
                            else if (reply == "verified:panels") {
                                spatialPanelsVerified = true;
                            }
                            else if (reply.StartsWith("native:open:")) {
                                Activate();
                                reply = reply.Substring(12);
                            }
                            else if (reply.StartsWith("native:theme:")) {
                                reply = reply.Substring(7);
                            }
                            else if (reply.StartsWith("native:component:")) {
                                reply = reply.Substring(7);
                            }
                            else if (reply == "pilot" || reply == "bench" || reply == "report" ||
                                     reply == "sequence" || reply == "explore" || reply == "device" ||
                                     reply == "preferences" || reply == "details" || reply == "edit" || reply == "wave") Activate();
                            else if (reply != "record" && !reply.StartsWith("step:") &&
                                     !reply.StartsWith("report:export:")) return;
                            view.CoreWebView2.PostWebMessageAsString(reply);
                        }));
                    } catch (InvalidOperationException) {}
                });
                spatial = source;
            }
            if (spatial != null && (action.StartsWith("space:open:") || action.StartsWith("space:data:")))
                spatial.Send(action.Substring(11));
        } catch (Exception) {
            CloseSpace();
            view.CoreWebView2.PostWebMessageAsString("failed");
        }
    }

    async void Message(object sender,CoreWebView2WebMessageReceivedEventArgs e) {
        if((smoke && !verifySpace)||closing||updating||e.Source!=origin||view.CoreWebView2.Source!=origin||server.HasExited)return;
        string messageText;
        try { messageText=e.TryGetWebMessageAsString(); } catch (ArgumentException) { return; }
        if(messageText.StartsWith("space:")) { SpaceRequest(messageText); return; }
        if(smoke)return;
        string action=e.WebMessageAsJson;
        try{
            if(action=="\"probe-settings\""){
                using(var dialog=new EnvironmentPicker(LocalSetup.Saved,false))dialog.ShowDialog(this);
                return;
            }
            if(action!="\"probe-upgrade\"")return;
            if(Busy()){MessageBox.Show(this,"请先结束仪器任务，并关闭关联的 openEXP 窗口。","Probe");return;}
            string prompt=LocalSetup.Checkout?"从官方 GitHub 获取 main，试运行通过后快进当前分支。":"下载并校验最新发布包，在独立目录试运行，保留原版本。";
            if(MessageBox.Show(this,prompt+"\n将运行未签名的新版程序。请先备份工程。继续？","Probe · 更新",MessageBoxButtons.OKCancel,MessageBoxIcon.Question)!=DialogResult.OK)return;
            updating=true;
            view.Enabled=false;
            status.Text="正在获取并试运行新版…";
            status.Show();bar.Show();status.BringToFront();
            var command=LocalSetup.Command(LocalSetup.Embedded,"-I -B -X utf8 -u \""+Path.Combine(LocalSetup.Host,"server","desktop_update.py")+"\" "+(LocalSetup.Checkout?"source":"portable"));
            string selected=LocalSetup.Saved;
            command.EnvironmentVariables["PROBE_TEST_PYTHON"]=selected==LocalSetup.Embedded?"":selected;
            using(var jobs=new ProcessGroup())
            using(var worker=jobs.Launch(command)){
                worker.BeginErrorReadLine();
                string message=await worker.StandardOutput.ReadToEndAsync();
                worker.WaitForExit();
                MessageBox.Show(this,message.Trim()==""?"更新未完成，请稍后重试。":message.Trim(),"Probe · 更新");
                if(worker.ExitCode==10){updating=false;Close();}
            }
        }catch(Exception err){MessageBox.Show(this,err.Message,"Probe");}
        finally{updating=false;if(!closing){view.Enabled=true;status.Hide();bar.Hide();}}
    }

    void StopService()
    {
        CloseSpace();
        view.Dispose();
        if (server == null) { if(group!=null)group.Dispose(); return; }
        try {
            if (!server.HasExited) {
                server.StandardInput.Close();
                server.WaitForExit(4500);
            }
        } catch (InvalidOperationException) { }
        finally {
            group.Dispose();
            server.WaitForExit(1500);
            server.Dispose();
            if(smoke && profile!=null) {
                for(int i=0;i<10;i++)try{Directory.Delete(profile,true);break;}catch(IOException){Thread.Sleep(100);}catch(UnauthorizedAccessException){break;}
            }
        }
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
