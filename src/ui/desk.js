'use strict';
const native=window.chrome?.webview, pending=new Map();
let serial=0,state=null,networks=[],network='',tab='draft',modal='',modalId='',placesOpen=false,restoreFocus=null;
let entryMode='quick',trustedURL='';
let working=0,holdTimer,waiting=false,activeNote='',offerMuted='',lastNotice='',qrLast='',qrCache='';
const tabs={draft:'待发送',sent:'分享中',inbox:'已收到'};
let appVersion='2.1.0',inboxFolder='';
const shelf=()=>state[tab];
const one=id=>[...state.draft,...state.sent,...state.inbox].find(p=>p.id===id);
const pinned=f=>f.local&&state.places.find(p=>p.path.toLowerCase()===f.local.toLowerCase());
const keyButton=(action,label,ico,key='',cl='',disabled=false)=>`<button type="button" class="btn ${cl}" data-act="${action}" data-key="${h(key)}"${disabled?' disabled':''}>${ico?icon(ico):''}${h(label)}</button>`;
const tiny=(action,label,ico,key='',cl='')=>`<button type="button" class="tiny ${cl}" data-act="${action}" data-key="${h(key)}" aria-label="${h(label)}" title="${h(label)}">${icon(ico,17)}</button>`;
const tag=(msg,cls='')=>`<span class="tag ${cls}">${h(msg)}</span>`;
function toast(msg,bad=false){
  if(!msg)return;
  let el=document.createElement('div');
  el.className=bad?'complaint':'success';
  el.innerHTML=icon(bad?'CircleAlert':'Check',18)+'<span>'+h(msg)+'</span>';
  el.onclick=()=>el.remove();
  $('#toasts').append(el);
  while($('#toasts').childElementCount>3)$('#toasts').firstElementChild.remove();
  setTimeout(()=>el.remove(),bad?6400:2850);
}
function markBusy(direction){
  working+=direction;
  if(working===1&&direction===1){
    clearTimeout(holdTimer);
    holdTimer=setTimeout(()=>{if(working>0)document.body.classList.add('working');},500);
  }
  if(!working){document.body.classList.remove('working');clearTimeout(holdTimer);}
}
function call(action,data={},files){
  const id=String(++serial);
  return new Promise((resolve,reject)=>{
    if(!native)return reject(new Error(tr("请用近岸桌面程序打开。")));
    pending.set(id,{resolve,reject});
    try{
      const msg=JSON.stringify({id,action,...data});
      if(files)native.postMessageWithAdditionalObjects(msg,files);
      else native.postMessage(msg);
    }catch(e){pending.delete(id);reject(new Error(files?tr("未能读取拖入的文件，请点「选文件」。"):tr("与桌面程序通信失败。")));}
  });
}
function changed(next){
  const prev=state;
  if(prev&&prev.version>=next.version)return;
  state=next;
  if(prev?.link&&!next.link&&tab==='sent')tab='draft';
  if(next.notice&&next.notice!==lastNotice)toast(statusText(next.notice),true);
  lastNotice=next.notice;
  if(prev&&next.inbox[0]&&prev.inbox[0]?.id!==next.inbox[0].id){
    if(next.inbox[0].kind==='text')toast(tr("收到文字，在「已收到」里复制"));
    else if(next.link?.offer?.status==='done')toast(`${tr("已收到")} `+countLabel(next.link.offer.list.length,"份文件","file"));
  }
  if(next.link?.offer?.status==='pending'&&next.link.offer.id!==offerMuted&&!modal)openModal('offer',next.link.offer.id);
  if(modal==='offer'&&(next.link?.offer?.id!==modalId||next.link.offer.status!=='pending'))closeModal();
  if(modal==='inspect'&&!one(modalId))closeModal();
  render();
}
native?.addEventListener('message',({data:m})=>{
  if(m.state)changed(m.state);
  if(m.added)added(m.added);
  if(m.message)toast(statusText(m.message),true);
  const cb=pending.get(m.id);
  if(!cb)return;
  pending.delete(m.id);
  if(m.ok)cb.resolve(m.result);else cb.reject(new Error(statusText(m.error)));
});
function added(r){
  if(!r||r.cancelled)return;
  if(r.count){tab='draft';if(state)render();}
  if(r.errors?.length)toast(r.errors.map(statusText).join('\n'),true);
  else if(isEnglish()&&r.duplicates)toast((r.count?'Added '+countLabel(r.count,'','item')+'. ':'')+'Skipped '+countLabel(r.duplicates,'','duplicate')+'.');
  else if(r.duplicates)toast((r.count?`${tr("已加入")} `+r.count+` ${tr("项，")}`:'')+`${tr("跳过")} `+r.duplicates+` ${tr("项重复内容")}`);
  else if(r.count>1)toast(`${tr("已加入")} `+r.count+` ${tr("项")}`);
}
function qr(value){
  if(value===qrLast&&qrCache)return qrCache;
  const q=qrcode(0,'M');
  q.addData(value,'Byte');q.make();
  qrLast=value;
  qrCache=q.createSvgTag({scalable:true,cellSize:4,margin:16}).replaceAll('#000000','#081e21');
  return qrCache;
}
const paper=`<svg class="paper" width="116" height="79" viewBox="0 0 116 79" fill="none" aria-hidden="true">
<g stroke-linecap="round" stroke-linejoin="round">
<ellipse cx="56" cy="69" rx="43" ry="4" fill="#cee2da"/>
<path d="M18 27v-5a4 4 0 0 1 4-4h20l6 7h37q6 0 6 6v31H18z" fill="#96cfb9" stroke="#176f63" stroke-width="2"/>
<g transform="rotate(10 59 35)"><rect x="34" y="8" width="46" height="52" rx="5" fill="#fffef7" stroke="#237264" stroke-width="2"/>
<path d="M42 17h22m-22 6h31m-31 6h15" stroke="#7ead9d" stroke-width="2.5"/></g>
<path d="M14 37h76l-5 26q-.6 4-5 4H25q-4 0-5-4Z" fill="#d4eee1" stroke="#176f63" stroke-width="2"/>
<path d="M39 48h20" stroke="#56a48f" stroke-width="3"/>
<circle cx="85" cy="46" r="17" fill="#006b60" stroke="#f4faf3" stroke-width="3"/>
<path d="M85 54V39m-6 6 6-6 6 6" stroke="white" stroke-width="2.5"/>
<path d="M98 12v10m-5-5h10M6 46v6m-3-3h6" stroke="#e56e3d" stroke-width="2.5"/>
<path d="M13 7 17 12m6-9v6" stroke="#579c8d" stroke-width="2"/>
</g></svg>`;
function inputTools(compact=false){
  return `<div class="tools flex items-center">${keyButton('files',tr("选文件"),'FilePlus2','',compact?'muted':'primary')}${keyButton('folder',compact?tr("文件夹"):tr("选文件夹"),'FolderPlus','','muted')}${keyButton('note',tr("写文字"),'PenLine','','muted')}${compact?tiny('paste',tr("粘贴剪贴板内容  Ctrl + V"),'ClipboardPaste'):''}</div>`;
}
function dropContent(){
  return `<div class="target">
    ${paper}
    <h1>${tr("把文件拖到这里")}</h1>
    <p>${tr("也可按")} <kbd>Ctrl</kbd> <span>+</span> <kbd>V</kbd> ${tr("粘贴截图、文字或文件")}</p>
    ${inputTools()}
  </div>`;
}
function favoriteRow(f,edit){
  const used=[...state.draft,...state.sent].find(p=>p.local&&p.local.toLowerCase()===f.path.toLowerCase());
  return `<li class="favorite">
  <button class="item-open" data-act="${edit?'locate-pin':used?'inlist':'place'}" data-key="${h(used&&!edit?used.id:f.id)}" title="${h(f.path)}" ${!f.exists?'disabled':''}>
    ${glyph(f)}<span class="data"><b>${h(f.name)}</b>${edit?`<small>${h(f.path)}</small>`:''}</span>
    <span class="weight">${!f.exists?tr("已移动"):f.kind==='folder'?tr("文件夹"):size(f.bytes)}</span>
    ${edit?'':`<i class="mini ${used?'used':''}">${icon(used?'Check':'Plus',17)}</i>`}</button>${edit?tiny('unpin',tr("取消固定"),'PinOff',f.id):''}</li>`;
}
function favorites(edit=false){
  const list=state.places;
  if(!list.length&&!state.draft.length&&!state.sent.length&&!state.link){
    return `<section class="shelf welcome">
      <div class="subhead flex items-center justify-between"><h2>${icon('Compass',17)}${tr("快速体验")}</h2>${keyButton('help',tr("使用说明"),'BookOpen','','link')}</div>
      <div class="welcome-card">
        <div class="airmail" aria-hidden="true"><span>${icon('Sailboat',28)}</span></div>
        <div class="demo-text"><b>${tr("海边的明信片")}</b><p>${tr("用内置网页试试收发，打开后还能盖邮戳。")}</p></div>
        <div class="example-tools">
          ${keyButton('sample',tr("加入待发送"),'Plus','','muted small')}
          ${keyButton('trial',tr("本机试用"),'MonitorSmartphone','','soft small')}
        </div>
      </div>
    </section>`;
  }
  return `<section class="shelf">
  <div class="subhead flex items-center justify-between"><h2>${icon('Pin',16)}${tr("常用成品")}</h2>${list.length?keyButton('pins',edit?tr("完成"):tr("管理"),edit?'Check':'Settings2','','link'):''}</div>
  ${list.length?`<ul class="rowlist">${list.map(f=>favoriteRow(f,edit)).join('')}</ul>`:
  `<div class="pin-tip">${icon('Pin',22)}<p>${tr("文件加入后，点图钉固定在这里。")}<br>${tr("下次用同一个文件，一点就能加入。")}</p></div>`}
  </section>`;
}
function direct(f){return f.kind==='text'&&f.bytes<=720;}
function row(f){
  const inbox=tab==='inbox',sent=tab==='sent',pin=pinned(f);
  const text=f.kind==='text';
  const description=inbox?[fmtDate(f.at),size(f.bytes),f.missing?tr("文件已移动"):'']:[f.related?tr("仅单个网页"):f.kind==='site'?countLabel(f.count,'份文件','file')+' · '+countLabel(f.pages.length,'个网页','page'):itemLabel(f),size(f.bytes),f.skipped?`${tr("已略过")} `+countLabel(f.skipped,'项','item'):f.missing?`${tr("缺")} `+countLabel(f.missing,'个素材','asset'):''];
  let extra=sent?(f.stale?tag(tr("有更新"),'warn'):tag(f.seen?tr("已送达"):tr("待查看"),f.seen?'good':'')):f.pages?.length&&f.kind==='archive'?tag(tr("免解压"),'good'):'';
  const acts=inbox?(text?keyButton('copyitem',tr("复制"),'Copy',f.id,'muted small'):keyButton('locate-receipt',tr("定位"),'FolderOpen',f.id,'muted small',f.missing)):
    (!sent&&f.stale?keyButton('reload',tr("更新文件"),'RefreshCw',f.id,'small find-parts'):!sent&&f.related?keyButton('plan',tr("查找素材"),'Paperclip',f.id,'small find-parts'):'')+
    (direct(f)?tiny('qrtext',tr("明文直读码，无需联网"),'QrCode',f.id):'')+
    (f.local?tiny(pin?'unpin':'pin',pin?tr("取消固定"):tr("固定到常用成品"),pin? 'PinOff':'Pin',pin?pin.id:f.id,pin?'pinned':''):'')+
    (sent?((f.local?tiny('refresh',f.pages?.length?tr("更新这份网页，正在预览的页面会重新载入"):tr("更新手机上的这一份"),'RefreshCw',f.id):'')+keyButton('revoke',tr("撤下"),'',f.id,'link danger')):tiny('remove',tr("移出待发区"),'X',f.id,'remove'));
  return `<li class="entry">
    <button class="item-open" data-act="inspect" data-key="${f.id}" title="${h(f.local||f.name)}">${glyph(f,inbox?'':'/thumb/'+f.id)}<span class="data"><b>${h(heading(f))}</b><small>${h(description.filter(Boolean).join('　·　'))}</small></span>${extra}</button>
    <div class="acts flex items-center">${acts}</div></li>`;
}
function fileList(){
  const draft=tab==='draft',sent=tab==='sent',list=shelf();
  const t=state.link?.mode==='trial';
  const action=state.link?(t?tr("发到试用窗口"):state.link.paired?tr("发到手机"):tr("加入分享")):tr("扫码发送");
  const head=draft?`<div class="bar">${inputTools(true)}${keyButton('clear',tr("清空"),'Trash2','','link')}</div>`:
    `<div class="bar"><p>${sent?list.some(f=>f.pages?.length)?tr("改稿保存后点更新，正在预览的网页会重载。"):tr("撤下后不能再读取，已下载的副本会保留。"):tr("收到的文字保留到退出，文件保存在收件箱。")}</p>${sent?keyButton('draft',tr("继续添加"),'Plus','','muted small'):''}</div>`;
  const paid=draft?`<div class="summary"><div class="num"><b>${countLabel(list.length,"项","item")}</b><span>${size(totalBytes(list))}</span></div>
    <div class="sendbtns">${keyButton('zip',tr("另存 ZIP"),'FileArchive','','outline')}${keyButton('send',action,state.link?'Send':'QrCode','','primary')}</div></div>`:'';
  return `<div class="filelist">${head}<ul class="rowlist">${list.map(row).join('')}</ul>${paid}</div>`;
}
function workspace(){
  const nav=`<div class="tabs flex items-center">${Object.keys(tabs).map(key=>`<button data-act="tab" data-key="${key}" aria-pressed="${tab===key}" class="tab ${tab===key?'selected':''}">${tr(tabs[key])}<i>${state[key].length}</i></button>`).join('')}</div>`;
  if(tab==='draft'&&!state.draft.length)return nav+dropContent()+favorites(placesOpen);
  if(!shelf().length){
    if(tab==='inbox'&&state.link?.offer?.status==='active'){
      const o=state.link.offer;
      return nav+`<div class="quiet incoming">${icon('ArrowDownToLine',42)}<h2>${tr("正在接收")} ${countLabel(o.list.length,"份文件","file")}</h2>
        ${transferProgress(o)}<p>${tr("请保持手机页面打开。收到后会自动存入收件箱。")}</p></div>`;
    }
    const sent=tab==='sent';
    return nav+`<div class="quiet">${icon(sent?'Send':'Inbox',45)}<h2>${sent?tr("还没有分享内容"):tr("还没有收到内容")}</h2>
    <p>${sent?tr("选好文件后点发送。连接期间可随时追加。"):tr("连接后，在手机底部点「发到电脑」即可回传。")}</p>
    ${sent?keyButton('draft',tr("去选文件"),'Plus','','primary'):keyButton('inbox',tr("打开收件箱"),'FolderOpen','','muted')}</div>`;
  }
  return nav+fileList()+(tab==='draft'?favorites(placesOpen):'');
}

