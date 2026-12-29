'use strict';
const path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {withProbe,assert,until,root,wait}=require('./harness.cjs');
const {chromium}=require('playwright');
const edge=path.join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe');
const userNote='发到电脑 · Scan again · 近岸 · 文件夹 🌊';
const userFile='发送文字 文件夹.txt';
const findHan=s=>(s||'').replaceAll('中文','').match(/[\u3400-\u9fff]+/gu)||[];
async function run({fp,send,metrics,state,drop,shot,click,expect,note,decode}){
  const init=await metrics();assert.equal(init.lang,'zh-CN');assert.ok(init.labels.includes('连接你的手机'));
  await click('language');
  const desktop=await metrics();assert.equal(desktop.lang,'en');assert.match(desktop.labels,/Connect your phone/);
  assert.deepEqual(findHan(desktop.labels),[]);
  await shot('desktop-en');
  for(const action of ['help','security','note']){
    await click(action);const dialog=await metrics();assert.ok(dialog.modal);assert.deepEqual(findHan(dialog.labels),[],action+' labels');
    await shot(action+'-en');await click('close');
  }
  await click('trial');await until(async()=>(await metrics(true)).controls.includes('return'),'English desktop demo',18000);
  assert.equal((await metrics(true)).lang,'en');await click('stop');await expect(s=>!s.link,'demo stopped');
  await click('sample');const demo=await expect(s=>s.draft.length===1,'English sample');
  assert.equal(demo.draft[0].name,'Seaside postcard.html');
  await note(userNote);fs.writeFileSync(fp(userFile),userNote);await drop(fp(userFile));
  const draft=(await state()).draft;assert.ok(draft.some(x=>x.name===userFile));assert.ok(draft.some(x=>x.text===userNote));
  await click('language');assert.deepEqual((await state()).draft,draft);
  await click('language');assert.ok((await metrics()).labels.includes(userFile));await shot('draft-en');
  await click('send');
  const first=(await expect(s=>s.link?.invite,'invitation')).link;
  const code=decode(await shot('scan-en'));assert.equal(code,first.invite);
  await click('language');assert.equal(decode(await shot('scan-zh')),code);
  await click('language');assert.equal((await state()).link.invite,code);
  const browser=await chromium.launch({executablePath:edge,headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check','--mute-audio']});
  const external=[],faults=[];
  try{
    const ctx=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1,locale:'en-US',serviceWorkers:'block',acceptDownloads:true});
    const trusted=pathToFileURL(path.join(root,'build/bundle/receiver.html')).href;
    await ctx.route('**/*',async r=>{
      const x=r.request().url();
      if(x===trusted||x.startsWith(first.address)||/^(data|blob|about):/.test(x))return r.continue();
      external.push(new URL(x).origin);return r.abort();
    });
    const p=await ctx.newPage();p.setDefaultTimeout(10000);
    p.on('pageerror',e=>faults.push(e.message));
    const visible=q=>p.locator(q).first().waitFor();
    const button=act=>p.locator('[data-act="'+act+'"]').first().click();
    const lang=()=>p.locator('html').getAttribute('lang');
    const check=async view=>{
      for(const [width,height] of [[320,568],[360,740],[393,852],[430,932],[844,390]]){
        await p.setViewportSize({width,height});await wait(100);
        const m=await p.evaluate(()=>{
          const clipped=[...document.querySelectorAll('#header>*,#nav>button,.m-btn,.pagehead>*,.arrive>*')].filter(e=>{
            if(!e.offsetWidth)return false;const r=e.getBoundingClientRect();
            return r.left< -1||r.right>innerWidth+1||e.scrollWidth>e.clientWidth+3;
          });
          return {over:document.documentElement.scrollWidth-innerWidth,bad:clipped.map(e=>e.className+':'+e.innerText.slice(0,35))};
        });
        assert.ok(m.over<2&&m.bad.length===0,view+' '+width+' '+JSON.stringify(m));
        if(width===320||width===393)await p.screenshot({path:fp('screens/'+view+width+'.png'),animations:'disabled'});
      }
      await p.setViewportSize({width:393,height:852});
    };
    await p.goto(first.address);await visible('#problem');assert.equal(await lang(),'en');
    assert.equal(await p.locator('#number').count(),0);
    await p.goto(code);await visible('.match');
    const proposal=(await expect(s=>s.link?.pair,'verification')).link.pair;
    const digits=()=>p.locator('.match').textContent();
    assert.equal(await digits(),proposal.digits);assert.equal(p.url(),first.address);
    await check('verify-en');await button('language');assert.equal(await lang(),'zh-CN');assert.equal(await digits(),proposal.digits);
    await click('language');assert.equal((await state()).link.pair.id,proposal.id);
    await button('language');await click('language');assert.equal(await digits(),proposal.digits);
    await click('allow',proposal.id);await visible('#read-list .card');
    await check('receive-en');
    assert.equal(await p.locator('.snippet').textContent(),userNote);
    assert.ok((await p.locator('#read-list').innerText()).includes(userFile));
    await button('page');await visible('iframe');
    const frame=p.frameLocator('iframe');await frame.locator('#mark').waitFor();
    assert.match(await frame.locator('h1').textContent(),/Wish you were here/);
    await frame.locator('#mark').click();await frame.locator('#stamp').waitFor();
    await frame.locator('#locale').click();assert.match(await frame.locator('h1').textContent(),/见字如面/);
    assert.equal(await frame.locator('#stamp').isVisible(),true);
    await button('close-view');await button('return');await visible('#note');
    await check('send-en');
    await p.locator('#note').fill(userNote);await button('language');
    assert.equal(await p.locator('#note').inputValue(),userNote);assert.equal(await lang(),'zh-CN');
    assert.equal((await state()).link.match,proposal.digits);await button('language');await button('send-text');
    await expect(s=>s.inbox.some(x=>x.text===userNote),'verbatim message');
    await click('stop');await expect(s=>!s.link,'stop');
    await p.goto(trusted);await visible('#scan-go');assert.equal(await lang(),'en');await check('standalone-en');
    await p.locator('#paste-pair summary').click();await p.locator('#invitation').fill('synthetic');
    await button('language');assert.equal(await lang(),'zh-CN');assert.equal(await p.locator('#invitation').inputValue(),'synthetic');
    await p.reload();await visible('#scan-go');assert.equal(await lang(),'zh-CN');assert.equal(await p.locator('#invitation').inputValue(),'');
    await button('language');assert.equal(await lang(),'en');
    assert.deepEqual(faults,[]);assert.deepEqual(external,[]);
    console.log('EN and zh-CN. Same keys and QR across language switches. Exact names and notes, mobile drafts, postcard, 20 mobile layouts and offline receiver verified.');
  }finally{await browser.close();}
}
withProbe('bilingual',run).catch(e=>{console.error(e.stack);process.exitCode=1;});
