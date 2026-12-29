'use strict';
// Preview documents are assembled on the receiving endpoint. The computer doesn't
// serve an extra site. Never give a preview the receiver's origin or channel object.
const NearViewer=(()=>{
  let nonce='';
  function lock(){
    if(nonce)return;
    const b=crypto.getRandomValues(new Uint8Array(24));
    nonce=btoa(String.fromCharCode(...b));
    const tag=document.createElement('meta');
    tag.httpEquiv='Content-Security-Policy';
    tag.content="script-src 'wasm-unsafe-eval' 'nonce-"+nonce+"'; object-src 'none'; base-uri 'none'";
    document.head.append(tag);
  }
  function dataURL(blob){
    return new Promise((resolve,reject)=>{
      const rd=new FileReader();rd.onload=()=>resolve(rd.result);rd.onerror=()=>reject(Error(tr("无法读取网页素材。")));rd.readAsDataURL(blob);
    });
  }
  const mime=(src,type)=>dataURL(new Blob([src],{type}));
  function resolve(raw,from,paths){
    if(!raw||/^(#|data:|blob:|\/{2}|[a-z][a-z\d.+-]*:)/i.test(raw.trim()))return '';
    try{
      const base='https://preview.invalid/'+from.split('/').map(encodeURIComponent).join('/');
      const u=new URL(raw,base);
      if(u.origin!=='https://preview.invalid')return '';
      return paths.get(decodeURIComponent(u.pathname.slice(1)).toLowerCase())||'';
    }catch{return '';}
  }
  async function replaceAsync(input,pattern,fn){
    let result='',offset=0;
    for(const m of input.matchAll(pattern)){
      result+=input.slice(offset,m.index)+await fn(m);
      offset=m.index+m[0].length;
    }
    return result+input.slice(offset);
  }
  async function page(channel,id,index,signal){
    if(!nonce)throw Error(tr("无法隔离预览页面。"));
    const manifest=await channel.request('preview',{id,page:index},{signal});
    const paths=new Map(manifest.paths.map(p=>[p.toLowerCase(),p]));
    const cache=new Map(),encoded=new Map(),visited=new Set();
    const main=manifest.page;
    let remaining=96*1024*1024;
    async function get(path){
      if(!cache.has(path)){
        if(cache.size>=384||remaining<0)throw Error(tr("网页素材较多，请下载原始文件。"));
        const {blob}=await channel.request('asset',{id,path},{max:remaining,timeout:60000,signal});
        remaining-=blob.size;cache.set(path,blob);
      }
      return cache.get(path);
    }
    async function source(raw,from){
      if(/^(data:|#)/i.test(raw))return raw;
      const path=resolve(raw,from,paths);
      if(!path||visited.has(path))return 'data:,';
      if(!encoded.has(path)){
        const file=await get(path);
        if(/\.css$/i.test(path)){
          visited.add(path);
          try{encoded.set(path,await mime(await css(await file.text(),path),'text/css'));}
          finally{visited.delete(path);}
        }else encoded.set(path,await dataURL(file));
      }
      const h=raw.indexOf('#');
      return encoded.get(path)+(h>=0?raw.slice(h):'');
    }
    async function css(text,path){
      let next=await replaceAsync(text,/@import\s+(["'])(.*?)\1/gi,async m=>'@import "'+await source(m[2],path)+'"');
      return replaceAsync(next,/url\(\s*(['"]?)([^"')]+)\1\s*\)/gi,async m=>'url("'+(await source(m[2].trim(),path)).replaceAll('"','%22')+'")');
    }
    const html=await (await get(main)).text();
    // Parsing into a template in a detached document avoids loading the original URLs.
    const doc=document.implementation.createHTMLDocument('');
    const box=doc.createElement('template');
    box.innerHTML=html;
    const root=box.content;
    for(const e of root.querySelectorAll('base,meta[http-equiv],iframe,object,embed,frame,frameset,portal,form[action^="http"],link:not([rel="stylesheet"])'))e.remove();
    for(const e of root.querySelectorAll('*')){
      if(signal.aborted)throw new DOMException(tr("已关闭"),'AbortError');
      const tag=e.localName;
      for(const a of [...e.attributes]){
        if(a.name.startsWith('on')||['srcset','integrity','crossorigin','nonce','ping','formaction','action','srcdoc','autofocus','download','target','background'].includes(a.name))e.removeAttribute(a.name);
      }
      if(tag==='script'){
        const type=(e.getAttribute('type')||'').toLowerCase();
        if(type&&type!=='module'&&!/(ecma|java)script/.test(type)){e.removeAttribute('src');continue;}
        const name=e.getAttribute('src');
        let js=e.textContent||'';
        if(name){
          const path=resolve(name,main,paths);
          if(!path||!/\.(m?js)$/i.test(path)){e.remove();continue;}
          js=await (await get(path)).text();
        }
        e.textContent='';e.setAttribute('nonce',nonce);
        e.setAttribute('src',await mime(js,'text/javascript'));
        continue;
      }
      if(tag==='style')e.textContent=await css(e.textContent,main);
      if(e.hasAttribute('style'))e.setAttribute('style',await css(e.getAttribute('style'),main));
      for(const attr of ['src','poster','href','xlink:href']){
        if(!e.hasAttribute(attr))continue;
        const raw=e.getAttribute(attr).trim();
        if(!raw||raw.startsWith('#'))continue;
        if(tag==='a'||tag==='area'){e.removeAttribute(attr);continue;}
        e.setAttribute(attr,await source(raw,main));
      }
    }
    const frame=document.createElement('iframe');
    frame.title=main;
    frame.setAttribute('sandbox','allow-scripts allow-pointer-lock');
    frame.referrerPolicy='no-referrer';
    const rules="default-src 'none'; connect-src 'none'; script-src 'nonce-"+nonce+"'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline' data:; font-src data:; base-uri 'none'; object-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'";
    frame.srcdoc='<!doctype html><html lang="'+UiLanguage.name+'"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+rules+'"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+box.innerHTML+'</body></html>';
    return frame;
  }
  return {lock,page};
})();
