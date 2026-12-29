'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {withProbe,root,assert,wait,until,PNG}=require('./harness.cjs');
const {chromium}=require('../node_modules/playwright');
const {yauzl}=require('../node_modules/playwright-core/lib/utilsBundle.js');
const hash=b=>createHash('sha256').update(b).digest('hex');
function zipData(file){
  return new Promise((resolve,reject)=>{
    const results=new Map();
    yauzl.open(file,{lazyEntries:true},(err,z)=>{
      if(err)return reject(err);
      z.on('error',reject);
      z.on('entry',e=>{z.openReadStream(e,(error,s)=>{
        if(error)return reject(error);
        const chunks=[];s.on('data',c=>chunks.push(c));s.on('error',reject);
        s.on('end',()=>{results.set(e.fileName,Buffer.concat(chunks));z.readEntry();});
      });});
      z.on('end',()=>resolve(results));z.readEntry();
    });
  });
}
const loopback=url=>/^(http:\/\/127\.0\.0\.1:\d+\/|blob:|data:|about:)/.test(url);
const edge=path.join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe');
async function checkPhone(hub){
  const {fp,send,shot,click,state,drop,clear,expect,note,decode}=hub;
  const dirs='素材目录 和 空格',art=fp(dirs);
  const relative=(...arr)=>path.join(art,...arr);
  fs.mkdirSync(relative('图片'),{recursive:true});
  const html=`<!doctype html><html lang="zh"><meta charset="utf-8"><title>测试入口</title>
   <meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="s.css?v=2">
   <body><h1>第一屏</h1><button id="change">切换</button>
   <img alt="实测" src="./图片/盛夏%20照片.png"><script src="app.js"></script></body></html>`;
  const script="document.querySelector('button').onclick=()=>document.querySelector('h1').textContent='第二屏';";
  const css='h1{color:rgb(4, 85, 70)} body{background:#f9f5f1} button{padding:12px 28px} img{display:block;margin-top:8px}';
  const picture=new PNG({width:194,height:190});for(let i=0;i<picture.width*picture.height;i++){let j=i*4;picture.data.set([40+Math.floor(i/194),130,i%194,255],j);}
  const png=PNG.sync.write(picture);
  const textFile='这是一份测试文件。\r\n第二行。<button>保留原文 & 符号</button>';
  fs.writeFileSync(relative('index.html'),html);fs.writeFileSync(relative('s.css'),css);fs.writeFileSync(relative('app.js'),script);
  fs.writeFileSync(relative('图片','盛夏 照片.png'),png);
  fs.writeFileSync(relative('第二页.html'),'<!doctype html><meta charset="utf-8"><p>第二个入口</p>');
  fs.writeFileSync(relative('.hidden.txt'),'SKIP');fs.writeFileSync(relative('package.json'),'{}');
  fs.writeFileSync(fp('说明.txt'),textFile);
  let result=await drop(art);
  assert.equal(result.count,1);
  const folder=(await state()).draft[0];assert.equal(folder.pages.length,2);assert.equal(folder.files.length,5);
  assert.equal(folder.skipped,2);
  await send('archive');await clear();
  const files=await zipData(fp('local.zip'));
  assert.equal(files.get('s.css').toString(),css);
  assert.deepEqual(files.get('图片/盛夏 照片.png'),png);
  assert.equal(files.size,5);
  result=await drop(fp('local.zip'),art,fp('说明.txt'),relative('图片','盛夏 照片.png'));
  assert.equal(result.count,4);
  const sendText='临时文字 <i>不转成 HTML</i> & 结束。';
  await note(sendText);
  await shot('five-files');
  const browser=await chromium.launch({executablePath:edge,headless:true,args:['--disable-background-networking','--disable-sync','--disable-extensions','--mute-audio','--no-first-run','--no-default-browser-check']});
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,locale:'zh-CN',serviceWorkers:'block',acceptDownloads:true,
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'});
    const messages=[],external=[],bad=[];
    await ctx.route('**/*',async route=>{const url=route.request().url();if(!loopback(url)){external.push(new URL(url).hostname);await route.abort();return;}await route.continue();});
    const p=await ctx.newPage();p.setDefaultTimeout(8500);
    const thing=sel=>p.locator(sel).first(),tap=sel=>thing(sel).click(),visible=sel=>thing(sel).waitFor({state:'visible'}),textOf=sel=>thing(sel).textContent();
    const btn=(a,key='')=>'button[data-act="'+a+'"]'+(key?'[data-key="'+key+'"]':'');
    const act=(a,key)=>tap(btn(a,key));
    p.on('pageerror',e=>(console.error('Page error:',e.message),messages.push('JS: '+e.message)));
    p.on('console',obj=>{if(obj.type()==='error'&&!obj.text().includes('Failed to load resource'))(console.error(obj.text().slice(0,200)),messages.push(obj.text().slice(0,220)))});
    p.on('response',r=>{if(r.status()>=400)bad.push([new URL(r.url()).pathname.split('/').at(-1),r.status()]);});
    const snap=async(name,w=0,ht=0)=>{
      if(w)await p.setViewportSize({width:w,height:ht});
      await wait(200);
      const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth,Array.from(document.querySelectorAll('svg')).filter(e=>!e.children.length).length]);
      assert.ok(dims[0]<=dims[1]+1,'Overflow '+name+' '+dims);
      assert.equal(dims[2],0,'Missing icons '+name);
      await p.screenshot({path:fp('screens/m-'+name+'.png'),animations:'disabled'});
    };
    assert.equal((await state()).link,null);
    await click('send');
    const first=(await expect(s=>s.link?.invite,'LAN mock')).link;
    assert.ok(loopback(first.invite));
    const code=decode(await shot('qr'));
    assert.equal(code,first.invite);assert.equal(first.code,undefined);assert.equal(first.verified,false);
    assert.equal((await fetch(first.address+'key')).status,404);
    await p.goto(code);
    await visible('.match');
    const req1=(await expect(s=>s.link?.pair,'first pair')).link.pair;
    assert.equal(await textOf('.match'),req1.digits);
    await snap('request');await shot('request');
    await click('deny',req1.id);
    await visible('#problem');await snap('reject');
    assert.match(await textOf('#problem'),/拒绝|失效|结束/);
    const next=(await state()).link;
    assert.notEqual(first.invite,next.invite);
    assert.equal(await p.locator('#number').count(),0);
    // A phone can reuse the current tab. The path has not changed, only its fragment.
    await p.goto(next.invite);await visible('.match');
    assert.equal(p.url(),next.address);
    const req2=(await expect(s=>s.link?.pair,'second pair')).link.pair;
    assert.equal(req2.digits,await textOf('.match'));
    await click('allow',req2.id);
    await visible('#read-list .card');
    const live=await expect(s=>s.sent.length===5&&s.sent.every(i=>i.seen),'list acknowledged');
    assert.equal(live.link.device,'iPhone');
    assert.equal(live.link.invite,'');assert.equal(live.link.paired,true);
    assert.equal(await p.locator('#read-list .card').count(),5);
    assert.equal(await textOf('.snippet'),sendText);
    assert.equal(await p.locator('.snippet i').count(),0);
    await shot('accepted');await snap('files');await snap('narrow',320,568);await snap('landscape',844,390);
    await p.setViewportSize({width:390,height:844});
    await visible('#read-list .card');assert.equal(await p.locator('.card.web').count(),2);
    assert.ok(!p.url().includes('#'));
    console.log('Pair request, refusal, same-tab rescan, confirmation & phone layouts passed');
    const [zip,dir,doc,img,txt]=live.sent;
    for(const item of [zip,dir]){
      await act('page',item.id);
      await visible('.choices');await snap('pages');
      assert.equal(await p.locator('.choices button').count(),2);
      await tap('.choices button[data-index="0"]');
      const frame=p.frameLocator('#stage iframe');
      await frame.locator('h1').waitFor();
      assert.equal(await frame.locator('h1').textContent(),'第一屏');
      assert.equal(await frame.locator('h1').evaluate(x=>getComputedStyle(x).color),'rgb(4, 85, 70)');
      await until(()=>frame.locator('img').evaluate(el=>el.naturalWidth===194),'asset');
      await frame.locator('button').click();
      assert.equal(await frame.locator('h1').textContent(),'第二屏');
      await snap(item.kind==='archive'?'webzip':'webfolder');
      await act('close-view');await visible('#read-list .card');
      await act('page',item.id);await tap('.choices button[data-index="1"]');
      await frame.locator('p').waitFor();assert.equal(await frame.locator('p').textContent(),'第二个入口');
      await act('close-view');
      await wait(180);
    }
    await act('view',doc.id);assert.equal(await textOf('#read-note'),textFile.replace(/\r\n/g,'\n'));
    await act('close-view');await wait(120);await act('view',img.id);await visible('#stage img');
    await until(()=>p.locator('#stage img').evaluate(x=>x.naturalWidth===194),'photo original');
    await act('close-view');await wait(120);
    const saved=async(selector,to)=>{
      const file=p.waitForEvent('download');await tap(selector);const d=await file;
      await d.saveAs(fp(to));return d.suggestedFilename();
    };
    const name=await saved(btn('save',img.id),'from-phone.png');
    assert.equal(name,img.name);assert.deepEqual(fs.readFileSync(fp('from-phone.png')),png);
    await saved(btn('save',dir.id),'returned-folder.zip');
    assert.deepEqual((await zipData(fp('returned-folder.zip'))).get('图片/盛夏 照片.png'),png);
    await saved(btn('save','all'),'batch.zip');
    const batch=await zipData(fp('batch.zip'));
    assert.equal(batch.size,9);assert.ok(batch.get(dirs+'/index.html'));
    assert.equal(batch.get(txt.name).toString(),sendText);
    console.log('ZIP & folder pages interactive, Unicode PNG, text and grouped download verified');
    await act('return');await visible('#note');
    const bodyText='手机传回测试内容 <a> & 原文\n两行';
    await p.locator('#note').fill(bodyText);await act('send-text');
    const arrived=await expect(s=>s.inbox[0]?.text===bodyText,'text receipt');
    assert.equal(arrived.inbox[0].kind,'text');
    await p.locator('#note').fill('编辑中不许清空');
    await click('draft');await note('另一份文件');await click('send');await wait(1800);
    assert.equal(await p.locator('#note').inputValue(),'编辑中不许清空');
    await snap('send');await snap('send-narrow',320,568);await p.setViewportSize({width:390,height:844});
    const select=fspec=>p.locator('#choose').setInputFiles(fspec);
    const pictureFile={name:'相册测试.png',mimeType:'image/png',buffer:png};
    await select(pictureFile);await visible('.sendbox');
    await expect(s=>s.link?.offer?.status==='pending','offer pending');
    await click('reject');await visible('.successbox.bad');
    assert.ok(!fs.existsSync(fp('收件箱/相册测试.png')));
    const big=Buffer.alloc(5*1024*1024+715);
    for(let i=0;i<big.length;i++)big[i]=(i*3+Math.floor(i/287))%251;
    let retried=0;
    await p.route('**/channel',async route=>{
      if(!retried&&route.request().postDataBuffer()?.length>2097152){
        const answer=await route.fetch();assert.equal(answer.status(),200);retried++;
        await route.abort('failed');return;
      }
      await route.continue();
    });
    await select([pictureFile,pictureFile,{name:'手机片段.mp4',mimeType:'video/mp4',buffer:big},{name:'空白.txt',mimeType:'text/plain',buffer:Buffer.alloc(0)}]);
    await visible('.sendbox');await expect(s=>s.link?.offer?.status==='pending','offer 2 pending');
    await wait(620);await shot('approval');await snap('offer');
    await click('accept');
    await expect(s=>s.link?.offer?.status==='done','upload complete',26000);
    await visible('.successbox:not(.bad)');await snap('received');await wait(650);await shot('inbox');
    assert.equal(retried,1);
    for(const name of ['相册测试.png','相册测试 (2).png']){
      assert.deepEqual(fs.readFileSync(fp('收件箱/'+name)),png);
    }
    assert.equal(hash(fs.readFileSync(fp('收件箱/手机片段.mp4'))),hash(big));
    assert.equal(fs.statSync(fp('收件箱/空白.txt')).size,0);
    console.log('Phone texts, decline, repeated names, lost 2 MB response, exact retry, empty input verified');
    await act('read');await visible('#read-list');
    fs.writeFileSync(relative('index.html'),html.replace('第一屏','更新内容'));
    await act('page',dir.id);await tap('.choices button[data-index="0"]');await visible('.unsupported');
    await act('close-view');await wait(260);
    await click('tab','sent');await click('refresh',dir.id);
    const fresh=await expect(s=>s.sent[0]?.kind==='site'&&s.sent[0]?.id!==dir.id,'new entry');
    await act('page',fresh.sent[0].id);await tap('.choices button[data-index="0"]');
    assert.equal(await p.frameLocator('#stage iframe').locator('h1').textContent(),'更新内容');
    fs.writeFileSync(relative('index.html'),html.replace('第一屏','再一次更新，直接同步'));
    await click('refresh',fresh.sent[0].id);
    const newest=await expect(s=>s.sent[0]?.kind==='site'&&s.sent[0]?.id!==fresh.sent[0].id,'live update');
    await p.frameLocator('#stage iframe').getByText('再一次更新，直接同步').waitFor();
    await snap('live');
    assert.equal(newest.sent[0].series,fresh.sent[0].series);
    await click('revoke',newest.sent[0].id);
    await p.locator('#view').waitFor({state:'hidden'});
    await wait(180);
    fs.writeFileSync(fp('另一张照片.png'),png);
    await drop(fp('另一张照片.png'));await click('send');
    const photo=await expect(s=>s.sent[0].name==='另一张照片.png'&&s.sent[0].seen,'more photos');
    await act('view',photo.sent[0].id);await visible('#album');
    await tap('#album [aria-label="下一张"]');
    await visible('#stage img');
    assert.equal(await textOf('#view header b'),'盛夏 照片.png');
    await act('close-view');await wait(170);
    await click('revoke',photo.sent[0].id);
    await act('session');await act('keep');await act('session');await act('disconnect');
    await expect(s=>!s.link&&s.sent.length===0&&s.draft.length===5,'disconnect');
    await visible('.landing h1');
    assert.equal(await textOf('.landing h1'),'连接已结束');
    console.log('Fresh content, revocation and mobile disconnect passed');
    const report={messages,external,bad};fs.writeFileSync(fp('log.json'),JSON.stringify(report,null,2));
    assert.deepEqual(external,[]);
    assert.deepEqual(messages,[]);
  }finally{await browser.close();}
}
withProbe('mobile',checkPhone).catch(e=>{console.error(e.stack);process.exitCode=1;});
