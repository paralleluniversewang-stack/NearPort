using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using static NearPort.HubUtil;

namespace NearPort;

sealed partial class Station
{
    static readonly Dictionary<string,(byte[],string)> PhoneAssets=new(){
        ["/"]=(Resource("phone.html"),"text/html; charset=utf-8"),
        ["/portable.css"]=(Resource("portable.css"),"text/css; charset=utf-8"),
        ["/mobile.js"]=(Resource("mobile.js"),"text/javascript; charset=utf-8"),
        ["/strings.js"]=(Resource("strings.js"),"text/javascript; charset=utf-8"),
        ["/locale.js"]=(Resource("locale.js"),"text/javascript; charset=utf-8"),
        ["/shared.js"]=(Resource("shared.js"),"text/javascript; charset=utf-8"),
        ["/channel.js"]=(Resource("channel.js"),"text/javascript; charset=utf-8"),
        ["/viewer.js"]=(Resource("viewer.js"),"text/javascript; charset=utf-8"),
        ["/sodium.js"]=(Resource("sodium.js"),"text/javascript; charset=utf-8"),
        ["/icons.js"]=(Resource("icons.js"),"text/javascript; charset=utf-8")
    };
    static string Platform(string ua){
        if(ua.Contains("iPhone",StringComparison.OrdinalIgnoreCase))return "iPhone";
        if(ua.Contains("iPad",StringComparison.OrdinalIgnoreCase))return "iPad";
        if(ua.Contains("Android",StringComparison.OrdinalIgnoreCase))return "Android";
        if(ua.Contains("Windows",StringComparison.OrdinalIgnoreCase))return "Windows";
        if(ua.Contains("Macintosh",StringComparison.OrdinalIgnoreCase))return "Mac / iPad";
        return "浏览器";
    }
    // The only data route is POST /channel. Public assets contain no session secrets.
    // A verified session doesn't serve the client at all: open the trusted local file.
    async Task Request(Connection con,HttpContext c){
        var req=c.Request;var rsp=c.Response;
        string path=req.Path.Value??"";
        if(!Same(con)){rsp.StatusCode=410;return;}
        rsp.Headers["Content-Security-Policy"]="default-src 'none'; script-src 'self' data: 'wasm-unsafe-eval'; style-src 'self' data: 'unsafe-inline'; img-src blob: data:; font-src data:; media-src blob: data:; connect-src 'self'; frame-src blob: data:; frame-ancestors 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; worker-src 'none'";
        rsp.Headers["X-Frame-Options"]="DENY";
        if(req.QueryString.HasValue){rsp.StatusCode=404;return;}
        if(!con.Verified&&HttpMethods.IsGet(req.Method)){
            rsp.Headers["Cross-Origin-Resource-Policy"]="same-origin";
            if(PhoneAssets.TryGetValue(path,out var asset)){
                rsp.ContentType=asset.Item2;rsp.ContentLength=asset.Item1.Length;
                await rsp.Body.WriteAsync(asset.Item1,c.RequestAborted);return;
            }

        }
        if(path!="/channel"){rsp.StatusCode=404;return;}
        string origin=req.Headers.Origin.ToString();
        if(con.Verified){
            // The separately distributed file sends Origin null. Also allow the same
            // self-contained receiver when deliberately served from a trusted HTTPS origin.
            string allowed=con.Receiver?.GetLeftPart(UriPartial.Authority)??"null";
            if(origin!=""&&origin!=allowed){rsp.StatusCode=403;return;}
            if(origin!=""){
                rsp.Headers.AccessControlAllowOrigin=origin;
                rsp.Headers.Vary="Origin";
                rsp.Headers.AccessControlAllowMethods="POST";
                rsp.Headers.AccessControlAllowHeaders="Content-Type";
                rsp.Headers["Access-Control-Allow-Private-Network"]="true";
            }
            if(HttpMethods.IsOptions(req.Method)){rsp.StatusCode=204;return;}
        }else if(origin!=""&&origin!=con.Host.BaseUrl){rsp.StatusCode=403;return;}
        long size=req.ContentLength??0;
        if(!HttpMethods.IsPost(req.Method)||req.ContentType!="application/octet-stream"||
           size<4096+SealedInput.Overhead||size>SealedInput.MaxSize||(size-SealedInput.Overhead)%4096!=0){rsp.StatusCode=400;return;}
        lock(Gate){
            if(!Same(con)||!con.Claimed&&size!=4096+SealedInput.Overhead){rsp.StatusCode=403;return;}
        }
        if(!await con.RequestSlots.WaitAsync(0,c.RequestAborted)){rsp.StatusCode=429;return;}
        using var ct=CancellationTokenSource.CreateLinkedTokenSource(c.RequestAborted,con.Closed.Token);
        try{
            ct.CancelAfter(TimeSpan.FromSeconds(75));
            byte[] remote=new byte[Sodium.PublicBytes],nonce=new byte[Sodium.NonceBytes];
            await req.Body.ReadExactlyAsync(remote,ct.Token);
            lock(Gate)if(con.Keys.Peer is SecurePeer current&&!CryptographicOperations.FixedTimeEquals(remote,current.Public)){rsp.StatusCode=403;return;}
            await req.Body.ReadExactlyAsync(nonce,ct.Token);
            byte[] cipher=new byte[checked((int)size)-remote.Length-nonce.Length];
            await req.Body.ReadExactlyAsync(cipher,ct.Token);
            ct.CancelAfter(Timeout.InfiniteTimeSpan);
            await HandleRecord(con,c,remote,nonce,cipher,ct.Token);
        }catch(CryptographicException){if(rsp.HasStarted)c.Abort();else rsp.StatusCode=403;}
        finally{con.RequestSlots.Release();}
    }
    // Keep all guarded pairing decisions synchronous and in a single scope.
    // Refusal, cancellation and parse failures return to the network stack after
    // releasing the station gate. No gate is held while network operations await.
    sealed class PacketContext : IDisposable
    {
        internal SealedInput? Message;
        internal SealedReply? Reply;
        internal SecurePeer? Temporary;
        internal bool WasClaimed;
        internal KeySlot? Slot;
        public void Dispose(){Temporary?.Dispose();Message?.Dispose();Reply?.Dispose();}
    }
    bool Prepare(Connection con,HttpContext c,byte[] pk,byte[] nonce,byte[] cipher,CancellationToken ct,PacketContext packet){
        lock(Gate){
            if(!Same(con))return false;
            var slot=packet.Slot=con.Keys;
            var peer=slot.Propose(pk);
            if(slot.Peer==null)packet.Temporary=peer;
            var msg=packet.Message=new SealedInput(peer.Open(pk,nonce,cipher));
            if(packet.Temporary!=null&&msg.Op!="request")return false;
            if(packet.Temporary==null&&!con.Claimed&&msg.Op is not ("claim" or "request"))return false;
            bool Valid(){lock(Gate)return Same(con)&&con.Keys==slot;}
            packet.Reply=new SealedReply(peer,nonce,c,ct,Valid);
            if(packet.Temporary!=null){
                string key=msg.Message.Str("key");
                if(!Secret(key,con.Invite))return false;
                slot.Accept(peer);packet.Temporary=null;
                if(con.Net.Trial){con.Authorize("本机试用");con.Claimed=true;}
                else con.Pair=new RequestPair(Platform(c.Request.Headers.UserAgent.ToString()),peer.Digits);
                info="";Touch();
            }
            packet.WasClaimed=con.Claimed;
            return true;
        }
    }
    async Task HandleRecord(Connection con,HttpContext c,byte[] pk,byte[] nonce,byte[] cipher,CancellationToken ct){
        using var packet=new PacketContext();
        if(!Prepare(con,c,pk,nonce,cipher,ct,packet)){c.Response.StatusCode=403;return;}
        var reply=packet.Reply!;
        var msg=packet.Message!;
        try{
            await DispatchSealed(con,packet.Slot!,msg,reply,ct);
        }catch(Exception ex){
            if(reply.Started||ex is OperationCanceledException or CryptographicException)throw;
            await reply.Error(409,Error(ex));return;
        }
        if(packet.WasClaimed&&msg.Op=="disconnect"){
            await c.Response.CompleteAsync();
            _=Task.Run(()=>Stop("手机已断开连接。",con));
        }
    }
    async Task DispatchSealed(Connection con,KeySlot slot,SealedInput packet,SealedReply reply,CancellationToken ct){
        var data=packet.Message;
        var op=packet.Op;
        object value;
        if(op=="request"||op=="claim"){
            lock(Gate){
                if(!Same(con)||con.Keys!=slot)throw new CryptographicException();
                var pair=con.Pair;
                if(con.Net.Trial&&op=="request")value=new{trial=true};
                else if(pair==null||pair.Expiry<Now)throw new InvalidOperationException("请求已失效，请从电脑获取新邀请。");
                else if(op=="request")value=new{ticket=pair.Ticket,expiry=pair.Expiry};
                else{
                    if(!Secret(data.Str("ticket"),pair.Ticket))throw new CryptographicException();
                    if(pair.Status=="approved"){con.Claimed=true;con.LastSeen=Now;}
                    value=new{status=pair.Status};
                }
            }
            await reply.Json(value);return;
        }
        lock(Gate){
            if(!Same(con)||con.Keys!=slot||!con.Paired||!con.Claimed)throw new CryptographicException();
            con.LastSeen=Now;
        }
        if(op=="piece"){
            if(!data.TryGetProperty("offset",out var at)||!at.TryGetInt64(out long offset))throw new InvalidDataException("片段参数不完整。");
            Offer? offer;lock(Gate)offer=con.Offer;
            if(offer==null||offer.Id!=data.Str("batch"))throw new InvalidOperationException("这次回传已经失效。");
            using var source=packet.Data();
            var status=await offer.Store(this,con,source,packet.DataLength,data.Num("i",-1),offset,ct);
            await reply.Json(status);return;
        }
        if(op=="download"||op=="asset"||op=="preview"){await Download(con,reply,op,data,ct);return;}
        lock(Gate){
            if(!Same(con)||con.Keys!=slot)throw new InvalidOperationException("连接已结束。");
            switch(op){
                case "state":
                    value=new{version=Version,trial=con.Net.Trial,deadline=con.Deadline,
                        items=data.Str("rev")==Version.ToString()?null:sent.Select(p=>p.Card()).ToArray(),offer=con.Offer?.Info()};
                    break;
                case "seen":{
                    if(data.TryGetProperty("ids",out var ids)&&ids.ValueKind==JsonValueKind.Array){
                        var ack=ids.EnumerateArray().Where(z=>z.ValueKind==JsonValueKind.String).Select(z=>z.GetString()).ToHashSet();
                        bool changed=false;
                        foreach(var item in sent.Where(p=>!p.IsOnPhone&&ack.Contains(p.Id))){item.IsOnPhone=true;changed=true;}
                        if(changed)Touch();
                    }
                    value=new{ok=true};break;
                }
                case "offer":{
                    if(con.Offer?.Busy==true)throw new InvalidOperationException("已有一批正在接收，请先完成或取消。");
                    con.Offer=new Offer(data);con.Touch();Touch();value=con.Offer.Info();break;
                }
                case "cancel":{
                    if(con.Offer!=null&&con.Offer.Id==data.Str("id")){con.Offer.Reject("已取消回传。");Touch();}
                    value=new{ok=true};break;
                }
                case "text":{
                    string text=data.Str("text");
                    if(string.IsNullOrWhiteSpace(text)||Encoding.UTF8.GetByteCount(text)>131072)throw new InvalidDataException("请输入 128 KB 以内的文字。");
                    string id=data.Str("id");
                    if(id.Length is <12 or >80 || id.Any(c=>!char.IsAsciiLetterOrDigit(c)))throw new InvalidDataException("请刷新后重试。");
                    if(!receipts.Any(v=>v.Id=="note"+id)){
                        Remember(new Receipt("note"+id,"text",UiLanguage.Pick("手机发来的文字", "Text from phone"),"",text,Encoding.UTF8.GetByteCount(text),Now));
                        con.Touch();Touch();
                    }
                    value=new{ok=true};break;
                }
                case "keep":con.Touch();value=new{deadline=con.Deadline};Touch();break;
                case "disconnect":value=new{ok=true};break;
                default:throw new InvalidDataException("未知操作。");
            }
        }
        await reply.Json(value);
    }

