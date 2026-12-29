'use strict';
const {withProbe,assert,wait,until}=require('./harness.cjs');
const fs=require('node:fs');
async function runs({fp,send,metrics,note,state,expect,shot,click,drop,clear}){
 const sizes=[[795,547],[906,605],[955,660],[1024,676],[1100,728],[1154,750],[1246,789],[1480,938]];
 let faults=[];const log=[];
 async function check(view){
   for(const lang of ['zh-CN','en']){
    if((await metrics()).lang!==lang)await click('language');
    for(const [width,height] of sizes){
     const m=await send('size',{width,height});
     const record={view,lang,width:m.width,height:m.height,flags:m.flags,cropped:m.clipped,extra:m.h-m.height,over:m.w-m.width};
     if(record.flags.length||record.cropped.length||record.over>1||record.extra>10){faults.push(record);}
     if(lang==="en"&&width===795)await shot("en-"+view);
     log.push(record);
    }
   }
 }
 await check('intro');
 fs.writeFileSync(fp('稿件.txt'),'第一版');
 await drop(fp('稿件.txt'));await check('draft');
 fs.writeFileSync(fp('稿件.txt'),'刚刚修订的第二版');
 await click('trial');
 const stale=await expect(s=>s.link===null&&s.draft[0].stale,'stale draft');
 await click('reload',stale.draft[0].id);
 await expect(s=>!s.draft[0].stale,'refreshed');
 const line='今天的稿件已经传好。分享中也可以继续追加内容。';
 await note(line);await click('security');await click('trust');await click('send');
 const open=await expect(s=>s.link?.invite,'mock gateway');
 assert.ok(open.link.address.startsWith('http://127.0.0.1:'));
 await check('scan');
 const {client,ticket}=await require('./receiver.cjs').pending(open.link.invite);
 assert.equal((await state()).link.pair.digits,client.digits);
 await until(async()=>(await metrics()).controls.includes('allow'),'awaiting confirmation');
 await check('request');
 await click('allow',ticket);await expect(s=>s.link?.paired,'pair');
 await check('paired');
 const claim=await client.request('claim',{ticket});assert.equal(claim.status,'approved');
 const {id}=await client.request('offer',{list:[{name:'相册回传 - 这是一条比较长的中文测试名称，用来验证是否会超过卡片边缘.png',size:123456789}]});client.close();
 await click('accept',id);
 await check('upload');
 await send('size',{width:795,height:547});await shot('tiny-upload');
 await click('cancel-offer',id);
 await click('stop');await expect(s=>!s.link,'stopped');await clear();
 await send('size',{width:1246,height:789});await shot('final');
 fs.writeFileSync(fp('layout.json'),JSON.stringify(log,null,2));
 console.log('Windows layout checks',log.length,'stale draft loaded, upload cancel ok');
 assert.deepEqual(faults,[]);
}
withProbe('layout',runs).catch(e=>{console.error(e.stack);process.exitCode=1;});
