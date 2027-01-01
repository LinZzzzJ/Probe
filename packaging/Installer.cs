using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Windows.Forms;

static class Installer
{
    static string Digest(string path)
    {
        using (var algorithm = SHA256.Create())
        using (var input = File.OpenRead(path))
            return BitConverter.ToString(algorithm.ComputeHash(input)).Replace("-", "").ToLowerInvariant();
    }

    static Dictionary<string,string> Verify(string root)
    {
        var files = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in File.ReadAllLines(Path.Combine(root,"package-files.txt"))) {
            var m = Regex.Match(row, @"^([a-f0-9]{64})  ([A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*)$");
            string name = m.Groups[2].Value;
            if (!m.Success || name.Contains("..") || name.StartsWith("./") ||
                name.Contains("/./") || name.EndsWith(".") || name.Contains("./"))
                throw new Exception("文件清单无效。");
            if (Digest(Path.Combine(root,name)) != m.Groups[1].Value)
                throw new Exception("文件校验失败 · " + name);
            files.Add(name, m.Groups[1].Value);
        }
        foreach (var name in new string[]{"Probe.exe", "runtime/python.exe", "version.txt", "run.py", "dist/index.html"})
            if (!files.ContainsKey(name)) throw new Exception("文件缺失 · " + name);
        return files;
    }

    [STAThread]
    static int Main(string[] args)
    {
        bool verify = Array.IndexOf(args, "--verify") >= 0;
        try {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            var files = Verify(root);
            string version = File.ReadAllText(Path.Combine(root,"version.txt"));
            if (!Regex.IsMatch(version, @"\A\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.[1-9]\d*)?\z")) throw new Exception("版本号无效。");
            string target = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                         "Probe", "app", version);
            if (verify) return 0;
            if (Directory.Exists(target))
                throw new Exception("该版本目录已存在，未覆盖。\n" + target);
            if (MessageBox.Show("安装 Probe " + version + " 到当前用户目录？\n" + target +
                "\n\n保留其他版本。安装完成后打开所在文件夹。", "Probe", MessageBoxButtons.OKCancel,
                MessageBoxIcon.Question) != DialogResult.OK) return 0;
            string staging = target + "-" + Guid.NewGuid().ToString("N");
            Directory.CreateDirectory(staging);
            foreach (var f in files) {
                string to = Path.Combine(staging, f.Key);
                Directory.CreateDirectory(Path.GetDirectoryName(to));
                File.Copy(Path.Combine(root,f.Key), to);
                if (Digest(to) != f.Value) throw new Exception("复制校验失败 · " + f.Key);
            }
            File.Copy(Path.Combine(root,"package-files.txt"),Path.Combine(staging,"package-files.txt"));
            Directory.Move(staging,target);
            Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
            return 0;
        } catch (Exception e) {
            if (!verify) MessageBox.Show(e.Message, "Probe", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }
}
