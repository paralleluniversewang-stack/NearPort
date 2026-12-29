using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.StaticFiles;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;

namespace NearPort;

static class HubUtil
{
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web){ MaxDepth = 32 };
    internal static string Id(int count=18)=>Convert.ToHexString(RandomNumberGenerator.GetBytes(count)).ToLowerInvariant();
    internal static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    internal static string Str(this JsonElement e,string key,string fallback="") =>
        e.ValueKind==JsonValueKind.Object && e.TryGetProperty(key,out var p) && p.ValueKind==JsonValueKind.String ? p.GetString()??fallback : fallback;
    internal static int Num(this JsonElement e,string key,int fallback=0)=>
        e.ValueKind==JsonValueKind.Object && e.TryGetProperty(key,out var p) && p.ValueKind==JsonValueKind.Number && p.TryGetInt32(out var n)?n:fallback;
    internal static bool Flag(this JsonElement e,string key) =>
        e.ValueKind==JsonValueKind.Object && e.TryGetProperty(key,out var p) && p.ValueKind==JsonValueKind.True;
    internal static string Error(Exception e)=>e switch{
        InvalidDataException or InvalidOperationException or ArgumentException => e.Message,
        OperationCanceledException => "操作已取消",
        UnauthorizedAccessException => "没有权限读取或写入此位置，试试其他文件夹。",
        FileNotFoundException or DirectoryNotFoundException => "文件已移动或磁盘未连接，请重新选择。",
        IOException => "文件正被占用或磁盘空间不足，请检查后再试。",
        _ => "未完成这次操作，请再试一次。"
    };
    internal static string Bytes(long n)=>n>=1073741824?$"{n/1073741824d:F2} GB":n>=1048576?$"{n/1048576d:F1} MB":n>=1024?$"{n/1024d:F0} KB":$"{n} B";
    internal static byte[] Resource(string name){
        using var s=typeof(HubUtil).Assembly.GetManifestResourceStream(name)??throw new InvalidDataException("缺少本地资源 "+name);
        using var ms=new MemoryStream();s.CopyTo(ms);return ms.ToArray();
    }
    internal static bool Secret(string value,string key){
        return !string.IsNullOrEmpty(key) && value.Length==key.Length && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(value),Encoding.UTF8.GetBytes(key));
    }
}