function networkList(){
  return `<div class="netrow">
  <label class="netchoice">${icon('Wifi',18)}<select id="network" aria-label="${tr("选择电脑的局域网接口")}" ${!networks.length?'disabled':''}>${networks.length?
    networks.map(n=>`<option value="${h(n.id)}" ${network===n.id?'selected':''}>${h((n.id==='127.0.0.1'?tr(n.name):n.name)+'　'+n.ip)}</option>`).join(''):`<option>${tr("未找到局域网")}</option>`}</select>${icon('ChevronDown',15)}</label>
    ${tiny('networks',tr("重新查找网络"),'RefreshCw')}</div>`;
}
function connection(){
  const c=state.link;
  const t=c?.mode==='trial',offer=c?.offer;
  const cap=c?c.paired?c.away?tr("等待返回"):t?tr("本机试用"):tr("已连接"):c.pair?tr("需要确认"):tr("等待扫码"):tr("未连接");
  const head=`<div class="signal"><span>${icon('Radio',19)}${tr("设备连接")}</span><i class="${c&&!c.away?'on':''}">${cap}</i></div>`;
  const tail=`<div class="tear"></div>`;
  if(!c)return head+`<div class="scene">${marine}</div>
  <div class="invite"><h2>${tr("连接你的手机")}</h2>
  <p>${tr("同一 Wi-Fi 下，加密双向传送")}<br>${tr("ZIP 里的网页也能直接打开")}</p></div>
  ${tail}<div class="actionbox">${networkList()}
    ${networks.length?keyButton('begin',tr("开启连接"),'QrCode','','mint major'):keyButton('trial',tr("仅在本机试用"),'MonitorSmartphone','','mint major')}
    <small>${networks.length?`<span>${entryMode==='quick'?tr("仅限可信 Wi-Fi"):entryMode==='trust'?tr("独立接收端"):tr("自有 HTTPS 入口")}</span> · <button class="security" data-act="security">${icon('ShieldCheck',15)}${tr("安全选项")}</button>`:tr("连上私人 Wi-Fi 后，点刷新查找")}</small></div>`;
  const stop=keyButton('stop',t?tr("结束试用"):c.paired?tr("断开连接"):tr("关闭连接"),'Power','','glass major');
  const foot=`<div class="timed"><span>${icon('Timer',15)}<span id="clock"></span></span>${keyButton('more',tr("续时"),'TimerReset','','link')}</div>`;
  if(t&&!c.paired)return head+`<div class="authorize"><h2>${tr("正在开启本机试用")}</h2><p>${tr("正与试用窗口建立加密连接")}</p></div>${tail}<div class="actionbox">${stop}</div>`;
  if(!c.paired){
    if(c.pair)return head+`<div class="authorize">
       <i class="medal">${icon('Smartphone',33)}</i><h2>${h(tr(c.pair.device))} ${tr("请求连接")}</h2>
       <p>${tr("核对两边的六位数字")}<br>${tr("全部一致再允许连接")}</p>
       <strong class="digits">${h(c.pair.digits)}</strong>
       <p class="timer"><span id="clock"></span></p></div>
       ${tail}<div class="actionbox">
       ${keyButton('allow',tr("确认一致，允许连接"),'Check',c.pair.id,'mint major')}
       ${keyButton('deny',tr("拒绝本次请求"),'X',c.pair.id,'glass major')}
       ${keyButton('stop',tr("关闭连接"),'','','link')}</div>`;
    if(c.verified&&!c.receiver)return head+`<div class="pairing"><div class="code" aria-label="${tr("独立接收端邀请")}">${qr(c.invite)}</div>
      <h2>${tr("用独立接收端扫码")}</h2><p>${tr("在手机打开「近岸接收端.html」")}</p>
      <div class="address"><button data-act="invitation" title="${tr("请只通过可信途径传递")}">${tr("复制完整邀请")} ${icon('Copy',15)}</button></div>
      <button class="manual" data-act="receiver">${tr("导出独立接收端")} ${icon('Download',15)}</button>
    </div>${tail}<div class="actionbox">${foot}<div class="split">${keyButton('roll',tr("换新码"),'RefreshCw','','glass')}${keyButton('stop',tr("关闭连接"),'Power','','glass')}</div></div>`;
    return head+`<div class="pairing"><div class="code" aria-label="${tr("用手机浏览器扫码")}">${qr(c.invite)}</div>
      <h2>${tr("用手机相机扫码")}</h2><p>${tr("打开链接即加密，无需输入连接码")}</p>
      <div class="address">${icon('ShieldCheck',16)}<span>${c.receiver?h(c.receiver):tr("仅限可信 Wi-Fi · 请勿转发二维码")}</span></div>
      <button class="manual" data-act="help">${tr("连不上？查看帮助")} ${icon('ChevronRight',16)}</button>
    </div>${tail}<div class="actionbox">${foot}<div class="split">${keyButton('roll',tr("换新码"),'RefreshCw','','glass')}${keyButton('stop',tr("关闭连接"),'Power','','glass')}</div></div>`;
  }
  let middle=`<div class="paired"><i class="medal">${icon(t?'MonitorSmartphone':'Smartphone',34)}<em>${icon('Check',13)}</em></i>
    <h2>${c.away?t?tr("试用窗口已暂停"):tr("手机暂无响应"):t?tr("本机试用中"):h(tr(c.device))+` ${tr("已连接")}`}</h2>
    <p>${c.away?t?tr("可以重新打开试用窗口"):`${tr("请回到手机上的浏览器标签页")}<br>${tr("也可断开连接后重新扫码")}`:t?`${tr("只有这台电脑能打开试用窗口")}<br>${tr("结束试用后可以连接手机")}`:(c.receiver?tr("自有 HTTPS 入口 · 端到端加密"):c.verified?tr("独立接收端 · 端到端加密"):tr("扫码加密 · 仅限可信 Wi-Fi"))+`<br>${tr("核对码")}　`+h(c.match||'')}</p></div>`;
  const busy=offer&&['active','pending'].includes(offer.status);
  if(busy)middle+=`<div class="returning"><h3>${icon('ArrowDownToLine',17)}${tr("手机回传 ·")} ${countLabel(offer.list.length,"份","file")}</h3>
    ${offer.status==='pending'?keyButton('offer',tr("查看接收请求"),'Inbox',offer.id,'mint major'):transferProgress(offer)+keyButton('cancel-offer',tr("取消接收"),'X',offer.id,'link')}</div>`;
  else middle+=`<div class="delivered">${icon('Files',19)}<span>${state.sent.length?`${tr("分享中")} `+countLabel(state.sent.length,'项','item'):tr("等待添加文件")}</span><b>${state.sent.length?size(totalBytes(state.sent)):''}</b></div>`;
  return head+middle+tail+`<div class="actionbox">${foot}
    ${t?keyButton('trial',tr("打开试用窗口"),'PanelsTopLeft','','mint major'):keyButton('draft',tr("继续添加"),'Plus','','mint major')}${stop}</div>`;
}
function tick(){
  const clock=$('#clock'),c=state?.link;if(!c||!clock)return;
  const pair=c.pair;
  const s=Math.max(0,Math.ceil(((pair?.expiry||c.deadline)-Date.now())/1000));
  clock.textContent=pair?s+` ${tr("秒后失效")}`:s>60?Math.ceil(s/60)+` ${tr("分钟后到期")}`:s+` ${tr("秒后到期")}`;
}
function render(){
  if(!state)return;
  let c=state.link;
  const desk=$('#desk'),ticket=$('#ticket'),oldScroll={};
  for(const el of $$('.rowlist'))oldScroll[el.parentNode.className]=el.scrollTop;
  const focus=document.activeElement;
  const retain=focus?.tagName==='BUTTON'?{a:focus.dataset.act,k:focus.dataset.key}:null;
  setBox($('#mast'),brand()+
    `<div class="headtools flex items-center">
    ${keyButton('trial',c?.mode==='trial'?tr("打开试用"):tr("本机试用"),'MonitorSmartphone','','link',!!c&&c.mode!=='trial')}
    ${keyButton('inbox',tr("收件箱"),'FolderOpen','','link')}
    <i></i>${languageButton()}${tiny('help',tr("使用说明  F1"),'CircleHelp')}</div>`);
  setBox(desk,workspace());
  for(const el of $$('.rowlist'))if(oldScroll[el.parentNode.className])el.scrollTop=oldScroll[el.parentNode.className];
  setBox(ticket,connection());
  ticket.className=c?c.paired?'online'+(['pending','active'].includes(c.offer?.status)?' with-upload':''):c.pair?'check':'scan':'offline';
  setBox($('#line'),`<span>${icon(c&&c.mode==='lan'?'Radio':'ShieldCheck',15)}${c?c.mode==='trial'?tr("试用仅在本机运行"):c.verified?(c.receiver?tr("自有 HTTPS 入口"):tr("独立接收端"))+(c.paired?` ${tr("· 已端到端加密")}`:` ${tr("· 等待双方核对")}`):tr("扫码加密 · HTTP 页面来源未经独立验证"):tr("连接已关闭，内容仅在本机")}</span><span class="bottom-hot">${keyButton('qrwrite',tr("明文直读码"),'QrCode','','link')}<i></i><button type="button" data-act="about" class="version" title="${tr("关于近岸")}">NEARPORT ${h(appVersion)}</button></span>`);
  tick();
  if(retain&&focus!==document.activeElement){
    const found=$$('button[data-act]').find(b=>b.dataset.act===retain.a&&b.dataset.key===retain.k);
    found?.focus({preventScroll:true});
  }
}
function noteForm(directCode){
  const placeholder=directCode?tr("粘贴想带走的短文字或链接"):tr("链接、几行笔记，或者一段文字…");
  return `<textarea id="words" spellcheck="false" autocomplete="off" aria-label="${tr("文字内容")}" placeholder="${placeholder}"></textarea>
   <div class="wordhelp"><span id="wordcount">0 B</span><span>${directCode?tr("此码不加密 · 720 B 内"):tr("Ctrl + Enter 加入待发送")}</span></div>
   <div class="dialog-end">${keyButton('qr-on-note',tr("生成明文码"),'QrCode','','outline')}${keyButton('add-note',tr("加入待发送"),'Plus','','primary')}</div>`;
}
function inspect(f){
  if(!f)return '';
  let details=`<div class="ins-name">${glyph(f)}<h3>${h(f.name)}</h3></div>
  <p>${h(itemLabel(f))}　·　${size(f.bytes)}${f.files?'　·　'+countLabel(f.count,"份文件","file"):''}${f.sentAt?'　·　'+timeHM(f.sentAt)+` ${tr("加入分享")}`:''}</p>`;
  if(f.text)details+=`<pre>${h(f.text)}</pre>`;
  if(f.local)details+=`<p class="fullpath">${h(f.local)}</p>`;
  if(f.hint)details+=`<div class="info">${icon('Info',17)}<span>${h(statusText(f.hint))}</span></div>`;
  if(f.pages?.length)details+=`<h4>${tr("网页入口")}</h4><div class="paths">${f.pages.map(v=>'<div>'+h(v)+'</div>').join('')}</div>`;
  if(f.files)details+=`<details><summary>${tr("查看全部")} ${countLabel(f.count,"份文件","file")}</summary><div class="paths">${f.files.map(v=>'<div>'+h(v)+'</div>').join('')}</div></details>`;
  if(f.seen)details+=`<p>${tr("已送达表示对端读到了清单，不能确认是否已下载。")}</p>`;
  return details+`<div class="dialog-end">${f.related&&!f.sentAt?keyButton('plan',tr("查找素材"),'Paperclip',f.id,'muted'):''}${f.local||f.at&&!f.text?keyButton(f.at?'locate-receipt':'locate',tr("在文件夹中显示"),'FolderOpen',f.id,'muted'):''}
    ${direct(f)?keyButton('qrtext',tr("生成明文码"),'QrCode',f.id,'muted'):''}
    ${f.text?keyButton('copyitem',tr("复制"),'Copy',f.id,'primary'):keyButton('close',tr("完成"),'Check','','primary')}</div>`;
}
function offerForm(o){
  return `<p>${tr("来自")} ${h(tr(state.link.device))}　·　${countLabel(o.list.length,"份","file")}　·　${size(o.total)}</p>
  <div class="paths offer-list">${o.list.map(v=>'<div><span>'+h(v.name)+'</span><small>'+size(v.size)+'</small></div>').join('')}</div>
  <div class="info">${icon('Inbox',18)}<span>${tr("同名文件自动另存。仅接收你认识的文件。")}<br>${tr("保存到")} ${h(inboxFolder)}</span></div>
  <div class="dialog-end">${keyButton('reject',tr("拒绝"),'X',o.id,'outline')}${keyButton('accept',tr("接收"),'Download',o.id,'primary')}</div>`;
}
function partsForm(plan){
  const count=plan.files.length-1;
  return `<p>${count?`${tr("找到")} `+count+` ${tr("份素材，连同网页共")} `+size(plan.bytes)+tr("。核对清单后再加入。"):tr("没有找到能带上的素材。可以另选网页发布文件夹。")}</p>
    <div class="paths">${plan.files.map(v=>'<div>'+h(v)+'</div>').join('')}</div>
    ${plan.missing.length?`<h4 class="high">${tr("以下")} ${plan.missing.length} ${tr("项不存在或不能读取")}</h4>
      <div class="paths">${plan.missing.map(v=>'<div>'+h(v)+'</div>').join('')}</div>`:''}
    <div class="info">${icon('Info',17)}<span>${tr("仅检查网页和样式表内的常见相对路径。外部链接和脚本动态请求的文件可能无法带上。原文件不会改动。")}</span></div>
    <div class="dialog-end">${keyButton('close',tr("保留单页"),'','','outline')}
      ${count?keyButton('attach',plan.missing.length?tr("只加入已找到的素材"):tr("连同素材加入"),'Paperclip',plan.id,'primary'):''}</div>`;
}
function securitySettings(){
  const option=(act,title,desc,ico)=>`<button type="button" data-act="${act}" class="method ${act===entryMode?'strong':''}">
    ${icon(ico,23)}<span><b>${title}${act===entryMode?`<em>${tr("当前")}</em>`:''}</b><small>${desc}</small></span>${icon('ChevronRight',19)}</button>`;
  return `<p>${tr("每次连接都会生成新密钥。下次启动近岸时恢复默认设置。")}</p>
    <div class="pair-methods">
    ${option('quick',tr("扫码加密"),tr("手机相机扫码，打开链接即加密。初始网页由 HTTP 加载，可能被替换。仅限可信网络。"),'QrCode')}
    ${option('trust',tr("独立接收端"),tr("从下方导出接收端，经可信途径交给手机。用接收端内的相机扫码，独立验证电脑公钥。"),'ShieldCheck')}
    </div>
    <details class="hosted" ${entryMode==='hosted'?'open':''}><summary>${tr("用自己的 HTTPS 站点扫码")}${entryMode==='hosted'?` ${tr("· 当前")}`:''}</summary>
      <p>${tr("先把导出的接收端原样部署到你掌控的独立 HTTPS 站点。只有页面来自该站点，传输仍在本地。请勿填写别人的网址。部分浏览器会限制本地网络访问。")}</p>
      <input type="url" id="trusted-url" aria-label="${tr("自有接收页的 HTTPS 地址")}" autocomplete="off" spellcheck="false" maxlength="160" placeholder="https://…/near.html" value="${h(trustedURL)}">
      ${keyButton('hosted',tr("使用这个入口"),'Check','','outline')}
    </details>
    <div class="dialog-end">${keyButton('receiver',tr("导出独立接收端"),'Download','','link')}${keyButton('close',tr("取消"),'','','muted')}</div>`;
}
function about(){
  return `<div class="about-brand">${brand()}<span>v${h(appVersion)} · Windows x64</span></div>
    <div class="guide"><h3>${tr("文件放在哪里")}</h3><p>${tr("手机发来的文件保存在下面的文件夹。点击窗口右上角的「收件箱」即可打开。")}</p>
    <p class="fullpath">${h(inboxFolder)}</p>
    <h3>${tr("这台电脑上的数据")}</h3>
    <p>${tr("固定的文件位置和 WebView2 运行数据保存在 %LOCALAPPDATA%\\NearPort。程序不需要登录。未开启连接时不在局域网提供服务。")}</p>
    <h3>${tr("传输范围")}</h3>
    <p>${tr("一次连接一台设备。文件、正文和清单经过加密。独立接收端通过邀请校验电脑公钥。连接时间、设备地址和流量规模仍可观察。断开无法收回对方已有的副本。")}</p></div>
    <div class="dialog-end">${keyButton('licenses',tr("第三方许可"),'ScrollText','','muted')}${keyButton('close',tr("完成"),'Check','','primary')}</div>`;
}
function help(){
  return `<div class="guide">
    <h3>${tr("第一次打开")}</h3>
    <p>${tr("不选文件，直接点「本机试用」。在新窗口中打开《海边的明信片》，给今天盖个章。也可以选自己的文件再试。结束试用后就能连接手机。")}</p>
    <h3>${tr("用手机扫码加密")}</h3>
    <p>${tr("两台设备连上同一个可信 Wi-Fi。拖入文件，点「扫码发送」。用手机相机扫码，在系统浏览器中打开。核对两边的六位数字，在电脑上点「确认一致，允许连接」。无需输入数字。若只想从手机发到电脑，直接点「开启连接」。")}</p>
    <p>${tr("每次连接生成新密钥。手机刷新后无法恢复，请从电脑断开再扫码。二维码包含一次性邀请，请勿转发。没有发起扫码、数字不一致或显示的设备陌生时，请拒绝并换新码。")}</p>
    <h3>${tr("在不信任的网络上")}</h3>
    <p>${tr("默认扫码会加密传输内容，但初始网页由 HTTP 加载，可能遭人替换，核对数字也无法消除这一风险。敏感资料请在连接前打开「安全选项」，使用来源可信的独立接收端。通过 USB 等可信途径把导出的文件交给手机，在可运行本地网页的浏览器里打开，用接收端中的相机扫码。")}</p>
    <p>${tr("也可把接收端原样放在自己的 HTTPS 站点，填好地址后用手机系统相机扫码。请核对网站域名，按需允许访问本地网络。手机浏览器的支持情况各异。")}</p>
    <h3>${tr("连接遇到问题")}</h3>
    <p>${tr("确认网卡和 Wi-Fi 正确。访客网、设备隔离、代理、浏览器权限和防火墙可能阻挡连接。请勿关闭防火墙或跳过证书警告。")}</p>
    <h3>${tr("页面怎么连同素材一起打开")}</h3>
    <p>${tr("可以选单页 HTML、网页 ZIP 或实际发布文件夹。单页引用本地文件时，点「查找素材」核对清单后一起加入。建议先用本机试用确认效果。解密后在隔离窗口打开。联网、动态加载、外部资源和部分脚本会受限。只预览可信内容，网页内的进度不会同步到原文件。")}</p>
    <h3>${tr("如何改稿或回传")}</h3>
    <p>${tr("保存原文件后，在「分享中」点更新，另一端正在看的网页会重载，请先保存页面中的改动。手机点「发到电脑」，选相片或文件，在电脑上确认接收。回传文字只保留到退出。结束连接后，本轮分享内容回到待发区。")}</p>
    <h3>${tr("断网也能用")}</h3>
    <p>${tr("「本机试用」在电脑上再开一扇窗口，不对外监听。「明文直读码」把 720 字节内的短内容直接编码，见码即可读。不要放入敏感信息。")}</p>
    <h3>${tr("隐私与有效期")}</h3>
    <p>${tr("每轮只允许一台设备。加密不隐藏 IP 地址、时间、传输频率或大致体积。明文直读码不经过加密通道。加入文件夹或 ZIP 前请检查其中的全部内容。已读到或已下载的内容无法收回。配对后约 30 分钟无传送操作会过期，每轮最长 3 小时。")}</p>
    </div><div class="dialog-end">${keyButton('about',tr("关于与存储位置"),'Info','','muted')}${keyButton('close',tr("知道了"),'Check','','primary')}</div>`;
}

