'use strict';
const fs=require('node:fs'),path=require('node:path');
const {withProbe,assert,until,wait,root}=require('./harness.cjs');
const {chromium}=require('../node_modules/playwright');
const browserArgs=['--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--mute-audio'];
const edge=path.join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe');

async function run({fp,send,state,shot,click,expect,note,metrics,decode}){
  const first=await state();assert.equal(first.places.length,0);assert.equal(first.inbox.length,0);
  await click('sample');
  const d=await expect(s=>s.draft.length===1,'example');
  assert.deepEqual(d.draft[0].pages,['海边的明信片.html']);
  assert.equal(d.draft[0].local,'');
  await click('security');
  assert.equal((await metrics()).modal,'network');
  assert.equal((await state()).link,null);
  await click('trust');await click('send');
  const q=await expect(s=>s.link?.invite,'qr');
  assert.ok(q.link.verified&&q.link.invite.startsWith('NP2|127.0.0.1:'));
  const receiver=require('node:url').pathToFileURL(process.env.NEARPORT_QA_RECEIVER||path.join(root,'build','bundle','receiver.html')).href;
  assert.equal((await fetch(q.link.address)).status,404);
  const url=decode(await shot('connect'));assert.equal(url,q.link.invite);
  const browser=await chromium.launch({executablePath:edge,headless:true,args:browserArgs});
  const external=[],errors=[];
  try{
    const ctx=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:1,hasTouch:true,isMobile:true,locale:'zh-CN',serviceWorkers:'block',acceptDownloads:true});
    await ctx.route('**/*',async r=>{
      if(r.request().url()!==receiver&&!/^(http:\/\/127\.0\.0\.1:\d+\/|data:|blob:|about:)/.test(r.request().url())){external.push('blocked');await r.abort();return;}await r.continue();
    });
    const phone=await ctx.newPage();phone.setDefaultTimeout(10000);
    phone.on('pageerror',e=>errors.push(e.message));
    phone.on('console',m=>{if(m.type()==='error')console.log('Browser:',m.text().slice(0,230));});
    await phone.goto(receiver);
    await phone.locator('#scan-go').waitFor();
    await phone.screenshot({path:fp('screens/trusted.png')});
    await phone.locator('#qr-file').setInputFiles(fp('screens/connect.png'));
    try{await phone.locator('.match').waitFor();}catch(e){console.error(errors,(await phone.locator('body').innerText()).slice(0,300));throw e;}
    const proposed=await expect(s=>s.link?.pair,'request');
    assert.equal(await phone.locator('.match').textContent(),proposed.link.pair.digits);
    assert.equal(phone.url(),receiver);assert.equal(proposed.link.pair.digits.length,6);
    await phone.screenshot({path:fp('screens/confirm.png')});
    await click('allow',proposed.link.pair.id);
    await phone.locator('.card.web').waitFor();await expect(s=>s.sent[0]?.seen,'delivered');
    const web=phone.locator('button[data-act="page"].m-btn');await web.click();
    const page=phone.frameLocator('#stage iframe'),stamp=page.locator('#stamp'),mark=page.locator('#mark');
    await mark.waitFor();assert.equal(await stamp.isVisible(),false);
    await mark.click();await stamp.waitFor();assert.match(await stamp.textContent(),/\d{4}\.\d\d\.\d\d/);
    for(const [width,height] of [[393,852],[320,568],[430,930],[812,375]]){
      await phone.setViewportSize({width,height});await wait(140);
      const m=await page.locator('body').evaluate(b=>{
        const rect=s=>b.querySelector(s).getBoundingClientRect();
        const a=rect('#stamp'),u=rect('#mark'),v=rect('h1'),text=rect('p');
        const range=document.createRange();range.selectNodeContents(b.querySelector('p'));
        const lines=[...range.getClientRects()];
        return {width:b.ownerDocument.documentElement.scrollWidth,w:innerWidth,
          touchesButton:a.bottom>u.top+1,touchesHeadline:a.top<v.bottom-1,
          sameText:lines.some(l=>l.right>a.left&&l.bottom>a.top&&l.top<a.bottom),inBounds:a.right<innerWidth&&a.left>0};
      });
      await phone.screenshot({path:fp('screens/postcard-'+width+'.png')});
      assert.ok(m.width<=m.w+1);
      assert.ok(!m.touchesButton&&!m.touchesHeadline&&!m.sameText&&m.inBounds,'Postcard overlap '+width+' '+JSON.stringify(m));
    }
    await mark.click();assert.equal(await stamp.isVisible(),false);
    await phone.setViewportSize({width:393,height:852});
    const dl=phone.waitForEvent('download');await phone.locator('#view [data-save]').click();
    const file=await dl;assert.equal(file.suggestedFilename(),'海边的明信片.html');
    await file.saveAs(fp('纪念.html'));
    assert.ok(fs.readFileSync(fp('纪念.html')).equals(fs.readFileSync(path.join(root,'build','bundle','sample.html'))));
    await phone.locator('[data-act="close-view"]').click();await wait(180);
    const second=await ctx.newPage();await second.goto(receiver);await second.locator('#scan-go').waitFor();
    assert.equal(await second.locator('.card').count(),0);
    await second.close();
    console.log('Example page interaction, sizing, original file download and separate-tab privacy passed.');
    await phone.locator('[data-act="return"]').click();
    await phone.locator('#note').fill('谢谢你发来的明信片！');await phone.locator('[data-act="send-text"]').click();
    await expect(s=>s.inbox[0]?.text==='谢谢你发来的明信片！','response');
    await phone.reload();await phone.locator('#scan-go').waitFor();
    assert.equal(await phone.locator('.card').count(),0);
    await click('stop');await expect(s=>!s.link,'closed');
    assert.equal(await fetch(q.link.address).catch(()=>null),null);
    assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
    console.log('Reply received and listener closed, no outbound request.');
  }finally{await browser.close();}
}
withProbe('friends',run).catch(e=>{console.error(e.stack);process.exitCode=1;});
