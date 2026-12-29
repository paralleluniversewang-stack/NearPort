'use strict';
// Local audit of the build we just produced. Parse .NET single-file v6 entries,
// including the compressed application assembly, so this checks the shipped code.
const path=require('node:path'),fs=require('node:fs'),zlib=require('node:zlib');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const base=path.resolve(__dirname,'..');
const read=s=>fs.readFileSync(path.resolve(base,s));
const sum=b=>crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
const binary=read(process.argv[2]||'build/Ship/NearPort.exe');
const tested=read('build/tested.sha256').toString().trim();
assert.equal(sum(binary),tested,'Executable has not passed its independent start check');
assert.equal(binary.readUInt16LE(binary.readUInt32LE(0x3c)+4),0x8664,'Need a Windows x64 application');
const markers=['NEARPORT_TEST_FOLDER','qa-fail.txt','本机入口.json','Probe.cs','request-1.json',
 path.resolve(base),process.env.USERPROFILE,
 ...(process.env.USERNAME?.length>4&&process.env.USERNAME.toLowerCase()!=='nearport'?[process.env.USERNAME]:[])].filter(Boolean);
function inspect(data,label){
  // Also check ASCII paths, forward-slash variants and UTF-16 CLR string literals.
  for(const token of markers){
    const variants=new Set([token,token.replaceAll('\\','/'),token.replaceAll('\\','\\\\')]);
    for(const s of variants)for(const encoding of ['utf8','utf16le'])
      assert.ok(!data.includes(Buffer.from(s,encoding)),'Local or QA marker found in '+label);
  }
  assert.equal(data.includes(Buffer.from('-----BEGIN PRIVATE KEY-----')),false,'Unexpected private material');
}
inspect(binary,'native host');
const app='NearPort.dll',first=binary.lastIndexOf(app)-26,header=first-65;
assert.ok(first>0);
assert.equal(binary.readInt32LE(header),6,'Update audit for changed single-file format');
assert.equal(binary[header+12],12);
const total=binary.readInt32LE(header+8);
assert.ok(total>=20 && total<1000);
const entries=new Map();
let p=first;
for(let j=0;j<total;j++){
  const at=Number(binary.readBigUInt64LE(p));
  const bytes=Number(binary.readBigUInt64LE(p+8));
  const packed=Number(binary.readBigUInt64LE(p+16));
  const kind=binary[p+24],length=binary[p+25];
  assert.ok(length>0&&length<128&&bytes>0&&at>0&&at+(packed||bytes)<=header);
  const name=binary.subarray(p+26,p+26+length).toString();
  p+=26+length;
  assert.ok(!entries.has(name),'Repeated package entry');
  if(kind===1)assert.ok(name===app||/^(?:[a-z]{2}(?:-[A-Za-z]+)?\/)?(?:Microsoft|System|Windows|WindowsBase|Presentation|Accessibility|netstandard|mscorlib)(?:\.[\w.-]+)?\.dll$/.test(name),'Unexpected assembly '+name);
  else if(kind===2)assert.ok(['aspnetcorev2_inprocess.dll','WebView2Loader.dll','libsodium.dll'].includes(name));
  else if(kind===3)assert.equal(name,'NearPort.deps.json');
  else if(kind===4)assert.equal(name,'NearPort.runtimeconfig.json');
  else assert.fail('Unexpected embedded payload '+name);
  entries.set(name,{kind,at,bytes,packed});
}
assert.ok(p===binary.length,'Unexpected trailing content in unsigned release');
const payload=name=>{
  const entry=entries.get(name);assert.ok(entry,'Required file absent '+name);
  const {at,bytes,packed}=entry;
  let data=binary.subarray(at,at+(packed||bytes));
  if(packed)data=zlib.inflateRawSync(data,{maxOutputLength:bytes});
  assert.equal(data.length,bytes);
  return data;
};
const dll=payload(app);
assert.ok(dll.equals(read('src/obj/Release/net10.0-windows/win-x64/'+app)),'Build differs from package');
for(const file of [app,'NearPort.deps.json','NearPort.runtimeconfig.json'])inspect(payload(file),file);
assert.equal(sum(payload('libsodium.dll')),'96D67B19CE1D28857FEFF5B58F59B817FFDCA723D95D7338B39B765510E06DE6');
assert.equal(sum(payload('WebView2Loader.dll')),'462B36FD1BE6CA9F7563466A89E57C41EF4A4DEF3E0A84FA885D203AEA4A3AAF');
for(const name of ['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'])
  assert.ok(payload(name).equals(read('build/deps/webview/lib_manual/netcoreapp3.0/'+name)));
for(const folder of ['src/ui','build/bundle']){
  for(const name of fs.readdirSync(path.join(base,folder))){
    if(!/\.(js|css|html|txt)$/.test(name))continue;
    const data=read(folder+'/'+name);inspect(data,name);
    assert.ok(dll.includes(data),'Source or notice changed after publish '+name);
  }
}
const notes=read('build/bundle/notices.txt').toString();
for(const heading of ['WebView2 SDK','libsodium','jsQR','Lucide','Feather','Tailwind CSS','QR Code Generator',
    'Windows Desktop Runtime','.NET Runtime','ASP.NET Core Runtime'])assert.ok(notes.includes(heading));
for(const name of ['en','zh-CN']){
  const label='docs/Quickstart.'+name+'.txt';
  inspect(read(label),label);
  const poster='build/share/Quickstart-'+name+'.png';
  const pic=read(poster);inspect(pic,poster);
  assert.equal(pic.readUInt32BE(16),1440);assert.equal(pic.readUInt32BE(20),1920);
  let off=8;
  while(off<pic.length){
    const type=pic.subarray(off+4,off+8).toString();
    assert.ok(['IHDR','IDAT','IEND','sRGB','pHYs','gAMA','cHRM'].includes(type),'Review PNG metadata '+type);
    off+=12+pic.readUInt32BE(off);
  }
  assert.equal(off,pic.length);
}
console.log(total+' embedded runtime and application entries verified. No unexpected payloads.');
console.log('Shipped desktop, mobile, example and notices match. Privacy checks passed.');
console.log('Windows x64 · SHA-256 '+tested);
