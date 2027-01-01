using System;
using System.IO;
using System.Windows.Forms;
using System.Drawing;
using System.Text;
using System.Security.Cryptography;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Runtime.InteropServices;

static class LocalSetup
{
    public static string Host = AppDomain.CurrentDomain.BaseDirectory;
    public static bool Checkout = Array.IndexOf(Environment.GetCommandLineArgs(),"--checkout")>=0;
    public static string Root = Checkout ? Path.GetFullPath(Environment.GetEnvironmentVariable("PROBE_SOURCE_HOME")) : Host;
    public static string Embedded = Path.Combine(Host,"runtime","python.exe");
    public static string Settings {
        get {
            using(var sha=SHA256.Create()){
                string key=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Root.TrimEnd('\\').ToUpperInvariant()))).Replace("-","").Substring(0,24);
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Probe","Environments",key);
            }
        }
    }
    public static string Saved {
        get {
            string path=Path.Combine(Settings,"python.txt");
            if(!File.Exists(path))return "";
            string saved=File.ReadAllText(path).Trim();
            return saved=="embedded"?Embedded:saved;
        }
    }
    public static void Save(string python) {
        Directory.CreateDirectory(Settings);
        string path=Path.Combine(Settings,"python.txt"), temp=path+"."+Guid.NewGuid().ToString("N");
        File.WriteAllText(temp,python==Embedded?"embedded":python,Encoding.UTF8);
        if(File.Exists(path))File.Replace(temp,path,null);
        else File.Move(temp,path);
    }
    public static string Resolve(string folder) {
        folder=folder.Trim().Trim('"');
        if(!Path.IsPathRooted(folder)) throw new IOException("请选择虚拟环境的完整路径。");
        folder=Path.GetFullPath(folder);
        if(File.Exists(folder)&&Path.GetFileName(folder).Equals("python.exe",StringComparison.OrdinalIgnoreCase))return folder;
        foreach(string name in new[]{@"Scripts\python.exe","python.exe"}) {
            string f=Path.Combine(folder,name);
            if(File.Exists(f))return f;
        }
        throw new IOException("找不到 python.exe。请选择 Conda 或 venv 的环境目录。");
    }
    public static string Create(string parent) {
        if(!Directory.Exists(parent))throw new IOException("请先选择一个已有文件夹。");
        string target=Path.Combine(Path.GetFullPath(parent),"Probe-Python");
        if(Directory.Exists(target))throw new IOException("此处已有 Probe-Python。请选择已有环境或更换父目录。");
        string stage=target+"-"+Guid.NewGuid().ToString("N");
        string source=Path.GetDirectoryName(Embedded);
        Directory.CreateDirectory(stage);
        foreach(string file in Directory.GetFiles(source,"*",SearchOption.AllDirectories)) {
            string dst=Path.Combine(stage,file.Substring(source.Length+1));
            Directory.CreateDirectory(Path.GetDirectoryName(dst));
            File.Copy(file,dst);
        }
        // A private interpreter should never import modules from its parent directory.
        foreach(string path in Directory.GetFiles(stage,"python*._pth"))
            File.WriteAllLines(path,Array.FindAll(File.ReadAllLines(path),line=>line.Trim()!=".."),Encoding.ASCII);
        Validate(Path.Combine(stage,"python.exe"));
        Directory.Move(stage,target);
        return Path.Combine(target,"python.exe");
    }
    public static ProcessStartInfo Command(string python, string args) {
        if(!File.Exists(python))throw new IOException("已选环境不存在，请重新选择。");
        var start=new ProcessStartInfo(python,args);
        start.WorkingDirectory=Root;
        start.UseShellExecute=false;
        start.CreateNoWindow=true;
        start.RedirectStandardOutput=true;
        start.RedirectStandardError=true;
        start.RedirectStandardInput=true;
        var env=start.EnvironmentVariables;
        env.Remove("PYTHONHOME");env.Remove("PYTHONPATH");
        env.Remove("CONDA_PREFIX");env.Remove("VIRTUAL_ENV");
        string folder=Path.GetDirectoryName(python);
        if(Path.GetFileName(folder).Equals("Scripts",StringComparison.OrdinalIgnoreCase)){
            folder=Path.GetDirectoryName(folder);
            env["VIRTUAL_ENV"]=folder;
        } else if(Directory.Exists(Path.Combine(folder,"conda-meta")))env["CONDA_PREFIX"]=folder;
        env["PATH"]=folder+";"+Path.Combine(folder,@"Library\bin")+";"+Path.Combine(folder,"Scripts")+";"+env["PATH"];
        env["PROBE_DESKTOP_HOME"]=Host;
        env["PROBE_PROJECT_HOME"]=Root;
        return start;
    }

    public static void Validate(string python) {
        string script="import sys,os;assert sys.stdin.buffer.readline().strip()==b'start';assert sys.version_info>=(3,11);import ssl,sqlite3,ctypes;sys.path.insert(0,os.environ['PROBE_PROJECT_HOME']);sys.path.insert(1,os.path.join(os.environ['PROBE_DESKTOP_HOME'],'dependencies.zip'));import olefile,pypdf,server.bench,run;assert (run.STATIC/'index.html').is_file();print('PROBE_OK')";
        using(var group=new ProcessGroup())
        using(var proc=group.Launch(Command(python,"-I -B -X utf8 -c \""+script+"\""))) {
            proc.StandardInput.Close();
            var stdout=proc.StandardOutput.ReadToEndAsync();
            var errors=proc.StandardError.ReadToEndAsync();
            if(!proc.WaitForExit(20000)){proc.Kill();throw new IOException("环境检查超时，请更换解释器。");}
            if(proc.ExitCode!=0||!stdout.Result.Contains("PROBE_OK")){
                string err=errors.Result.Trim();
                throw new IOException("请使用 Python 3.11 或更高版本，或改用内置环境。\n"+err.Substring(Math.Max(0,err.Length-260)));
            }
        }
    }
}

