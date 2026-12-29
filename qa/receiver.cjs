'use strict';
// Runs the shipped receiver protocol in an isolated JS environment against the
// locally built test host only. All I/O in these tests is loopback.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {webcrypto}=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
function receiver(inspect){
  const local=async(url,init)=>{
    const u=new URL(url);
    assert.equal(u.hostname,'127.0.0.1');assert.equal(u.pathname,'/channel');
    assert.equal(u.search,'');assert.equal(u.hash,'');assert.equal(init.method,'POST');
    if(inspect)return await inspect(url,init);
    return await fetch(url,init);
  };
  const c=vm.createContext({crypto:webcrypto,TextDecoder,TextEncoder,Blob,URL,AbortController,AbortSignal,console,
    tr:message=>message,setTimeout,clearTimeout,atob,btoa,location:{protocol:'file:'},fetch:local});
  c.self=c.window=c;
  // The wrapper checks typed arrays in its own JavaScript realm.
  vm.runInContext("globalThis.TextEncoder=class extends TextEncoder {encode(s){return new Uint8Array(super.encode(s))}}",c);
  for(const p of ['build/bundle/sodium.js','src/ui/channel.js'])
    vm.runInContext(fs.readFileSync(path.join(root,p),'utf8'),c,{filename:path.basename(p)});
  return vm.runInContext('NearChannel',c);
}
function parseInvite(library,data){
  if(data.startsWith('NP2|'))return library.readInvite(data);
  const url=new URL(data);
  assert.equal(url.protocol,'http:');assert.equal(url.pathname,'/');assert.equal(url.search,'');
  assert.match(url.hash,/^#np2=[\w-]{70}$/);
  return {base:url.origin,...library.unpackTicket(url.hash.slice(5))};
}
async function pending(data,inspect){
  const library=receiver(inspect),invite=parseInvite(library,data);
  assert.ok(invite.base.startsWith('http://127.0.0.1:'));
  const client=await library.make(invite.base,invite.pin);
  const answer=await client.request('request',{key:invite.key});
  assert.equal(answer.digits,undefined);assert.equal(answer.token,undefined);
  assert.ok(answer.ticket);
  return {client,ticket:answer.ticket,call:client.request};
}
module.exports={receiver,pending,parseInvite};
