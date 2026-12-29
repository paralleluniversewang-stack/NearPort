'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {PNG}=require('../node_modules/playwright-core/lib/utilsBundle.js');
const jsqr=require('../node_modules/jsqr');
const root=path.resolve(__dirname,'..');
const parent=path.join(root,'build','qa');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,why='condition',timeout=11000){
  const end=Date.now()+timeout;
  do{const result=await fn();if(result)return result;await wait(85);}while(Date.now()<end);
  throw Error('Timeout: '+why);
}
const writeJson=(p,v)=>{fs.writeFileSync(p+'.tmp',JSON.stringify(v),'utf8');fs.renameSync(p+'.tmp',p)};
async function withProbe(name,body){
  const dir=path.join(parent,name+'-'+Date.now());
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(parent,name+'-last.txt'),dir);
  console.log('QA '+path.basename(dir));
  const fp=n=>path.join(dir,n);
  writeJson(fp('本机入口.json'),['不导入.txt']); fs.writeFileSync(fp('不导入.txt'),'本地合成测试内容');
  const exe=path.join(root,'build','Probe','NearPort.exe');
  const child=spawn(exe,[],{cwd:path.dirname(exe),windowsHide:true,stdio:'ignore',env:{...process.env,NEARPORT_TEST_FOLDER:dir,DOTNET_CLI_TELEMETRY_OPTOUT:'1'}});
  let exit=false,err=null,n=0;
  child.once('exit',(code,signal)=>{exit=true;if(code!==0)err=new Error('Process exited '+(code??signal))});
  child.once('error',e=>{err=e;exit=true});
  const read=async label=>await until(()=>{
     if(fs.existsSync(fp('qa-fail.txt')))throw Error(fs.readFileSync(fp('qa-fail.txt'),'utf8')); if(fs.existsSync(fp('fail.txt')))throw Error(fs.readFileSync(fp('fail.txt'),'utf8'));
     const f=fp(label+'.json');
     if(fs.existsSync(f))try{return JSON.parse(fs.readFileSync(f,'utf8'));}catch(e){if(!['EBUSY','EPERM','EACCES'].includes(e.code))throw e;}
     if(exit)throw err||new Error('Unexpected exit');
  },label,35000);
  async function send(op,args={}){
    const seq=++n;writeJson(fp('request-'+seq+'.json'),{op,...args});
    const a=await read('answer-'+seq);
    if(!a.ok)throw Error(a.error);
    return a.result;
  }
  const state=()=>send('state'),metrics=(mobile=false)=>send('metrics',{mobile});
  const shot=async(name,mobile=false)=>{
    const len=await send('shot',{name,mobile});assert.ok(len>3100,'empty shot '+name);
    const shotPath=fp('screens/'+name+'.png');
    const m=await metrics(mobile);
    fs.writeFileSync(fp('screens/'+name+'.json'),JSON.stringify(m,null,2));
    assert.ok(m.w<=m.width+1,'horizontal overflow '+name);
    assert.deepEqual(m.flags,[],'missing vector images in '+name);
    return shotPath;
  };
  const decode=filename=>{
    const png=PNG.sync.read(fs.readFileSync(filename));
    const result=jsqr(new Uint8ClampedArray(png.data),png.width,png.height);
    assert.ok(result,'QR not detected');return result.data;
  };
  const click=async(action,key='',mobile=false)=>until(()=>send('click',{action,key,mobile}),'click '+action,5400);
  const expect=async(fn,why,timeout)=>until(async()=>{const s=await state();return fn(s)?s:false;},why,timeout);
  const drop=(...files)=>send('drop',{files});
  const note=async text=>{
    await click('note');assert.equal(await send('input',{text}),true);
    await click('add-note');return await expect(s=>s.draft.some(x=>x.text===text),'note');
  };
  const clear=async()=>{
    const s=await state();if(s.draft.length){await click('tab','draft');await click('clear');await click('really-clear');await expect(v=>!v.draft.length,'clear');}
  };
  let ready;
  try{
    ready=await read('ready');
    console.log('Native desktop '+ready.metrics.width+'×'+ready.metrics.height+' @'+ready.metrics.dpr);
    if(ready.metrics.lang!=='zh-CN')await click('language');
    await body({dir,fp,send,state,shot,metrics,click,expect,drop,note,clear,decode});
    console.log('Verifications passed');
  }finally{
    if(ready&&!exit){try{await send('end');await until(()=>exit,'app shutdown',14000);}catch(e){console.log('Shutdown',e.message);}}
    if(err)throw err;
  }
}
module.exports={withProbe,root,assert,until,wait,PNG};