function openModal(type,id='',text=''){
  let title='',inner='',wide=false;
  switch(type){
    case 'inspect':title=tr("查看内容");inner=inspect(one(id));break;
    case 'help':title=tr("近岸使用说明");wide=true;inner=help();break;
    case 'network':title=tr("安全选项");inner=securitySettings();break;
    case 'about':title=tr("关于近岸");inner=about();break;
    case 'licenses':title=tr("第三方许可");wide=true;inner=`<pre tabindex="0" class="notices">${h(text)}</pre><div class="dialog-end">${keyButton('about',tr("返回"),'ArrowLeft','','muted')}${keyButton('close',tr("完成"),'Check','','primary')}</div>`;break;
    case 'offer':title=tr("手机发来了文件");inner=offerForm(state.link.offer);break;
    case 'plan':title=tr("把引用的素材一起带上");inner=partsForm(text);break;
    case 'qrwrite':case 'note':
      title=type==='qrwrite'?tr("明文直读码"):tr("发送文字");
      inner=noteForm(type==='qrwrite');break;
    case 'qr':{
      if(!text.trim())throw new Error(tr("请先写一点内容"));
      if(new TextEncoder().encode(text).length>720)throw new Error(tr("直读码最多 720 字节，约 240 个汉字。长文字可以加入待发送。"));
      title=tr("明文直读码");
      inner=`<div class="direct"><div class="code">${qr(text)}</div><b>${linkText(text)?tr("扫码打开链接"):tr("扫码读取文字")}</b>
        <p>${tr("无需连接电脑，看到这个码的人都能读取内容。")}</p>
        <pre>${h(text)}</pre></div>
        <div class="dialog-end">${keyButton('editqr',tr("编辑"),'PenLine','','muted')}${keyButton('close',tr("完成"),'Check','','primary')}</div>`;
      activeNote=text;
      break;
    }
    case 'clear':title=tr("清空待发送？");inner=`<p>${isEnglish()?"Remove "+countLabel(state.draft.length,"","item")+"? Originals are kept. Unsaved text and screenshots will leave the list.":tr("将移出这")+" "+state.draft.length+" "+tr("项。原文件不受影响，未另存的文字和截图也会从清单移除。")}</p>
      <div class="dialog-end">${keyButton('close',tr("取消"),'','','muted')}${keyButton('really-clear',tr("清空待发送"),'Trash2','','primary')}</div>`;break;
    case 'stop':title=tr("结束这次连接？");inner=`<p>${tr("正在接收的文件将中止，已接收的文件仍会保留。分享内容会回到待发区。")}</p><div class="dialog-end">${keyButton('close',tr("继续接收"),'','','muted')}${keyButton('really-stop',tr("结束连接"),'Power','','primary')}</div>`;break;
  }
  if(!modal)restoreFocus=document.activeElement;
  modal=type;modalId=id;
  const veil=$('#veil');
  veil.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="title" class="dialog ${wide?'wide':''}"><header><h2 id="title">${title}</h2>${tiny('close',tr("关闭"),'X')}</header>${inner}</section>`;
  veil.hidden=false;
  $('#root').inert=true;
  if($('#words')){$('#words').value=text;$('#words').focus();wordCount();}
  else $('#veil button')?.focus();
}
function closeModal(){
  if(modal==='offer')offerMuted=modalId;
  modal='';modalId='';$('#veil').hidden=true;$('#veil').replaceChildren();$('#root').inert=false;
  if(restoreFocus?.isConnected)restoreFocus.focus({preventScroll:true});
  restoreFocus=null;
  const o=state?.link?.offer;
  if(o?.status==='pending'&&o.id!==offerMuted)openModal('offer',o.id);
}
function wordCount(){const n=new TextEncoder().encode($('#words').value).length;$('#wordcount').textContent=size(n);$('#wordcount').classList.toggle('high',n>131072);}
function showTab(newTab){
  tab=newTab;render();
  if(window.innerWidth<780)$('#desk').scrollIntoView({block:'start',behavior:'smooth'});
}
async function decision(which,key='',yes=false){await call('decision',{which,key,yes});}
async function begin(trial,send){
  if(!trial&&!network){toast(tr("请接入私人局域网，或点「本机试用」。"),true);return;}
  if(waiting)return;
  waiting=true;
  try{
    await call('begin',{trial,send,key:network,approved:!trial,independent:!trial&&entryMode!=='quick',receiver:!trial&&entryMode==='hosted'?trustedURL:''});
    if(send||trial)showTab('sent');
    if(window.innerWidth<780)$('#ticket').scrollIntoView({block:'start'});
  }finally{waiting=false;}
}
async function act(action,key,files){
  if(!state)return;
  markBusy(1);
  try{
    switch(action){
      case 'language':{
        const key=UiLanguage.toggle();
        paintDrop();
        render();
        await call('language',{key});
        break;
      }
      case 'help':case 'about':case 'note':case 'qrwrite':case 'offer':case 'clear':case 'inspect':openModal(action,key);break;
      case 'licenses':openModal('licenses','',await call('notices'));break;
      case 'sample':added(await call('sample'));break;
      case 'security':if(!state.link)openModal('network');break;
      case 'trust':case 'quick':case 'hosted':{
        if(modal!=='network'||state.link)break;
        if(action==='hosted')trustedURL=await call('validate-receiver',{key:$('#trusted-url').value.trim()});
        if(modal!=='network'||state.link)break;
        entryMode=action;
        closeModal();render();break;
      }
      case 'receiver':{const done=await call('receiver');if(!done?.cancelled)toast(tr("接收端已导出，请通过可信途径交给手机"));break;}
      case 'invitation':if(state.link?.verified&&state.link?.invite){await call('copy',{text:state.link.invite});toast(tr("已复制邀请，仅交给本次连接的设备"));}break;
      case 'close':closeModal();break;
      case 'tab':showTab(key);break;
      case 'draft':showTab('draft');break;
      case 'files':case 'folder':case 'place':case 'paste':case 'drop':added(await call(action,{key},files));break;
      case 'add-note':{const text=$('#words').value;const r=await call('note',{text});if(!r.errors?.length)closeModal();added(r);break;}
      case 'qrtext':openModal('qr',key,one(key).text);break;
      case 'qr-on-note':openModal('qr','',$('#words').value);break;
      case 'editqr':openModal('note','',activeNote);activeNote='';break;
      case 'pins':placesOpen=!placesOpen;render();break;
      case 'inlist':{
        showTab(state.sent.some(f=>f.id===key)?'sent':'draft');
        const item=$('.entry [data-key="'+key+'"]')?.closest('li');item?.scrollIntoView({block:'nearest'});item?.classList.add('flash');setTimeout(()=>item?.classList.remove('flash'),1400);break;
      }
      case 'pin':case 'unpin':
        await call('pin',{key,remove:action==='unpin'});toast(action==='pin'?tr("已固定到常用成品"):tr("已取消固定"));if(!state.places.length)placesOpen=false;break;
      case 'copyitem':await call('copy',{key,content:true});toast(tr("已复制到剪贴板"));break;
      case 'plan':{const plan=await call('plan',{key});openModal('plan',key,plan);break;}
      case 'attach':await call('attach',{key});closeModal();toast(tr("已把网页和选中素材放进同一个网页包"));break;
      case 'inbox':case 'locate-pin':case 'locate-receipt':case 'locate':
        await call('reveal',{key,type:action==='inbox'?'inbox':action==='locate-pin'?'place':action==='locate-receipt'?'receipt':'item'});break;
      case 'remove':await call('remove',{key});break;
      case 'reload':await call('reload',{key});toast(tr("待发文件已更新"));break;
      case 'really-clear':await call('remove',{key:'*'});closeModal();break;
      case 'refresh':case 'revoke':
        await call('revoke',{key,replace:action==='refresh'});toast(action==='refresh'?tr("已换成新版本"):tr("已撤下，已下载的副本会保留"));break;
      case 'allow':case 'deny':await decision('pair',key,action==='allow');break;
      case 'roll':case 'more':await decision(action);toast(action==='roll'?tr("已更换密钥和本次邀请"):tr("已续时，每轮最长 3 小时"));break;
      case 'reject':case 'cancel-offer':case 'accept':
        await decision('offer',key,action==='accept');if(modal==='offer')closeModal();if(action==='accept')showTab('inbox');break;
      case 'send':
        if(!state.link){await begin(false,true);break;}
        await call('send');showTab('sent');break;
      case 'zip':{const r=await call('zip');if(!r.cancelled)toast(`${tr("压缩包已保存到")}
`+r.saved);break;}
      case 'begin':await begin(false,false);break;
      case 'trial':if(state.link?.mode==='trial')await call('trial');else if(!state.link)await begin(true,!!state.draft.length);break;
      case 'stop':
        if(['active','pending'].includes(state.link?.offer?.status)){openModal('stop');break;}
        await call('stop');break;
      case 'really-stop':await call('stop');closeModal();break;
      case 'networks':{

        networks=await call('networks');
        if(!networks.some(n=>n.id===network))network=networks[0]?.id||'';
        render();toast(networks.length?tr("网络列表已刷新"):tr("没有可用的局域网，请检查 Wi-Fi"),!networks.length);break;
      }
    }
  }catch(e){toast(e.message||tr("操作失败，请重试。"),true);}finally{markBusy(-1);}
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-act]');
  if(b&&!b.disabled&&!b.dataset.running){b.dataset.running='1';act(b.dataset.act,b.dataset.key).finally(()=>delete b.dataset.running);}
  else if(e.target===$('#veil')&&!['note','qrwrite','qr','offer'].includes(modal))closeModal();
});
document.addEventListener('input',e=>{if(e.target.id==='words')wordCount();});
document.addEventListener('change',e=>{if(e.target.id==='network')network=e.target.value;});
document.addEventListener('keydown',e=>{
  if(!state)return;
  if(e.key==='Escape'&&modal){e.preventDefault();closeModal();return;}
  if(modal){
    if(e.key==='Tab'){
      const candidates=$$('#veil button:not(:disabled),#veil textarea,#veil summary');
      if(e.shiftKey&&e.target===candidates[0]){e.preventDefault();candidates.at(-1)?.focus();}
      else if(!e.shiftKey&&e.target===candidates.at(-1)){e.preventDefault();candidates[0]?.focus();}
    }
    if(e.ctrlKey&&e.key==='Enter'&&$('#words')){e.preventDefault();act('add-note');}
    return;
  }
  if(e.key==='F1'){e.preventDefault();act('help');return;}
  if(e.ctrlKey&&!e.altKey){
    const action=({KeyV:'paste',KeyO:'files',KeyN:'note',Enter:'send'})[e.code];
    if(action&&!e.repeat){e.preventDefault();if(action!=='send'||state.draft.length)act(action);}
  }
});
const drop=$('#drop');
function paintDrop(){drop.innerHTML=`<div>${icon('FolderInput',51)}<h2>${tr("松开，加入待发送")}</h2><p>${tr("不会自动分享")}</p></div>`;
}
paintDrop();
let dragDepth=0;
function resetDrop(){dragDepth=0;drop.hidden=true;}
window.addEventListener('dragenter',e=>{
  if(modal||!e.dataTransfer.types.includes('Files'))return;
  e.preventDefault();dragDepth++;drop.hidden=false;
});
window.addEventListener('dragleave',()=>{if(--dragDepth<=0)resetDrop();});
window.addEventListener('dragover',e=>{e.preventDefault();if(!modal)e.dataTransfer.dropEffect='copy';});
window.addEventListener('drop',e=>{
  e.preventDefault();resetDrop();if(modal||!state)return;
  const files=Array.from(e.dataTransfer.files);
  if(files.length)act('drop','',files);
  else if(e.dataTransfer.getData('text/plain'))openModal('note','',e.dataTransfer.getData('text/plain'));
});
window.addEventListener('blur',resetDrop);
setInterval(tick,1000);
call('boot',{key:UiLanguage.name}).then(r=>{
  appVersion=r.version;inboxFolder=r.inbox;networks=r.networks;network=networks[0]?.id||'';render();$('#loading').hidden=true;
}).catch(e=>{$('#loading').textContent=e.message;});
