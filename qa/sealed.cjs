'use strict';
const fs=require('node:fs');
const {pending,receiver,parseInvite}=require('./receiver.cjs');
const {withProbe,assert,until,wait}=require('./harness.cjs');
const hash=b=>require('node:crypto').createHash('sha256').update(Buffer.from(b)).digest('hex');
const marker='TestOnlyPrivateTransfer2764';
const filename='SamplePrivateFile356729.bin';
const incoming='SampleReturnFile411312.mp4';
const flags=[marker,filename,incoming,'private-frame-alpha','private-frame-beta','SyntheticReply983135'];
const fixture=Buffer.alloc(6*1024*1024+117);
for(let i=0;i<fixture.length;i+=64)fixture.write(marker,i);
function noNames(data){
  const b=Buffer.from(data);
  for(const f of flags)assert.ok(!b.includes(Buffer.from(f)),'Clear synthetic string in network bytes');
}
async function run({fp,send,state,note,drop,shot,click,expect,clear,metrics,decode},independent){
  flags.length=6;
  fs.writeFileSync(fp(filename),fixture);
  await drop(fp(filename));await note(marker);
  if(independent){await click('security');await click('trust');}
  await click('send');
  const {link, sent}=await expect(s=>s.link?.invite,'invitation');
  assert.equal(link.verified,independent);assert.equal(link.invite,decode(await shot('invite')));
  const base=link.address,api=base+'channel';
  assert.ok(base.startsWith('http://127.0.0.1:'));
  const invite=parseInvite(receiver(),link.invite);
  flags.push(invite.key,...sent.map(x=>x.id));
  const doc=sent.find(x=>x.name===filename);
  assert.ok(doc&&link.code===undefined);
  for(const p of ['key','api/state','api/piece','d/file/show','d/file/save',...(independent?['','mobile.js','viewer.js']:[])]){
    const res=await fetch(base+p);assert.equal(res.status,404);assert.equal((await res.arrayBuffer()).byteLength,0);
  }
  const badLegacy=await fetch(base+'api/state',{method:'POST',body:'{}'});assert.equal(badLegacy.status,404);
  const raw=async body=>fetch(api,{method:'POST',body:Buffer.from(body),headers:{'Content-Type':'application/octet-stream'}});
  assert.equal((await raw(Buffer.from('invalid'))).status,400);
  if(!independent){
    for(const p of ['','mobile.js','channel.js','portable.css','viewer.js','sodium.js','shared.js','strings.js','locale.js','icons.js']){
      const r=await fetch(base+p);
      assert.equal(r.status,200);noNames(await r.arrayBuffer());
    }
  }
  console.log((independent?'Independent':'Scan')+' mode discloses no invite or filenames. No PIN route, legacy API or public file URLs.');
  let action='',last,previous,held,requests=0,bytes=0;
  const sizes=new Set(),bulk=new Set();
  async function verify(url,init){
    assert.equal(url,api);
    const req=Buffer.from(init.body);
    noNames(req);
    assert.equal((req.length-72)%4096,0);
    requests++;bytes+=req.length;
    const capture=action;action='';
    if(capture==='alterIncoming'){
      req[req.length-1]^=1;
    }
    last=req;
    const reply=await raw(req);
    const data=Buffer.from(await reply.arrayBuffer());
    noNames(data);noNames(JSON.stringify(Object.fromEntries(reply.headers)));
    assert.equal(reply.headers.get('content-disposition'),null);
    bytes+=data.length;
    if(reply.status!==200)return new Response(data,{status:reply.status,headers:reply.headers});
    assert.equal(reply.headers.get('content-type'),'application/octet-stream');
    if(capture==='measure')sizes.add(req.length+':'+data.length);
    if(capture==='bulk')bulk.add(req.length);
    if(capture==='keep')held=data;
    let packet=data;
    if(capture==='alterOutgoing')packet[packet.length-1]^=1;
    if(capture==='short')packet=data.subarray(0,data.length-1);
    if(capture==='extra')packet=Buffer.concat([data,Buffer.from([0])]);
    if(capture==='previous')packet=held;
    previous=data;
    return new Response(packet,{status:reply.status,headers:reply.headers});
  }
  const {client,ticket,call}=await pending(link.invite,verify);
  assert.equal(client.digits,(await state()).link.pair.digits);
  assert.match(client.digits,/^\d{6}$/);
  await assert.rejects(call('state'));
  await assert.rejects(call('download',{id:doc.id,verb:'save'}));
  await Promise.all(Array.from({length:6},()=>assert.rejects(call('state'))));
  assert.equal((await call('claim',{ticket})).status,'waiting');
  assert.equal((await state()).link.pair.digits,client.digits);
  await click('allow',ticket);
  assert.equal((await call('claim',{ticket})).status,'approved');
  assert.equal((await call('state')).items.length,2);
  const seen=Buffer.from(last);
  const repeated=await raw(seen);
  assert.equal(repeated.status,403);assert.equal((await repeated.arrayBuffer()).byteLength,0);
  const other=await receiver().make(invite.base,invite.pin);
  await assert.rejects(other.request('state'));other.close();
  await assert.rejects(pending(link.invite));
  console.log('No data before approval, old ciphertext rejected and second device isolated');
  action='measure';await call('text',{id:'PrivateNote417200',text:'private-frame-alpha'});const first=Buffer.from(last),reply1=Buffer.from(previous);
  action='measure';await call('text',{id:'PrivateNote417200',text:'private-frame-alpha'});
  assert.notEqual(hash(last),hash(first));assert.notEqual(hash(reply1),hash(previous));
  assert.equal((await state()).inbox.length,1);
  action='measure';await call('text',{id:'PrivateNote417205',text:'private-frame-beta'.repeat(70)});
  assert.equal(sizes.size,1);
  action='alterIncoming';await assert.rejects(call('text',{id:'PrivateNote417210',text:'SyntheticReply983135'}));
  assert.equal((await state()).inbox.length,2);
  action='keep';await call('state');
  for(const fault of ['previous','extra','alterOutgoing','short']){
    action=fault;await assert.rejects(call('state'),e=>e.code===498);
  }
  const get=()=>call('download',{id:doc.id,verb:'save'});
  for(const fault of ['alterOutgoing','short','extra']){
    action=fault;await assert.rejects(get(),e=>e.code===498);
  }
  const exact=await get();
  assert.equal(exact.name,filename);assert.equal(exact.length,fixture.length);
  assert.equal(hash(await exact.blob.arrayBuffer()),hash(fixture));
  console.log('Different ciphertext for repeated content. Invalid, truncated, mixed and trailing records refused.');
  const offer=await call('offer',{list:[{name:incoming,size:fixture.length}]});
  await click('accept',offer.id);
  const piece=offset=>call('piece',{batch:offer.id,i:0,offset},{binary:new Blob([fixture.subarray(offset,offset+offer.piece)])});
  action='alterIncoming';await assert.rejects(piece(0));
  assert.equal((await state()).link.offer.complete,0);
  assert.equal(fs.existsSync(fp('收件箱/'+incoming)),false);
  for(let at=0;at<fixture.length;at+=offer.piece){
    action='bulk';const o=await piece(at);assert.equal(o.complete,Math.min(at+offer.piece,fixture.length));
  }
  assert.equal(hash(fs.readFileSync(fp('收件箱/'+incoming))),hash(fixture));
  assert.deepEqual([...bulk].sort((a,b)=>a-b),[65536+72,2097152+65536+72]);
  const parallel=await Promise.all(Array.from({length:8},()=>call('state')));assert.equal(parallel.length,8);
  const settled=await expect(s=>s.link?.offer?.status==='done','file receipt');
  await until(async()=>(await metrics()).version===settled.version,'desktop receipt rendered');
  await click('stop');await expect(s=>!s.link,'disconnect');
  await assert.rejects(call('state'));client.close();
  await assert.rejects(call('state'));
  fs.writeFileSync(fp('wire-summary.json'),JSON.stringify({requests,bytes,controlSizes:[...sizes],bulkSizes:[...bulk],syntheticBytes:fixture.length,complete:true},null,2));
  console.log(requests+' synthetic requests, '+bytes+' wire bytes. Encrypted 6 MiB+ round trip, padding, cancellation and end of key life verified.');
}
withProbe('scan',h=>run(h,false)).then(()=>withProbe('sealed',h=>run(h,true))).catch(e=>{console.error(e.stack);process.exitCode=1;});