    async Task Download(Connection con,SealedReply reply,string op,JsonElement data,CancellationToken ct){
        string id=data.Str("id"),verb=data.Str("verb");
        bool many=op=="download"&&id=="all"&&verb=="save";
        List<Parcel> selected;
        lock(Gate)selected=sent.Where(p=>many||p.Id==id).ToList();
        if(selected.Count==0)throw new InvalidOperationException("该项目已撤下。");
        var item=selected[0];
        bool Current(){lock(Gate)return Same(con)&&selected.All(sent.Contains);}
        void Continue(){if(!Current())throw new InvalidOperationException("传送内容已发生变化，请重试。");}
        try{
            if(op is "asset" or "preview"){
                if(!item.CanPreview)throw new InvalidDataException("此项目无法预览。");
                con.Touch();
                if(op=="preview"){
                    if(item.Changed())throw new InvalidDataException("这份作品已变动，请在电脑上点更新。");
                    int page=data.Num("page");
                    if(page<0||page>=item.Pages.Count)throw new InvalidDataException("找不到这个入口。");
                    Continue();
                    await reply.Json(new{
                        page=item.Pages[page],
                        paths=item.Archived.Keys.Concat(item.Entries.Keys).Concat(item.Pages).Where(LocalFiles.SiteAsset).Distinct(StringComparer.OrdinalIgnoreCase).ToArray()
                    });
                    return;
                }
                string relative=data.Str("path");
                if(!LocalFiles.SiteAsset(relative))throw new InvalidDataException("找不到网页素材。");
                string mime=LocalFiles.Mime(relative);
                if(item.Archived.TryGetValue(relative,out int ix)){
                    await con.ArchiveSlots.WaitAsync(ct);
                    try{
                        using var stream=item.Main!.Read();
                        using var zip=new ZipArchive(stream,ZipArchiveMode.Read);
                        if(zip.Entries.Count<=ix)throw new InvalidDataException("压缩包已变更。");
                        var entry=zip.Entries[ix];
                        if(!entry.FullName.Replace('\\','/').Equals(relative,StringComparison.OrdinalIgnoreCase)||entry.Length>256L*1024*1024)throw new InvalidDataException("压缩包已变更。");
                        using var src=entry.Open();Continue();
                        await reply.File(src,entry.Length,mime,current:Current);
                    }finally{con.ArchiveSlots.Release();}
                    return;
                }
                using Stream pageFile=item.IsExample&&relative==item.Name?item.ReadOriginal():
                    item.Entries.TryGetValue(relative,out var entryFile)?entryFile.Read():throw new InvalidDataException("找不到网页素材。");
                Continue();await reply.File(pageFile,pageFile.Length,mime,current:Current);return;
            }
            if(verb=="thumb"&&!many){
                var thumb=await Thumb(id);
                if(thumb==null)throw new InvalidOperationException("没有缩略图。");
                using var source=new MemoryStream(thumb,false);
                Continue();await reply.File(source,thumb.Length,"image/jpeg",current:Current);return;
            }
            if((many||item.Folder)&&verb=="save"){
                if(!await con.PackingLock.WaitAsync(0,ct))throw new InvalidOperationException("另一份压缩包正在生成。");
                try{
                    con.Touch();
                    await using var zip=await Packing.Zip(Cache,selected,ct);
                    Continue();
                    string label=many?UiLanguage.Pick("近岸 ", "NearPort ")+DateTime.Now.ToString("yyyyMMdd-HHmm")+".zip":item.SaveName;
                    await reply.File(zip,zip.Length,"application/zip",label,current:Current);
                }finally{con.PackingLock.Release();}
                return;
            }
            bool display=verb=="show"&&item.Kind is "image" or "video" or "audio" or "pdf" or "note";
            if(many||item.Folder||!display&&verb!="save")throw new InvalidDataException("不支持该操作。");
            string type=display?LocalFiles.Mime(item.Name):"application/octet-stream";
            using var raw=item.ReadOriginal();
            con.Touch();Continue();
            await reply.File(raw,raw.Length,type,item.Name,current:Current);
        }catch(Exception e)when(e is InvalidDataException or IOException){
            lock(Gate){foreach(var p in selected)if(p.Changed())p.Stale=true;Touch();}
            throw;
        }
    }
}
