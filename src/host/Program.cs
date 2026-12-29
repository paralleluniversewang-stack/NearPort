using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Drawing.Imaging;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace NearPort;

internal static class Program
{
    internal static bool CheckOnly;
    static bool EnglishCheck;
    internal static string CheckText(string zh,string en)=>EnglishCheck?en:zh;
    internal static int CheckResult=1;
    internal static void CheckDone(bool passed,string reason){
        CheckResult=passed?0:1;
        try{
            string folder=AppStorage.DataDirectory(Path.Combine(AppStorage.Home,"本机数据"));
            string filename=Path.Combine(folder,CheckText("自检-","Check-")+DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+HubUtil.Id(3)+".txt");
            using var log=new StreamWriter(new FileStream(filename,FileMode.CreateNew,FileAccess.Write),new System.Text.UTF8Encoding(true));
            log.WriteLine(passed?CheckText("本机自检通过","Local check passed"):CheckText("本机自检未通过","Local check failed"));
            log.WriteLine(reason);
            log.WriteLine(CheckText("检查仅使用本机回环地址，无法验证手机、路由器或防火墙。","Loopback only. Phone, router and firewall compatibility were not tested."));
        }catch{CheckResult=2;}
    }
    internal static void StartupError(Exception ex){
        if(ex is WebView2RuntimeNotFoundException){
            if(MessageBox.Show(UiLanguage.Pick("这台电脑缺少 Microsoft Edge WebView2 运行时。安装后再打开近岸即可。\r\n\r\n是否打开微软官方下载页？请选择 Evergreen Runtime。", "Microsoft Edge WebView2 Runtime is required. Install it and reopen NearPort.\r\n\r\nOpen Microsoft’s download page? Choose Evergreen Runtime."),
                UiLanguage.Pick("近岸 · 需要 WebView2", "NearPort · WebView2 required"),MessageBoxButtons.YesNo,MessageBoxIcon.Information)==DialogResult.Yes){
                try{Process.Start(new ProcessStartInfo(AppStorage.WebRuntime){UseShellExecute=true});}
                catch{MessageBox.Show(UiLanguage.Pick("请在浏览器中打开微软官网\r\n", "Open Microsoft’s website in your browser\r\n")+AppStorage.WebRuntime,UiLanguage.Pick("近岸", "NearPort"));}
            }
            return;
        }
        string detail=ex is InvalidDataException?ex.Message:UiLanguage.Pick("请检查本机可用磁盘空间、用户目录写入权限以及 WebView2 运行时。", "Check free space, write permissions and the WebView2 Runtime.");
        MessageBox.Show(detail+UiLanguage.Pick("\r\n\r\n错误类型  ", "\r\n\r\nError type  ")+ex.GetType().Name,UiLanguage.Pick("近岸 · 启动失败", "NearPort · Startup failed"),MessageBoxButtons.OK,MessageBoxIcon.Error);
    }
    [STAThread]
    public static int Main(string[] args){
        CheckOnly=args.Length==1&&(args[0]=="--自检"||args[0]=="--self-test");
        EnglishCheck=CheckOnly&&args[0]=="--self-test";
        ApplicationConfiguration.Initialize();
        try{AppStorage.Initialize();}
        catch(Exception e){if(!CheckOnly)StartupError(e);return 1;}
        string home=AppStorage.Home;
        string stamp=Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(home.ToLowerInvariant())))[..16];
        using var guard=new Mutex(true,@"Local\NearPort-"+stamp,out bool first);
        if(!first){
            if(CheckOnly){CheckDone(false,CheckText("请先关闭已打开的近岸窗口，再进行检查。","Close NearPort before running the check."));return 1;}
            MessageBox.Show(UiLanguage.Pick("近岸正开着。把文件拖到原窗口就能继续。", "NearPort is running. Drop your files in the open window."),UiLanguage.Pick("近岸", "NearPort"));return 0;
        }
        try{
            AppStorage.ConfigureRuntime();
            Sodium.Ensure();
            Application.Run(new Desk(home,CheckOnly?[]:args));
            return CheckOnly?CheckResult:0;
        }catch(Exception ex){
#if QA
            File.WriteAllText(Path.Combine(home,"qa-fail.txt"),ex.ToString());
#else
            if(CheckOnly){CheckDone(false,ex.GetType().Name+CheckText(" · 检查程序完整性和 WebView2 运行时。"," · Check the application files and WebView2 Runtime."));return 1;}
            StartupError(ex);
#endif
            return 1;
        }finally{guard.ReleaseMutex();}
    }
}

