import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateVAPIDKeys } from 'web-push';

const root = new URL('../',import.meta.url);
const wrangler = new URL('../node_modules/wrangler/bin/wrangler.js',import.meta.url).pathname;
const ownerCode = 'local-integration-test-owner-code';
const password = 'local-integration-password';
const stagingPassword = 'local-integration-staging-password';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XgjQAAAAASUVORK5CYII=';
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));

async function startWorker(gate='local'){
 const directory = await mkdtemp(join(tmpdir(),'familyhood-worker-'));
 const env = {...process.env,WRANGLER_SEND_METRICS:'false',XDG_CONFIG_HOME:join(directory,'config'),WRANGLER_LOG_PATH:join(directory,'logs')};
 const listener = net.createServer().listen(0,'127.0.0.1');
 await once(listener,'listening');
 const port = listener.address().port;
 await new Promise(resolve=>listener.close(resolve));
 const keys=generateVAPIDKeys();
 const bindings=[
  'FAMILYHOOD_GATE:'+gate,'FAMILYHOOD_DEMO:1','FAMILYHOOD_OWNER_INVITE:'+ownerCode,
  'FAMILYHOOD_VAPID_PUBLIC:'+keys.publicKey,'FAMILYHOOD_VAPID_PRIVATE:'+keys.privateKey,
  'FAMILYHOOD_PUSH_CONTACT:mailto:push-test@example.com','FAMILYHOOD_STAGING_PASSWORD:'+stagingPassword,
 ];
 const execute = (...args) => execFileSync(process.execPath,[wrangler,...args,'--local','--persist-to',directory],{cwd:root,env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
 let server, logs='';
 const close=async()=>{
  if(server&&server.exitCode===null&&server.signalCode===null){
   server.kill('SIGTERM');
   await once(server,'exit');
  }
  await rm(directory,{recursive:true,force:true});
 };
 try{
  execute('d1','migrations','apply','DB');
  server=spawn(process.execPath,[wrangler,'dev','--local','--test-scheduled','--ip','127.0.0.1','--port',String(port),'--persist-to',directory,
   ...bindings.flatMap(binding=>['--var',binding])],{cwd:root,env,stdio:['ignore','pipe','pipe']});
  for(const stream of [server.stdout,server.stderr])stream.on('data',chunk=>{logs+=chunk;});
  const base='http://127.0.0.1:'+port;
  for(let i=0;i<120;i++){
   try{await fetch(base+'/api/session', {signal:AbortSignal.timeout(500)});return {base,close,execute,keys};}catch{}
   if(server.exitCode!==null)break;
   await wait(100);
  }
  throw Error('Local Worker did not start.\n'+logs);
 }catch(error){await close();throw error;}
}
function client(base, authHeader){
 let cookie='';
 return async (path,body,expected=200,headers={},method)=>{
  const response=await fetch(base+path,{
   method:method||(body===undefined?'GET':'POST'),
   headers:{...(cookie?{Cookie:cookie}:{}),...(authHeader?{Authorization:authHeader}:{}),
    ...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},
   ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const next=response.headers.get('Set-Cookie');
  if(next)cookie=next.split(';')[0];
  const type=response.headers.get('Content-Type')||'';
  const result=type.includes('application/json')&&response.status!==304?await response.json():await response.arrayBuffer();
  if(expected!==null)assert.equal(response.status,expected,path+' '+JSON.stringify(result));
  return {result,response};
 };
}
test('Worker supports private family workflows with isolated D1 and R2',async t=>{
 const runtime=await startWorker();
 t.after(runtime.close);
 const {base,execute,keys}=runtime;
 const owner=client(base), guest=client(base), outsider=client(base), anonymous=client(base);
 for(const asset of ['/','/manifest.webmanifest','/sw.js','/art/missy.png'])await anonymous(asset);
 assert.equal((await anonymous('/api/session')).result.pushKey,keys.publicKey);
 const credentials=email=>({email,password,name:email.split('@')[0]});
 await owner('/api/auth',{...credentials('owner@example.com'),invite:ownerCode});
 const session=(await owner('/api/session')).result;
 const circle=session.circles[0].id;
 const route='/api/circles/'+circle;
 await anonymous('/api/auth',{...credentials('intruder@example.com'),invite:ownerCode},403);
 await anonymous(route,undefined,401);
 await anonymous('/api/demo',{});
 await anonymous(route,undefined,404);
 for(const [browser,email] of [[guest,'guest@example.com'],[outsider,'third@example.com']]){
  const {code}= (await owner(route+'/invite',{email})).result;
  await anonymous('/api/auth',{...credentials('wrong@example.com'),invite:code},403);
  const [first,second]=await Promise.all([browser('/api/auth',{...credentials(email),invite:code},null),anonymous('/api/auth',{...credentials(email),invite:code},null)]);
  assert.deepEqual([first.response.status,second.response.status].sort((a,b)=>a-b),[200,403]);
  await browser('/api/auth',credentials(email));
 }
 const guestId=(await guest('/api/session')).result.user.id;
 const write=async (client,kind,fields,code=200)=>(await client(route+'/items',{kind,...fields},code)).result;
 const list=async (client,kind)=>(await client(route)).result.items.filter(item=>item.kind===kind);
 const initial=await guest(route);
 await guest(route,undefined,304,{'If-None-Match':initial.response.headers.get('ETag')});
 await owner(route+'/items',{kind:'suggestion',text:'Unauthorized'},403,{'Origin':'https://cross-site.example'});
 await write(owner,'suggestion',{text:'Christmas quilts'});
 await write(owner,'interest',{key:'Christmas quilts'});
 await write(owner,'vote',{key:'location',values:['Atlanta, Georgia']});
 await write(owner,'vote',{key:'location',values:['Munford, Alabama']});
 assert.deepEqual((await list(guest,'vote'))[0].values,['Munford, Alabama']);
 await guest(route,undefined,200,{'If-None-Match':initial.response.headers.get('ETag')});
 await write(guest,'settings',{key:'budget',value:'30'},403);
 await write(owner,'settings',{key:'coordinator',value:guestId});
 await write(guest,'settings',{key:'budget',value:'30'});
 await write(owner,'decision',{key:'availability',value:'2026-12-25'});
 await write(owner,'task',{text:'Desserts'});
 await write(owner,'claim',{key:'Desserts',assignee:guestId});
 await write(guest,'claim',{key:'Desserts',remove:true});
 assert.equal((await list(owner,'claim')).length,0);
 const thread=(await write(owner,'thread',{text:'Gift surprise',value:'Surprise Party',members:[guestId]})).id;
 await write(guest,'message',{key:'Surprise Party',thread,text:'A private birthday idea'});
 assert.equal((await list(owner,'message')).length,1);
 assert.equal((await list(outsider,'thread')).length,0);
 assert.equal((await list(outsider,'message')).length,0);
 await write(outsider,'message',{key:'Surprise Party',thread,text:'Unauthorized'},404);
 await write(owner,'thread',{id:thread,text:'Widen access',value:'Surprise Party',members:[guestId]},403);
 const post=(await write(owner,'feed',{text:'Limited photo',value:'Update',audience:[guestId],media:png})).id;
 const asset=(await list(guest,'feed'))[0].media.url;
 const {result:photo}=await guest(asset);
 assert.deepEqual(Buffer.from(photo),Buffer.from(png.split(',')[1],'base64'));
 const partial=await guest(asset,undefined,206,{Range:'bytes=0-7'});
 assert.equal(partial.result.byteLength,8);
 assert.equal(partial.response.headers.get('Cache-Control'),'private, no-store');
 await guest(asset,undefined,416,{Range:'bytes=999-1000'});
 await outsider(asset,undefined,404);
 await write(guest,'comment',{source:post,text:'Wonderful'});
 await write(guest,'reaction',{source:post});
 await write(owner,'pin',{source:post});
 await write(guest,'memory',{text:'Saved photo',source:post,value:'Family Albums'});
 assert.equal((await list(owner,'memory')).length,1);
 assert.equal((await list(outsider,'memory')).length,0);
 await write(guest,'response',{key:'Family Chat',values:['In','Can drive']});
 assert.deepEqual((await list(owner,'response'))[0].values,['In','Can drive']);
 const match=(await write(owner,'match',{text:'Ride request',recipient:guestId})).id;
 await write(owner,'match',{id:match,accepted:true},403);
 await write(guest,'match',{id:match,accepted:true});
 assert.equal((await list(owner,'match'))[0].accepted,true);
 const project=(await write(owner,'venture',{text:'Build family album',audience:[guestId]})).id;
 await write(guest,'pledge',{source:project,text:'Two hours',value:'Time'});
 await write(guest,'project-message',{source:project,text:'I can scan photos'});
 assert.equal((await list(outsider,'project-message')).length,0);
 await write(owner,'opportunity',{text:'Community workshop',key:'2026-12-20',value:'https://example.com/workshop'});
 await owner('/api/missy/usage',{feature:'suggestion'});
 await owner('/api/push',{subscription:{endpoint:'https://example.com/push',keys:{}}},400);
 await owner('/api/push',{subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/local-test',keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}}});
 await write(owner,'reminder',{key:'integration-reminder',text:'Check planning',value:new Date().toISOString().slice(0,10)});
 await owner('/__scheduled?cron='+encodeURIComponent('*/5 * * * *'));
 const counters=execute('d1','execute','DB','--command',
  'SELECT (SELECT COUNT(*) FROM reminder_runs) AS reminders, (SELECT SUM(calls) FROM missy_usage) AS missy','--json');
 assert.match(counters,/"reminders":\s*1/);
 assert.match(counters,/"missy":\s*1/);
 await guest('/api/logout',{});
 await guest(route,undefined,401);
 await guest('/api/auth',credentials('guest@example.com'));
 assert.equal((await list(guest,'response')).length,1);
});

test('staging gate protects the app shell, service worker and APIs',async t=>{
 const runtime=await startWorker('required');
 t.after(runtime.close);
 const anonymous=client(runtime.base);
 const authHeader='Basic '+Buffer.from('familyhood:'+stagingPassword).toString('base64');
 const approved=client(runtime.base,authHeader);
 for(const asset of ['/','/sw.js','/art/missy.png','/api/session']){
  const denied=await anonymous(asset,undefined,401);
  assert.match(denied.response.headers.get('WWW-Authenticate'),/Private Familyhood staging/);
  await approved(asset);
 }
});
