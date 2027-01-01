using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

// Only the server, maintenance workers and their descendants are attached.
// They wait on stdin before importing any project code or spawning other processes.
sealed class ProcessGroup : IDisposable
{
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr security,string name);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int kind,IntPtr data,uint length);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    IntPtr job;
    public ProcessGroup() {
        job=CreateJobObject(IntPtr.Zero,null);
        if(job==IntPtr.Zero)throw new Win32Exception();
        // JOBOBJECT_EXTENDED_LIMIT_INFORMATION on Windows x64.
        IntPtr limits=Marshal.AllocHGlobal(144);
        try{
            Marshal.Copy(new byte[144],0,limits,144);
            Marshal.WriteInt32(limits,16,0x2000); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if(!SetInformationJobObject(job,9,limits,144))throw new Win32Exception();
        }catch{Dispose();throw;}
        finally{Marshal.FreeHGlobal(limits);}
    }
    public Process Launch(ProcessStartInfo info) {
        info.StandardErrorEncoding=Encoding.UTF8;
        info.StandardOutputEncoding=Encoding.UTF8;
        var child=Process.Start(info);
        try {
            if(!AssignProcessToJobObject(job,child.Handle))throw new Win32Exception();
            child.StandardInput.WriteLine("start");
            child.StandardInput.Flush();
            return child;
        }catch{
            try{if(!child.HasExited)child.Kill();}catch{}
            child.Dispose();throw;
        }
    }
    public void Dispose(){if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}}
}
