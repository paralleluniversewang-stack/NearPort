using System.Buffers.Binary;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace NearPort;

// Only use the verified win-x64 binary packaged with this application.
// All key agreement, key separation, AEAD and stream framing primitives are libsodium.
internal static class Sodium
{
    const string Lib="NearPort-bundled-sodium";
    const string Digest="96D67B19CE1D28857FEFF5B58F59B817FFDCA723D95D7338B39B765510E06DE6";
    internal const int PublicBytes=32,NonceBytes=24,TagBytes=16,HeaderBytes=24,StreamTagBytes=17;
    internal const byte Final=3,Message=0;
    internal static readonly byte[] Context="NearPrt2"u8.ToArray();
    internal static readonly byte[] RequestDomain="NearPort 2 / request"u8.ToArray();
    static readonly Lazy<int> StateSize=new(Load);
    internal static int StateBytes=>StateSize.Value;
    internal static void Ensure()=>_=StateBytes;
    static int Load(){
        var dirs=(AppContext.GetData("NATIVE_DLL_SEARCH_DIRECTORIES") as string??"").Split(Path.PathSeparator,StringSplitOptions.RemoveEmptyEntries).Append(AppContext.BaseDirectory);
        foreach(string folder in dirs.Distinct(StringComparer.OrdinalIgnoreCase)){
            if(!Path.IsPathFullyQualified(folder)||folder.StartsWith(@"\\"))continue;
            string path=Path.GetFullPath(Path.Combine(folder,"libsodium.dll"));
            if(!File.Exists(path))continue;
            using var data=File.OpenRead(path);
            if(data.Length>4000000||Convert.ToHexString(SHA256.HashData(data))!=Digest)continue;
            nint lib=NativeLibrary.Load(path);
            NativeLibrary.SetDllImportResolver(typeof(Sodium).Assembly,(name,_,_)=>name==Lib?lib:IntPtr.Zero);
            if(sodium_init()<0 || Marshal.PtrToStringAnsi(sodium_version_string())!="1.0.23")break;
            int size=checked((int)crypto_secretstream_xchacha20poly1305_statebytes());
            if(size<32||size>1024)break;
            return size;
        }
        throw new InvalidDataException(UiLanguage.Pick("加密组件验证未通过。请从可信来源重新取得完整的近岸发行包。", "The encryption component failed verification. Get a complete NearPort package from a trusted source."));
    }
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern int sodium_init();
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern nint sodium_version_string();
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern nuint crypto_secretstream_xchacha20poly1305_statebytes();
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern int crypto_kx_keypair([Out] byte[] pk,[Out] byte[] sk);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern int crypto_kx_server_session_keys([Out] byte[] rx,[Out] byte[] tx,byte[] pk,byte[] sk,byte[] remote);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern int crypto_kdf_derive_from_key([Out] byte[] sub,nuint size,ulong id,byte[] context,byte[] key);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern int crypto_aead_xchacha20poly1305_ietf_decrypt([Out] byte[] plain,out ulong bytes,nint nsec,byte[] cipher,ulong size,byte[] ad,ulong adSize,byte[] nonce,byte[] key);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern int crypto_secretstream_xchacha20poly1305_init_push([Out] byte[] state,[Out] byte[] header,byte[] key);
    [DllImport(Lib,CallingConvention=CallingConvention.Cdecl)] static extern int crypto_secretstream_xchacha20poly1305_push([In,Out] byte[] state,[Out] byte[] cipher,out ulong clen,byte[] plain,ulong len,byte[] ad,ulong adLen,byte tag);
    internal static void Zero(byte[] data)=>CryptographicOperations.ZeroMemory(data);
    internal static void New(byte[] pk,byte[] sk){
        Ensure();
        if(pk.Length!=32||sk.Length!=32||crypto_kx_keypair(pk,sk)!=0)throw new CryptographicException();
    }
    internal static void Agree(byte[] pk,byte[] sk,byte[] remote,byte[] rx,byte[] tx){
        if(pk.Length!=32||sk.Length!=32||remote.Length!=32||rx.Length!=32||tx.Length!=32||
           crypto_kx_server_session_keys(rx,tx,pk,sk,remote)!=0)throw new CryptographicException();
    }
    internal static byte[] Derive(byte[] key,ulong id){
        var result=new byte[32];
        if(key.Length!=32||crypto_kdf_derive_from_key(result,32,id,Context,key)!=0)throw new CryptographicException();
        return result;
    }
    internal static byte[] Open(byte[] key,byte[] nonce,byte[] cipher){
        if(key.Length!=32||nonce.Length!=NonceBytes||cipher.Length<TagBytes)throw new CryptographicException();
        var result=new byte[cipher.Length-TagBytes];
        if(crypto_aead_xchacha20poly1305_ietf_decrypt(result,out ulong len,0,cipher,(ulong)cipher.Length,RequestDomain,(ulong)RequestDomain.Length,nonce,key)!=0||len!=(ulong)result.Length){
            Zero(result);throw new CryptographicException();
        }
        return result;
    }
    internal static byte[] Start(byte[] state,byte[] key){
        var header=new byte[HeaderBytes];
        if(state.Length!=StateBytes||key.Length!=32||crypto_secretstream_xchacha20poly1305_init_push(state,header,key)!=0)throw new CryptographicException();
        return header;
    }
    internal static byte[] Seal(byte[] state,byte[] plain,byte[] ad,bool last){
        var c=new byte[plain.Length+StreamTagBytes];
        if(state.Length!=StateBytes||ad.Length!=NonceBytes||
           crypto_secretstream_xchacha20poly1305_push(state,c,out ulong n,plain,(ulong)plain.Length,ad,(ulong)ad.Length,last?Final:Message)!=0||
           n!=(ulong)c.Length)throw new CryptographicException();
        return c;
    }
}

