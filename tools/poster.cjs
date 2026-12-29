'use strict';
// Original poster artwork, typeset from local fonts. No personal settings or screenshots.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../node_modules/playwright');
const out=path.resolve(__dirname,'../build/share');
fs.mkdirSync(out,{recursive:true});
const sea='#073f41',chalk='#fbf4e2',sunset='#f87645',salmon='#ff9b61';
const many=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const ticks=(n,x,y)=>many(n,(i)=>`<path d="M${x+i*15} ${y}v${i%10===0?-21:i%5===0?-14:-7}" stroke="#34726a" stroke-opacity="${i%10===0?.8:.47}" stroke-width="2"/>`);
const line=(x,y,w,t,c,o=1)=>`<path d="M${x} ${y}h${w}" stroke="${c}" stroke-width="${t}" stroke-opacity="${o}" stroke-linecap="round"/>`;
const markers=`<path id="cross" d="M-11 0h22M0-11v22" stroke="#579989" stroke-width="2"/>
<path id="bird" d="M0 4Q13 0 22 13Q29 0 43 0" fill="none" stroke="#fff2c8" stroke-width="4" stroke-linecap="round"/>
<pattern id="dots" width="34" height="34" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.6" fill="#9fd5b9" opacity=".26"/></pattern>
<pattern id="lines" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0 9 9 0" stroke="#b6dcc4" stroke-width="1.3" opacity=".48"/></pattern>`;
const art=`<svg width="1440" height="744" viewBox="0 0 1440 744" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>${markers}
 <clipPath id="display"><rect x="154" y="119" width="821" height="459" rx="10"/></clipPath>
 <clipPath id="sunset"><circle cx="413" cy="349" r="164"/></clipPath>
 <clipPath id="glass"><rect x="934" y="62" width="326" height="584" rx="51"/></clipPath>
</defs>
<g opacity=".6" stroke="#8bb4a3" stroke-width="2">
 <path d="M44 598H1402M142 54h1114" stroke-dasharray="4 13"/>
 <path d="M69 521A481 481 0 0 1 755 78M706 340A336 336 0 0 1 1343 204" stroke-dasharray="8 18"/>
 <path d="M85 350v-80m-15 20h30M1316 489h67m-37-37v70"/>
</g>
<circle cx="80" cy="228" r="5" fill="#dc6237"/>
<path d="M103 661Q499 634 1290 674Q1386 687 1241 699L285 695Q21 696 103 661Z" fill="#d5decb"/>
<rect x="127" y="89" width="875" height="535" rx="33" stroke="#052f32" stroke-width="7" fill="#0d4545"/>
<rect x="137" y="98" width="854" height="516" rx="25" stroke="#95bcaa" stroke-width="2" opacity=".5"/>
<circle cx="564" cy="108" r="4" fill="#c4dbba"/>
<g clip-path="url(#display)">
 <rect x="145" y="116" width="850" height="490" fill="#0c5050"/>
 <path fill="url(#dots)" d="M134 102H1010V454H134Z"/>
 <circle cx="413" cy="349" r="203" stroke="#a8d7b6" opacity=".5" stroke-width="2.3" stroke-dasharray="4 13"/>
 <circle cx="413" cy="349" r="164" fill="${salmon}"/>
 <g clip-path="url(#sunset)">${many(20,i=>line(234,318+i*7.7,375,1+i*.25,'#ffe0a4',.78))}</g>
 <g fill="#f7eac6" opacity=".9">
  <path d="M207 266Q232 260 246 253Q269 241 281 254Q304 251 318 265Z"/>
  <path d="M438 248Q471 242 479 231Q491 220 508 233Q527 225 548 240L573 248Z"/>
  <path d="M508 271Q548 264 587 271Z"/>
 </g>
 <use href="#cross" x="212" y="192"/><use href="#cross" x="631" y="307"/>
 <use href="#bird" x="605" y="176"/><use href="#bird" x="649" y="206"/><use href="#bird" transform="translate(575 217) scale(.63)"/>
 <path d="M102 378L173 316L219 337L288 310L352 365L416 384L485 374L581 312L617 328L712 270L753 294L826 232L952 290L997 257V470H120Z" fill="#478a78"/>
 <path d="M219 337L288 310L352 365L416 384L485 374L581 312L617 328L712 270L753 294L826 232L952 290L997 257V470H198Z" fill="url(#lines)"/>
 <path d="M143 328L222 362L270 350L304 383L356 380L417 395L488 392L596 345L661 369L708 331L745 325L777 302L823 315L894 269L993 343V440H133Z" fill="#1c6760"/>
 <path d="M139 381L219 404L302 400L376 421L536 409L611 380L702 409L808 352L843 366L907 329L990 355V429H144Z" fill="#064142"/>
 <path d="M116 424H983V611H116Z" fill="#16615e"/>
 ${line(117,424,877,3,'#b2d6b7')}
 ${many(31,i=>line(156+(i*121)%737,435+((i*31)%138),27+(i*47)%116,i%3===0?2.6:1.5,'#90c3ad',.54))}
 ${many(12,i=>line(307+i*6+(i%3)*12,433+i*9,214-i*15,3+(i%4),i%3===1?'#ffe2a9':'#ffae77',.98))}
 <path d="M150 504 194 496 258 540 308 552 347 590H140Z" fill="#0a4141"/>
 <g transform="translate(462 272)">
  <path d="M128 0V221" stroke="#fff4d1" stroke-width="6"/>
  <path d="M127 5 65 20 127 34Z" fill="#f77348"/>
  <path d="M113 43Q76 134 4 205Q47 194 113 204Z" fill="#fff0c7"/>
  <path d="M143 27 238 205Q186 187 143 204Z" fill="#9be0c2"/>
  <path d="M73 113 113 43V101Z" fill="#ffe8b2"/>
  <path d="M-8 220H260L215 252H37Z" fill="#fff1cd"/>
  <path d="M12 235H238L203 263H53Z" fill="#063839"/>
  <path d="M39 230H188" stroke="#e87343" stroke-width="6"/>
  <path d="M-18 265H214M34 277H139" stroke="#a5d9c0" stroke-width="4" stroke-linecap="round"/>
 </g>
</g>
<path d="M71 615H1058L1049 649Q1040 667 1012 667H142Q90 667 71 636Z" fill="#aecfb7" stroke="#052f32" stroke-width="7" stroke-linejoin="round"/>
<path d="M458 617H665Q664 639 634 639H486Q458 639 458 617Z" fill="#477f70"/>
<path d="M86 635H434M690 635H1003" stroke="#f3eac8" stroke-width="4"/>
<g transform="rotate(6 1097 352)">
 <path d="M897 174v40m0 21v55m388-76v78" stroke="#062e31" stroke-width="12" stroke-linecap="round"/>
 <rect x="907" y="44" width="373" height="638" rx="71" fill="#2d6661" stroke="#082f35" stroke-width="8"/>
 <rect x="916" y="38" width="365" height="628" rx="69" fill="#073c40" stroke="#082f35" stroke-width="6"/>
 <rect x="927" y="55" width="340" height="599" rx="58" stroke="#83b7a5" stroke-width="2"/>
 <g clip-path="url(#glass)">
  <rect x="934" y="62" width="326" height="595" fill="#155d58"/>
  <path d="M900 50H1290V424H900Z" fill="url(#dots)"/>
  <path d="M887 309 1012 180 1229 164 1293 215V436H908Z" fill="none" stroke="#81b2a1" stroke-width="2" stroke-dasharray="3 14"/>
  <circle cx="1118" cy="233" r="119" fill="none" stroke="#aad1bb" opacity=".68" stroke-dasharray="4 11" stroke-width="2"/>
  <path d="m1107 221-186-80v79l193 16Zm18 0 161-76v73l-156 17Z" fill="#ffe4a4" opacity=".22"/>
  <use href="#bird" transform="translate(977 250) scale(.8)"/><use href="#bird" transform="translate(1016 278) scale(.5)"/>
  <use href="#cross" x="1221" y="305"/>
  <path d="M909 397 972 342 1028 365 1096 325 1167 338 1279 265V496H908Z" fill="#579886"/>
  <path d="M909 397 972 342 1028 365 1096 325 1167 338 1279 265V496H908Z" fill="url(#lines)"/>
  <path d="M907 359 998 399 1085 380 1158 361 1189 378 1286 305V487H909Z" fill="#286e65"/>
  <path d="M912 409H1297V680H903Z" fill="#135654"/>
  ${line(928,409,350,3,'#b9d9b4')}
  ${many(23,i=>line(920+(i*89)%304,430+((i*31)%196),20+(i*29)%100,2,'#90c9b2',.59))}
  <path d="M957 441 1035 390 1081 379 1110 386 1167 381 1214 396 1298 360 1303 459 1234 467 1162 446 1094 462Z" fill="#082f38"/>
  <path d="M962 440 1035 390 1081 379 1061 393 1030 403 1018 424Z" fill="#76ae9a"/>
  <path d="M1075 389 1094 246H1143L1160 388Z" fill="#fff5d1"/>
  <path d="M1131 246 1143 246 1160 388 1139 388Z" fill="#a0cbb0"/>
  <path d="M1088 284H1148L1151 311H1085ZM1081 350H1155L1158 373H1078Z" fill="${sunset}"/>
  <path d="M1116 258v15m0 48v17" stroke="#073c40" stroke-width="8"/>
  <path d="M1097 209H1138V238H1097Z" fill="#ffc679"/>
  <path d="M1107 210H1128V235H1107Z" fill="#fff8b2"/>
  <path d="M1118 162v23m-21 23v30m42-30v30m-55-11v18h68v-18m-68 5h68" stroke="#fff5d1" stroke-width="3"/>
  <path d="M1084 209 1118 178 1151 209Z" fill="#ff8452"/>
  <path d="M1081 238H1154V248H1081Z" fill="#fff1c6"/>
  <path d="M1165 356H1205V389H1165Z" fill="#ffe9be"/>
  <path d="M1161 360 1172 342H1199L1209 360Z" fill="#f67344"/>
  <path d="M1191 373v17" stroke="#073c40" stroke-width="10"/>
  <path d="M891 607 984 596 1029 642H1253L1266 581 1300 593V686H904Z" fill="#083d40"/>
 </g>
 <rect x="1038" y="76" width="119" height="26" rx="13" fill="#092f33"/>
 <path d="M1044 624h103" stroke="#fbf3d9" stroke-width="7" stroke-linecap="round"/>
</g>
<path d="M746 463C844 496 912 385 857 350C794 310 718 397 852 468S1021 520 1114 529" stroke="#ffefa9" stroke-width="5" stroke-linecap="round" stroke-dasharray="7 15"/>
<circle cx="746" cy="463" r="8" fill="#ff9b61"/>
<circle cx="1118" cy="529" r="26" stroke="#ffb17a" stroke-width="3"/>
<circle cx="1118" cy="529" r="12" fill="#fa8655"/>
<g transform="translate(812 419) rotate(28)">
<rect x="-52" y="-35" width="104" height="70" rx="7" stroke="#093638" stroke-width="5" fill="#ffeabd"/>
<path d="M-50-30 0 9 50-30M-50 32l35-32m65 32L15 0" stroke="#b24b25" stroke-width="4" stroke-linejoin="round"/>
</g>
</svg>`;