static class LocalFiles
{
    static readonly FileExtensionContentTypeProvider Content=new();
    internal static readonly HashSet<string> Active=new(StringComparer.OrdinalIgnoreCase){
        ".exe",".dll",".ps1",".psm1",".cmd",".bat",".msi",".hta",".wsf",".reg",".vbs",".wsh",".cpl",".url",".lnk",".com",".scr",".gadget",".chm",".jar",".appx",".msix",".inf",".sh",".pif",".scf",".iso",".img",".vhd",".vhdx",".js",".mjs",".jse",".svg",".desktop",".command",".docm",".xlsm",".pptm",".sct",".lnk2",".application",".htm",".html",".xhtml",".xml",".mht",".mhtml",".msc",".sys",".vbe",".xll",".library-ms",".search-ms",".website",".py",".pyw",".vb",".settingcontent-ms"
    };
    internal static readonly HashSet<string> ReceiveTypes=new(StringComparer.OrdinalIgnoreCase){
        ".jpg",".jpeg",".png",".heic",".heif",".webp",".avif",".gif",".bmp",".tif",".tiff",".dng",".rw2",".cr2",".cr3",".arw",".nef",".raf",".xmp",".jxl",".hif",".orf",
        ".mov",".mp4",".m4v",".avi",".mkv",".webm",".3gp",".mts",".mpg",".mpeg",".m4a",".mp3",".aac",".wav",".flac",".opus",".ogg",".amr",".aif",".aiff",".caf",
        ".pdf",".txt",".md",".docx",".xlsx",".pptx",".csv",".tsv",".rtf",".pages",".numbers",".keynote",".epub",".srt",".vtt",".ass",".json",".ics",".zip",".7z",".rar",".gz",".tar",".psd",".ai",".blend",".obj",".glb",".usdz"
    };
    static readonly HashSet<string> SiteTypes=new(StringComparer.OrdinalIgnoreCase){
        ".html",".htm",".js",".mjs",".css",".webmanifest",".json",".svg",".png",".jpg",".jpeg",".gif",".webp",".avif",".bmp",".apng",".ico",".ttf",".woff",".woff2",".otf",".eot",
        ".mp4",".mov",".webm",".ogg",".opus",".mp3",".wav",".m4a",".vtt",".wasm",".glb",".gltf",".obj",".bin",".ktx2",".hdr",".webm",".webp",".aac",".webmanifest",".data",".pdf",".txt"
    };
    static readonly HashSet<string> BlockedNames=new(StringComparer.OrdinalIgnoreCase){
        "node_modules","__pycache__","__macosx","desktop.ini","thumbs.db","web.config","appsettings.json","settings.json","package.json","package-lock.json","credentials.json","secrets.json","firebase-adminsdk.json","id_rsa","id_ed25519","project.private.config.json","project.config.json"
    };
    static readonly Regex Reserved=new(@"^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\s*\.|$)",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
    internal static string Ext(string name)=>Path.GetExtension(name).ToLowerInvariant();
    internal static string Mime(string name)=> Ext(name) switch{
        ".mjs" or ".js" => "text/javascript; charset=utf-8",
        ".htm" or ".html"=>"text/html; charset=utf-8",
        ".css"=>"text/css; charset=utf-8", ".htmlz"=>"application/zip",
        ".heic"=>"image/heic",".heif"=>"image/heif",".avif"=>"image/avif",".webp"=>"image/webp",
        ".mov"=>"video/quicktime",".m4v"=>"video/mp4",".wasm"=>"application/wasm",
        ".txt" or ".md"=>"text/plain; charset=utf-8",".glb"=>"model/gltf-binary",".m4a"=>"audio/mp4",".flac"=>"audio/flac",
        _=>Content.TryGetContentType(name,out var mime)?mime:"application/octet-stream"
    };
    internal static bool IsPage(string path)=>Ext(path) is ".htm" or ".html";
    internal static bool SiteAsset(string path)=>IsRelative(path)&&SiteTypes.Contains(Ext(path));
    internal static bool ValidPart(string p) => !string.IsNullOrWhiteSpace(p)&&p.Length<=220&&!p.StartsWith('.')&&!p.EndsWith('.')&&!p.EndsWith(' ')&&
        p.IndexOfAny(Path.GetInvalidFileNameChars())<0&&!Reserved.IsMatch(p)&&!BlockedNames.Contains(p)&&
        !p.Any(c=>char.IsControl(c)||c is >= '\u202a' and <= '\u202e' or >= '\u2066' and <= '\u2069');
    internal static bool IsRelative(string path)=>path.Length is >0 and <1200 && !path.Contains('\\')&&path.Split('/').All(ValidPart);
    internal static string Normal(string path){
        if(string.IsNullOrWhiteSpace(path)||path.StartsWith(@"\\")||path.IndexOf(':',2)>=0||!Path.IsPathFullyQualified(path))throw new InvalidDataException("请选择本机磁盘上的文件或文件夹。");
        string full=Path.TrimEndingDirectorySeparator(Path.GetFullPath(path));
        if(full.Length<=3||full[1]!=':'||new DriveInfo(full[..3]).DriveType==DriveType.Network)throw new InvalidDataException("请选择本机子目录，不支持网络盘或整个磁盘。");
        return full;
    }
    internal static void VerifyPath(string path){
        string? next=path;
        while(next!=null && next.Length>3){
            if((File.GetAttributes(next)&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("为避免带出其他目录，请选择真实文件，不使用符号链接。");
            next=Path.GetDirectoryName(next);
        }
    }
    internal static string Filename(string raw){
        if(raw.Length>200||!ValidPart(raw)||!ReceiveTypes.Contains(Ext(raw))||raw.Split('.').Any(s=>Active.Contains("."+s)))
            throw new InvalidDataException("不支持此类型或文件名，请选照片、视频、文档或压缩包。");
        string stem=Path.GetFileNameWithoutExtension(raw);
        if(stem.Length>106)stem=string.Concat(stem.EnumerateRunes().Take(86).Select(x=>x.ToString()));
        return stem+Path.GetExtension(raw);
    }
    internal static FileStream Open(string path)=>new(path,FileMode.Open,FileAccess.Read,FileShare.Read,65536,FileOptions.Asynchronous|FileOptions.SequentialScan);
    internal static string Unique(string folder,string name){
        string chosen=Path.Combine(folder,name);
        for(int i=2; File.Exists(chosen)||Directory.Exists(chosen);i++)
            chosen=Path.Combine(folder,Path.GetFileNameWithoutExtension(name)+" ("+i+")"+Path.GetExtension(name));
        return chosen;
    }
    internal static string Kind(string file)=> Ext(file) switch{
        ".jpg" or ".jpeg" or ".png" or ".webp" or ".gif" or ".avif" or ".bmp" or ".heic" or ".heif"=>"image",
        ".mp4" or ".mov" or ".m4v" or ".webm"=>"video",
        ".wav" or ".mp3" or ".ogg" or ".m4a" or ".flac" or ".aac" or ".opus"=>"audio",
        ".htm" or ".html"=>"web",".zip"=>"archive",".pdf"=>"pdf",".txt" or ".md"=>"note",_=>"file"
    };
}

sealed record LocalEntry(string Full,string Sub,long Length,long Stamp)
{
    internal static LocalEntry From(string path,string relative){
        var f=new FileInfo(path);
        if(!f.Exists)throw new FileNotFoundException();
        return new(path,relative,f.Length,f.LastWriteTimeUtc.Ticks);
    }
    internal void Check(){
        LocalFiles.VerifyPath(Full);
        var f=new FileInfo(Full);
        if(!f.Exists||f.Length!=Length||f.LastWriteTimeUtc.Ticks!=Stamp)throw new InvalidDataException("文件已离线或更新，请在电脑上刷新这份文件。");
    }
    internal FileStream Read(){Check();return LocalFiles.Open(Full);}
}

sealed class Parcel
{
    internal string Id{get;}=HubUtil.Id();
    internal string Series{get;set;}=HubUtil.Id(10);
    internal string Name{get;init;}="";
    internal string Local{get;init;}="";
    internal string Kind{get;set;}="file";
    internal string Text{get;init;}="";
    internal byte[]? Data{get;init;}
    internal long Bytes{get;init;}
    internal int Skipped{get;set;}
    internal string Hint{get;set;}="";
    internal LocalEntry? Main{get;init;}
    internal Dictionary<string,LocalEntry> Entries{get;}=new(StringComparer.OrdinalIgnoreCase);
    internal Dictionary<string,int> Archived{get;}=new(StringComparer.OrdinalIgnoreCase);
    internal List<string> Pages{get;}=new();
    internal bool Bundle{get;init;}
    internal bool IsExample{get;init;}
    internal bool TrialOnly{get;init;}
    internal List<string> References{get;}=new();
    internal List<string> Missing{get;}=new();
    internal bool Folder=>Main==null && Data==null;
    internal bool CanPreview=>Pages.Count>0;
    internal string SaveName=>Folder?Name+".zip":Name;
    internal int Count=>Folder?Entries.Count:1;
    internal long SentAt{get;set;}
    internal bool Stale{get;set;}
    internal bool IsOnPhone{get;set;}
    internal bool Changed(){
        if(Main==null&&!Folder)return false;
        try{if(Main!=null)Main.Check(); else foreach(var f in Entries.Values)f.Check();return false;}catch{return true;}
    }
    internal object Card(bool local=false)=>new{id=Id,series=Series,name=Name,kind=Kind,bytes=Bytes,text=Text,count=Count,pages=Pages,
        related=local?References.Count:0,missing=local?Missing.Count:0,
        skipped=Skipped,hint=Hint,sentAt=SentAt,stale=Stale,seen=IsOnPhone,saveName=SaveName,
        local=local?Local:"",files=local&&Folder?Entries.Keys.ToArray():null};
    internal static Parcel Sample(bool trialOnly=false){
        byte[] bytes=HubUtil.Resource(UiLanguage.Pick("sample.html","sample-en.html"));
        var demo=new Parcel{Name=UiLanguage.Pick("海边的明信片.html", "Seaside postcard.html"),Kind="web",Bytes=bytes.Length,Data=bytes,IsExample=true,TrialOnly=trialOnly,Hint="内置互动示例。在页面里可以盖上今天的邮戳。"};
        demo.Pages.Add(demo.Name);
        return demo;
    }
    internal static Parcel Note(string text){
        if(string.IsNullOrWhiteSpace(text))throw new InvalidDataException("先写一点内容，或粘贴文字和链接。");
        byte[] bytes=Encoding.UTF8.GetBytes(text);
        if(bytes.Length>131072)throw new InvalidDataException("一条文字最多 128 KB，较长内容请保存为文件。");
        return new(){Name=UiLanguage.Pick("文字 ", "Text ")+DateTime.Now.ToString("HHmmss")+".txt",Data=bytes,Bytes=bytes.Length,Kind="text",Text=text};
    }
    internal static Parcel Screenshot(byte[] bytes)=>new(){Name=UiLanguage.Pick("剪贴板 ", "Clipboard ")+DateTime.Now.ToString("HHmmss")+".png",Kind="image",Bytes=bytes.Length,Data=bytes};
    internal static Parcel From(string path){
        path=LocalFiles.Normal(path);
        LocalFiles.VerifyPath(path);
        string name=Path.GetFileName(path);
        if(!LocalFiles.ValidPart(name))throw new InvalidDataException("已跳过隐藏项目、配置文件或不受支持的名称。");
        if(Directory.Exists(path))return FromFolder(path);
        var file=LocalEntry.From(path,name);
        string kind=LocalFiles.Kind(name);
        var p=new Parcel{Main=file,Name=name,Local=path,Kind=kind,Bytes=file.Length};
        if(kind=="web"){
            p.Pages.Add(name);p.Entries.Add(name,file);
            p.Hint="仅此 HTML。引用同目录图片或脚本时，请改选整个网页文件夹。";
            WebParts.Inspect(p);
        }
        if(kind=="archive")p.IndexArchive();
        return p;
    }
    internal Parcel Refreshed(){
        var page=From(Local);
        var next=Bundle?WebParts.Collect(page):page;
        if(Folder!=next.Folder||Folder&&next.Entries.Keys.Any(name=>!Entries.ContainsKey(name)))
            throw new InvalidDataException("发现新增文件，请先撤下，再加入并检查清单。");
        if(Bundle&&next.Missing.Count>0)throw new InvalidDataException("新版页面有引用的素材缺失，请重新加入并检查。");
        next.Series=Series;
        return next;
    }
    static Parcel FromFolder(string folder){
        var all=new List<LocalEntry>();int skipped=0;long total=0;
        void Walk(string dir,int depth){
            if(depth>18)throw new InvalidDataException("文件夹层级过深，试试直接选择发布目录。");
            foreach(string path in Directory.EnumerateFileSystemEntries(dir)){
                var attr=File.GetAttributes(path);
                if((attr&(FileAttributes.Hidden|FileAttributes.System|FileAttributes.ReparsePoint))!=0 || !LocalFiles.ValidPart(Path.GetFileName(path))){skipped++;continue;}
                if((attr&FileAttributes.Directory)!=0){Walk(path,depth+1);continue;}
                var rel=Path.GetRelativePath(folder,path).Replace('\\','/');
                if(!LocalFiles.IsRelative(rel)||!(LocalFiles.SiteAsset(rel)||LocalFiles.ReceiveTypes.Contains(LocalFiles.Ext(rel)))){skipped++;continue;}
                var f=LocalEntry.From(path,rel);all.Add(f);total+=f.Length;
                if(all.Count>3000 || total>8L*1024*1024*1024)throw new InvalidDataException("单个文件夹最多 3,000 份文件、8 GB，请选择更小的子目录。");
            }
        }
        Walk(folder,0);
        if(all.Count==0)throw new InvalidDataException("这个文件夹中没有支持的素材。");
        var result=new Parcel{Name=Path.GetFileName(folder),Local=folder,Kind="folder",Bytes=total,Skipped=skipped};
        foreach(var f in all)result.Entries.Add(f.Sub,f);
        result.AddPages(result.Entries.Keys);
        if(result.Pages.Count>0)result.Kind="site";
        result.Hint="手机可下载清单中的全部文件。"+(skipped>0?$"已略过 {skipped} 个目录或文件。":"");
        return result;
    }
    void IndexArchive(){
        try{
            using var stream=Main!.Read();using var zip=new ZipArchive(stream,ZipArchiveMode.Read);
            if(zip.Entries.Count>4096){Hint="条目较多，仅传原压缩包。";return;}
            long declared=0;
            for(int i=0;i<zip.Entries.Count;i++){
                var e=zip.Entries[i];
                string name=e.FullName.Replace('\\','/');
                if(!LocalFiles.SiteAsset(name)||e.Length>256L*1024*1024 || e.IsEncrypted || ((e.ExternalAttributes>>16)&0xf000)==0xa000)continue;
                declared+=e.Length;
                if(declared>1024L*1024*1024){Archived.Clear();Hint="解压体积较大，仅传原压缩包。";return;}
                Archived.TryAdd(name,i);
            }
            AddPages(Archived.Keys);
            if(Pages.Count>0)Hint="手机上可直接试开网页，也可以下载整个原始 ZIP。";
        }catch(Exception e) when(e is IOException or InvalidDataException or NotSupportedException or ArgumentException){
            Archived.Clear();Pages.Clear();Hint="未能读取目录，仅传原压缩包。";
        }
    }
    void AddPages(IEnumerable<string> names){
        Pages.AddRange(names.Where(LocalFiles.IsPage).OrderBy(n=>n.Count(c=>c=='/')).ThenBy(n=>!Path.GetFileNameWithoutExtension(n).Equals("index",StringComparison.OrdinalIgnoreCase)).ThenBy(n=>n,StringComparer.OrdinalIgnoreCase).Take(64));
    }
    internal Stream ReadOriginal(){
        if(Data!=null)return new MemoryStream(Data,false);
        return Main?.Read()??throw new InvalidDataException("请将文件夹打包下载。");
    }
    internal byte[]? Thumb(){
        if(Kind!="image" || Bytes>36*1024*1024 || !new[]{".jpg",".jpeg",".png",".gif",".bmp"}.Contains(LocalFiles.Ext(Name)))return null;
        try{
            using var src=ReadOriginal();
            using var img=Image.FromStream(src,false,false);
            if((long)img.Width*img.Height>64000000)return null;
            if(img.PropertyIdList.Contains(0x112)){
                var o=img.GetPropertyItem(0x112)?.Value?[0]??1;
                var rot=new[]{0,0,4,2,6,5,1,7,3};
                if(o<=8)img.RotateFlip((RotateFlipType)rot[o]);
            }
            double k=Math.Min(1,384d/Math.Max(img.Width,img.Height));
            using var thumb=new Bitmap(Math.Max(1,(int)(img.Width*k)),Math.Max(1,(int)(img.Height*k)),PixelFormat.Format24bppRgb);
            using(var g=Graphics.FromImage(thumb)){g.Clear(Color.White);g.InterpolationMode=InterpolationMode.HighQualityBicubic;g.DrawImage(img,0,0,thumb.Width,thumb.Height);}
            using var output=new MemoryStream();thumb.Save(output,ImageFormat.Jpeg);return output.ToArray();
        }catch{return null;}
    }
}
