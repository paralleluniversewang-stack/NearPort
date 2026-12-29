using System.Text.Json;
using System.Security.Cryptography;
using System.Text;
using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Http;

namespace NearPort;

sealed class RequestPair(string device,string digits)
{
    internal string Ticket=HubUtil.Id(24), Name=device;
    internal string Digits=digits;
    internal long Expiry=HubUtil.Now+90000;
    internal string Status="waiting";
}
sealed class Connection(Adapter net,bool verified,string entry) : IAsyncDisposable
{
    internal readonly LocalSite Host=new();
    internal readonly Adapter Net=net;
    internal readonly bool Verified=verified&&!net.Trial;
    internal readonly Uri? Receiver=verified&&!net.Trial&&entry!=""?TrustedReceiver(entry):null;
    internal static Uri TrustedReceiver(string entry){
        if(entry.Length>160||entry.Any(c=>c<33||c>126)||entry.IndexOfAny(['#','?','@','\\'])>=0||
            !Uri.TryCreate(entry,UriKind.Absolute,out var uri)||uri.Scheme!="https"||uri.UserInfo!=""||
            uri.HostNameType is not (UriHostNameType.Dns or UriHostNameType.IPv4)||
            uri.AbsoluteUri.Length>160)throw new InvalidDataException("请填写你掌控的 HTTPS 接收页地址，不要加参数或片段。");
        return uri;
    }
    internal readonly CancellationTokenSource Closed=new();
    internal readonly SemaphoreSlim PackingLock=new(1,1);
    internal readonly SemaphoreSlim ArchiveSlots=new(3,3);
    internal readonly SemaphoreSlim RequestSlots=new(12,12);
    internal KeySlot Keys=new();
    internal string Invite=HubUtil.Id(20),Device="";
    internal long Born=HubUtil.Now,Deadline=HubUtil.Now+15*60000,LastSeen;
    internal bool Away,Paired,Claimed;
    internal RequestPair? Pair;
    internal Offer? Offer;
    internal bool Alive=>HubUtil.Now<Deadline&&!Closed.IsCancellationRequested;
    internal string Url=>Host.BaseUrl+"/";
    internal string Identity=>Keys.PublicId;
    string TicketText=>Convert.ToBase64String(Convert.FromHexString(Identity+Invite)).TrimEnd('=').Replace('+','-').Replace('/','_');
    string Authority=>new Uri(Url).Authority;
    internal string Invitation=>Receiver!=null?Receiver.AbsoluteUri+"#np2="+Authority+"/"+TicketText:
        Verified?"NP2|"+Authority+"|"+Identity+"|"+Invite:
        Url+(Net.Trial?"#local=":"#np2=")+TicketText;
    internal void Touch(){Deadline=Math.Min(Born+3*3600000L,HubUtil.Now+30*60000L);}
    internal void Rotate(){
        var next=new KeySlot();
        Keys.Dispose();Keys=next;
        Invite=HubUtil.Id(20);Pair=null;Device="";
        Paired=false;Claimed=false;Away=false;LastSeen=0;
    }
    internal void Authorize(string device){
        Device=device;Paired=true;Invite="";LastSeen=HubUtil.Now;Touch();
    }
    internal object Desk()=>new{
        mode=Net.Trial?"trial":"lan",verified=Verified,network=Net.Name,address=Url,invite=Paired||Net.Trial?"":Invitation,
        receiver=Receiver?.GetLeftPart(UriPartial.Authority)??"",paired=Paired,away=Away,device=Device,born=Born,deadline=Deadline,seen=LastSeen,
        match=Paired?Keys.Peer?.Digits:null,
        pair=Pair is {Status:"waiting"}?new{id=Pair.Ticket,digits=Pair.Digits,device=Pair.Name,expiry=Pair.Expiry}:null,
        offer=Offer?.Info()
    };
    public async ValueTask DisposeAsync(){
        Closed.Cancel();Offer?.Reject("连接已关闭");
        try{await Host.DisposeAsync();}finally{Keys.Dispose();}
    }
}

