'use strict';
// Browser-level test for a separately hosted, trusted one-scan page.
// The synthetic .invalid URL is fulfilled entirely in memory. No site is contacted.
const fs=require('node:fs'),path=require('node:path');
const {withProbe,assert,until,wait,root}=require('./harness.cjs');
const {chromium}=require('../node_modules/playwright');
const edge=path.join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe');
const address='https://receiver.invalid/near.html',origin=new URL(address).origin;
async function run({send,state,metrics,click,expect,decode,shot,fp}){
  await click('sample');await expect(s=>s.draft.length===1,'sample');
  await click('security');
  for(const text of ['http://receiver.invalid/','https://u@receiver.invalid/','https://receiver.invalid/p?secret=1','https://receiver.invalid/#hint']){
    assert.ok(await send('receiver-address',{text}));await click('hosted');await wait(180);
    assert.equal((await metrics()).modal,'network');assert.equal((await state()).link,null);
  }
  assert.ok(await send('receiver-address',{text:address}));await click('hosted');
  await until(async()=>!(await metrics()).modal,'locally validated entry');
  await click('send');
  const {link}=await expect(s=>s.link?.invite,'link');
  assert.equal(link.verified,true);assert.equal(link.receiver,origin);
  const code=decode(await shot('hosted-qr'));assert.equal(code,link.invite);
  assert.ok(code.startsWith(address+'#np2=127.0.0.1:'));
  assert.equal((await fetch(link.address)).status,404);
  const endpoint=link.address+'channel';
  for(const test of [origin,'https://different.invalid','null']){
    const result=await fetch(endpoint,{method:'OPTIONS',headers:{Origin:test,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
    assert.equal(result.status,test===origin?204:403);
    assert.equal(result.headers.get('access-control-allow-origin'),test===origin?origin:null);
  }
  const html=fs.readFileSync(path.join(root,'build/bundle/receiver.html'));
  const browser=await chromium.launch({executablePath:edge,headless:true,args:['--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-sync','--mute-audio','--host-resolver-rules=MAP *.invalid ~NOTFOUND']});
  const external=[],errors=[];let site=0,posts=0;
  try{
    const ctx=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1,locale:'zh-CN',serviceWorkers:'block'});
    // Model a user granting local network access in this temporary profile.
    try{await ctx.grantPermissions(['local-network-access'],{origin});}catch{}
    await ctx.route('**/*',async r=>{
      const req=r.request(),url=req.url();
      if(url===address&&req.method()==='GET'){
        site++;await r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html,headers:{'Referrer-Policy':'no-referrer','Cache-Control':'no-store'}});return;
      }
      if(url===endpoint){
        assert.equal(req.headers()['referer'],undefined);
        if(req.method()==='POST'){assert.equal(req.headers()['content-type'],'application/octet-stream');posts++;}
        await r.continue();return;
      }
      external.push(new URL(url).origin);await r.abort();
    });
    const phone=await ctx.newPage();phone.setDefaultTimeout(11000);
    phone.on('pageerror',e=>errors.push(e.message));
    phone.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200));});
    await phone.goto(code);
    try{await phone.locator('.match').waitFor();}catch(e){console.log((await phone.locator('body').innerText()).slice(-190));throw e;}
    assert.equal(phone.url(),address);
    const pair=(await expect(s=>s.link?.pair,'pair')).link.pair;
    assert.equal(await phone.locator('.match').textContent(),pair.digits);
    assert.equal(await phone.locator('#number').count(),0);
    await phone.screenshot({path:fp('screens/hosted-phone.png')});
    await click('allow',pair.id);await phone.locator('.card.web').waitFor();
    await expect(s=>s.sent[0]?.seen,'receipt');assert.equal(site,1);assert.ok(posts>=3);
    assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
    await click('stop');await expect(s=>!s.link,'disconnect');
    console.log('Trusted HTTPS mock, QR decode, exact origin, single open, auto-key agreement and local receipt passed.');
  }finally{await browser.close();}
}
withProbe('hosted',run).catch(e=>{console.error(e.stack);process.exitCode=1;});
