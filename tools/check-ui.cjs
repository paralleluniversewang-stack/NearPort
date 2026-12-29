'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const ui=path.resolve(__dirname,'../src/ui');
const read=name=>fs.readFileSync(path.join(ui,name),'utf8');
const ctx=vm.createContext({});
vm.runInContext(read('strings.js'),ctx);
const dict=vm.runInContext('English',ctx);
const keys=new Set();
for(const name of fs.readdirSync(ui).filter(x=>x.endsWith('.js'))){
  const code=read(name);
  new vm.Script(code,{filename:name});
  if(name==='strings.js')continue;
  for(const [,literal] of code.matchAll(/\btr\((("(?:[^"\\]|\\.)*")|('(?:[^'\\]|\\.)*'))\)/g)){
    const key=vm.runInNewContext(literal,{},{timeout:1000});
    keys.add(key);assert.ok(Object.hasOwn(dict,key),name+' needs a translation for '+key);
  }
}
for(const [key,value] of Object.entries(dict)){
  assert.ok(typeof value==='string'&&value.trim(),'Empty translation '+key);
  assert.doesNotMatch(value,/[<>\u3400-\u9fff]/,'Unexpected markup or untranslated label '+key);
}
assert.ok(keys.size>300);
for(const language of ['en-US','zh-CN','zh-TW','fr-FR']){
  const env=vm.createContext({location:{protocol:'http:',hostname:'127.0.0.1',hash:''},URLSearchParams,
    navigator:{language},document:{documentElement:{dataset:{}},getElementById(){},querySelector(){}}});
  vm.runInContext(read('strings.js')+'\n'+read('locale.js'),env);
  const zh=language.startsWith('zh');
  assert.equal(vm.runInContext('tr("扫码发送")',env),zh?'扫码发送':'Send by QR');
  vm.runInContext('UiLanguage.toggle()',env);
  assert.equal(vm.runInContext('tr("扫码发送")',env),zh?'Send by QR':'扫码发送');
  assert.equal(vm.runInContext('statusText("原名 近岸.txt")',env),'原名 近岸.txt');
}
console.log(keys.size+' UI message keys checked. Locale detection and switching passed.');