sealed partial class Station : IAsyncDisposable
{
    internal object Gate {get;}=new();
    internal readonly string Inbox,Cache,Folder;
    internal long Version=>Interlocked.Read(ref version);
    long version;
    internal void Touch()=>Interlocked.Increment(ref version);
    readonly SemaphoreSlim operations=new(1,1);
    Connection? live;
    readonly List<Parcel> queue=[], sent=[];
    readonly List<Receipt> receipts=[];
    readonly Dictionary<string,string> places=new();
    readonly Dictionary<string,byte[]> thumbCache=new();
    readonly SemaphoreSlim photoSlots=new(2);
    string info="";
    internal Station(string home,string inbox){
        Folder=Path.GetFullPath(home);
        Inbox=Path.GetFullPath(inbox);
        Cache=Path.Combine(Folder,"本机数据","暂存");
        LoadPlaces();
        if(Directory.Exists(Inbox))try{
            LocalFiles.VerifyPath(Inbox);
            foreach(var f in new DirectoryInfo(Inbox).EnumerateFiles().Where(f=>!f.Name.StartsWith('.')&&LocalFiles.ReceiveTypes.Contains(f.Extension)&&!f.Attributes.HasFlag(FileAttributes.ReparsePoint)).OrderByDescending(f=>f.CreationTimeUtc).Take(100)){
                receipts.Add(new(HubUtil.Id(),LocalFiles.Kind(f.Name),f.Name,f.FullName,"",f.Length,new DateTimeOffset(f.CreationTimeUtc).ToUnixTimeMilliseconds()));
            }
        }catch{}
    }
    string PlacesPath=>Path.Combine(Folder,"本机数据","常用.json");
    void LoadPlaces(){
        try{
            string list=PlacesPath;
            if(!File.Exists(list))return;
            LocalFiles.VerifyPath(list);
            if(new FileInfo(list).Length>1048576)throw new InvalidDataException();
            string[] names=JsonSerializer.Deserialize<string[]>(File.ReadAllText(list))??[];
            foreach(string s in names.Take(36)){
                try{
                    var p=LocalFiles.Normal(s);
                    places.TryAdd(HubUtil.Id(12),p);
                }catch{}
            }
        }catch{info="常用清单暂时不可用。仍可选择文件或直接拖入。";}
    }
    void SavePlaces(){
        AppStorage.DataDirectory(Path.GetDirectoryName(PlacesPath)!);
        string temp=PlacesPath+"."+HubUtil.Id(6)+".tmp";
        File.WriteAllText(temp,JsonSerializer.Serialize(places.Values.ToArray()));
        File.Move(temp,PlacesPath,true);
    }
    object Place(KeyValuePair<string,string> pair){
        string path=pair.Value;
        bool dir=Directory.Exists(path),ok=dir||File.Exists(path);
        long bytes=0;
        if(ok&&!dir)try{bytes=new FileInfo(path).Length;}catch{ok=false;}
        return new{id=pair.Key,name=Path.GetFileName(path),path,bytes,exists=ok,kind=dir?"folder":LocalFiles.Kind(path)};
    }
    internal object State(){
        lock(Gate)return new{version=Version,notice=info,link=live?.Desk(),draft=queue.Select(v=>v.Card(true)).ToArray(),
            sent=sent.Select(v=>v.Card(true)).ToArray(),inbox=receipts.Select(r=>r.Desk()).ToArray(),places=places.Select(Place).ToArray()};
    }
    internal bool Same(Connection c)=>live==c&&c.Alive;
    internal void Remember(Receipt r){
        receipts.Insert(0,r);
        if(receipts.Count>180)receipts.RemoveRange(180,receipts.Count-180);
    }
    internal async Task<byte[]?> Thumb(string id){
        Parcel? item;
        lock(Gate){
            item=queue.Concat(sent).FirstOrDefault(f=>f.Id==id);
            if(item==null)return null;
            if(thumbCache.TryGetValue(id,out var cached))return cached;
        }
        await photoSlots.WaitAsync();
        try{
            var bytes=await Task.Run(item.Thumb);
            if(bytes!=null)lock(Gate){if(thumbCache.Count>=100)thumbCache.Remove(thumbCache.Keys.First());thumbCache[id]=bytes;}
            return bytes;
        }finally{photoSlots.Release();}
    }
    internal object Enqueue(IEnumerable<Parcel> items,List<string>? errors=null){
        int n=0,duplicates=0;errors??=[];
        lock(Gate){
            foreach(var item in items){
                if(item.IsExample&&queue.Concat(sent).Any(p=>p.IsExample)){duplicates++;continue;}
                if(item.Local!=""&&queue.Concat(sent).Any(v=>v.Local.Equals(item.Local,StringComparison.OrdinalIgnoreCase))){duplicates++;continue;}
                if(queue.Count+sent.Count>=160){errors.Add("每轮最多 160 项，可改用文件夹。");break;}
                if(item.Data!=null&&queue.Concat(sent).Sum(v=>(long)(v.Data?.Length??0))+item.Bytes>134217728L){errors.Add("剪贴板项目较大，请先保存成文件。");continue;}
                queue.Add(item);n++;
            }
            Touch();
        }
        return new{count=n,duplicates,errors=errors.Take(4).ToArray()};
    }
    internal Task<object> AddFiles(IEnumerable<string> paths)=>Task.Run(()=>{
        List<string> errors=[];List<Parcel> all=[];
        foreach(var path in paths.Distinct(StringComparer.OrdinalIgnoreCase).Take(161)){
            if(all.Count>=160){errors.Add("一次最多 160 项。");break;}
            try{all.Add(Parcel.From(path));}
            catch(Exception e){errors.Add(Path.GetFileName(path)+" · "+HubUtil.Error(e));}
        }
        return Enqueue(all,errors);
    });
    internal string PathOf(string type,string id){
        lock(Gate){
            return type switch{
                "receipt"=>receipts.FirstOrDefault(r=>r.Id==id)?.Path??"",
                "place"=>places.GetValueOrDefault(id)??"",
                "inbox"=>Inbox,
                _=>queue.Concat(sent).FirstOrDefault(p=>p.Id==id)?.Local??""
            };
        }
    }
    internal void Pin(string id,bool remove){
        lock(Gate){
            var old=places.ToArray();
            if(remove)places.Remove(id);
            else{
                string path=PathOf("item",id);
                if(path=="")throw new InvalidOperationException("剪贴板内容无法固定。");
                if(places.Values.Contains(path,StringComparer.OrdinalIgnoreCase))return;
                if(places.Count>=36)throw new InvalidOperationException("常用位置已满，请先取消一项固定。");
                places.Add(HubUtil.Id(12),path);
            }
            try{SavePlaces();}
            catch{places.Clear();foreach(var p in old)places.Add(p.Key,p.Value);throw;}
            Touch();
        }
    }
    internal void RemoveDraft(string id){
        lock(Gate){
            planned=null;
            if(id=="*"){queue.Clear();thumbCache.Clear();}
            else{queue.RemoveAll(p=>p.Id==id);thumbCache.Remove(id);}
            Touch();
        }
    }
    internal async Task RefreshDraft(string id){
        Parcel original;
        lock(Gate)original=queue.FirstOrDefault(q=>q.Id==id&&q.Local!="")??throw new InvalidOperationException("请重新选择文件。");
        var next=await Task.Run(original.Refreshed);
        lock(Gate){
            int i=queue.IndexOf(original);if(i<0)throw new InvalidOperationException("待发区已变动。");
            thumbCache.Remove(id);queue[i]=next;planned=null;Touch();
        }
    }
    internal string TextOf(string id){
        lock(Gate)return queue.Concat(sent).FirstOrDefault(p=>p.Id==id)?.Text??receipts.FirstOrDefault(r=>r.Id==id)?.Text??"";
    }
    internal async Task Revoke(string id,bool replace){
        Parcel item;Connection? con;
        lock(Gate){
            item=sent.FirstOrDefault(p=>p.Id==id)??throw new InvalidOperationException("这份文件已撤下。");
            con=live;
        }
        Parcel? fresh=replace?await Task.Run(item.Refreshed):null;
        lock(Gate){
            if(live!=con||!sent.Remove(item))return;
            thumbCache.Remove(id);
            if(fresh!=null){fresh.SentAt=HubUtil.Now;sent.Insert(0,fresh);}
            Touch();
        }

    }
    internal async Task<string> Start(Adapter network,bool send,bool verified=false,string entry=""){
        await operations.WaitAsync();
        Connection? current=null;
        try{
            lock(Gate){if(live!=null)throw new InvalidOperationException("已有连接窗口。");}
            var con=current=new(network,verified,entry);
            await con.Host.Open(network,c=>Request(con,c));
            lock(Gate){
                if(send)MoveToPhone(con);
                else if(network.Trial&&queue.Count==0){
                    var sample=Parcel.Sample(true);sample.SentAt=HubUtil.Now;sent.Add(sample);
                }
                live=con;info="";Touch();current=null;
                if(network.Trial)return con.Invitation;
                return "";
            }
        }catch(SocketException){throw new InvalidOperationException("无法使用所选网络。请重新连接 Wi-Fi 或使用本机试用。");}
        finally{
            if(current!=null)await current.DisposeAsync();
            operations.Release();
        }
    }
    internal string ReopenTrial(){
        lock(Gate){
            if(live?.Net.Trial!=true||!live.Alive)throw new InvalidOperationException("本机试用已关闭");
            if(live.Offer?.Busy==true)live.Offer.Reject("重新打开试用");
            live.Rotate();Touch();
            return live.Invitation;
        }
    }
    void MoveToPhone(Connection con){
        if(queue.Count==0)throw new InvalidOperationException("先选一份文件或粘贴一些内容。");
        foreach(var p in queue){
            if(p.Changed()){
                p.Stale=true;Touch();
                throw new InvalidDataException("「"+p.Name+"」已变化，请点更新或重新选择。");
            }
        }
        foreach(var p in queue){p.SentAt=HubUtil.Now;p.IsOnPhone=false;}
        sent.InsertRange(0,queue);queue.Clear();planned=null;con.Touch();
    }
    internal void Send(){
        lock(Gate){
            if(live?.Alive!=true)throw new InvalidOperationException("连接已结束");
            MoveToPhone(live);Touch();
        }
    }
    internal async Task Stop(string why="",Connection? expected=null){
        await operations.WaitAsync();
        try{
            Connection? con;
            lock(Gate){
                if(expected!=null&&live!=expected)return;
                con=live;live=null;
                if(con==null)return;
                foreach(var p in sent){p.SentAt=0;p.IsOnPhone=false;}
                queue.InsertRange(0,sent.Where(item=>!item.TrialOnly));sent.Clear();info=why;Touch();
            }
            await con.DisposeAsync();
        }finally{operations.Release();}
    }
    internal void Decide(string kind,string id,bool yes){
        lock(Gate){
            var con=live;if(con?.Alive!=true)throw new InvalidOperationException("连接已结束。");
            switch(kind){
                case "pair":
                    var pair=con.Pair;
                    if(pair==null||pair.Ticket!=id||pair.Expiry<HubUtil.Now||pair.Status!="waiting")throw new InvalidOperationException("配对请求已过期，请重新扫码。");
                    if(yes){
                        con.Authorize(pair.Name);pair.Status="approved";
                        // A last-second desktop approval must still reach the phone on the next poll.
                        pair.Expiry=HubUtil.Now+90000;
                    }
                    else{con.Rotate();info="已拒绝连接，已刷新配对码。";}
                    break;
                case "roll":
                    if(con.Paired)throw new InvalidOperationException("请先断开当前设备");
                    con.Rotate();con.Touch();break;
                case "more":con.Touch();break;
                case "offer":
                    if(con.Offer is not Offer offer||offer.Id!=id)throw new InvalidOperationException("回传请求已失效。");
                    if(yes)offer.Accept(Inbox);else offer.Reject("电脑取消了这次接收。");
                    con.Touch();break;
            }
            Touch();
        }
    }
    internal async Task CheckClock(){
        bool end=false;Connection? con;
        lock(Gate){
            con=live;if(con==null)return;
            end=!con.Alive;
            bool away=con.Paired&&HubUtil.Now-con.LastSeen>18000;
            if(con.Away!=away){con.Away=away;Touch();}
            if(!con.Claimed&&con.Pair is {} pair&&pair.Expiry<=HubUtil.Now){con.Rotate();info="确认已超时，请重新扫码。";Touch();}
            if(con.Offer is {Busy:true} o && HubUtil.Now-o.Updated>5*60000){o.Reject("等待超过五分钟，请重新发送。");Touch();}
        }
        if(end)await Stop("本次连接已到期，内容已撤回待发区。");
    }
    internal void Notice(string s){lock(Gate){info=s;Touch();}}
    internal async Task Archive(string dest){
        List<Parcel> snapshot;
        lock(Gate)snapshot=queue.ToList();
        if(snapshot.Count==0)throw new InvalidOperationException("待发区还是空的。");
        string full=LocalFiles.Normal(dest);
        string parent=Path.GetDirectoryName(full)!;
        LocalFiles.VerifyPath(parent);
        if(File.Exists(full)||Directory.Exists(full))throw new InvalidOperationException("这个名称已有文件，请另起一个名字。");
        string temp=Path.Combine(parent,".nearport-"+HubUtil.Id()+".partial");
        try{
            await using var zip=await Packing.Zip(Cache,snapshot,CancellationToken.None);
            await using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None,131072,FileOptions.Asynchronous)){
                await zip.CopyToAsync(output);await output.FlushAsync();
            }
            File.Move(temp,full,false);
        }finally{if(File.Exists(temp))File.Delete(temp);}
    }
    internal bool Active {get{lock(Gate)return live!=null;}}
    internal bool Receiving {get{lock(Gate)return live?.Offer?.Busy==true;}}
    public async ValueTask DisposeAsync()=>await Stop();
}
