'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),ui=path.join(root,'src','ui'),build=path.join(root,'build'),out=path.join(build,'bundle');
const deps=path.resolve(root,'build/deps');
const pkg=n=>require(path.join(root,'node_modules',n));
const lucide=pkg('lucide'),postcss=pkg('postcss'),tailwind=pkg('tailwindcss');
fs.mkdirSync(out,{recursive:true});
function icon([tag,attr,children]){
 const attrs=Object.entries(attr||{}).filter(([k])=>k!=='key').map(([k,v])=>k+'="'+v+'"').join(' ');
 return '<'+tag+' '+attrs+'>'+(children||[]).map(icon).join('')+'</'+tag+'>';
}
const all=fs.readdirSync(ui).filter(n=>n.endsWith('.js')).map(n=>fs.readFileSync(path.join(ui,n),'utf8')).join('\n');
const found={};
for(const [,key] of all.matchAll(/["']([A-Z][A-Za-z0-9]{0,30})["']/g)){
 const entry=lucide[key];
 if(Array.isArray(entry)&&entry[0]==='svg')found[key]=entry[2].map(icon).join('');
}
fs.writeFileSync(path.join(out,'icons.js'),"'use strict';\nconst Icons="+JSON.stringify(found)+";\n");
const q=fs.readFileSync(path.join(root,'node_modules/qrcode-generator/qrcode.js'),'utf8');
fs.writeFileSync(path.join(out,'qr.js'),q+'\nqrcode.stringToBytes=s=>Array.from(new TextEncoder().encode(s));\n');
const depText=source=>fs.readFileSync(path.join(source.startsWith('node_modules/')?root:deps,source),'utf8').replace(/^\uFEFF/,'').trim();
const sdk='nuget/microsoft.',rt='.app.runtime.win-x64/10.0.16/';
const crypto=require('node:crypto'),sodiumDir=path.join(build,'deps');
const sod=(name,sub)=>fs.readFileSync(path.join(sodiumDir,name,'package',sub),'utf8');
function checked(text,sha){
 if(crypto.createHash('sha256').update(text).digest('hex').toUpperCase()!==sha)throw Error('Unexpected dependency digest');
 return text;
}
const sodiumJS=checked(sod('libsodium','dist/modules/libsodium.js'),'066D41C6B2390C12F9F200F466D12FA30D1E9EDD740774A97831018FEAB956BD')+
 '\n;\n'+checked(sod('libsodium-wrappers','dist/modules/libsodium-wrappers.js'),'06F4E56B5734EDF909670420AE11A4F4A8ED475A82F0817E92BD740F1FDBD752');
fs.writeFileSync(path.join(out,'sodium.js'),sodiumJS);
const camera=checked(fs.readFileSync(path.join(root,'node_modules/jsqr/dist/jsQR.js'),'utf8'),'BC40C8A15196236B2314DB0856F72CA0B49980CD5413B8C852A7349F5FEE0859');
const mit=depText('node_modules/tailwindcss/LICENSE');
const licenses=[
 ['libsodium 1.0.23',depText('nuget/libsodium/1.0.23/LICENSE')],
 ['libsodium.js / libsodium-wrappers 0.9.0',sod('libsodium','LICENSE'),sod('libsodium-wrappers','LICENSE')],
 ['jsQR 1.4.0',depText('node_modules/jsqr/LICENSE')],
 ['Microsoft Edge WebView2 SDK 1.0.2903.40',depText('webview/LICENSE.txt'),depText('webview/NOTICE.txt')],
 ['Lucide 0.468.0',depText('node_modules/lucide/LICENSE')],
 ['Feather',mit.replace('Copyright (c) Tailwind Labs, Inc.','Copyright (c) 2013-2022 Cole Bemis')],
 ['Tailwind CSS 3.4.17',mit],
 ['QR Code Generator 1.4.4',mit.replace('Copyright (c) Tailwind Labs, Inc.','Copyright (c) 2009 Kazuhiko Arase'),"The word 'QR Code' is a registered trademark of DENSO WAVE INCORPORATED."],
 ['Windows Desktop Runtime 10.0.16',depText(sdk+'windowsdesktop'+rt+'LICENSE')],
 ['.NET Runtime 10.0.16',depText(sdk+'netcore'+rt+'LICENSE.TXT'),depText(sdk+'netcore'+rt+'THIRD-PARTY-NOTICES.TXT')],
 ['ASP.NET Core Runtime 10.0.16',depText(sdk+'aspnetcore'+rt+'LICENSE.txt'),depText(sdk+'aspnetcore'+rt+'THIRD-PARTY-NOTICES.TXT')]
];
fs.writeFileSync(path.join(out,'notices.txt'),licenses.map(a=>a.join('\n\n')).join('\n\n'+'-'.repeat(60)+'\n\n').replace(/\r?\n/g,'\r\n')+'\r\n','utf8');
const harbor=require('node:vm').runInNewContext(fs.readFileSync(path.join(ui,'shared.js'),'utf8')+'\nmarine;', {tr:s=>s,document:{addEventListener(){}}});
const sample=fs.readFileSync(path.join(__dirname,'sample.html'),'utf8');
const postcard=sample.replace('<!--HARBOR-->',harbor);
fs.writeFileSync(path.join(out,'sample.html'),postcard);
fs.writeFileSync(path.join(out,'sample-en.html'),postcard.replace('lang="zh-CN"','lang="en"').replace('data-language="zh-CN"','data-language="en"')
  .replace('<title>海边的明信片</title>','<title>Seaside postcard</title>')
  .replace('<h1>见字如面。</h1>','<h1>Wish you were here.</h1>')
  .replace('<p>寄来一小片海，<br>给今天留个纪念。</p>','<p>A little sea air<br>to keep for today.</p>')
  .replace('>盖上今天的邮戳</button>','>Add today’s postmark</button>'));
// The verified receiver is one self-contained document. No third-party scripts or resources
// are fetched. Its source is independent of the LAN transport.
function receiver(){
 const boot=fs.readFileSync(path.join(ui,'phone.html'),'utf8');
 const policy=[];
 const script=src=>{
   const clean=src.replace(/\r\n?/g,'\n').replace(/<\/script/gi,'<\\/script');
   policy.push("'sha256-"+crypto.createHash('sha256').update(clean).digest('base64')+"'");
   return '<script>'+clean+'</script>';
 };
 const getJS=name=>fs.readFileSync(path.join(['sodium.js','icons.js'].includes(name)?out:ui,name),'utf8');
 const doc=boot.replace('<html lang="zh-CN">','<html lang="zh-CN" data-verified="yes">')
   .replace('近岸 · 收发','近岸 · 独立接收端 2.1.0')
   .replace('<link rel="stylesheet" href="/portable.css">',()=>'<style>'+fs.readFileSync(path.join(ui,'portable.css'),'utf8')+'</style>')
   .replace(/<script src="\/([-\w.]+)"><\/script>/g,(_,name)=>(name==='mobile.js'?script(camera)+script(getJS('receiver.js')):'')+script(getJS(name)));
 const rule="default-src 'none'; script-src data: 'wasm-unsafe-eval' "+policy.join(' ')+"; img-src blob: data:; font-src data:; style-src 'unsafe-inline' data:; media-src blob: data:; frame-src blob: data:; connect-src http:; form-action 'none'; base-uri 'none'; object-src 'none'; worker-src 'none'";
 const info=[...licenses.slice(0,7)].map(group=>group.join('\n')).join('\n\n').replace(/--/g,'—');
 const result=doc.replace('<meta charset="utf-8">',()=>'<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+rule+'">')+'\n<!--\n'+info+'\n-->\n';
 fs.writeFileSync(path.join(out,'receiver.html'),result);
}
receiver();
postcss([tailwind({
 content:['src/ui/*.html','src/ui/*.js'],
 corePlugins:{preflight:false,transform:false,container:false,filter:false,outlineStyle:false},
 theme:{fontFamily:{sans:['Microsoft YaHei UI'],mono:['Consolas']}}
})]).process('@tailwind utilities;',{from:undefined}).then(result=>{
 fs.writeFileSync(path.join(out,'base.css'),result.css);
 console.log('Packed '+Object.keys(found).length+' Lucide icons and local styles.');
}).catch(e=>{console.error(e);process.exitCode=1});
