'use strict';
// NearPort 2. Wire packets never include the invitation, file name, item ID or action in clear.
// This module only uses the official libsodium JS wrapper and browser APIs.
const NearChannel=(()=>{
  const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
  const domain=encoder.encode('NearPort 2 / request');
  const le=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
  const error=(code,message)=>Object.assign(new Error(message),{code});
  const invalid=()=>error(498,tr("密文校验失败，已停止本次传输。请检查邀请，重新连接。"));
  const closed=()=>error(410,tr("这次连接已结束。请在电脑上重新开启。"));
  const privateHost=value=>{
    const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):([1-9]\d{0,4})$/.exec(value);
    if(!m||m.slice(1,5).some(v=>Number(v)>255||String(Number(v))!==v)||Number(m[5])>65535)return false;
    const a=Number(m[1]),b=Number(m[2]);
    return a===10||a===172&&b>=16&&b<=31||a===192&&b===168||a===127&&value.startsWith('127.0.0.1:');
  };
  function readInvite(text){
    const m=/^NP2\|([\d.:]+)\|([0-9a-f]{64})\|([0-9a-f]{40})$/.exec(String(text).trim());
    if(!m||!privateHost(m[1]))throw error(400,tr("请使用电脑上「独立接收端」的完整邀请。"));
    return {base:'http://'+m[1],pin:m[2],key:m[3]};
  }
  function unpackTicket(value){
    if(typeof value!=='string'||!/^[A-Za-z0-9_-]{70}$/.test(value))throw invalid();
    const canonical=value.replaceAll('-','+').replaceAll('_','/')+'==';
    const bin=atob(canonical);
    if(bin.length!==52||btoa(bin)!==canonical)throw invalid();
    const hex=Array.from(bin,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
    return {pin:hex.slice(0,64),key:hex.slice(64)};
  }
  function hostedInvite(text){
    const m=/^([\d.:]+)\/([A-Za-z0-9_-]{70})$/.exec(text);
    if(!m||!privateHost(m[1]))throw invalid();
    return {base:'http://'+m[1],...unpackTicket(m[2])};
  }
  async function make(base,pin){
    const url=new URL(base);
    if(url.origin!==base||url.protocol!=='http:'||!privateHost(url.host)||!/^[0-9a-f]{64}$/.test(pin))throw invalid();
    if(!globalThis.crypto?.getRandomValues||!globalThis.sodium?.ready)throw error(400,tr("浏览器无法使用加密组件，请换用新版系统浏览器。"));
    const s=globalThis.sodium;await s.ready;
    if(s.sodium_version_string()!=='1.0.23'||typeof s.crypto_kdf_derive_from_key!=='function')throw invalid();
    const own=s.crypto_kx_keypair(),requests=new Set();
    let keys,tx,rx,check,digits,done=false;
    try{
      keys=s.crypto_kx_client_session_keys(own.publicKey,own.privateKey,s.from_hex(pin));
      tx=s.crypto_kdf_derive_from_key(32,1,'NearPrt2',keys.sharedTx);
      rx=s.crypto_kdf_derive_from_key(32,2,'NearPrt2',keys.sharedRx);
      check=s.crypto_kdf_derive_from_key(32,3,'NearPrt2',keys.sharedTx);
      digits=String(le(check).getUint32(0,true)%1000000).padStart(6,'0');
    }catch{if(tx)s.memzero(tx);if(rx)s.memzero(rx);throw invalid();}
    finally{
      s.memzero(own.privateKey);
      if(keys){s.memzero(keys.sharedTx);s.memzero(keys.sharedRx);}
      if(check)s.memzero(check);
    }
    function close(){
      done=true;
      for(const c of requests)c.abort();
      requests.clear();s.memzero(tx);s.memzero(rx);
    }
    function seal(meta,body,nonce){
      const json=encoder.encode(JSON.stringify(meta));
      if(json.length>786432||body.length>2097152)throw error(413,tr("本次发送内容过大，请分批发送。"));
      const n=8+json.length+body.length,unit=body.length>0?65536:4096;
      const plain=new Uint8Array(Math.ceil(n/unit)*unit);
      le(plain).setUint32(0,json.length,true);le(plain).setUint32(4,body.length,true);
      plain.set(json,8);plain.set(body,json.length+8);
      try{
        const enc=s.crypto_aead_xchacha20poly1305_ietf_encrypt(plain,domain,null,nonce,tx);
        const packet=new Uint8Array(56+enc.length);
        packet.set(own.publicKey);packet.set(nonce,32);packet.set(enc,56);
        return packet;
      }finally{s.memzero(plain);s.memzero(json);}
    }
    // Parse streaming fetch incrementally. Verify every record before consuming it.
    // Nothing is returned as a completed download until FINAL, byte count and EOF agree.
    async function unpack(r,nonce,opts,activity){
      if(r.status===403||r.status===410)return Promise.reject(closed());
      if(r.status===429)throw error(0,tr("电脑繁忙，请稍后重试。"));
      if(!r.ok||!r.body||r.headers.get('content-type')!=='application/octet-stream')throw invalid();
      const reader=r.body.getReader();
      let pool=new Uint8Array(0),state=null,finished=false;
      async function take(n){
        let out=new Uint8Array(n),off=0;
        while(off<n){
          if(done)throw closed();
          if(!pool.length){
            const chunk=await reader.read();activity();
            if(chunk.done)throw invalid();
            pool=chunk.value;continue;
          }
          const k=Math.min(pool.length,n-off);
          out.set(pool.subarray(0,k),off);pool=pool.subarray(k);off+=k;
        }
        return out;
      }
      async function record(){
        const n=le(await take(4)).getUint32(0,true);
        if(n>262144+17||n<4096+17||(n-17)%4096)throw invalid();
        const enc=await take(n);
        let p;
        try{p=s.crypto_secretstream_xchacha20poly1305_pull(state,enc,nonce);}catch{throw invalid();}
        if(!p||p.tag!==0&&p.tag!==3)throw invalid();
        const count=le(p.message).getUint32(0,true);
        if(count>p.message.length-4)throw invalid();
        const bytes=p.message.slice(4,count+4);
        s.memzero(p.message);
        return {bytes,last:p.tag===s.crypto_secretstream_xchacha20poly1305_TAG_FINAL};
      }
      async function eof(){
        if(pool.length||!(await reader.read()).done)throw invalid();
        if(done)throw closed();finished=true;
      }
      function asJson(bytes){
        try{return JSON.parse(decoder.decode(bytes));}
        catch{throw invalid();}finally{s.memzero(bytes);}
      }
      function result(meta){
        if(meta.status!==200)throw error(meta.status||409,meta.value?.error||tr("请求未完成。"));
        return meta.value;
      }
      try{
        state=s.crypto_secretstream_xchacha20poly1305_init_pull(await take(24),rx);
        const h=await record(),meta=asJson(h.bytes);
        if(!meta.binary){
          if(!h.last)throw invalid();
          await eof();return result(meta);
        }
        const length=meta.length;
        if(!Number.isSafeInteger(length)||length<0||h.last!==(length===0)||typeof meta.mime!=='string'||meta.status!==200)throw invalid();
        if(meta.json&&length>67108864||!meta.json&&opts.max!=null&&length>opts.max)throw error(413,tr("文件较大，请直接下载。"));
        let total=0;
        const parts=[];
        const streamOut=opts.sink&&!meta.json;
        while(total<length){
          const rec=await record();total+=rec.bytes.length;
          if(!rec.bytes.length||total>length||rec.last!==(total===length))throw invalid();
          if(streamOut){await opts.sink.write(rec.bytes);s.memzero(rec.bytes);}
          else parts.push(new Blob([rec.bytes]));
          opts.progress?.(total,length);
        }
        await eof();
        if(streamOut)return {name:meta.name,mime:meta.mime,length};
        const blob=new Blob(parts,{type:meta.mime});
        if(blob.size!==length)throw invalid();
        if(meta.json)return result(asJson(new Uint8Array(await blob.arrayBuffer())));
        return {name:meta.name,mime:meta.mime,length,blob};
      }finally{
        if(state!=null)s.free(state);
        if(!finished)try{await reader.cancel();}catch{}
        reader.releaseLock();
      }
    }
    async function request(op,params={},o={}){
      if(done)throw closed();
      const ctrl=new AbortController(),abort=()=>ctrl.abort();
      if(o.signal?.aborted)abort();
      o.signal?.addEventListener('abort',abort,{once:true});requests.add(ctrl);
      let timeout;
      const activity=()=>{clearTimeout(timeout);timeout=setTimeout(abort,o.timeout||15000);};
      try{
        activity();
        const body=o.binary?new Uint8Array(await o.binary.arrayBuffer()):new Uint8Array(0);
        if(done)throw closed();
        const nonce=s.randombytes_buf(24),packet=seal({...params,op},body,nonce);
        if(body.length)s.memzero(body);
        const options={method:'POST',headers:{'Content-Type':'application/octet-stream'},body:packet,
          credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:ctrl.signal};
        if(location.protocol==='https:'||location.protocol==='file:')options.targetAddressSpace=url.hostname==='127.0.0.1'?'loopback':'local';
        const response=await fetch(base+'/channel',options);
        activity();return await unpack(response,nonce,o,activity);
      }catch(e){
        if(done)throw closed();
        if(e.name==='AbortError'||e.name==='TypeError')throw error(0,tr("连接中断。请确认网络，并允许浏览器访问本地网络。"));
        throw e;
      }finally{clearTimeout(timeout);requests.delete(ctrl);o.signal?.removeEventListener('abort',abort);}
    }
    return {request,close,digits};
  }
  return {make,readInvite,unpackTicket,hostedInvite};
})();