// Session objects are accessed under Station.Gate. A reply takes its own stream state
// before releasing the gate. Each request nonce is accepted only once in a session.
internal sealed class SecurePeer : IDisposable
{
    internal readonly byte[] Public;
    internal readonly string Digits;
    readonly byte[] requestKey,responseKey;
    readonly HashSet<string> received = new(StringComparer.Ordinal);
    bool disposed;
    internal SecurePeer(byte[] remote,byte[] pk,byte[] sk){
        Public=remote;
        byte[] rx=new byte[32],tx=new byte[32],verification=[];
        try{
            Sodium.Agree(pk,sk,remote,rx,tx);
            requestKey=Sodium.Derive(rx,1);
            responseKey=Sodium.Derive(tx,2);
            verification=Sodium.Derive(rx,3);
            Digits=(BinaryPrimitives.ReadUInt32LittleEndian(verification)%1000000).ToString("D6",System.Globalization.CultureInfo.InvariantCulture);
        }finally{Sodium.Zero(rx);Sodium.Zero(tx);Sodium.Zero(verification);}
    }
    internal byte[] Open(byte[] remote,byte[] nonce,byte[] cipher){
        if(disposed||!CryptographicOperations.FixedTimeEquals(remote,Public))throw new CryptographicException();
        var id=Convert.ToHexString(nonce);
        if(received.Count>=131072||received.Contains(id))throw new CryptographicException();
        byte[] message=Sodium.Open(requestKey,nonce,cipher);
        received.Add(id);
        return message;
    }
    internal byte[] StartReply(byte[] state){
        ObjectDisposedException.ThrowIf(disposed,this);
        return Sodium.Start(state,responseKey);
    }
    public void Dispose(){
        if(disposed)return;
        disposed=true;
        Sodium.Zero(requestKey);Sodium.Zero(responseKey);
        received.Clear();
    }
}
internal sealed class KeySlot : IDisposable
{
    internal readonly byte[] Public=new byte[32];
    readonly byte[] secret=new byte[32];
    internal SecurePeer? Peer {get;private set;}
    internal KeySlot()=>Sodium.New(Public,secret);
    internal string PublicId=>Convert.ToHexString(Public).ToLowerInvariant();
    internal SecurePeer Propose(byte[] remote)=>Peer??new SecurePeer(remote,Public,secret);
    internal void Accept(SecurePeer peer){
        if(Peer!=null)throw new InvalidOperationException();
        Peer=peer;
        Sodium.Zero(secret);
    }
    public void Dispose(){
        Sodium.Zero(secret);
        Peer?.Dispose();
    }
}