sealed class EnvironmentPicker : Form
{
    readonly RadioButton builtIn=new RadioButton(), custom=new RadioButton(), create=new RadioButton();
    readonly TextBox path=new TextBox();
    readonly Button choose=new Button(), apply=new Button();
    readonly Label info=new Label();
    readonly ProgressBar progress=new ProgressBar();
    public string Python;
    bool working;

    public EnvironmentPicker(string existing,bool initial) {
        AutoScaleMode=AutoScaleMode.Dpi;
        Text="Probe  ·  运行环境";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font=new Font("Microsoft YaHei UI",10);
        StartPosition=FormStartPosition.CenterScreen;
        ClientSize=new Size(550,487);
        FormBorderStyle=FormBorderStyle.FixedDialog;
        MaximizeBox=MinimizeBox=false;
        BackColor=Color.White;
        ForeColor=Color.FromArgb(27,32,41);
        var brand=new Label { Text="Probe    /    "+Application.ProductVersion,ForeColor=Color.FromArgb(0,99,210)};
        var title=new Label { Text="选择运行环境",Font=new Font(Font.FontFamily,19,FontStyle.Bold)};
        var sub=new Label { Text="只在这台电脑上使用，随时可在偏好设置中更换。",ForeColor=Color.DimGray};
        Put(brand,32,24,470,26);Put(title,30,53,478,43);Put(sub,33,99,484,25);
        builtIn.Text="内置 Python    ·    无需安装";
        custom.Text="使用已有环境    ·    Conda 或 venv";
        create.Text="在指定目录创建独立的 Probe-Python";
        Put(builtIn,34,136,480,33);Put(custom,34,177,480,33);Put(create,34,218,480,33);
        Put(path,34,267,394,31);Put(choose,439,264,77,32);choose.Text="浏览…";
        Put(info,34,308,480,76);info.ForeColor=Color.DimGray;
        Put(progress,34,388,480,4);progress.Visible=false;progress.Style=ProgressBarStyle.Marquee;
        apply.BackColor=Color.FromArgb(4,103,220);apply.ForeColor=Color.White;apply.FlatStyle=FlatStyle.Flat;
        apply.FlatAppearance.BorderSize=0;apply.Text=initial?"启动 Probe":"保存，重启生效";
        Put(apply,34,410,480,46);AcceptButton=apply;
        path.Text=existing!=LocalSetup.Embedded?existing:"";
        if(path.Text=="")foreach(var name in new[]{".conda",".venv"}) {
            string f=Path.Combine(LocalSetup.Root,name);
            if(Directory.Exists(f)){path.Text=f;break;}
        }
        builtIn.CheckedChanged+=Changed;custom.CheckedChanged+=Changed;create.CheckedChanged+=Changed;
        if(existing!=""&&existing!=LocalSetup.Embedded)custom.Checked=true;else builtIn.Checked=true;
        choose.Click+=delegate {
            using(var browser=new FolderBrowserDialog()){
                browser.Description=create.Checked?"选择存放独立环境的父文件夹":"选择包含 python.exe 或 Scripts 的环境文件夹";
                if(Directory.Exists(path.Text))browser.SelectedPath=path.Text;
                if(browser.ShowDialog(this)==DialogResult.OK)path.Text=browser.SelectedPath;
            }
        };
        apply.Click+=Apply;
        FormClosing+=(o,e)=>{if(working&&e.CloseReason==CloseReason.UserClosing)e.Cancel=true;};
    }
    void Put(Control c,int x,int y,int width,int height){c.SetBounds(x,y,width,height);Controls.Add(c);}
    void Changed(object sender,EventArgs e) {
        path.Enabled=choose.Enabled=!builtIn.Checked;
        info.Text=builtIn.Checked?"已包含界面和依赖，无需安装 Node.js。":create.Checked?"将在此目录下创建独立运行环境，不覆盖已有文件。":"可粘贴文件夹或 python.exe 的路径。仅使用可信环境，应用依赖独立加载，不执行 pip 安装。";
    }
    async void Apply(object o,EventArgs e) {
        if(working)return;
        bool fresh=create.Checked, embedded=builtIn.Checked;
        string input=path.Text.Trim().Trim('"');
        working=true;progress.Visible=true;
        apply.Enabled=choose.Enabled=path.Enabled=builtIn.Enabled=custom.Enabled=create.Enabled=false;
        info.Text=fresh?"正在创建并验证独立环境…":"正在验证解释器和应用依赖…";
        try {
            Python=await Task.Run(()=>{
                string python=embedded?LocalSetup.Embedded:fresh?LocalSetup.Create(input):LocalSetup.Resolve(input);
                if(!fresh)LocalSetup.Validate(python);
                LocalSetup.Save(python);
                return python;
            });
            working=false;
            DialogResult=DialogResult.OK;
        } catch(Exception err) {
            working=false;progress.Visible=false;
            apply.Enabled=builtIn.Enabled=custom.Enabled=create.Enabled=true;
            choose.Enabled=path.Enabled=!builtIn.Checked;
            info.Text=err.Message;apply.Text="重试";
        }
    }
}
