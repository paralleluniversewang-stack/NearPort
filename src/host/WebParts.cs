using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace NearPort;

// Only enumerate references written in the selected HTML. Opening a sibling file
// or even checking its existence is deferred to a separate user action.
static partial class WebParts
{
    const int MaxSource=24*1024*1024,MaxParts=360,MaxCss=24;
    static readonly HashSet<string> Assets=new(StringComparer.OrdinalIgnoreCase){
        ".mjs",".js",".css",".svg",".png",".jpg",".jpeg",".gif",".bmp",".webp",".avif",".apng",".ico",".ttf",".woff",".woff2",".otf",".eot",
        ".mov",".mp4",".webm",".ogg",".opus",".mp3",".wav",".aac",".m4a",".vtt",".glb",".gltf",".wasm",".ktx2",".hdr"
    };
    [GeneratedRegex(@"<\s*(img|script|source|link|video|audio|track|image|model-viewer)\b|\burl\s*\(",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant)]
    private static partial Regex Starts();
    static string ReadText(LocalEntry f){
        if(f.Length>MaxSource)return "";
        using var s=f.Read();
        using var reader=new StreamReader(s,Encoding.UTF8,true,32768);
        return reader.ReadToEnd();
    }
    static string Safe(string raw,string sub){
        if(raw.Length is 0 or >1800)return "";
        raw=WebUtility.HtmlDecode(raw.Trim());
        int at=raw.IndexOfAny(['?','#']);
        if(at>=0)raw=raw[..at];
        if(raw.IndexOf(':')>=0||raw.StartsWith('/')||raw.Contains('\\'))return "";
        try{raw=Uri.UnescapeDataString(raw);}catch{return "";}
        if(raw==""||raw.Contains(':')||raw.StartsWith('/')||raw.Contains('\\'))return "";
        string[] parent=sub.Split('/');
        var chunks=parent.Take(parent.Length-1).ToList();
        foreach(string part in raw.Split('/')){
            if(part==".")continue;
            if(part==".."){if(chunks.Count==0)return "";chunks.RemoveAt(chunks.Count-1);continue;}
            if(!LocalFiles.ValidPart(part))return "";
            chunks.Add(part);
        }
        string path=string.Join('/',chunks);
        return Assets.Contains(LocalFiles.Ext(path))&&LocalFiles.SiteAsset(path)?path:"";
    }
    static void Extract(LocalEntry f,HashSet<string> output){
        string page=ReadText(f);
        if(page=="")return;
        string sub=f.Sub;
        void Add(string token){
            string relative=Safe(token,sub);
            if(relative.Length==0||relative.Equals(sub,StringComparison.OrdinalIgnoreCase))return;
            if(output.Count>=MaxParts)throw new InvalidDataException("引用较多，请改选网页发布文件夹。");
            output.Add(relative);
        }
        int n=0,limit=0;
        while(n<page.Length){
            var m=Starts().Match(page,n);
            if(!m.Success)return;
            n=m.Index+m.Length;
            bool css=page[m.Index]!='<';
            if(++limit>50000)throw new InvalidDataException("页面较复杂，请改选实际发布文件夹。");
            while(n<page.Length){
                while(n<page.Length&&char.IsWhiteSpace(page[n]))n++;
                if(n>=page.Length||page[n]=='>'||page[n]=='<')break;
                bool wanted=css,srcset=false;
                if(!css){
                    int index=n;
                    while(n<page.Length&&(char.IsAsciiLetterOrDigit(page[n])||page[n] is '-' or ':' or '_'))n++;
                    if(index==n){n++;continue;}
                    string attr=n-index>24?"":page[index..n].ToLowerInvariant();
                    while(n<page.Length&&char.IsWhiteSpace(page[n]))n++;
                    if(n>=page.Length||page[n]!='=')continue;
                    n++;
                    while(n<page.Length&&char.IsWhiteSpace(page[n]))n++;
                    wanted=attr is "src" or "href" or "poster" or "data-src" or "data-poster" or "xlink:href" or "srcset";
                    srcset=attr=="srcset";
                }
                if(n>=page.Length)break;
                char quote=page[n] is '"' or '\''?page[n++]:'\0';
                int start=n;
                if(quote!='\0'){
                    n=page.IndexOf(quote,n);
                    if(n<0)return;
                }else{
                    while(n<page.Length&&page[n]!='>'&&page[n]!=')'&&!char.IsWhiteSpace(page[n]))n++;
                }
                if(wanted&&n-start<=1800&&start!=n){
                    string raw=page[start..n];
                    if(srcset){
                        if(!raw.Contains("data:",StringComparison.OrdinalIgnoreCase))
                            foreach(var part in raw.Split(','))Add(part.Trim().Split(' ','\t')[0]);
                    }else Add(raw);
                }
                if(quote!='\0')n++;
                if(css)break;
            }
        }
    }
    internal static void Inspect(Parcel page){
        if(page.Main==null)return;
        try{
            var relatives=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            Extract(page.Main,relatives);
            page.References.AddRange(relatives);
            if(relatives.Count>0)page.Hint=$"发现 {relatives.Count} 个本地素材引用。单发这个 HTML 可能缺图或脚本，可先查找素材。";
            else if(page.Main.Length<=MaxSource)page.Hint="只发送这份 HTML。没有发现常见的本地素材引用。脚本动态加载的资源请另选网页文件夹。";
        }catch(Exception ex)when(ex is IOException or InvalidDataException or UnauthorizedAccessException){}
    }
    static bool Usable(string path,string root){
        try{
            if(!path.StartsWith(root,StringComparison.OrdinalIgnoreCase)||!File.Exists(path))return false;
            LocalFiles.VerifyPath(path);
            string? parent=path;
            while(parent!=null&&parent.Length>=root.Length){
                var attr=File.GetAttributes(parent);
                if((attr&(FileAttributes.Hidden|FileAttributes.System|FileAttributes.ReparsePoint))!=0)return false;
                parent=Path.GetDirectoryName(parent);
            }
            return true;
        }catch{return false;}
    }
    internal static Parcel Collect(Parcel page){
        var main=page.Main??throw new InvalidOperationException("请选择单独的 HTML。");
        main.Check();
        string root=Path.GetDirectoryName(main.Full)!.TrimEnd('\\')+"\\";
        if(root.Length<=3)throw new InvalidDataException("请先将页面和素材放进同一个子文件夹。");
        var wanted=new HashSet<string>(page.References,StringComparer.OrdinalIgnoreCase);
        var entries=new List<LocalEntry>{main};
        var missing=new List<string>();
        int cssCount=0;
        long total=main.Length;
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        while(seen.Count<wanted.Count){
            foreach(string rel in wanted.ToArray()){
                if(!seen.Add(rel))continue;
                string path=Path.GetFullPath(Path.Combine(root,rel.Replace('/','\\')));
                if(!Usable(path,root)){missing.Add(rel);continue;}
                var file=LocalEntry.From(path,rel);
                if(LocalFiles.Ext(rel)==".css"&&file.Length<=2*1024*1024&&cssCount++<MaxCss)Extract(file,wanted);
                entries.Add(file);
                total+=file.Length;
                if(total>4L*1024*1024*1024)throw new InvalidDataException("引用素材超过 4 GB，请改选实际发布文件夹。");
            }
        }
        var result=new Parcel{Name=Path.GetFileNameWithoutExtension(page.Name)+UiLanguage.Pick(" · 网页包", " · Website"),Kind="site",Local=page.Local,Bytes=total,Bundle=true};
        foreach(var e in entries)result.Entries.Add(e.Sub,e);
        result.Missing.AddRange(missing);
        result.Pages.Add(page.Name);
        result.Hint="只包含清单中的网页和素材。下载时生成 ZIP。"+(missing.Count>0?$"有 {missing.Count} 个引用未能带上。":"");
        return result;
    }
}

sealed partial class Station
{
    (Parcel page,Parcel bundle)? planned;
    internal async Task<object> Plan(string key){
        Parcel page;
        lock(Gate)page=queue.FirstOrDefault(x=>x.Id==key&&x.References.Count>0)??throw new InvalidOperationException("请重新加入单页文件。");
        var bundle=await Task.Run(()=>WebParts.Collect(page));
        lock(Gate){
            if(!queue.Contains(page))throw new InvalidOperationException("这份 HTML 已不在待发区。");
            planned=(page,bundle);
            return new {id=bundle.Id,files=bundle.Entries.Keys.ToArray(),missing=bundle.Missing,bytes=bundle.Bytes};
        }
    }
    internal void Attach(string id){
        lock(Gate){
            if(!planned.HasValue||planned.Value.bundle.Id!=id)throw new InvalidOperationException("素材清单已过期，请重新查找。");
            var (page,bundle)=planned.Value;
            int i=queue.IndexOf(page);
            if(i<0||bundle.Count<2||bundle.Changed())throw new InvalidOperationException("内容已变化，请重新查找。");
            queue[i]=bundle;planned=null;Touch();
        }
    }
}
