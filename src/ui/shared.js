'use strict';
const $=s=>document.querySelector(s);
const $$=s=>Array.from(document.querySelectorAll(s));
const escapeChars={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const h=value=>String(value??'').replace(/[&<>"']/g,c=>escapeChars[c]);
const size=n=>{
  const i=Math.min(4,Math.max(0,Math.floor(Math.log(Math.max(1,n))/Math.log(1024))));
  const v=n/(1024**i);
  return Number(v.toFixed(i===0||v>=100?0:i===3?2:1))+' '+['B','KB','MB','GB','TB'][i];
};
const timeHM=n=>new Date(n).toLocaleTimeString(UiLanguage.name,{hour:'2-digit',minute:'2-digit',hour12:false});
const fmtDate=n=>(new Date(n).toDateString()===new Date().toDateString()?tr("今天"):new Date(n).toLocaleDateString(UiLanguage.name,{month:'numeric',day:'numeric'}))+' '+timeHM(n);
const totalBytes=list=>list.reduce((s,v)=>s+v.bytes,0);
function icon(name,n=18){
  if(!Icons[name])console.error('Icon missing: '+name);
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${Icons[name]||''}</svg>`;
}
const logo=`<svg class="logo" viewBox="0 0 48 48" width="44" height="44" fill="none" aria-hidden="true">
<rect width="48" height="48" rx="14" fill="#073c40"/><circle cx="35.2" cy="12" r="4.2" fill="#ffa06b"/>
<path d="M24 7 8 31Q15 28 24 29Z" fill="#f9f8ee"/><path d="M27 14v16q6-2 13 0z" fill="#8adbc8"/>
<path d="M8 35q3 2.6 8 0t8 0 8 0 8 0" stroke="#fffef5" stroke-width="2.6" stroke-linecap="round"/></svg>`;
const brand=()=>`<div class="brand">${logo}<div><b>${tr("近岸")}</b><span>${isEnglish()?'LOCAL TRANSFER':'NEARPORT'}</span></div></div>`;
const kindInfo={
  web:['PanelsTopLeft',"网页"],site:['FolderCode',"网页文件夹"],folder:['Folder',"文件夹"],archive:['FileArchive',"压缩包"],
  file:['File',"文件"],text:['TextQuote',"文字"],note:['FileText',"文档"],image:['Image',"图片"],video:['Film',"视频"],
  audio:['Music2',"音频"],pdf:['FileText','PDF']
};
function glyph(item,src=''){
  let kind=item.pages?.length&&item.kind==='archive'?'web':item.kind;
  const [name]=kindInfo[kind]||kindInfo.file;
  const canThumb=src&&kind==='image'&&item.bytes<=(36<<20)&&/\.(png|jpe?g|gif|bmp)$/i.test(item.name);
  return `<span class="glyph g-${kind}">${icon(name,22)}${canThumb?`<img alt="" loading="lazy" src="${h(src)}">`:''}</span>`;
}
function itemLabel(f){
  if(f.pages?.length)return (f.kind==='archive'?'ZIP · ':f.kind==='site'?`${tr("文件夹 ·")} `:'')+(f.pages.length>1?f.pages.length+` ${tr("个网页")}`:tr("网页可打开"));
  if(f.kind==='folder')return countLabel(f.count,'个文件','file');
  return tr(kindInfo[f.kind]?.[1]||"文件");
}
function heading(f){
  return f.kind==='text'?f.text.trim().replace(/\s+/g,' ').slice(0,128):f.name;
}
const asPercent=o=>o.status==='done'?100:Math.max(0,Math.min(99,Math.floor(o.complete*100/Math.max(o.total,1))));
function transferProgress(o){
  let n=asPercent(o);
  return `<div class="progress"><div class="flowline"><span>${o.index>=o.list.length?tr("全部收到"):h(o.list[o.index]?.name)}</span><b>${n}%</b></div>
    <div class="groove" role="progressbar" aria-label="${tr("传输进度")}" aria-valuenow="${n}" aria-valuemin="0" aria-valuemax="100"><i style="width:${n}%"></i></div>
    <small>${size(o.complete)} / ${size(o.total)}　·　${o.index} / ${o.list.length} ${tr("份已完成")}</small></div>`;
}
document.addEventListener('error',e=>{if(e.target instanceof HTMLImageElement&&e.target.closest('.glyph'))e.target.remove();},true);
function setBox(el,html){
  if(el._markup!==html){el._markup=html;el.innerHTML=html;}
}
function linkText(t){
  if(!t||!/^https?:\/\/[^\s]+$/i.test(t.trim()))return '';
  try{const u=new URL(t.trim());return u.username||u.password?'':u.href;}catch{return '';}
}
const marine=`<svg class="coast" viewBox="0 0 368 252" xmlns="http://www.w3.org/2000/svg" fill="none" aria-hidden="true">
<defs>
<pattern id="dotfield" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1.7" cy="1.7" r=".85" fill="#92D5BD" opacity=".32"/></pattern>
<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6 6 0" stroke="#75bfae" stroke-width=".65" opacity=".3"/></pattern>
<clipPath id="lights"><circle cx="124" cy="111" r="55"/></clipPath>
</defs>
<path fill="url(#dotfield)" d="M0 0h368v160H0z"/>
<g stroke="#578983" stroke-width=".7"><path d="M39 33h12m-6-6v12m235 6h10m-5-5v10M136 17h6m-3-3v6M314 107h10m-5-5v10"/><circle cx="124" cy="111" r="68" stroke-dasharray="2.7 6"/></g>
<circle cx="124" cy="111" r="55" fill="#ff9a66"/>
<g clip-path="url(#lights)" stroke="#ffdb9f" opacity=".75">${Array.from({length:13},(_,i)=>`<path d="M60 ${111+i*4}h120" stroke-width="${.4+i*.21}"/>`).join('')}</g>
<g fill="#f8f4db"><path d="M54 66q6-8 15 0h27q-14-1-20-5-8-6-15 0-5-1-12 5z" opacity=".88"/>
<path d="M66 87h42q-9-2-12-5-5-4-10 0-4-2-7 2zM154 103h33q-6 0-10-3-4-3-9 0z" opacity=".7"/></g>
<path d="m0 136 24-16 13 5 24-10 13 7 17-3 27 19 20-6 33-25 18 10 18-11 26 25 17-9 17 5 32-23 14 6 29-20 26-10v94H0Z" fill="#34776f"/>
<path d="m0 136 24-16 13 5 24-10 13 7 17-3 27 19 20-6 33-25 18 10 18-11 26 25 17-9 17 5 32-23 14 6 29-20 26-10v94H0Z" fill="url(#hatch)"/>
<path d="M0 130 22 140 49 130 93 147 120 143 155 150 191 125 210 137 239 115 263 138 273 125 303 136 334 118 368 105V174H0Z" fill="#195758"/>
<path d="M0 153H368V250H0Z" fill="#115055"/>
<path d="M0 153H368" stroke="#8BCAB6" stroke-width="1.25"/>
<path d="M0 164h99m18 1h113M31 177h26m100 4h83M40 201h53m48 4h8m112 3h79M8 221h96m145 4h85m-222-37h52m-35-12h39m22-22h94m-4 42h47" stroke="#65a497" opacity=".48"/>
<path d="M84 156h87m-75 3h78m-69 3h27m-31 4h55m-57 4h13m9 0h25m-36 4h30m-38 5h23m5-1h16m-35 6h27m-10 6h17" stroke="#ffb580" stroke-width="1.7" stroke-linecap="round"/>
<path d="M181 166 202 155 214 141 235 137 239 132 255 136 271 132 288 142 302 139 319 148 330 139 368 123V185L326 182 304 171 268 172 223 167Z" fill="#062e34"/>
<path d="m182 165 20-10 12-14 21-4-13 7-6 12-13 2-10 8zm57-33 16 4-12 2-11 13 2-9zm32 0 17 10-13-1-13 6Z" fill="#549184"/>
<path d="M232 136 239 73H258L264 136Z" fill="#fff9dc"/>
<path d="m253 73 5 0 6 63h-9z" fill="#82bbab"/>
<path d="M237 92h23l1 13h-26ZM233 122h29l1 10h-31Z" fill="#e86538"/>
<path d="M248 81v6m-1 23v7" stroke="#073C40" stroke-width="3"/>
<path d="M238 69V53h20v16Z" fill="#f6b27d"/><path d="M242 56h12v11h-12Z" fill="#ffefab"/>
<path d="M236 54 248 44 260 54Z" fill="#fc8252"/><path d="M247.9 46v-9m-9 17v15m6-15v15m7-15v15m6-15v15m-24-7v10h29V62m-30 3h30" stroke="#f6f1d9" stroke-width="1.5"/>
<path d="M232 69H264V74H232Z" fill="#f5eddb"/>
<path d="M239 59 132 24v32l107 8Z" fill="#fff7c7" opacity=".115"/>
<path d="M258 60 346 34v22l-88 8Z" fill="#fff7c7" opacity=".14"/>
<path d="M266 122H287V139H266Z" fill="#f6f1d9"/><path d="m262 123 8-10h14l7 10Z" fill="#ed7946"/><path d="M278 132v7" stroke="#173b39" stroke-width="5"/>
<g stroke="#f9efd4" stroke-linecap="round" stroke-width="1.7"><path d="M151 45q6-1 9 5 3-7 10-7M173 59q4-1 7 3 1-5 7-6M41 104q4 0 6 4 2-5 7-5"/></g>
<g fill="#fffced"><path d="M79 154v37H52Z"/><path d="m83 164 18 27H83Z" fill="#8bd9c1"/><path d="M48 195h59l-10 8H59Z"/></g>
<path d="M39 206h73m-59 4h12m17 0h14m-23 4h12m100-43h69m-33 5h55m43 16h19" stroke="#91d6bf" stroke-linecap="round" opacity=".8"/>
<path d="M125 224C182 241 230 216 211 203s-6-26 38-18 57 28 84 8" stroke="#b2e9d1" stroke-width="1.4" stroke-dasharray="2 6" stroke-linecap="round"/>
<circle cx="124" cy="224" r="3" fill="#ff9c6b"/><circle cx="333" cy="193" r="4" fill="#ff9c6b"/><circle cx="333" cy="193" r="8" stroke="#ff9c6b" stroke-opacity=".55"/>
<path d="M0 226 15 221 32 230 63 235 78 252H0ZM368 216 331 219 314 230 292 230 275 248 229 252H368Z" fill="#083c40"/>
<path d="M0 248h368v4H0Z" fill="#073c40"/>
</svg>`;
