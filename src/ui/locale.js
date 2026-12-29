'use strict';
// Translation is done at the point where UI labels are rendered. Never scan or
// mutate arbitrary DOM text. Receiver data, user files and QR bytes are opaque.
const UiLanguage=(()=>{
  const remember=location.protocol==='https:'||location.protocol==='file:';
  let chosen;
  if(remember)try{chosen=localStorage.getItem('nearport.ui.language');}catch{}
  if(location.hostname==='127.0.0.1'&&location.hash.startsWith('#local='))chosen=new URLSearchParams(location.hash.slice(1)).get('ui');
  let lang=['en','zh-CN'].includes(chosen)?chosen:/^zh(?:-|$)/i.test(navigator.language)?'zh-CN':'en';
  function apply(){
    document.documentElement.lang=lang;
    document.title=document.getElementById('root')?(lang==='en'?'NearPort':'近岸 · NEARPORT'):
      document.documentElement.dataset.verified==='yes'?(lang==='en'?'NearPort · Offline receiver':'近岸 · 独立接收端'):
      (lang==='en'?'NearPort · Transfer':'近岸 · 收发');
    const loading=document.querySelector('#loading span,#body > .opening');
    if(loading&&lang==='en')loading.lastChild.textContent=document.getElementById('root')?'Opening NearPort':'Connecting to PC';
  }
  apply();
  return {
    get name(){return lang;},
    toggle(){
      lang=lang==='en'?'zh-CN':'en';
      if(remember)try{localStorage.setItem('nearport.ui.language',lang);}catch{}
      apply();return lang;
    }
  };
})();
const isEnglish=()=>UiLanguage.name==='en';
function tr(source){
  return isEnglish()&&Object.hasOwn(English,source)?English[source]:source;
}
function countLabel(count,unit,singular,plural=singular+'s'){
  return count+' '+(isEnglish()?(count===1?singular:plural):unit);
}
function languageButton(){
  const label=isEnglish()?'切换到简体中文':'Switch to English';
  return `<button type="button" class="language" data-act="language" title="${label}" aria-label="${label}" lang="${isEnglish()?'zh-CN':'en'}">${icon('Languages',17)}<span>${isEnglish()?'中文':'EN'}</span></button>`;
}
// Native diagnostics are bounded app-generated messages. A file path in a
// diagnostic is kept verbatim, even when it contains a translatable word.
function statusText(message){
  if(!isEnglish()||!message)return message;
  const src=String(message);
  if(Object.hasOwn(English,src))return English[src];
  const named=/^「([\s\S]+)」已变化，请点更新或重新选择。$/.exec(src);
  if(named)return '“'+named[1]+'” changed. Refresh or select it again.';
  const i=src.lastIndexOf(' · ');
  if(i>=0&&Object.hasOwn(English,src.slice(i+3)))return src.slice(0,i+3)+English[src.slice(i+3)];
  const local=/^发现 (\d+) 个本地素材引用。/.exec(src);
  if(local)return 'Found '+countLabel(Number(local[1]),'','local reference')+'. Use Find assets to include images and scripts.';
  if(src.startsWith('手机可下载清单中的全部文件。'))return tr('手机可下载清单中的全部文件。')+' '+src.slice('手机可下载清单中的全部文件。'.length).replace(/^已略过 (\d+) 个目录或文件。$/,(_,n)=>'Skipped '+countLabel(Number(n),'','entry','entries')+'.');
  if(src.startsWith('只包含清单中的网页和素材。下载时生成 ZIP。'))return tr('只包含清单中的网页和素材。下载时生成 ZIP。')+' '+src.slice('只包含清单中的网页和素材。下载时生成 ZIP。'.length).replace(/^有 (\d+) 个引用未能带上。$/,(_,n)=>countLabel(Number(n),'','reference')+' missing.');
  return src;
}
