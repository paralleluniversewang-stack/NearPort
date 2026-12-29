using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Microsoft.Web.WebView2.Core;

namespace NearPort;

internal static class AppStorage
{
    internal const string Version="2.1.0";
    internal const string WebRuntime="https://developer.microsoft.com/microsoft-edge/webview2/#download-section";
    const string LoaderDigest="462B36FD1BE6CA9F7563466A89E57C41EF4A4DEF3E0A84FA885D203AEA4A3AAF";
    internal static string Home {get;private set;}="";
    internal static string Inbox {get;private set;}="";
    internal static string HostRoot {get;private set;}="";

    [DllImport("shell32.dll",CharSet=CharSet.Unicode)]
    static extern int SHGetKnownFolderPath(ref Guid id,uint flags,IntPtr user,out IntPtr path);

    internal static string DataDirectory(string directory){
        var absolute=LocalFiles.Normal(directory);
        string? existing=absolute;
        while(existing!=null&&!Directory.Exists(existing))existing=Path.GetDirectoryName(existing);
        if(existing==null)throw new IOException();
        LocalFiles.VerifyPath(existing);
        Directory.CreateDirectory(absolute);
        LocalFiles.VerifyPath(absolute);
        return absolute;
    }
    internal static string DownloadsInbox(string downloads,string fallback){
        try{
            var parent=LocalFiles.Normal(downloads);
            if(!Directory.Exists(parent))return fallback;
            LocalFiles.VerifyPath(parent);
            var dest=Path.Combine(parent,"近岸收件箱");
            if(File.Exists(dest))return fallback;
            if(Directory.Exists(dest))LocalFiles.VerifyPath(dest);
            return dest;
        }catch{return fallback;}
    }
    static string FindInbox(string fallback){
        IntPtr p=IntPtr.Zero;
        try{
            Guid id=new("374de290-123f-4565-9164-39c4925e467b");
            if(SHGetKnownFolderPath(ref id,0,IntPtr.Zero,out p)!=0||p==IntPtr.Zero)return fallback;
            return DownloadsInbox(Marshal.PtrToStringUni(p)??"",fallback);
        }catch{return fallback;}
        finally{if(p!=IntPtr.Zero)Marshal.FreeCoTaskMem(p);}
    }
    internal static void Initialize(){
#if QA
        Home=DataDirectory(Environment.GetEnvironmentVariable("NEARPORT_TEST_FOLDER")??throw new InvalidOperationException("Test directory missing"));
        Inbox=Path.Combine(Home,"收件箱");
#else
        if(Program.CheckOnly){
            Home=DataDirectory(Path.Combine(Path.GetTempPath(),"NearPort-Check-"+HubUtil.Id(7)));
            Inbox=Path.Combine(Home,"收件箱");
        }else{
            string data=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if(string.IsNullOrWhiteSpace(data))throw new IOException(UiLanguage.Pick("本地应用数据目录不可用。", "Local application data is unavailable."));
            Home=DataDirectory(Path.Combine(data,"NearPort"));
            Inbox=FindInbox(Path.Combine(Home,"收件箱"));
        }
#endif
        HostRoot=DataDirectory(Path.Combine(Home,"本机数据","服务"));
    }
    internal static void ConfigureRuntime(){
        // .NET extracts the embedded native library into its per-user bundle directory.
        // Only accept the exact Microsoft binary the release was built with.
        var dirs=(AppContext.GetData("NATIVE_DLL_SEARCH_DIRECTORIES") as string??"")
            .Split(Path.PathSeparator,StringSplitOptions.RemoveEmptyEntries).Append(AppContext.BaseDirectory);
        foreach(var folder in dirs.Distinct(StringComparer.OrdinalIgnoreCase)){
            if(!Path.IsPathFullyQualified(folder)||folder.StartsWith(@"\\"))continue;
            string file=Path.Combine(folder,"WebView2Loader.dll");
            if(!File.Exists(file))continue;
            using var data=File.OpenRead(file);
            if(data.Length!=165968||Convert.ToHexString(SHA256.HashData(data))!=LoaderDigest)continue;
            CoreWebView2Environment.SetLoaderDllFolderPath(folder);
            return;
        }
        throw new InvalidDataException(UiLanguage.Pick("未找到随程序打包的 WebView2 组件。请从完整发行包重新解压近岸。", "The bundled WebView2 component is missing. Extract the full NearPort package again."));
    }
}
