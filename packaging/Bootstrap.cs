using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

// A console-free executable checked in with the corresponding frontend and runtime.
// Run the desktop host from a versioned cache so that a later pull can replace this file.
static class Bootstrap
{
    const string Expected = "@DIGEST@";
    static string Digest(Stream input) {
        using(var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant();
    }

    static bool Intact(string path) {
        try {
            string manifest=Path.Combine(path,"package-files.txt");
            using(var f=File.OpenRead(manifest)) if (Digest(f)!="@MANIFEST@") return false;
            foreach(string row in File.ReadAllLines(manifest)) {
                using(var f=File.OpenRead(Path.Combine(path,row.Substring(66))))
                    if(Digest(f)!=row.Substring(0,64)) return false;
            }
            return true;
        } catch(IOException) { return false; }
    }

    static string Unpack() {
        string cache=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Probe","Builds");
        string target=Path.Combine(cache,Expected.Substring(0,20));
        using(var mutex=new Mutex(false,@"Local\ProbePrepare-"+Expected.Substring(0,20))) {
            try { if(!mutex.WaitOne(30000)) throw new IOException("另一个启动器正在准备文件。"); }
            catch(AbandonedMutexException) {}
            try {
                string folder=Path.Combine(target,"Probe");
                if(Intact(folder))return folder;
                Directory.CreateDirectory(cache);
                string stage=target+"-"+Guid.NewGuid().ToString("N");
                using(var data=Assembly.GetExecutingAssembly().GetManifestResourceStream("Probe.zip")) {
                    if(Digest(data)!=Expected)throw new IOException("启动文件损坏，请重新拉取 Probe.exe。");
                    data.Position=0;
                    using(var archive=new ZipArchive(data,ZipArchiveMode.Read))archive.ExtractToDirectory(stage);
                }
                if(!Intact(Path.Combine(stage,"Probe")))throw new IOException("文件校验失败。");
                if(Directory.Exists(target))Directory.Move(target,target+".old-"+Guid.NewGuid().ToString("N"));
                Directory.Move(stage,target);
                return folder;
            } finally { mutex.ReleaseMutex(); }
        }
    }

    [STAThread] static int Main(string[] args) {
        bool test=Array.IndexOf(args,"--smoke")>=0;
        try {
            string root=AppDomain.CurrentDomain.BaseDirectory;
            bool settings=Array.IndexOf(args,"--settings")>=0 || (Control.ModifierKeys&Keys.Shift)!=0;
            if(!File.Exists(Path.Combine(root,"run.py")))throw new IOException("请将 Probe.exe 保留在源码根目录。");
            string folder=Unpack();
            var start=new ProcessStartInfo(Path.Combine(folder,"Probe.exe"));
            start.WorkingDirectory=folder;
            start.UseShellExecute=false;
            start.CreateNoWindow=true;
            start.EnvironmentVariables["PROBE_SOURCE_HOME"]=root;
            start.Arguments="--checkout"+(test?" --smoke":"")+(settings?" --settings":"");
            using(var child=Process.Start(start)) {
                if(!test)return 0;
                return child.WaitForExit(50000)? child.ExitCode:3;
            }
        } catch(Exception e) {
            if(!test)MessageBox.Show(e.Message,"Probe",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}
