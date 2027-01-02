using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;

// One sidecar per desktop. Its only inbound actions are selecting a step and returning.
sealed class Spatial : IDisposable {
    readonly ProcessGroup jobs = new ProcessGroup();
    readonly BlockingCollection<string> pending = new BlockingCollection<string>(64);
    readonly Process process;
    bool disposed;

    public Spatial(bool verify, Action<string> receive) {
        var script = Path.Combine(LocalSetup.Host, "spatial", "main.py");
        var info = LocalSetup.Command(LocalSetup.Embedded, "-I -B -X utf8 -u \"" + script + "\" --pipe");
        if (verify) info.Arguments += " --verify";
        info.WorkingDirectory = LocalSetup.Host;
        process = jobs.Launch(info);
        process.OutputDataReceived += (sender, e) => {
            if (e.Data != null) receive(e.Data);
        };
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        Task.Run(() => {
            try {
                var stream = process.StandardInput.BaseStream;
                foreach (var line in pending.GetConsumingEnumerable()) {
                    byte[] bytes = Encoding.UTF8.GetBytes(line + "\n");
                    stream.Write(bytes, 0, bytes.Length);
                    stream.Flush();
                }
            } catch (IOException) {}
              catch (InvalidOperationException) {}
        });
        Task.Run(() => {
            process.WaitForExit();
            int code = process.ExitCode;
            process.Dispose();
            receive(code == 0 ? "closed" : "failed:"+code);
        });
    }

    public void Send(string data) {
        if (!disposed && !pending.TryAdd(data)) throw new IOException("空间视图没有响应。");
    }

    public void Dispose() {
        if (disposed) return;
        disposed = true;
        pending.CompleteAdding();
        jobs.Dispose();
    }
}
