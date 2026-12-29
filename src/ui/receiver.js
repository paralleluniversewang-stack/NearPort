'use strict';
// This module and jsQR ship only in the self-contained receiver.
const LocalReader=(()=>{
  let stream=null,round=0;
  function stop(){
    round++;if(stream)for(const t of stream.getTracks())t.stop();
    stream=null;
  }
  function decode(image,w,h){
    const size=Math.min(1,1280/Math.max(w,h));
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(w*size);canvas.height=Math.round(h*size);
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const pixels=context.getImageData(0,0,canvas.width,canvas.height);
    return jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'})?.data||'';
  }
  function show(message=''){
    stop();
    if(!['file:','https:','content:'].includes(location.protocol)){
      landing(`<h1>${tr("请从可信位置打开")}</h1><p>${tr("使用从近岸导出的独立接收端文件，或使用自己信任的 HTTPS 来源。此页面不会在普通 HTTP 站点上运行。")}</p>`);
      return;
    }
    landing(`<div class="independent">
      <span class="microseal">NEARPORT　/　2.1</span>
      <h1>${tr("独立接收端")}</h1><p>${tr("在电脑的「安全选项」选择独立接收端，")}<br>${tr("用这里的相机扫描电脑上的邀请。")}</p>
      <div id="scan-zone" hidden><video muted playsinline id="camera"></video><button id="scan-stop" class="m-btn secondary full">${tr("关闭相机")}</button></div>
      <button id="scan-go" class="m-btn primary full">${icon('QrCode',20)}${tr("扫描邀请")}</button>
      <button id="scan-file" class="m-btn secondary full">${tr("从图片识别")}</button>
      <input hidden id="qr-file" type="file" accept="image/*">
      <details id="paste-pair"><summary>${tr("粘贴完整邀请")}</summary>
        <form id="from-trusted" autocomplete="off">
          <textarea id="invitation" placeholder="NP2|…" maxlength="180" aria-label="${tr("完整邀请")}" autocapitalize="off" spellcheck="false"></textarea>
          <button type="submit" class="m-btn primary full">${tr("连接这台电脑")}</button>
        </form>
      </details><div class="problem" role="status" id="scan-msg">${h(statusText(message))}</div>
      <small>${tr("无需账号，图片只在本机识别。请核对接收端来源，勿将邀请交给他人。")}</small>
    </div>`);
    const report=msg=>{if($('#scan-msg'))$('#scan-msg').textContent=msg;};
    function halt(){stop();if($('#scan-zone')){$('#scan-zone').hidden=true;$('#scan-go').hidden=false;}}
    async function join(data){
      let invite;
      try{invite=NearChannel.readInvite(data);}catch(e){report(e.message);return;}
      halt();
      await requestPair(invite.key,invite.pin,invite.base);
    }
    $('#from-trusted').addEventListener('submit',e=>{e.preventDefault();join($('#invitation').value);});
    $('#scan-file').onclick=()=>$('#qr-file').click();
    $('#scan-stop').onclick=halt;
    $('#qr-file').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      halt();
      if(file.size>20*1024*1024){report(tr("请使用小于 20 MB 的二维码图片。"));return;}
      const url=URL.createObjectURL(file);
      try{
        const photo=new Image();photo.src=url;await photo.decode();
        const raw=decode(photo,photo.naturalWidth,photo.naturalHeight);
        if(raw)await join(raw);else report(tr("没有识别出二维码，请用清晰、完整的照片重试。"));
      }catch{report(tr("无法读取图片，请使用清晰的二维码截图。"));}
      finally{URL.revokeObjectURL(url);}
    };
    $('#scan-go').onclick=async()=>{
      halt();report('');
      const id=round;
      try{
        const video=$('#camera');
        if(!navigator.mediaDevices?.getUserMedia)throw Error();
        const src=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280}}});
        if(id!==round){for(const t of src.getTracks())t.stop();return;}
        stream=src;$('#scan-zone').hidden=false;$('#scan-go').hidden=true;
        video.srcObject=stream;await video.play();
        async function scan(){
          if(id!==round)return;
          if(video.videoWidth){
            const raw=decode(video,video.videoWidth,video.videoHeight);
            if(raw){halt();await join(raw);return;}
          }
          if(id===round)setTimeout(scan,150);
        }
        await scan();
      }catch{if(id===round){halt();report(tr("此浏览器无法使用相机，可以从图片识别，或粘贴电脑上的完整邀请。"));}}
    };
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)halt();},{once:true});
  }
  window.addEventListener('pagehide',stop);
  return {show,stop};
})();
