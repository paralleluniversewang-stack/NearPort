using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Hosting;

namespace NearPort;

sealed record Adapter(string Id,string Name,IPAddress IP,IPAddress Mask,bool Wifi,bool Gateway,bool Trial=false)
{
    static bool Private(IPAddress ip){
        var b=ip.GetAddressBytes();
        return b.Length==4&&(b[0]==10 || b[0]==192&&b[1]==168 || b[0]==172&&b[1]>=16&&b[1]<=31);
    }
    internal static Adapter Local => new("test","仅本机",IPAddress.Loopback,IPAddress.Parse("255.0.0.0"),false,false,true);
    internal bool Allows(IPAddress? ip){
        if(ip==null)return false;
        if(Trial||IPAddress.IsLoopback(IP))return IPAddress.IsLoopback(ip);
        if(!Private(ip))return false;
        byte[] local=IP.GetAddressBytes(),remote=ip.GetAddressBytes(),mask=Mask.GetAddressBytes();
        return Enumerable.Range(0,4).All(i=>(local[i]&mask[i])==(remote[i]&mask[i]));
    }
    internal static List<Adapter> Discover(){
        List<Adapter> result=[];
        try{
            foreach(var net in NetworkInterface.GetAllNetworkInterfaces()){
                if(net.OperationalStatus!=OperationalStatus.Up ||
                    net.NetworkInterfaceType is not (NetworkInterfaceType.Wireless80211 or NetworkInterfaceType.Ethernet or NetworkInterfaceType.GigabitEthernet or NetworkInterfaceType.FastEthernetT))continue;
                try{
                    var config=net.GetIPProperties();
                    bool gateway=config.GatewayAddresses.Any(g=>g.Address.AddressFamily==AddressFamily.InterNetwork&&!g.Address.Equals(IPAddress.Any));
                    foreach(var item in config.UnicastAddresses){
                        if(item.Address.AddressFamily!=AddressFamily.InterNetwork||!Private(item.Address)||item.PrefixLength<8)continue;
                        string id=item.Address.ToString();
                        if(!result.Any(x=>x.Id==id))result.Add(new(id,net.Name,item.Address,item.IPv4Mask,net.NetworkInterfaceType==NetworkInterfaceType.Wireless80211,gateway));
                    }
                }catch(NetworkInformationException){}
            }
        }catch(NetworkInformationException){}
        return result.OrderByDescending(x=>x.Gateway).ThenByDescending(x=>x.Wifi).ToList();
    }
}

sealed class LocalSite : IAsyncDisposable
{
    WebApplication? server;
    string host="";
    internal string BaseUrl {get;private set;}="";
    internal async Task Open(Adapter net,RequestDelegate serve)
    {
        var builder=WebApplication.CreateSlimBuilder(new WebApplicationOptions{
            Args=[],ApplicationName=typeof(LocalSite).Assembly.GetName().Name,
            EnvironmentName=Environments.Production,ContentRootPath=AppStorage.HostRoot});
        builder.Configuration.Sources.Clear();
        builder.Logging.ClearProviders();
        builder.Services.Configure<HostOptions>(o=>o.ShutdownTimeout=TimeSpan.FromSeconds(2));
        builder.WebHost.ConfigureKestrel(o=>{
            o.AddServerHeader=false;
            o.Limits.MaxRequestBodySize=4*1024*1024;
            o.Limits.MaxConcurrentConnections=48;
            o.Limits.MaxRequestHeadersTotalSize=16384;
            o.Limits.RequestHeadersTimeout=TimeSpan.FromSeconds(12);
            o.Limits.KeepAliveTimeout=TimeSpan.FromSeconds(35);
            o.Listen(net.IP,0,s=>s.Protocols=HttpProtocols.Http1);
        });
        var app=builder.Build();
        app.Run(async c=>{
            var h=c.Response.Headers;
            h["Cache-Control"]="private, no-store, max-age=0";h["X-Content-Type-Options"]="nosniff";
            h["Referrer-Policy"]="no-referrer";h["X-Robots-Tag"]="noindex, nofollow";
            h["Permissions-Policy"]="camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()";
            try{
                if(host==""||!net.Allows(c.Connection.RemoteIpAddress)||!string.Equals(c.Request.Host.Value,host,StringComparison.OrdinalIgnoreCase)){c.Response.StatusCode=403;return;}
                await serve(c);
            }catch(OperationCanceledException){c.Abort();}
            catch{
                if(c.Response.HasStarted)c.Abort();
                else c.Response.StatusCode=400;
            }
        });
        try{
            await app.StartAsync();
            var bindings=app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!;
            var uri=new Uri(bindings.Addresses.Single());
            host=uri.Authority;BaseUrl=uri.GetLeftPart(UriPartial.Authority);
            server=app;
        }catch{await app.DisposeAsync();throw;}
    }
    public async ValueTask DisposeAsync(){
        var app=Interlocked.Exchange(ref server,null);if(app==null)return;
        host="";
        using var stop=new CancellationTokenSource(1800);
        try{await app.StopAsync(stop.Token);}catch{}
        await app.DisposeAsync();
    }
}

static class Packing
{
    internal static async Task<FileStream> Zip(string cache,IReadOnlyList<Parcel> items,CancellationToken token,Action<int,int>? progress=null){
        Directory.CreateDirectory(cache);LocalFiles.VerifyPath(cache);
        string path=Path.Combine(cache,"send-"+HubUtil.Id()+".partial");
        var output=new FileStream(path,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,131072,FileOptions.Asynchronous|FileOptions.DeleteOnClose);
        try{
            var paths=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var sum=items.Sum(i=>i.Bytes);if(sum>8L*1024*1024*1024)throw new InvalidDataException("合计超过 8 GB，请分批下载。");
            if(new DriveInfo(Path.GetPathRoot(path)!).AvailableFreeSpace<sum+67108864L)throw new IOException("磁盘可用空间不足");
            int done=0,total=items.Sum(v=>v.Count);
            using(var zip=new ZipArchive(output,ZipArchiveMode.Create,true,Encoding.UTF8)){
                foreach(var item in items){
                    token.ThrowIfCancellationRequested();
                    string label=item.Name;
                    int n=2;
                    while(!paths.Add(label)) label=Path.GetFileNameWithoutExtension(item.Name)+$" ({n++})"+Path.GetExtension(item.Name);
                    if(item.Folder){
                        foreach(var f in item.Entries.Values){
                            token.ThrowIfCancellationRequested();
                            using var source=f.Read();
                            await Add(zip,(items.Count==1?"":label+"/")+f.Sub,source,token);
                            progress?.Invoke(++done,total);
                        }
                    }else{
                        using var source=item.ReadOriginal();await Add(zip,label,source,token);progress?.Invoke(++done,total);
                    }
                }
            }
            await output.FlushAsync(token);output.Position=0;return output;
        }catch{await output.DisposeAsync();throw;}
    }
    static async Task Add(ZipArchive zip,string name,Stream source,CancellationToken token){
        var entry=zip.CreateEntry(name,CompressionLevel.NoCompression);
        using var target=entry.Open();await source.CopyToAsync(target,131072,token);
    }
}