internal sealed partial class Desk : Form
{
    const string Origin="https://nearport.invalid/";
    readonly Station station;
    readonly WebView2 browser=new();
    readonly Dictionary<string,byte[]> assets=new();
    readonly string[] args;
    readonly System.Windows.Forms.Timer pulse=new(){Interval=480};
    CoreWebView2? core;
    CoreWebView2Environment? env;
    Trial? trial;
    long stateSent=-1;
    bool ready,closing,okClose,checking,loading;
    int busy;
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h,int attr,ref int v,int size);
    internal Desk(string home,string[] args){
        this.args=args;
        station=new Station(home,AppStorage.Inbox);
        Text=UiLanguage.Pick("近岸    /    NEARPORT", "NearPort");
        Icon=Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
        StartPosition=FormStartPosition.CenterScreen;
        BackColor=Color.FromArgb(246,245,239);
        AutoScaleMode=AutoScaleMode.None;
        double k=DeviceDpi/96d;
        var monitor=Screen.PrimaryScreen!.WorkingArea;
        MinimumSize=new Size(Math.Min(monitor.Width,(int)(806*k)),Math.Min(monitor.Height,(int)(586*k)));
        Size=new Size(Math.Min(monitor.Width-20,(int)(1260*k)),Math.Min(monitor.Height-24,(int)(826*k)));
        if(monitor.Width<1130*k || monitor.Height<780*k)WindowState=FormWindowState.Maximized;
#if QA
        ShowInTaskbar=false;Opacity=0;WindowState=FormWindowState.Normal;
#endif
        if(Program.CheckOnly){ShowInTaskbar=false;Opacity=0;WindowState=FormWindowState.Normal;}
        browser.Dock=DockStyle.Fill;browser.DefaultBackgroundColor=BackColor;
        Controls.Add(browser);
        Shown+=Initialize;
        FormClosing+=ClosingDesk;
        pulse.Tick+=Tick;
        FormClosed+=(_,_)=>{pulse.Stop();browser.Dispose();pulse.Dispose();};
    }
    async void Initialize(object? sender,EventArgs e){
        if(loading)return;loading=true;
        try{
            int title=0xEFF5F6;try{DwmSetWindowAttribute(Handle,35,ref title,4);}catch{}
            var dir=AppStorage.DataDirectory(Path.Combine(station.Folder,"本机数据","运行缓存"));
            env=await CoreWebView2Environment.CreateAsync(null,dir);
            await browser.EnsureCoreWebView2Async(env);
            if(closing)return;
            core=browser.CoreWebView2;
            browser.AllowExternalDrop=true;
            LockBrowser(core);
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsZoomControlEnabled=false;
            core.Settings.IsPinchZoomEnabled=false;
            core.Settings.IsSwipeNavigationEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.NavigationStarting+=(_,a)=>a.Cancel=a.Uri!=Origin;
            core.DownloadStarting+=(_,a)=>a.Cancel=true;
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested+=Respond;
            core.WebMessageReceived+=Receive;
            foreach(var f in new[]{"index.html","base.css","desk.css","icons.js","strings.js","locale.js","shared.js","qr.js","desk.js"})assets[f]=HubUtil.Resource(f);
            pulse.Start();
            core.Navigate(Origin);browser.Focus();
#if QA
            Probe();
#else
            if(Program.CheckOnly)CheckLocal();
#endif
        }catch(Exception ex){
#if QA
            Fail(ex.ToString());
#else
            if(Program.CheckOnly){Program.CheckDone(false,ex.GetType().Name+Program.CheckText(" · 检查目录写入权限及组件。"," · Check write permissions and runtime components."));okClose=true;Close();return;}
            Program.StartupError(ex);
            okClose=true;Close();
#endif
        }
    }
    internal static void LockBrowser(CoreWebView2 v){
        var s=v.Settings;
        s.AreDevToolsEnabled=false;s.AreHostObjectsAllowed=false;s.IsStatusBarEnabled=false;
        s.IsGeneralAutofillEnabled=false;s.IsPasswordAutosaveEnabled=false;
        v.NewWindowRequested+=(_,a)=>a.Handled=true;
        v.PermissionRequested+=(_,a)=>a.State=CoreWebView2PermissionState.Deny;
    }
    // A documented, non-interactive local health check. It uses a synthetic note and
    // the same two WebViews as normal operation. No adapter other than loopback is bound.
    async void CheckLocal(){
        string step=Program.CheckText("桌面窗口","Desktop");
        try{
            async Task WaitFor(Func<CoreWebView2?> client,string test){
                for(int i=0;i<300;i++){
                    var w=client();
                    if(w!=null&&await w.ExecuteScriptAsync(test)=="true")return;
                    await Task.Delay(85);
                }
                throw new TimeoutException();
            }
            await WaitFor(()=>core,"typeof state==='object' && state!=null && document.querySelector('#loading').hidden && !!document.querySelector('.target')");
            step=Program.CheckText("待发清单","Outbox");
            if(station.Active)throw new InvalidOperationException();
            int count=JsonSerializer.SerializeToElement(station.State(),HubUtil.Json).GetProperty("places").GetArrayLength();
            station.Enqueue([Parcel.Note("本机自检通过")]);
            await WaitFor(()=>core,"state.draft.length===1 && !!document.querySelector('.entry')");
            step=Program.CheckText("本机连接","Local connection");
            string url=await Task.Run(()=>station.Start(Adapter.Local,true));
            if(!url.StartsWith("http://127.0.0.1:",StringComparison.Ordinal))throw new InvalidOperationException();
            OpenTrial(url);
            step=Program.CheckText("移动页面","Mobile view");
            await WaitFor(()=>trial?.Client,"document.querySelector('.snippet')?.textContent==='本机自检通过'");
            await WaitFor(()=>core,"state.sent[0]?.seen === true");
            step=Program.CheckText("配对核验","Key check");
            string match=JsonSerializer.SerializeToElement(station.State(),HubUtil.Json).GetProperty("link").GetProperty("match").GetString()??"";
            if(match.Length!=6||await trial!.Client!.ExecuteScriptAsync("channel?.digits")!=JsonSerializer.Serialize(match))throw new InvalidOperationException();
            step=Program.CheckText("断开连接","Disconnect");
            trial?.Close();await station.Stop();
            await WaitFor(()=>core,"state.link===null && state.draft.length===1");
            station.RemoveDraft("*");
            Program.CheckDone(true,Program.CheckText("桌面、移动页面、双端密钥核验、加密传送、回执和断开正常。可见常用入口 "+count+" 个。","Desktop, phone view, matching keys, encrypted transfer, receipt and disconnect passed. Pinned items "+count+"."));
        }catch(Exception ex){Program.CheckDone(false,step+" · "+ex.GetType().Name);}
        finally{
            closing=true;pulse.Stop();trial?.Close();
            try{await station.DisposeAsync();}catch{}
            okClose=true;Close();
        }
    }
    async void Respond(object? sender,CoreWebView2WebResourceRequestedEventArgs e){
        var hold=e.GetDeferral();
        try{
            string url=e.Request.Uri;
            if(!url.StartsWith(Origin,StringComparison.Ordinal)||e.Request.Method!="GET")throw new IOException();
            string path=new Uri(url).AbsolutePath.TrimStart('/');
            if(path=="")path="index.html";
            bool jpg=path.StartsWith("thumb/",StringComparison.Ordinal);
            var data=jpg?await station.Thumb(path.Substring(6)):assets.GetValueOrDefault(path);
            if(data==null||env==null)throw new IOException();
            string type=jpg?"image/jpeg":LocalFiles.Mime(path);
            string h="Content-Type: "+type+"\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; script-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'";
            e.Response=env.CreateWebResourceResponse(new MemoryStream(data,false),200,"OK",h);
        }catch{try{e.Response=env?.CreateWebResourceResponse(null,404,"Not found","Cache-Control: no-store");}catch{}}
        finally{try{hold.Complete();}catch{}}
    }
    void Write(object obj){
        if(core==null||closing||IsDisposed)return;
        try{core.PostWebMessageAsJson(JsonSerializer.Serialize(obj,HubUtil.Json));}catch(InvalidOperationException){}
    }
    async void Tick(object? sender,EventArgs e){
        if(closing||checking||!ready)return;checking=true;
        try{
            if(station.Active)await station.CheckClock();
            if(!station.Active&&trial!=null)trial.Close();
            if(stateSent!=station.Version){stateSent=station.Version;Write(new{state=station.State()});}
        }catch(Exception ex){station.Notice(HubUtil.Error(ex));}
        finally{checking=false;}
    }
    async void Receive(object? sender,CoreWebView2WebMessageReceivedEventArgs e){
        if(e.Source!=Origin||closing)return;
        string id="";busy++;
        try{
            using var doc=JsonDocument.Parse(e.TryGetWebMessageAsString(),new JsonDocumentOptions{MaxDepth=12});
            var p=doc.RootElement;
            id=p.Str("id");string action=p.Str("action");string[] files=[];
            if(action=="drop")files=e.AdditionalObjects.OfType<CoreWebView2File>().Select(v=>v.Path).ToArray();
            object result=await Dispatch(p,action,files);
            stateSent=station.Version;
            Write(new{id,ok=true,result,state=station.State()});
        }catch(Exception ex){
            Write(new{id,ok=false,error=HubUtil.Error(ex)});
        }finally{busy--;}
    }
    static List<Adapter> Available(){
#if QA
        return [Adapter.Local with {Id="127.0.0.1",Name="本机核验",Trial=false}];
#else
        return Adapter.Discover();
#endif
    }
    static object[] Networks()=>Available().Select(a=>(object)new{id=a.Id,name=a.Name,ip=a.Id,wifi=a.Wifi,gateway=a.Gateway}).ToArray();
    async Task<object> Dispatch(JsonElement p,string action,string[] files){
        var key=p.Str("key");
        switch(action){
            case "language":
                UiLanguage.English=key=="en";
                Text=UiLanguage.Pick("近岸    /    NEARPORT", "NearPort");
                if(trial!=null)trial.Text=UiLanguage.Pick("近岸  /  本机试用", "NearPort  /  Local demo");
                return true;
            case "boot":
                UiLanguage.English=key=="en";
                Text=UiLanguage.Pick("近岸    /    NEARPORT", "NearPort");
                if(!ready&&args.Length>0){
                    var add=await station.AddFiles(args);Write(new{added=add});
                }
                ready=true;return new{networks=await Task.Run(Networks),version=AppStorage.Version,inbox=station.Inbox};
            case "notices":return System.Text.Encoding.UTF8.GetString(HubUtil.Resource("notices.txt"));
            case "networks":return await Task.Run(Networks);
            case "files":
                using(var open=new OpenFileDialog{Title=UiLanguage.Pick("把文件加入待发区", "Add files to your outbox"),CheckFileExists=true,RestoreDirectory=true,Multiselect=true,Filter=UiLanguage.Pick("所有文件|*.*", "All files|*.*")}){
                    if(open.ShowDialog(this)!=DialogResult.OK)return new{cancelled=true};
                    files=open.FileNames;
                }
                return await station.AddFiles(files);
            case "folder":
                using(var choose=new FolderBrowserDialog{Description=UiLanguage.Pick("选择成品文件夹。清单中所有文件均可由手机打包下载。", "Choose a folder. The phone can download all listed files as a ZIP."),UseDescriptionForTitle=true,ShowNewFolderButton=false}){
                    if(choose.ShowDialog(this)!=DialogResult.OK)return new{cancelled=true};
                    return await station.AddFiles([choose.SelectedPath]);
                }
            case "drop":
                if(files.Length==0)throw new InvalidOperationException("未收到本机路径，可以改点「选文件」或「选文件夹」。");
                return await station.AddFiles(files);
            case "place":
                string local=station.PathOf("place",key);
                if(local=="")throw new InvalidOperationException("位置不可用");
                return await station.AddFiles([local]);
            case "pin":station.Pin(key,p.Flag("remove"));return true;
            case "paste":
                if(Clipboard.ContainsFileDropList())return await station.AddFiles(Clipboard.GetFileDropList().Cast<string>());
                if(Clipboard.ContainsImage()){
                    using var image=Clipboard.GetImage()??throw new InvalidOperationException("剪贴板里没有可用图片。");
                    using var stream=new MemoryStream();image.Save(stream,ImageFormat.Png);
                    return station.Enqueue([Parcel.Screenshot(stream.ToArray())]);
                }
                if(Clipboard.ContainsText())return station.Enqueue([Parcel.Note(Clipboard.GetText())]);
                throw new InvalidOperationException("可以先复制文件、文字、链接或截图。");
            case "note":return station.Enqueue([Parcel.Note(p.Str("text"))]);
            case "sample":return station.Enqueue([Parcel.Sample()]);
            case "copy":
                string text=p.Flag("content")?station.TextOf(key):p.Str("text");
                if(string.IsNullOrWhiteSpace(text))throw new InvalidOperationException("没有可复制的内容。");
                Clipboard.SetText(text);return true;
            case "remove":station.RemoveDraft(key);return true;
            case "reload":await station.RefreshDraft(key);return true;
            case "plan":return await station.Plan(key);
            case "attach":station.Attach(key);return true;
            case "revoke":await station.Revoke(key,p.Flag("replace"));return true;
            case "send":await Task.Run(station.Send);return true;
            case "begin":
                bool test=p.Flag("trial");
                if(!test&&(!p.Flag("approved")||Program.CheckOnly))throw new InvalidOperationException("请先确认使用的网络。");
                var net=test?Adapter.Local:(await Task.Run(Available)).Find(a=>a.Id==key)??throw new InvalidOperationException("所选网络已变化，请重新选择。");
                string url=await Task.Run(()=>station.Start(net,p.Flag("send"),!test&&p.Flag("independent"),p.Str("receiver")));
                if(test)OpenTrial(url);
                return true;
            case "trial":OpenTrial(station.ReopenTrial());return true;
            case "validate-receiver":return Connection.TrustedReceiver(key).AbsoluteUri;
            case "receiver":
                using(var export=new SaveFileDialog{Title=UiLanguage.Pick("导出独立接收端。请通过可信途径送到手机。", "Export the receiver, then copy it to the phone over a trusted channel."),FileName=UiLanguage.Pick("近岸接收端.html", "NearPort Receiver.html"),Filter=UiLanguage.Pick("HTML 网页|*.html", "HTML page|*.html"),DefaultExt="html",RestoreDirectory=true,OverwritePrompt=true}){
                    if(export.ShowDialog(this)!=DialogResult.OK)return new{cancelled=true};
                    string targetFile=LocalFiles.Normal(export.FileName);
                    if(!targetFile.EndsWith(".html",StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException("请选择 .html 文件名。");
                    LocalFiles.VerifyPath(Path.GetDirectoryName(targetFile)!);
                    using var dest=new FileStream(targetFile,FileMode.CreateNew,FileAccess.Write,FileShare.None);
                    dest.Write(HubUtil.Resource("receiver.html"));
                    return true;
                }
            case "stop":
                trial?.Close();await station.Stop();return true;
            case "decision":
                station.Decide(p.Str("which"),key,p.Flag("yes"));return true;
            case "clearNotice":station.Notice("");return true;
            case "zip":
                using(var picker=new SaveFileDialog{Title=UiLanguage.Pick("另存为 ZIP，不覆盖已有文件", "Save ZIP without overwriting files"),FileName=UiLanguage.Pick("近岸-", "NearPort-")+DateTime.Now.ToString("yyyyMMdd-HHmm")+".zip",Filter=UiLanguage.Pick("ZIP 压缩包|*.zip", "ZIP archive|*.zip"),DefaultExt="zip",RestoreDirectory=true,OverwritePrompt=true}){
                    if(picker.ShowDialog(this)!=DialogResult.OK)return new{cancelled=true};
                    string path=picker.FileName;
                    await Task.Run(()=>station.Archive(path));return new{saved=path};
                }
            case "reveal":
                string source=p.Str("type");
                string target=station.PathOf(source,key);
                if(source=="inbox")AppStorage.DataDirectory(target);
                if(target==""||!Directory.Exists(target)&&!File.Exists(target))throw new InvalidOperationException("找不到此位置。");
                target=LocalFiles.Normal(target);LocalFiles.VerifyPath(target);
                var explorer=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe");
                Process.Start(new ProcessStartInfo(explorer,(source=="inbox"?"":"/select,")+"\""+target+"\""){UseShellExecute=false});
                return true;
            default:throw new InvalidOperationException("操作未识别，请重试。");
        }
    }
    void OpenTrial(string url){
        if(trial is {IsDisposed:false}&&trial.StartUrl==url){trial.WindowState=FormWindowState.Normal;trial.Activate();return;}
        trial?.Close();
        trial=new Trial(env!,url);
        trial.FormClosed+=(_,_)=>trial=null;
        trial.Show(this);
    }
    async void ClosingDesk(object? sender,FormClosingEventArgs e){
        if(okClose)return;
        e.Cancel=true;if(closing)return;
        if(busy>0&&e.CloseReason!=CloseReason.WindowsShutDown){
            Write(new{message="还有操作进行中，请稍后关闭。"});return;
        }
        if(station.Receiving&&e.CloseReason!=CloseReason.WindowsShutDown&&MessageBox.Show(this,UiLanguage.Pick("回传尚未完成。现在退出会取消未完成的文件，已收到的文件会保留。", "Files are still arriving. Quitting cancels incomplete files. Finished files stay on your PC."),UiLanguage.Pick("结束连接并退出？", "Disconnect and quit?"),MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
        closing=true;pulse.Stop();trial?.Close();
        try{await station.DisposeAsync();}catch{}
        okClose=true;BeginInvoke(Close);
    }
}

sealed class Trial : Form
{
    readonly WebView2 web=new();
    internal readonly string StartUrl;
    internal CoreWebView2? Client=>web.CoreWebView2;
    internal Trial(CoreWebView2Environment env,string url){
        StartUrl=url;
        Text=UiLanguage.Pick("近岸  /  本机试用", "NearPort  /  Local demo");
        BackColor=Color.FromArgb(246,245,239);
        StartPosition=FormStartPosition.CenterParent;
        FormBorderStyle=FormBorderStyle.SizableToolWindow;
        double d=DeviceDpi/96d;
        AutoScaleMode=AutoScaleMode.None;
        ClientSize=new Size((int)(406*d),Math.Min(Screen.PrimaryScreen!.WorkingArea.Height-(int)(68*d),(int)(807*d)));
        MinimumSize=new Size((int)(315*d),(int)(398*d));
        web.Dock=DockStyle.Fill;web.DefaultBackgroundColor=BackColor;
        Controls.Add(web);
#if QA
        ShowInTaskbar=false;Opacity=0;
#endif
        if(Program.CheckOnly){ShowInTaskbar=false;Opacity=0;}
        Shown+=async(_,_)=>{
            try{
                await web.EnsureCoreWebView2Async(env);
                if(IsDisposed)return;
                var w=web.CoreWebView2;Desk.LockBrowser(w);
                w.Settings.IsWebMessageEnabled=false;
                w.Settings.AreDefaultContextMenusEnabled=false;
                w.Settings.AreBrowserAcceleratorKeysEnabled=false;
                w.NavigationStarting+=(_,e)=>{if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out var u)||u.Host!="127.0.0.1"||u.Port!=new Uri(url).Port)e.Cancel=true;};
                w.DownloadStarting+=(_,e)=>{
                    using var save=new SaveFileDialog{Title=UiLanguage.Pick("在电脑上保存试用文件", "Save demo file on the PC"),FileName=Path.GetFileName(e.ResultFilePath),RestoreDirectory=true,OverwritePrompt=true};
                    if(save.ShowDialog(this)==DialogResult.OK&&!File.Exists(save.FileName))e.ResultFilePath=save.FileName;
                    else e.Cancel=true;
                };
                w.Navigate(url+"&ui="+(UiLanguage.English?"en":"zh-CN"));
            }catch{if(!IsDisposed)Close();}
        };
        FormClosed+=(_,_)=>web.Dispose();
    }
}