const logo=`<svg viewBox="0 0 76 76" width="76" height="76" fill="none"><rect width="76" height="76" rx="21" fill="#073c40"/><path d="M38 11 12 50Q25 45 38 46Z" fill="#fff5d9"/><path d="M43 22 63 48Q52 45 43 47Z" fill="#98dbb9"/><circle cx="56" cy="19" r="7" fill="#ff9a64"/><path d="M13 55q7 5 14 0t13 0 12 0 12 0" stroke="#fff5d9" stroke-width="4" stroke-linecap="round"/></svg>`;
const stepsCN=[
 ['打开近岸','解压后双击「NearPort.exe」。<br>两台设备连上同一个可信 Wi-Fi。'],
 ['拖入文件','电脑点「扫码发送」，手机相机扫码。<br>打开链接，自动建立加密连接。'],
 ['核对数字','六位数字一致，在电脑上允许连接。<br>现在可以预览、下载或发回文件了。']
];
const stepsEN=[
 ['Get ready','Unzip and open NearPort.exe.<br>Join the same trusted Wi-Fi on both devices.'],
 ['Scan the QR','Drop files and click Send by QR.<br>Scan with your phone and open the link.'],
 ['Compare','Check all six digits and allow on the PC.<br>Preview, save or send files back.']
];
const makeHTML=en=>`<!doctype html><html lang="${en?'en':'zh-CN'}"><head><meta charset="utf-8">
<style>

*{box-sizing:border-box}html,body,h1,h2,p{margin:0}
body{position:relative;width:1440px;height:1920px;background:${chalk};color:${sea};overflow:hidden;font:40px "Microsoft YaHei UI","Microsoft YaHei",sans-serif;text-rendering:geometricPrecision}
.logo,.logo div,header,.title-row,.step,footer{display:flex;align-items:center}
header{position:absolute;left:84px;right:84px;top:58px;justify-content:space-between}
.logo{gap:20px}.logo div{gap:17px}
.logo b{font-size:58px;letter-spacing:.08em;line-height:1.2}
.logo small{font:600 36px Bahnschrift,Arial,sans-serif;letter-spacing:.087em}
.spec{text-align:right;font:27px Consolas,monospace;letter-spacing:.035em;display:flex;align-items:center;gap:24px}
.spec i{width:12px;height:12px;border-radius:50%;background:#df6e40}
.ticks{position:absolute;left:85px;top:152px;line-height:0}
main{position:absolute;left:80px;right:63px;top:212px}
h1{font-weight:900;font-size:115px;letter-spacing:.028em;line-height:1.3;white-space:nowrap}
.lede{font-size:41px;color:#245956;letter-spacing:.012em;margin-top:7px;line-height:1.55;white-space:nowrap}
.picture{position:absolute;top:442px;left:0}
.steps{position:absolute;left:85px;right:85px;top:1188px}
.step{min-height:172px;gap:42px;border-top:2px solid #88a596;position:relative}
.num{display:block;font:700 72px Bahnschrift,Arial,sans-serif;letter-spacing:.012em;min-width:98px;line-height:1;color:#ca552b}
h2{font-size:52px;line-height:1.15;font-weight:700;width:337px;flex:none;letter-spacing:.028em}
.step p{font-size:36.5px;line-height:1.67;color:#184c49;letter-spacing:.015em}
footer{position:absolute;bottom:0;left:0;width:100%;min-height:198px;padding:36px 85px;background:#073e40;color:#fff3d8;justify-content:space-between}
footer b{font-size:39px;letter-spacing:.02em;font-weight:600}
footer p{font-size:30px;line-height:1.6;color:#c4e9d7;margin-top:9px}
footer .tag{font:80px Bahnschrift,Arial,sans-serif;letter-spacing:.04em;color:#9edcc5;display:flex;align-items:center;gap:16px}
footer i{display:block;height:56px;width:2px;background:#559c87}
.texture{pointer-events:none;position:absolute;inset:0;opacity:.135;mix-blend-mode:multiply}
html[lang=en] body{font-family:"Segoe UI",Arial,sans-serif}
html[lang=en] .logo b{letter-spacing:-.035em}
html[lang=en] .logo small{font-size:26px;letter-spacing:.1em}
html[lang=en] h1{font-size:109px;letter-spacing:-.055em;line-height:1.32}
html[lang=en] .lede{font-size:39px;letter-spacing:0}
html[lang=en] h2{font-size:51px;letter-spacing:-.03em;width:303px}
html[lang=en] .step p{font-size:36px;letter-spacing:0;line-height:1.52}
html[lang=en] footer b{font-size:37px;letter-spacing:0}
html[lang=en] footer p{font-size:29px}
</style></head>
<body>
<header><div class="logo">${logo}<div><b>${en?'NearPort':'近岸'}</b><small>${en?'LOCAL TRANSFER':'NEARPORT'}</small></div></div>
<div class="spec">WINDOWS x64 <i></i> v2.1.0</div></header>
<svg class="ticks" width="1270" height="32"><path d="M0 24h1270" stroke="#87a796" stroke-width="2"/>${ticks(85,3,24)}</svg>
<main><h1>${en?'Send files with a QR code':'电脑和手机，扫码加密'}</h1>
<p class="lede">${en?'Encrypted transfers over Wi-Fi. No phone app or account.':'手机免装应用，扫码就能传照片、文字和文件，双向加密。'}</p></main>
<div class="picture">${art}</div>
<section class="steps">${(en?stepsEN:stepsCN).map(([head,detail],i)=>`<div class="step"><span class="num">0${i+1}</span><h2>${head}</h2><p>${detail}</p></div>`).join('')}</section>
<footer><div><b>${en?'To send files back, tap Send to PC on your phone.':'手机传电脑？点手机底部的「发到电脑」。'}</b><p>${en?'Trusted Wi-Fi only. The first page loads over HTTP.':'仅限可信网络　·　初始网页由 HTTP 加载，勿传敏感内容。'}</p></div><div class="tag"><svg width="171" height="84" viewBox="0 0 171 84" fill="none"><g stroke="#9edcc5" stroke-width="5" stroke-linecap="round">${many(3,i=>`<path d="M7 ${23+21*i}q14 10 27 0t27 0 27 0 27 0 27 0 22 0"/>`)}</g><circle cx="91" cy="14" r="11" fill="#ff9b61"/></svg></div></footer>
<svg class="texture" width="1440" height="1920"><filter id="grain"><feTurbulence baseFrequency=".41" type="fractalNoise" numOctaves="3" seed="7" stitchTiles="stitch"/></filter><rect width="1440" height="1920" filter="url(#grain)" opacity=".84"/></svg>
</body></html>`;
(async()=>{
 const browser=await chromium.launch({executablePath:path.join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe'),headless:true,args:['--no-first-run','--disable-background-networking','--disable-sync','--mute-audio']});
 try{
   for(const en of [true,false])for(const scale of [1,0.5]){
     const filename=(en?'Quickstart-en':'Quickstart-zh-CN')+(scale===1?'':'-preview')+'.png';
     const page=await browser.newPage({viewport:{width:1440,height:1920},deviceScaleFactor:scale});
     await page.route('**/*',r=>r.abort());
     await page.setContent(makeHTML(en));await page.evaluate(()=>document.fonts.ready);
     const status=await page.evaluate(()=>{
       const box=q=>document.querySelector(q).getBoundingClientRect();
       const bounds=Array.from(document.querySelectorAll('h1,h2,p,b,small,span,.spec')).map(el=>[el.getBoundingClientRect().right,el.getBoundingClientRect().bottom,el.scrollWidth-el.clientWidth]);
       return {maxOverflow:Math.max(...bounds.map(x=>x[2])),right:Math.max(...bounds.map(x=>x[0])),leadGap:box('.picture').top-box('main').bottom,lastGap:box('footer').top-box('.steps').bottom,webfonts:document.fonts.check('72px Bahnschrift')&&document.fonts.check('27px Consolas')};
     });
     console.log(status);
     await page.screenshot({path:path.join(out,filename)});await page.close();
     assert.ok(status.webfonts&&status.maxOverflow<=2&&status.right<=1406&&status.leadGap>=0&&status.lastGap>=0);
   }
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
