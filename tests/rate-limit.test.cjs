'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createApp}=require('../lib/backend.cjs');

async function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'campus-rate-test-'));
 const opts={dataDir:path.join(dir,'data'),configFile:path.join(dir,'config.json'),boardFile:path.join(dir,'data','campus-board.json')};
 const app=createApp(opts);
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true})});
 let cookie='';
 async function request(route,body){
  const res=await fetch(base+'/api/'+route,{method:body!==undefined?'POST':'GET',headers:{...(body!==undefined?{'Content-Type':'application/json','X-Campus-Client':'1'}:{}),Cookie:cookie},body:body!==undefined?JSON.stringify(body):undefined});
  if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
  const data=await res.json();
  return {status:res.status,...data};
 }
 return {request};
}

test('repeated互助提问不被频率限制',async t=>{
 const {request}=await setup(t);
 await request('state');
 for(let i=0;i<80;i++){
  const r=await request('board/ask',{question:'有没有人代取快递'});
  assert.equal(r.status,200);
 }
});

test('repeated登录失败不被频率限制',async t=>{
 const {request}=await setup(t);
 await request('state');
 for(let i=0;i<25;i++){
  const r=await request('auth/login',{studentId:'20250031',password:'wrong-pass'});
  assert.equal(r.status,401);
 }
 const other=await request('auth/login',{studentId:'20250032',password:'wrong-pass'});
 assert.equal(other.status,401);
});
