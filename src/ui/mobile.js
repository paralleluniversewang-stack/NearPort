'use strict';
const header=$('#header'),screenBody=$('#body'),nav=$('#nav'),view=$('#view'),dlg=$('#dialog');
const independent=document.documentElement.dataset.verified==='yes';
let ticket='',trial=false,expires=0,rev='',items=[],stateMode='opening',mode='read';
let channel=null,token=false,activeView=null,viewURL='',activeSave=null;
const thumbs=new Map(),loadingThumbs=new Set();
let pendingFiles=[],proposal=null,offer=null,sending=false,paused=false,polling=false,failures=0,tokenGen=0;
let timer=0,resetToast=0,noteDraft='',noteId='',previewId='',previewPage='',previewCount=0,dialogName='',cancelRequest;
const mb=(act,label,ico,key='',cls='')=>`<button class="m-btn ${cls}" type="button" data-act="${act}" data-key="${h(key)}">${ico?icon(ico,19):''}${h(label)}</button>`;
const ib=(act,title,ico,key='')=>`<button class="m-ico" data-act="${act}" data-key="${h(key)}" aria-label="${h(title)}" title="${h(title)}">${icon(ico,21)}</button>`;
const saveLink=(item,all=false)=>`<button type="button" class="m-btn ${all?'outline':'save'}" data-act="save" data-key="${h(all?'all':item.id)}" data-save="1">${icon(all?'FileArchive':'Download',18)}${all?tr("打包下载"):item.kind==='folder'||item.kind==='site'?tr("下载 ZIP"):tr("下载")}</button>`;
const waitMs=n=>new Promise(r=>setTimeout(r,n));
const current=id=>items.find(x=>x.id===id);
function notify(message,bad=false){
  const box=$('#toast');box.hidden=false;box.className=bad?'bad':'';
  box.innerHTML=icon(bad?'CircleAlert':'Check',18)+'<span>'+h(statusText(message))+'</span>';
  clearTimeout(resetToast);resetToast=setTimeout(()=>box.hidden=true,bad?5400:2700);
}
async function api(op,body={},opts={}){
  if(!channel)throw Error(tr("请重新连接。"));
  try{return await channel.request(op,body,opts);}
  catch(e){if(e.code===498&&token)closed(e.message);throw e;}
}
function title(){
  setBox(header,brand()+languageButton()+(stateMode==='paired'?
    `<button class="m-status ${failures>0?'loss':''}" data-act="session"><i></i>${failures>0?tr("重连中"):trial?tr("本机试用"):isEnglish()?'Encrypted':independent?tr("端到端加密"):tr("扫码加密")}${icon('ChevronDown',15)}</button>`:''));
}
let drawLanding=null;
function landing(draw){
  drawLanding=typeof draw==='function'?draw:null;
  const inner=drawLanding?drawLanding():draw;
  title();setBox(nav,'');nav.hidden=true;
  screenBody.innerHTML=`<div class="landing"><div class="port">${marine}</div><div class="arrive">${inner}</div></div>`;
}
function dropToken(){
  token=false;ticket='';tokenGen++;
  clearTimeout(timer);
  channel?.close();channel=null;
  activeSave?.abort();activeSave=null;
  for(const url of thumbs.values())if(url)URL.revokeObjectURL(url);
  thumbs.clear();loadingThumbs.clear();
}
function closed(message){
  stateMode='closed';dropToken();cancelRequest?.abort();closePreview(true);dismiss();
  items=[];offer=null;pendingFiles=[];proposal=null;rev='';noteDraft='';noteId='';
  $('#toast').hidden=true;$('#toast').replaceChildren();
  if($('#saving'))$('#saving').remove();
  landing(()=>`<h1>${tr("连接已结束")}</h1><p>${h(statusText(message)||tr("已从此设备断开。在电脑上重新开启连接，再扫码即可。"))}</p>${independent?mb('another',tr("重新连接"),'QrCode','','primary full'):''}`);
}
function ask(msg=''){
  dropToken();stateMode='rescan';
  if(independent){LocalReader.show(msg);return;}
  landing(()=>`<h1>${tr("请重新扫码")}</h1>
    <p id="problem" role="status">${h(statusText(msg)||tr("用手机相机扫描电脑上的完整二维码，再打开链接。"))}</p>
    <small>${tr("请让两台设备连接同一个可信 Wi-Fi。")}<br>${tr("如果电脑显示已连接，请先断开再试。")}</small>`);
}
async function requestPair(key,pin,base=location.origin){
  if(!/^[0-9a-f]{40}$/.test(key)||!/^[0-9a-f]{64}$/.test(pin)){ask(tr("邀请不完整，请重新扫码。"));return;}
  dropToken();stateMode='asking';
  const gen=tokenGen;
  landing(()=>`<h1>${tr("正在建立加密连接")}</h1><p>${tr("请保持电脑上的近岸开启。")}</p><div class="center"><span class="spin"></span></div>`);
  try{
    const c=await NearChannel.make(base,pin);
    if(tokenGen!==gen){c.close();return;}
    channel=c;
    const r=await api('request',{key},{timeout:45000});
    if(tokenGen!==gen)return;
    if(r.trial){trial=true;connect();return;}
    showPair(r);
  }catch(e){
    if(gen===tokenGen)ask(e.message||tr("加密握手未完成，请重新扫码。"));
  }
}
function showPair(r){
  ticket=r.ticket;stateMode='claim';
  const gen=tokenGen;
  landing(()=>`<h1>${tr("加密连接已建立")}</h1><p>${tr("请在电脑上核对数字并允许连接")}<br>${tr("无需在手机上输入")}</p>
    <div class="match">${h(channel.digits)}</div>
    <div class="waiting"><span class="spin"></span><span id="seconds">${tr("等待确认")}</span></div>
    <small>${independent?tr("独立接收端 · 电脑公钥已匹配"):tr("扫码加密 · HTTP 页面仅限可信网络")}<br>${tr("请保持页面打开，不要刷新")}</small>`);
  async function check(){
    if(gen!==tokenGen||stateMode!=='claim'||r.ticket!==ticket)return;
    try{
      const answer=await api('claim',{ticket});
      if(gen!==tokenGen)return;
      if(answer.status==='approved'){connect();return;}
      const rest=Math.round((r.expiry-Date.now())/1000);
      if($('#seconds'))$('#seconds').textContent=rest<1||rest>90?tr("等待确认"):`${tr("正在等待 ·")} `+rest+` ${tr("秒")}`;
    }catch(e){if(gen!==tokenGen)return;if(e.code){ask(e.message);return;}if($('#seconds'))$('#seconds').textContent=tr("正在尝试重新连接");}
    timer=setTimeout(check,900);
  }
  check();
}
function connect(){
  ticket='';token=true;
  drawLanding=null;stateMode='connecting';rev='';failures=0;
  title();screenBody.innerHTML=`<div class="opening"><i class="spin"></i>${tr("正在连接电脑")}</div>`;
  poll();
}
function refreshThumbnails(){
  for(const [id,url] of thumbs)if(!current(id)){if(url)URL.revokeObjectURL(url);thumbs.delete(id);}
  const gen=tokenGen;
  const pending=items.filter(f=>f.kind==='image'&&f.bytes<=36*1024*1024&&/\.(png|jpe?g|gif|bmp)$/i.test(f.name)&&!thumbs.has(f.id)&&!loadingThumbs.has(f.id));
  for(const f of pending)loadingThumbs.add(f.id);
  async function next(){
    while(pending.length&&gen===tokenGen){
      const {id}=pending.shift();
      try{
        const data=await api('download',{id,verb:'thumb'},{max:2097152,timeout:30000});
        if(current(id)&&gen===tokenGen){
          const src=URL.createObjectURL(data.blob);thumbs.set(id,src);
          const g=document.querySelector('article[data-file="'+id+'"] .glyph');
          if(g&&!g.querySelector('img')){const img=new Image();img.alt='';img.src=src;g.append(img);}
        }
      }catch{if(gen===tokenGen)thumbs.set(id,'');}finally{loadingThumbs.delete(id);}
    }
  }
  for(let i=0;i<3;i++)next();
}
async function saveFile(id){
  if(activeSave){notify(tr("请先等当前下载完成。"));return;}
  const pick=current(id),all=id==='all';
  if(!all&&!pick)return;
  const target=all?tr("近岸.zip"):pick.saveName;
  const gen=tokenGen,cancel=new AbortController();activeSave=cancel;
  const box=document.createElement('div');box.id='saving';
  box.innerHTML=`<div><b>${tr("正在接收并验证")}</b><small>${tr("准备文件…")}</small></div><button type="button">${tr("取消")}</button>`;
  document.body.append(box);
  box.querySelector('button').onclick=()=>cancel.abort();
  const progress=(total,count)=>box.querySelector('small').textContent=size(total)+' / '+size(count);
  let sink;
  try{
    if((all?totalBytes(items):pick.bytes)>128*1024*1024&&window.isSecureContext&&window.showSaveFilePicker){
      const handle=await window.showSaveFilePicker({suggestedName:target});
      if(cancel.signal.aborted)return;
      sink=await handle.createWritable();
    }
    const data=await api('download',{id,verb:'save'},{progress,sink,signal:cancel.signal,timeout:180000});
    if(gen!==tokenGen||cancel.signal.aborted)return;
    if(sink){await sink.close();sink=null;}
    else{
      const a=document.createElement('a');
      const url=URL.createObjectURL(data.blob);a.href=url;a.download=data.name||target;
      a.rel='noreferrer noopener';document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),45000);
    }
    notify(tr("文件校验通过，请查看浏览器的下载记录。"));
  }catch(e){
    if(gen===tokenGen)notify(e.name==='AbortError'||cancel.signal.aborted?tr("已取消下载"):e.message||tr("下载失败，请重试。"),true);
  }finally{if(sink)try{await sink.abort();}catch{}box.remove();if(activeSave===cancel)activeSave=null;}
}
function releasePreview(){
  activeView?.abort();activeView=null;
  if(viewURL)URL.revokeObjectURL(viewURL);viewURL='';
}
function tabbar(){
  nav.hidden=false;
  setBox(nav,`<button data-act="read" aria-pressed="${mode==='read'}">${icon('Inbox',22)}${tr("收取文件")}${items.length?`<b>${items.length}</b>`:''}</button>
    <button data-act="return" aria-pressed="${mode==='return'}">${icon('ArrowUpFromLine',21)}${tr("发到电脑")}${offer&&['active','pending'].includes(offer.status)?'<i></i>':''}</button>`);
}
function entry(f){
  const text=f.kind==='text',web=f.pages?.length>0,ext=text?linkText(f.text):'';
  const previewable=web||['image','video','audio','pdf','note','text'].includes(f.kind);
  const button=web?(f.pages.length>1?tr("选择网页"):tr("打开网页")):text?tr("复制文字"):f.kind==='video'||f.kind==='audio'?tr("播放"):tr("预览");
  const action=text?'copy':web?'page':'view';
  const ic=web?'PanelsTopLeft':text?'Copy':button===tr("播放")?'Play':'Eye';
  const stale=!!f.stale;
  const open=previewable&&!stale?'button':'div';
  const attr=open==='button'?` data-act="${web?'page':'view'}" data-key="${f.id}"`:'';
  return `<article data-file="${h(f.id)}" class="card ${web?'web':''}">
    <${open} class="meta"${attr}>
      ${glyph(f,thumbs.get(f.id)||'')}
      <span class="filename"><b>${text?tr("电脑发来的文字"):h(f.name)}</b>
      <small>${h(itemLabel(f))}　·　${size(f.bytes)}</small></span>
      ${web?icon('ChevronRight',20):''}
    </${open}>
    ${text?`<pre class="snippet">${h(f.text)}</pre>`:''}
    ${stale?`<p class="problem">${tr("原文件有变化，请在电脑上点更新。")}</p>`:
    `<div class="options">${previewable?mb(action,button,ic,f.id,web?'primary':'secondary'):''}
      ${ext?`<a class="m-btn save" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" href="${h(ext)}">${icon('ArrowUpRight',18)}${tr("打开链接")}</a>`:saveLink(f)}</div>`}
  </article>`;
}
function redrawRead(){
  const box=$('#read-list');if(!box)return;
  const list=items.length?
    `<div class="pagehead"><div><h1>${tr("来自电脑")}</h1><p>${countLabel(items.length,"项","item")}　·　${size(totalBytes(items))}</p></div>${items.length>1?saveLink(null,true):ib('reload',tr("刷新"),'RefreshCw')}</div>
    <div class="cards">${items.map(entry).join('')}</div>
    <div class="footnote">${icon('Info',15)}<span>${tr("要保留文件，请在断开前下载。已下载的文件可在浏览器下载记录中找到。")}</span></div>`:
    `<div class="landing empty"><div class="port">${marine}</div><div class="arrive"><h1>${tr("等电脑发来内容")}</h1>
    <p>${tr("电脑上添加文件后点发送。")}<br>${tr("这个页面会自动更新。")}</p>${mb('return',tr("从这里发到电脑"),'ArrowUpFromLine','','primary full')}</div></div>`;
  setBox(box,list);refreshThumbnails();
}
function prime(){
  drawLanding=null;
  screenBody.innerHTML=`<div id="offline" hidden></div><section id="read-list"></section>
    <section id="back" hidden>
      <div class="pagehead"><div><h1>${tr("发到电脑")}</h1><p>${tr("选完文件后，在电脑上确认接收")}</p></div></div>
      <div id="send-files"></div>
      <article class="card compose">
        <h2>${tr("文字或链接")}</h2><textarea id="note" placeholder="${tr("输入或粘贴到这里…")}" autocorrect="off" spellcheck="false" autocomplete="off" aria-label="${tr("要发到电脑的文字")}"></textarea>
        <div class="writebar"><small>${tr("退出电脑程序前有效")}</small>${mb('send-text',tr("发送文字"),'Send','','secondary')}</div>
      </article>
      <div class="footnote">${icon('Info',15)}<span>${tr("在电脑上点「收件箱」查看已收到的文件。一次最多 100 份，单个 4 GB，合计 8 GB。支持常用照片、视频、文档和压缩包。")}</span></div>
    </section>`;
  $('#note').value=noteDraft;
  redrawRead();drawUpload();switchMode(mode);
}
function switchMode(next){
  mode=next;tabbar();
  $('#read-list').hidden=mode!=='read';
  $('#back').hidden=mode!=='return';
  window.scrollTo(0,0);
}
function setBanner(){
  title();
  if(!$('#offline'))return;
  $('#offline').hidden=failures===0;
  if(failures>0)$('#offline').innerHTML=`<span>${failures>3?tr("未连接。请确认电脑未关闭，或重新扫码。"):tr("连接中断，正在重试…")}</span>${mb('reload',tr("重试"),'RefreshCw','','compact')}`;
}
async function poll(manual=false){
  if(!token||polling)return;
  polling=true;clearTimeout(timer);const gen=tokenGen;
  try{
    const s=await api('state',{rev:manual?'':rev});
    if(tokenGen!==gen)return;
    const hadFailures=failures;
    failures=0;
    const first=stateMode!=='paired';
    const prior=items;
    expires=s.deadline;trial=s.trial;rev=String(s.version);
    if(s.items!==null)items=s.items;
    if(first){stateMode='paired';prime();}
    else if(s.items!==null){
      if(previewId&&!current(previewId)){
        const old=prior.find(v=>v.id===previewId);
        const fresh=old?.series&&items.find(v=>v.series===old.series);
        const num=fresh?.pages?.indexOf(previewPage)??-1;
        if(fresh&&num>=0){show(fresh,num);notify(tr("正在载入更新的网页"));}
        else{closePreview();notify(tr("内容已撤下或更新，请从清单重新打开。"),true);}
      }
      if(dialogName==='pages'&&!current(dlg.dataset.item))dismiss();
      const count=items.filter(v=>!prior.some(q=>q.id===v.id||q.series===v.series)).length;
      if(count&&(mode!=='read'||!view.hidden))notify(`${tr("电脑发来")} `+countLabel(count,'项新内容','new item'));
      if(!view.hidden&&$('#album')&&current(previewId))albumControls();
      redrawRead();tabbar();
    }
    if(first||hadFailures)setBanner();
    syncOffer(s.offer);
    if(items.some(f=>!f.seen))api('seen',{ids:items.filter(f=>!f.seen).map(f=>f.id)}).catch(()=>{});
    if(manual)notify(tr("已刷新"));
  }catch(e){
    if(tokenGen!==gen)return;
    if(e.code===401||e.code===410||e.code===498){closed(tr("连接已失效，请扫描电脑上的新码。"));return;}
    failures++;
    if(stateMode==='connecting'&&failures>=2)landing(()=>`<h1>${tr("电脑暂时不可达")}</h1><p>${tr("请检查 Wi-Fi 和电脑上的近岸。仍在自动尝试连接。")}</p>${mb('reload',tr("立即重试"),'RefreshCw','','primary full')}`);
    setBanner();
  }finally{
    polling=false;
    if(token&&tokenGen===gen)timer=setTimeout(poll,document.hidden?4800:failures>4?3800:offer?.status==='pending'?850:1300);
  }
}

