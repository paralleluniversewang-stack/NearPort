using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;

namespace NearPort;

// One authenticated stream per response. The request nonce is associated data for
// every record, preventing responses to concurrent requests being interchanged.
// The receiver commits only if it sees TAG_FINAL, the promised length and EOF.
sealed class SealedReply : IDisposable
{
    const int Block=256*1024;
    readonly byte[] state=new byte[Sodium.StateBytes];
    readonly byte[] header,nonce;
    readonly HttpContext http;
    readonly CancellationToken stop;
    readonly Func<bool> allowed;
    internal bool Started {get;private set;}
    internal SealedReply(SecurePeer peer,byte[] requestNonce,HttpContext c,CancellationToken ct,Func<bool> active){
        header=peer.StartReply(state);
        nonce=requestNonce;http=c;stop=ct;allowed=active;
        http.Response.StatusCode=200;
        http.Response.ContentType="application/octet-stream";
    }
    async Task Record(byte[] bytes,int count,bool final,bool bulk=false){
        stop.ThrowIfCancellationRequested();
        if(count<0||count>Block-4||count>bytes.Length)throw new InvalidDataException();
        if(!allowed())throw new OperationCanceledException();
        int unit=bulk?65536:4096;
        int length=((count+4+unit-1)/unit)*unit;
        byte[] clear=new byte[length],cipher;
        try{
            BinaryPrimitives.WriteInt32LittleEndian(clear,count);
            bytes.AsSpan(0,count).CopyTo(clear.AsSpan(4));
            cipher=Sodium.Seal(state,clear,nonce,final);
        }finally{Sodium.Zero(clear);}
        if(!Started){
            Started=true;
            await http.Response.Body.WriteAsync(header,stop);
        }
        byte[] prefix=new byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(prefix,cipher.Length);
        await http.Response.Body.WriteAsync(prefix,stop);
        await http.Response.Body.WriteAsync(cipher,stop);
    }
    internal Task Error(int status,string msg)=>Json(new{error=msg},status);
    internal async Task Json(object value,int status=200){
        var data=JsonSerializer.SerializeToUtf8Bytes(new{status,value},HubUtil.Json);
        try{
            if(data.Length<=Block-4){await Record(data,data.Length,true);return;}
            using var source=new MemoryStream(data,false);
            await File(source,data.Length,"application/json","",true);
        }finally{Sodium.Zero(data);}
    }
    internal async Task File(Stream source,long length,string mime,string name="",bool json=false,Func<bool>? current=null){
        if(length<0)throw new InvalidDataException();
        var metadata=JsonSerializer.SerializeToUtf8Bytes(new{status=200,binary=true,length,mime,name,json},HubUtil.Json);
        try{await Record(metadata,metadata.Length,length==0);}
        finally{Sodium.Zero(metadata);}
        if(length==0)return;
        var buffer=new byte[(int)Math.Min(Block-4,length)];
        try{
            long remaining=length;
            while(remaining>0){
                int n=(int)Math.Min(buffer.Length,remaining);
                await source.ReadExactlyAsync(buffer.AsMemory(0,n),stop);
                if(current!=null&&!current())throw new OperationCanceledException();
                remaining-=n;await Record(buffer,n,remaining==0,true);
            }
        }finally{Sodium.Zero(buffer);}
    }
    public void Dispose()=>Sodium.Zero(state);
}

internal sealed class SealedInput : IDisposable
{
    internal const int Overhead=Sodium.PublicBytes+Sodium.NonceBytes+Sodium.TagBytes;
    internal const int MaxSize=2*1024*1024+65536+Overhead;
    internal readonly JsonElement Message;
    internal readonly string Op;
    internal readonly int DataLength;
    readonly byte[] buffer;
    readonly int dataOffset;
    internal SealedInput(byte[] plaintext){
        buffer=plaintext;
        try{
            if(plaintext.Length<4096||plaintext.Length%4096!=0)throw new InvalidDataException();
            int header=BinaryPrimitives.ReadInt32LittleEndian(buffer);
            DataLength=BinaryPrimitives.ReadInt32LittleEndian(buffer.AsSpan(4));
            if(header<2||header>786432||DataLength<0||DataLength>Offer.Piece||header+DataLength+8>buffer.Length)throw new InvalidDataException();
            dataOffset=header+8;
            using var doc=JsonDocument.Parse(buffer.AsMemory(8,header),new JsonDocumentOptions{MaxDepth=12});
            Message=doc.RootElement.Clone();
            Op=Message.Str("op");
            if(Op==""||Op.Length>32||Op!="piece"&&DataLength!=0)throw new InvalidDataException();
        }catch{Sodium.Zero(buffer);throw;}
    }
    internal MemoryStream Data()=>new(buffer,dataOffset,DataLength,false);
    public void Dispose()=>Sodium.Zero(buffer);
}
