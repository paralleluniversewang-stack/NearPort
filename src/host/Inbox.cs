using System.Text.Json;
using System.Text;

namespace NearPort;

sealed record Receipt(string Id,string Kind,string Name,string Path,string Text,long Bytes,long At)
{
    internal object Desk()=>new{id=Id,name=Name,text=Text,bytes=Bytes,kind=Kind,at=At,missing=Path!=""&&!File.Exists(Path)};
}
sealed record IncomingFile(string Name,long Size);
sealed class Offer
{
    internal const int Piece=2*1024*1024;
    internal string Id{get;}=HubUtil.Id();
    internal List<IncomingFile> List{get;}=[];
    internal string Status="pending",Message="";
    internal readonly long Born=HubUtil.Now;
    internal int Index;
    internal long Offset,Total,Complete,Updated=HubUtil.Now;
    internal string? Part;
    internal readonly SemaphoreSlim IO=new(1,1);
    internal Offer(JsonElement d){
        if(!d.TryGetProperty("list",out var list)||list.ValueKind!=JsonValueKind.Array||list.GetArrayLength() is <1 or >100)throw new InvalidDataException("一次可回传 1 至 100 份文件。");
        foreach(var e in list.EnumerateArray()){
            var name=LocalFiles.Filename(e.Str("name"));
            if(!e.TryGetProperty("size",out var size)||size.ValueKind!=JsonValueKind.Number||!size.TryGetInt64(out long bytes)||bytes<0||bytes>4L*1024*1024*1024)throw new InvalidDataException("单份文件上限 4 GB。");
            Total+=bytes;
            if(Total>8L*1024*1024*1024)throw new InvalidDataException("这批超过 8 GB，请分批回传。");
            List.Add(new(name,bytes));
        }
    }
    internal object Info()=>new{id=Id,status=Status,message=Message,list=List,index=Index,offset=Offset,complete=Complete,total=Total,piece=Piece,born=Born,updated=Updated};
    internal bool Busy=>Status=="active"||Status=="pending";
    internal void Accept(string inbox){
        if(Status!="pending")throw new InvalidOperationException("请求已失效");
        AppStorage.DataDirectory(inbox);
        var drive=new DriveInfo(Path.GetPathRoot(inbox)!);
        if(drive.AvailableFreeSpace<Total+67108864L)throw new InvalidOperationException("收件磁盘空间不足，请先腾出空间。");
        Status="active";Updated=HubUtil.Now;
    }
    internal void Reject(string reason){
        if(!Busy)return;
        Status="cancelled";Message=reason;
        _=DiscardPartial();
    }
    async Task DiscardPartial(){
        await IO.WaitAsync();
        try{
            string? part=Part;
            if(part!=null && Path.GetFileName(part).StartsWith(".nearport-"+Id+"-",StringComparison.Ordinal)
                && part.EndsWith(".partial",StringComparison.Ordinal)&&File.Exists(part))File.Delete(part);
            Part=null;
        }catch(IOException){}catch(UnauthorizedAccessException){}
        finally{IO.Release();}
    }
    // The gate protects acknowledged offsets. IO serializes in-flight requests so a retry
    // after a lost response can continue without writing duplicate bytes.
    internal async Task<object> Store(Station station,Connection con,Stream content,long length,int index,long offset,CancellationToken ct){
        await IO.WaitAsync(ct);
        try{
            string file;IncomingFile expected;bool first;
            lock(station.Gate){
                if(!station.Same(con)||con.Offer!=this)throw new InvalidOperationException("连接已关闭。");
                if(Status=="done"&&index<Index)return Info();
                if(Status!="active")throw new InvalidOperationException("请先在电脑上确认接收。");
                if(index!=Index||offset!=Offset)return Info();
                expected=List[index];
                if(length<0||length>Piece||length>expected.Size-offset||length==0&&expected.Size!=0)throw new InvalidDataException("传输片段不完整");
                first=Part==null;
                string root=AppStorage.DataDirectory(station.Inbox);
                file=Part??=Path.Combine(root,".nearport-"+Id+"-"+index+".partial");
            }
            try{
                if(!first)LocalFiles.VerifyPath(file);
                await using var output=new FileStream(file,first?FileMode.CreateNew:FileMode.Open,FileAccess.Write,FileShare.None,65536,FileOptions.Asynchronous);
                if(output.Length<offset)throw new IOException("接收位置异常");
                output.Position=offset;
                long left=length;
                var buffer=new byte[65536];
                while(left>0){
                    int n=await content.ReadAsync(buffer.AsMemory(0,(int)Math.Min(left,buffer.Length)),ct);
                    if(n==0)throw new EndOfStreamException();
                    await output.WriteAsync(buffer.AsMemory(0,n),ct);left-=n;
                }
                output.SetLength(offset+length);await output.FlushAsync(ct);
            }catch{
                if(first&&!File.Exists(file))Part=null;
                throw;
            }
            lock(station.Gate){
                if(!station.Same(con)||con.Offer!=this||Status!="active")throw new InvalidOperationException("已停止接收。");
                if(offset+length==expected.Size){
                    string final=LocalFiles.Unique(station.Inbox,expected.Name);
                    File.Move(file,final,false);Part=null;
                    station.Remember(new Receipt(HubUtil.Id(),LocalFiles.Kind(final),Path.GetFileName(final),final,"",expected.Size,HubUtil.Now));
                    Offset=0;
                    if(++Index==List.Count)Status="done";
                }else Offset+=length;
                Complete+=length;Updated=HubUtil.Now;con.Touch();station.Touch();
                return Info();
            }
        }finally{IO.Release();}
    }
}