function dialog(name,label,contents,item=''){
  dialogName=name;dlg.dataset.item=item;
  dlg.innerHTML=`<div role="dialog" aria-modal="true" aria-labelledby="sheet-label" class="sheet"><div class="sheet-head"><h2 id="sheet-label">${h(label)}</h2>${ib('dismiss',tr("关闭"),'X')}</div>${contents}</div>`;
  dlg.hidden=false;document.documentElement.classList.add('blocked');
}
function dismiss(){
  dlg.hidden=true;dlg.replaceChildren();dialogName='';
  if(view.hidden)document.documentElement.classList.remove('blocked');
}
function sessionInfo(){
  const busy=!!offer&&['pending','active'].includes(offer.status);
  dialog('connection',trial?tr("本机试用"):tr("已连接到电脑"),`<p>${tr("有效期至")} ${timeHM(expires)}${tr("，传送内容时自动续时。每轮最多 3 小时。")}</p>
    <p>${trial?tr("只有本机可用。结束试用后，回到电脑就能连接手机。"):independent?tr("独立接收端 · 端到端加密。"):tr("内容已加密。网页通过 HTTP 加载，请只在可信网络使用。")}<br>${tr("核对码")}　<b>${h(channel?.digits||'')}</b></p><p>${tr("密钥只保存在本页内存。刷新会结束本页连接，已保存的文件仍会保留。")}</p>
    ${busy?`<p class="problem">${tr("还有文件正在发送，断开会取消未传完的内容。")}</p>`:''}
    <div class="options">${mb('keep',tr("续时"),'TimerReset','','secondary')}${mb('disconnect',trial?tr("结束试用"):tr("断开连接"),'Power','','danger')}</div>`);
}
function pages(item){
  if(!item)return;
  if(item.pages.length===1)return show(item,0);
  dialog('pages',tr("选择要打开的网页"),`<p>${h(item.name)}</p><div class="choices">${item.pages.map((p,i)=>`<button data-act="open-page" data-key="${item.id}" data-index="${i}">${icon('PanelsTopLeft',19)}<span>${h(p)}</span>${icon('ChevronRight',19)}</button>`).join('')}</div>`,item.id);
}
function closePreview(pop=false){
  if(view.hidden)return;
  releasePreview();previewCount++;previewId='';view.hidden=true;view.replaceChildren();
  if(dlg.hidden)document.documentElement.classList.remove('blocked');
  if(!pop&&history.state?.preview)history.back();
}
function photographs(){return items.filter(v=>v.kind==='image'&&!v.stale);}
function albumControls(){
  const pics=photographs(),i=pics.findIndex(v=>v.id===previewId);
  const holder=$('#album');
  if(!holder||i<0)return;
  if(pics.length<2){holder.innerHTML=`<span>${tr("支持的浏览器可长按图片保存到相册")}</span>`;return;}
  holder.innerHTML=ib('view',tr("上一张"),'ChevronLeft',pics[(i+pics.length-1)%pics.length].id)+
    `<span>${i+1} / ${pics.length}　${tr("·　长按图片试试存入相册")}</span>`+ib('view',tr("下一张"),'ChevronRight',pics[(i+1)%pics.length].id);
}
async function show(f,idx){
  if(!f||f.stale)return;
  dismiss();
  const web=idx!=null,n=++previewCount;previewId=f.id;previewPage=web?f.pages[idx]:'';
  releasePreview();activeView=new AbortController();const signal=activeView.signal;let path='';
  if(view.hidden){try{history.pushState({preview:true},'',location.pathname);}catch{}}
  view.hidden=false;document.documentElement.classList.add('blocked');
  view.innerHTML=`<header>${ib('close-view',tr("返回"),'ArrowLeft')}<b>${h(web?f.pages[idx]:f.name)}</b>
    ${web?`<button class="m-ico" aria-label="${tr("重新载入")}" data-act="open-page" data-key="${f.id}" data-index="${idx}">${icon('RefreshCw',18)}</button>`:''}${saveLink(f)}</header>
    <div id="stage" class="${web?'webstage':''}"><span class="spin"></span></div>`;
  const stage=$('#stage');
  const fallback=()=>{if(n===previewCount)stage.innerHTML=`<div class="unsupported">${icon('File',42)}<p>${tr("浏览器未能预览此文件。")}<br>${tr("请下载原件或在电脑上更新。")}</p>${saveLink(f)}</div>`;};
  try{
    if(web){
      const frame=await NearViewer.page(channel,f.id,idx,signal);
      if(n!==previewCount)return;
      stage.replaceChildren(frame);
      return;
    }
    if(f.kind==='text'||f.kind==='note'){
      let contents=f.text;
      if(f.kind==='note'){
        if(f.bytes>(4<<20)){fallback();return;}
        const r=await api('download',{id:f.id,verb:'show'},{signal,max:4*1024*1024});
        contents=await r.blob.text();
        if(n!==previewCount)return;
      }
      stage.innerHTML=`<div class="textview"><pre id="read-note">${h(contents)}</pre>${mb('copy-visible',tr("复制全部"),'Copy','','primary full')}</div>`;
      return;
    }
    if(['image','pdf','video','audio'].includes(f.kind)){
      const r=await api('download',{id:f.id,verb:'show'},{signal,timeout:85000,progress:(got,total)=>{
        if(n===previewCount&&total>1048576)stage.textContent=`${tr("验证预览 ·")} `+Math.floor(got*100/total)+'%';
      }});
      if(n!==previewCount)return;
      path=viewURL=URL.createObjectURL(r.blob);
    }
    if(f.kind==='image'){
      const picture=new Image();picture.alt=f.name;picture.onerror=fallback;picture.src=path;
      const holder=document.createElement('div');holder.id='album';
      stage.replaceChildren(picture);view.append(holder);albumControls();return;
    }
    if(f.kind==='video'||f.kind==='audio'){
      const player=document.createElement(f.kind);player.controls=true;player.playsInline=true;player.preload='metadata';player.onerror=fallback;
      player.src=path;stage.replaceChildren(player);player.play().catch(()=>{});return;
    }
    if(f.kind==='pdf'){
      stage.innerHTML=`<div class="pdfview"><iframe title="PDF" src="${h(path)}"></iframe><p>${tr("显示不全时，请使用上方「下载」保存原件。")}</p></div>`;
      return;
    }
    fallback();
  }catch(e){if(n===previewCount){fallback();notify(e.message,true);}}
}
async function copyText(txt){
  if(!txt)return;
  if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(txt);notify(tr("已复制"));return;}catch{}}
  const area=document.createElement('textarea');
  area.className='copytemp';area.readOnly=true;area.value=txt;document.body.appendChild(area);
  area.focus();area.select();area.setSelectionRange(0,txt.length);
  let ok=false;try{ok=document.execCommand('copy');}catch{}
  area.remove();
  if(ok){notify(tr("已复制"));return;}
  dialog('copy',tr("长按文字复制"),`<textarea readonly id="manual-copy" aria-label="${tr("长按文字复制")}">${h(txt)}</textarea>`);
  $('#manual-copy').focus();$('#manual-copy').select();
}
function drawUpload(){
  const box=$('#send-files');if(!box)return;
  const o=offer;
  const active=o?.status==='active',pending=o?.status==='pending';
  if(active||pending){
    const missing=pendingFiles.length!==o.list.length;
    const sub=missing?tr("刷新后浏览器无法继续读取已选文件。请取消这次回传，重新选择文件。"):
      pending?tr("请在电脑的近岸窗口确认接收。"):paused?tr("传送暂停，电脑会保留当前进度约五分钟。"):tr("请保持页面在前台，完成前不要锁屏。");
    const head=pending?tr("等待电脑接收"):paused||missing?tr("传送已暂停"):tr("正在发送");
    setBox(box,`<article class="card sendbox"><h2>${icon(pending?'Clock':'Upload',21)}${head}</h2>
      <p>${sub}</p>${transferProgress(o)}
      <div class="options">${paused&&!missing?mb('resume',tr("继续发送"),'Play','','primary'):''}${mb('cancel',tr("取消本批"),'X','','outline')}</div></article>`);
    tabbar();return;
  }
  let done='';
  if(o&&o.status==='done')done=`<div class="successbox">${icon('CircleCheck',21)}<span>${tr("电脑已收到")} ${countLabel(o.list.length,"份文件","file")}${isEnglish()?" totaling":"，合计"} ${size(o.total)}</span></div>`;
  else if(o&&o.status==='cancelled')done=`<div class="successbox bad">${icon('CircleAlert',21)}<span>${h(statusText(o.message))}${o.index?`${tr("已完成")} `+countLabel(o.index,'份，仍保留在电脑中。','file saved on your PC.','files saved on your PC.'):''}</span></div>`;
  setBox(box,done+`<div class="pickers">
    <button class="pick" data-act="photos">${icon('Images',28)}<b>${tr("照片和视频")}</b><small>${tr("从相册选择")}</small></button>
    <button class="pick" data-act="filepick">${icon('Files',28)}<b>${tr("选择文件")}</b><small>${tr("文档、原图、压缩包")}</small></button>
  </div>`);
  tabbar();
}
function syncOffer(next){
  if(!next)return;
  if(proposal)return;
  if(next.id===offer?.id){
    if(next.updated<offer.updated||next.complete<offer.complete||next.index<offer.index)return;
    if(['cancelled','done'].includes(offer.status))return;
    if(next.status==='pending'&&offer.status==='active')return;
  }else if(offer&&offer.born>=next.born)return;
  const changed=!offer||offer.status!==next.status||offer.complete!==next.complete||offer.index!==next.index;
  offer=next;
  if(changed)drawUpload();
  if(['done','cancelled'].includes(offer.status)){
    pendingFiles=[];paused=false;
    if(offer.status==='cancelled')cancelRequest?.abort();
    if(mode!=='return'&&changed)notify(offer.status==='done'?tr("电脑已收到文件"):statusText(offer.message),offer.status!=='done');
  }else if(offer.status==='active'&&!sending&&!paused&&pendingFiles.length===offer.list.length)uploadLoop();
}
async function uploadLoop(){
  if(sending||!offer||offer.status!=='active')return;
  const id=offer.id;
  paused=false;sending=true;drawUpload();
  let attempts=0;
  try{
    while(token&&offer?.id===id&&offer.status==='active'&&!paused){
      const f=pendingFiles[offer.index];
      if(!f)break;
      const {index,offset,piece}=offer;
      const payload=f.slice(offset,Math.min(offset+piece,f.size));
      try{
        cancelRequest=new AbortController();
        const next=await api('piece',{batch:id,i:index,offset},{binary:payload,signal:cancelRequest.signal,timeout:65000});
        cancelRequest=null;
        if(offer?.id!==id||offer.status!=='active')break;
        syncOffer(next);attempts=0;
      }catch(e){
        if(offer?.status!=='active'||offer.id!==id)return;
        if(e.code||++attempts>=4){paused=true;drawUpload();notify(e.message,true);break;}
        await waitMs(attempts*850);
      }
    }
  }finally{sending=false;}
}
async function chooseFiles(files){
  if(!files.length||proposal||['active','pending'].includes(offer?.status))return;
  if(files.length>100){notify(tr("一次最多 100 个文件，请分批发送。"),true);return;}
  const list=files.map(f=>({name:f.name,size:f.size}));
  proposal=files;
  try{
    const reply=await api('offer',{list});
    if(!token)return;
    offer=reply;pendingFiles=files;paused=false;drawUpload();
  }catch(e){notify(e.message,true);}
  finally{proposal=null;}
}
async function sendText(){
  const txt=$('#note').value;
  if(!txt.trim()){notify(tr("先写一点内容"),true);return;}
  if(new TextEncoder().encode(txt).length>131072){notify(tr("每条最多 128 KB，请分段发送。"),true);return;}
  if(!noteId)noteId=sodium.to_hex(sodium.randombytes_buf(16));
  await api('text',{text:txt,id:noteId});
  if($('#note')?.value===txt){noteId='';noteDraft='';$('#note').value='';$('#note').blur();}
  notify(tr("文字已发到电脑"));
}
async function execute(b){
  if(!b||b.disabled||b.dataset.busy)return;
  const {act,key,index}=b.dataset;
  b.dataset.busy='1';
  try{
    switch(act){
      case 'language':{
        const y=window.scrollY;
        UiLanguage.toggle();
        if(stateMode==='paired'){
          prime();setBanner();
          window.scrollTo(0,y);
        }else if(independent&&stateMode==='rescan'){
          const invitation=$('#invitation')?.value||'';
          const open=$('#paste-pair')?.open;
          LocalReader.show();
          if($('#invitation')){$('#invitation').value=invitation;$('#paste-pair').open=!!open;}
        }else if(drawLanding)landing(drawLanding);
        else title();
        break;
      }
      case 'another':ask();break;
      case 'save':await saveFile(key);break;
      case 'session':sessionInfo();break;
      case 'dismiss':dismiss();break;
      case 'keep':expires=(await api('keep')).deadline;dismiss();notify(`${tr("有效期至")} `+timeHM(expires));break;
      case 'disconnect':await api('disconnect');closed(tr("已主动断开。如需再用，请在电脑上重新开启连接。"));break;
      case 'read':case 'return':switchMode(act);break;
      case 'reload':await poll(true);break;
      case 'page':await pages(current(key));break;
      case 'open-page':await show(current(key),Number(index));break;
      case 'view':await show(current(key),null);break;
      case 'close-view':closePreview();break;
      case 'copy':await copyText(current(key)?.text);break;
      case 'copy-visible':await copyText($('#read-note')?.textContent);break;
      case 'photos':$('#photos').click();break;
      case 'filepick':$('#choose').click();break;
      case 'resume':await uploadLoop();break;
      case 'cancel':{
        if(!offer)return;
        const batch=offer.id;
        await api('cancel',{id:batch});
        if(offer?.id===batch)cancelRequest?.abort();
        await poll();break;
      }
      case 'send-text':await sendText();break;
    }
  }catch(e){notify(e.message||tr("请再试一次。"),true);}
  finally{delete b.dataset.busy;}
}
document.addEventListener('click',e=>{
  if(e.target===dlg)dismiss();
  const b=e.target.closest('button[data-act]');
  if(b)execute(b);

});
document.addEventListener('input',e=>{
  if(e.target.id==='note'){noteId='';noteDraft=e.target.value;}
  if(e.target.id==='number')e.target.value=e.target.value.replace(/\D+/g,'').slice(0,6);
});
document.addEventListener('change',e=>{
  if(['photos','choose'].includes(e.target.id)){const files=Array.from(e.target.files);e.target.value='';chooseFiles(files);}
});
window.addEventListener('popstate',()=>closePreview(true));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&token)poll();});
window.addEventListener('online',()=>{if(token)poll();});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){if(!dlg.hidden)dismiss();else if(!view.hidden)closePreview();}
  if(dlg.hidden&&$('#album')&&['ArrowLeft','ArrowRight'].includes(e.key)){
    const list=$$('#album button');list[e.key==='ArrowLeft'?0:1]?.click();
  }
});
window.addEventListener('pagehide',()=>{
  if(token||channel)closed(tr("页面已离开，密钥已清除。请在电脑上重新开启连接。"));
});
function openInvite(){
  const code=new URLSearchParams(location.hash.slice(1));
  if(location.hash)try{history.replaceState(history.state,'',location.pathname);}catch{}
  if(!['opening','closed','rescan'].includes(stateMode))return;
  if(independent)LocalReader.stop();
  try{NearViewer.lock();}catch{landing(()=>`<h1>${tr("无法启动加密组件")}</h1><p>${tr("请使用更新的系统浏览器。")}</p>`);return;}
  const value=code.get('np2')||code.get('local');
  if(!value){ask();return;}
  try{
    if(independent&&location.protocol!=='https:'){ask();return;}
    const invite=independent?NearChannel.hostedInvite(value):NearChannel.unpackTicket(value);
    requestPair(invite.key,invite.pin,invite.base);
  }catch{ask(tr("邀请不完整，请用手机相机重新扫码。"));}
}
// Some system scanners reuse an existing tab for the new fragment after a rejected invite.
window.addEventListener('hashchange',()=>{if(location.hash)openInvite();});
openInvite();
