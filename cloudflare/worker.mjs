import { createHash, randomBytes, timingSafeEqual, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { buildPushPayload } from '@block65/webcrypto-web-push';
import { status, ensure, clean, kinds, mine, editable, createItemRules } from '../item-rules.mjs';

const day = 86400000;
const minute = 60000;
const maxMedia = 8 * 1024 * 1024;
const scrypt = promisify(scryptCallback);
const hash = value => createHash('sha256').update(value).digest('hex');
const id = () => randomBytes(18).toString('base64url');
const equal = (left, right) => timingSafeEqual(Buffer.from(hash(left)), Buffer.from(hash(right)));
const password = async (value, salt = id()) => salt + ':' + Buffer.from(await scrypt(value,salt,64)).toString('hex');
const item = row => row && {...row,data:JSON.parse(row.data)};
const isLocal = url => ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
const pushHosts = /(^|\.)(push\.services\.mozilla\.com|fcm\.googleapis\.com|push\.apple\.com|notify\.windows\.com|push\.microsoft\.com)$/;
const securityHeaders = {
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; media-src 'self'; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
const privateHeaders = {...securityHeaders,'Cache-Control':'private, no-store'};
const json = (data, statusCode=200, headers={}) => Response.json(data,{status:statusCode,headers:{...privateHeaders,...headers}});
const cookieToken = request => request.headers.get('Cookie')?.match(/(?:^|;\s*)familyhood=([\w-]+)/)?.[1];
function cookie(url, value, age){
 return 'familyhood='+value+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+age+(url.protocol==='https:'?'; Secure':'');
}
function database(db){
 const stmt = (query,...args) => db.prepare(query).bind(...args);
 const one = (query,...args) => stmt(query,...args).first();
 const all = async (query,...args) => (await stmt(query,...args).all()).results;
 const run = (query,...args) => stmt(query,...args).run();
 const batch = commands => db.batch(commands.map(([query,...args])=>stmt(query,...args)));
 return {one,all,run,batch};
}
function gated(request,env,url){
 if(isLocal(url) && env.FAMILYHOOD_GATE==='local') return null;
 if(url.protocol!=='https:'&&!isLocal(url)) return json({error:'HTTPS is required.'},403);
 if(env.FAMILYHOOD_GATE!=='required'||!env.FAMILYHOOD_STAGING_PASSWORD||env.FAMILYHOOD_STAGING_PASSWORD.length<24){
  return json({error:'This staging environment is not configured.'},503);
 }
 let credentials='';
 try{
  const auth=request.headers.get('Authorization');
  if(auth?.startsWith('Basic ')) credentials=atob(auth.slice(6));
 }catch{}
 if(!equal(credentials,'familyhood:'+env.FAMILYHOOD_STAGING_PASSWORD)){
  return json({error:'Private Familyhood staging.'},401,{'WWW-Authenticate':'Basic realm="Private Familyhood staging", charset="UTF-8"'});
 }
 return null;
}
async function body(request){
 ensure(request.headers.get('Content-Type')?.split(';')[0]==='application/json',415,'Expected JSON.');
 ensure(Number(request.headers.get('Content-Length'))<=12*1024*1024,413,'Upload is too large.');
 let size=0;
 const parts=[];
 for await (const bytes of request.body||[]){size+=bytes.byteLength;ensure(size<=12*1024*1024,413,'Upload is too large.');parts.push(bytes);}
 let data;
 try{data=JSON.parse(Buffer.concat(parts).toString());}catch{throw status(400,'Invalid request.');}
 ensure(data&&typeof data==='object'&&!Array.isArray(data),400,'Invalid request.');
 return data;
}
async function rateLimit(db,request,scope){
 const ip=request.headers.get('CF-Connecting-IP')||'local';
 const result=await db.one(`INSERT INTO auth_limits(scope,minute,attempts) VALUES(?,?,1)
  ON CONFLICT(scope,minute) DO UPDATE SET attempts=attempts+1 RETURNING attempts`,hash(scope+':'+ip),Math.floor(Date.now()/minute));
 ensure(result.attempts<=35,429,'Please wait a minute before trying again.');
}
function circleStatements(circle, name, user, joint=0){
 return [
  ['INSERT INTO circles(id,name,owner,joint) VALUES(?,?,?,?)',circle,name,user,joint],
  ['INSERT INTO members VALUES(?,?)',circle,user],
 ];
}
async function signIn(db,url,user){
 const token=id()+id();
 await db.run('INSERT INTO sessions VALUES(?,?,?)',hash(token),user,Date.now()+30*day);
 return json({ok:true},200,{'Set-Cookie':cookie(url,token,30*86400)});
}
async function authenticate(db,env,url,input){
 const email=clean(input.email,254).toLowerCase(), pass=typeof input.password==='string'?input.password:'';
 ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&pass.length>=12&&pass.length<=200,400,'Enter an email and a password of 12 to 200 characters.');
 const account=await db.one('SELECT id,password FROM users WHERE email=?',email);
 const stored=account?.password;
 const computed=await password(pass,stored?.split(':')[0]||id());
 const valid=!!stored&&equal(stored,computed);
 if(!input.invite){
  ensure(valid,401,'Check your email and password.');
  return signIn(db,url,account.id);
 }
 ensure(!account||valid,401,'Check your email and password.');
 const code=clean(input.invite,200);
 const token=hash(code);
 const now=Date.now();
 const bootstrap=env.FAMILYHOOD_OWNER_INVITE;
 const firstOwner=typeof bootstrap==='string'&&bootstrap.length>=24&&equal(code,bootstrap);
 const user=account?.id||id();
 const statements=[];
 if(firstOwner){
  statements.push(["INSERT INTO config(key,value) VALUES('bootstrapped','yes') ON CONFLICT(key) DO NOTHING"]);
 }else{
  statements.push(['DELETE FROM invites WHERE token=? AND expires>? AND email=? AND circle IS NOT NULL',token,now,email]);
 }
 // The guard aborts the entire D1 batch when a concurrent request already used the invite.
 statements.push(['INSERT INTO write_guard(ok) VALUES(changes())']);
 if(!account)statements.push(['INSERT INTO users VALUES(?,?,?,?,0)',user,email,clean(input.name)||email.split('@')[0],computed]);
 if(firstOwner)statements.push(...circleStatements(id(),'Our Family',user));
 else{
  // Read the circle before the batch and include its identity in the atomic redemption.
  const invite=await db.one('SELECT circle FROM invites WHERE token=? AND expires>? AND email=?',token,now,email);
  ensure(invite?.circle,403,'The invitation is invalid or expired.');
  statements.push(['INSERT OR IGNORE INTO members VALUES(?,?)',invite.circle,user]);
  statements.push(['UPDATE circles SET revision=revision+1 WHERE id=?',invite.circle]);
 }
 statements.push(['DELETE FROM write_guard']);
 try{await db.batch(statements);}
 catch(error){
  if(/constraint/i.test(error.message))throw status(403,'The invitation is invalid or expired. Try signing in if you already joined.');
  throw error;
 }
 return signIn(db,url,user);
}
function memberVisible(record,user,records,depth=0){
 if(!record||depth>8)return false;
 const data=record.data;
 if(record.user!==user&&data.audience&&!data.audience.includes(user))return false;
 if(record.kind==='thread'&&!data.members.includes(user))return false;
 return (!data.thread||memberVisible(records.get(data.thread),user,records,depth+1))&&
        (!data.source||memberVisible(records.get(data.source),user,records,depth+1));
}
function stateRules(circle, allMembers, records){
 const memberSet=new Set(allMembers.map(row=>row.id));
 const coordinator=()=>[...records.values()].find(row=>row.kind==='settings'&&row.data.key==='coordinator')?.data.value||circle.owner;
 const visible=(row,user)=>memberSet.has(user)&&memberVisible(row,user,records);
 const rules=createItemRules({hasMember:(key,user)=>key===circle.id&&memberSet.has(user),getItem:key=>records.get(key),visible,coordinator});
 return {...rules,coordinator,visible};
}
function saveStatements(circle,commands){
 return [
  ['UPDATE circles SET revision=revision+1 WHERE id=? AND revision=?',circle.id,circle.revision],
  ['INSERT INTO write_guard(ok) VALUES(changes())'],
  ...commands,
  ['DELETE FROM write_guard'],
 ];
}
async function save(db,circle,commands){
 try{await db.batch(saveStatements(circle,commands));}
 catch(error){
  if(/CHECK constraint failed/i.test(error.message))throw status(409,'The circle changed. Refresh and try again.');
  throw error;
 }
}
function parseMedia(value){
 const match=typeof value==='string'&&value.match(/^data:(image\/(?:png|jpeg|webp|gif)|video\/(?:mp4|webm));base64,([A-Za-z0-9+/=]+)$/);
 ensure(match,400,'Choose a supported photo or video.');
 const bytes=Buffer.from(match[2],'base64');
 ensure(bytes.length>0&&bytes.length<=maxMedia,413,'Media must be 8 MB or smaller.');
 return [match[1],bytes];
}
function parseRange(value,size){
 if(!value)return null;
 const match=value.match(/^bytes=(\d{0,15})-(\d{0,15})$/);
 if(!match||!size||(!match[1]&&!match[2]))return false;
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
 const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
 return start<=end?{offset:start,length:end-start+1}:false;
}
async function serveMedia(db,env,request,key,user){
 const asset=await db.one(`SELECT a.*, i.circle FROM assets a JOIN items i ON i.id=a.item
 JOIN members m ON m.circle=i.circle AND m.user=? WHERE a.id=?`,user.id,key);
 ensure(asset,404,'Media unavailable.');
 // Walk only this item's linked audience records rather than reading the circle's history.
 const rows=await db.all(`WITH RECURSIVE ancestry(id,data,kind,user,depth) AS (
  SELECT id,data,kind,user,0 FROM items WHERE id=? AND circle=?
  UNION ALL
  SELECT i.id,i.data,i.kind,i.user,a.depth+1 FROM ancestry a JOIN items i
  ON i.id IN (json_extract(a.data,'$.thread'),json_extract(a.data,'$.source'))
  WHERE i.circle=? AND a.depth<9
 ) SELECT id,data,kind,user FROM ancestry`,asset.item,asset.circle,asset.circle);
 const records=new Map(rows.map(row=>[row.id,item(row)]));
 ensure(memberVisible(records.get(asset.item),user.id,records),404,'Media unavailable.');
 const range=parseRange(request.headers.get('Range'),asset.bytes);
 if(range===false)return new Response(null,{status:416,headers:{...privateHeaders,'Content-Range':'bytes */'+asset.bytes}});
 const headers={...privateHeaders,'Content-Type':asset.mime,'Accept-Ranges':'bytes','Content-Length':String(range?.length??asset.bytes)};
 if(range)headers['Content-Range']=`bytes ${range.offset}-${range.offset+range.length-1}/${asset.bytes}`;
 if(request.method==='HEAD')return new Response(null,{status:range?206:200,headers});
 const object=await env.MEDIA.get(asset.object_key,range?{range}:{});
 ensure(object,404,'Media unavailable.');
 return new Response(object.body,{status:range?206:200,headers});
}
function etag(circle,user){return '"'+hash(circle.id+':'+circle.revision+':'+user.id)+'"';}
function listMembers(db,circle){return db.all('SELECT u.id,u.name FROM users u JOIN members m ON m.user=u.id WHERE m.circle=? ORDER BY u.name',circle);}
function listCircleItems(db,circle){return db.all('SELECT * FROM items WHERE circle=? ORDER BY created DESC,id DESC',circle);}
async function circleRead(db,request,circle,user){
 const tag=etag(circle,user);
 if(request.headers.get('If-None-Match')===tag)return new Response(null,{status:304,headers:{...privateHeaders,ETag:tag}});
 const [people,rows,assets]=await Promise.all([
  listMembers(db,circle.id),
  listCircleItems(db,circle.id),
  db.all('SELECT a.id,a.item,a.mime FROM assets a JOIN items i ON i.id=a.item WHERE i.circle=?',circle.id),
 ]);
 const records=new Map(rows.map(row=>[row.id,item(row)]));
 const {visible,coordinator}=stateRules(circle,people,records);
 const assetByItem=new Map(assets.map(asset=>[asset.item,asset]));
 const items=[];
 for(const record of records.values()){
  if(!visible(record,user.id))continue;
  if(['birthday','strength'].includes(record.kind)&&record.user!==user.id&&!record.data.shared)continue;
  const asset=assetByItem.get(record.id);
  const media=asset?{url:'/api/media/'+asset.id,mime:asset.mime}:undefined;
  const {id,kind,user:author,created,data}=record;
  items.push({id,kind,user:author,created,...data,media});
 }
 return json({circle:{id:circle.id,name:circle.name,owner:circle.owner,joint:circle.joint},members:people,coordinator:coordinator(),items},200,{ETag:tag});
}
async function circleWrite(db,env,ctx,circle,user,input){
 const kind=clean(input.kind);
 ensure(kinds.has(kind),400,'Unknown item type.');
 const [people,rows]=await Promise.all([listMembers(db,circle.id),listCircleItems(db,circle.id)]);
 const records=new Map(rows.map(row=>[row.id,item(row)]));
 const {visible,coordinator,target,itemData,safeMember}=stateRules(circle,people,records);
 const isManager=circle.owner===user.id||coordinator()===user.id;
 let existing=input.id?target(circle,input.id,user.id,[kind]):null;
 if(!existing){
  existing=[...records.values()].find(row=>{
   if(row.kind!==kind)return false;
   if(kind==='reaction')return row.user===user.id&&row.data.source===input.source;
   if(kind==='pin')return row.data.source===input.source;
   if(['claim','settings','decision'].includes(kind))return row.data.key===input.key;
   return mine.has(kind)&&row.user===user.id&&row.data.key===clean(input.key)&&(row.data.thread||'')===(input.thread||'');
  });
 }
 if(existing){
  ensure(visible(existing,user.id),404,'The selected item is unavailable.');
  ensure(editable.has(kind),403,'This entry cannot be edited.');
  const manager=isManager&&['claim','settings','decision','pin'].includes(kind);
  const recipient=kind==='match'&&existing.data.recipient===user.id;
  const assignee=kind==='claim'&&input.remove&&existing.data.assignee===user.id;
  ensure(existing.user===user.id||manager||recipient||assignee,403,'Only the owner of this entry can change it.');
 }
 if(input.remove===true){
  ensure(existing&&['claim','interest','reaction','pin','reminder'].includes(kind),400,'This entry cannot be removed.');
  await save(db,circle,[['DELETE FROM items WHERE id=?',existing.id]]);
  return json({ok:true});
 }
 const data=itemData(circle,user.id,kind,input,existing);
 if(kind==='claim'&&input.assignee)data.assignee=safeMember(circle,input.assignee);
 if(kind==='claim'&&data.assignee&&data.assignee!==user.id)ensure(isManager,403,'Only the coordinator can assign contributions.');
 const key=existing?.id||id(), now=Date.now();
 const commands=[existing?
  ['UPDATE items SET data=? WHERE id=?',JSON.stringify(data),key]:
  ['INSERT INTO items VALUES(?,?,?,?,?,?)',key,circle.id,user.id,kind,JSON.stringify(data),now]];
 let objectKey;
 if(input.media){
  ensure(!existing&&['feed','memory','message'].includes(kind),400,'Media is unsupported here.');
  const [mime,bytes]=parseMedia(input.media), asset=id();
  objectKey=circle.id+'/'+asset;
  await env.MEDIA.put(objectKey,bytes,{httpMetadata:{contentType:mime}});
  commands.push(['INSERT INTO assets VALUES(?,?,?,?,?)',asset,key,mime,objectKey,bytes.length]);
 }
 let queued=false;
 if(!existing&&['expression','match','message'].includes(kind)){
  const record={id:key,circle:circle.id,user:user.id,kind,data};
  const link=new URLSearchParams({space:circle.id});
  if(data.thread)link.set('chat',data.thread);
  for(const person of people){
   if(person.id===user.id||!visible(record,person.id))continue;
   commands.push(['INSERT INTO notification_jobs(id,user,circle,item,title,url,due_at) VALUES(?,?,?,?,?,?,?)',
    id(),person.id,circle.id,key,'New activity in Familyhood','/?'+link+'#tap-in',now]);
   queued=true;
  }
 }
 try{await save(db,circle,commands);}
 catch(error){
  // A transport error can arrive after D1 committed. Preserve the object unless
  // we can confirm that no committed metadata points at it.
  if(objectKey){
   try{
    const saved=await db.one('SELECT 1 FROM assets WHERE object_key=?',objectKey);
    if(!saved)await env.MEDIA.delete(objectKey);
   }catch{}
  }
  throw error;
 }
 if(queued)ctx.waitUntil(sendJobs(db,env).catch(()=>console.error('Familyhood notification processing failed.')));
 return json({id:key});
}
function subscription(value){
 const endpoint=value?.endpoint;
 let url;
 try{url=new URL(endpoint);}catch{}
 ensure(url?.protocol==='https:'&&!url.port&&!url.username&&!url.password&&!url.hash&&pushHosts.test(url.hostname)&&endpoint.length<=2048,400,'Unsupported browser push subscription.');
 ensure(/^[\w-]{87}$/.test(value.keys?.p256dh||'')&&/^[\w-]{22}$/.test(value.keys?.auth||''),400,'Invalid browser push keys.');
 return {endpoint,keys:{p256dh:value.keys.p256dh,auth:value.keys.auth},expirationTime:null};
}
function pushConfig(env){
 if(!env.FAMILYHOOD_VAPID_PUBLIC||!env.FAMILYHOOD_VAPID_PRIVATE||!env.FAMILYHOOD_PUSH_CONTACT)return null;
 return {subject:env.FAMILYHOOD_PUSH_CONTACT,publicKey:env.FAMILYHOOD_VAPID_PUBLIC,privateKey:env.FAMILYHOOD_VAPID_PRIVATE};
}
async function sendJobs(db,env){
 const vapid=pushConfig(env);
 if(!vapid)return;
 const now=Date.now();
 const jobs=await db.all('SELECT * FROM notification_jobs WHERE due_at<=? AND lease_until<=? ORDER BY due_at LIMIT 10',now,now);
 for(const job of jobs){
  const claim=await db.run('UPDATE notification_jobs SET lease_until=?,attempts=attempts+1 WHERE id=? AND lease_until<=?',now+10*minute,job.id,now);
  if(!claim.meta.changes)continue;
  const subscribers=await db.all(`SELECT p.data,p.endpoint FROM push p JOIN members m ON m.user=p.user AND m.circle=?
    WHERE p.user=? AND NOT EXISTS (SELECT 1 FROM notification_receipts r WHERE r.job=? AND r.endpoint=p.endpoint)`,job.circle,job.user,job.id);
  const outcomes=await Promise.allSettled(subscribers.map(async row=>{
   const sub=subscription(JSON.parse(row.data));
   const payload=await buildPushPayload({data:JSON.stringify({title:job.title,url:job.url,tag:job.id}),options:{ttl:3600,topic:job.id}},sub,vapid);
   const response=await fetch(sub.endpoint,{...payload,redirect:'error',signal:AbortSignal.timeout(8000)});
   await response.body?.cancel();
   if([404,410].includes(response.status)){
    await db.run('DELETE FROM push WHERE endpoint=? AND user=? AND data=?',row.endpoint,job.user,row.data);
    return;
   }
   if(!response.ok)throw Error('Push delivery rejected.');
   await db.run('INSERT OR IGNORE INTO notification_receipts VALUES(?,?)',job.id,row.endpoint);
  }));
  if(outcomes.every(result=>result.status==='fulfilled')||job.attempts>=4){
   await db.batch([['DELETE FROM notification_receipts WHERE job=?',job.id],['DELETE FROM notification_jobs WHERE id=?',job.id]]);
  }else{
   await db.run('UPDATE notification_jobs SET lease_until=0,due_at=? WHERE id=?',now+5*minute*(job.attempts+1),job.id);
  }
 }
}
async function scheduled(env){
 const db=database(env.DB);
 const now=Date.now();
 const today=new Date(now).toISOString().slice(0,10);
 const reminders=await db.all(`SELECT id,user,circle,kind FROM items i
  WHERE ((kind='reminder' AND json_extract(data,'$.value')=?) OR
  (kind='birthday' AND json_extract(data,'$.notify')=1 AND substr(json_extract(data,'$.value'),6)=?))
  AND NOT EXISTS (SELECT 1 FROM reminder_runs r WHERE r.item=i.id AND r.day=?)
  AND EXISTS (SELECT 1 FROM push p WHERE p.user=i.user)
  LIMIT 30`,today,today.slice(5),today);
 for(const reminder of reminders){
  await db.batch([
   ['INSERT OR IGNORE INTO reminder_runs VALUES(?,?)',reminder.id,today],
   [`INSERT INTO notification_jobs(id,user,circle,item,title,url,due_at)
     SELECT ?,i.user,i.circle,NULL,?,?,? FROM items i WHERE i.id=? AND changes()=1`,
    id(),reminder.kind==='birthday'?'You have a birthday reminder':'You have a Familyhood reminder','/?space='+reminder.circle+'#plan',now,reminder.id],
  ]);
 }
 if(new Date(now).getUTCMinutes()===0){
  await db.batch([
   ['DELETE FROM sessions WHERE expires<=?',now],
   ['DELETE FROM invites WHERE expires<=?',now],
   ['DELETE FROM auth_limits WHERE minute<?',Math.floor(now/minute)-60],
   ['DELETE FROM reminder_runs WHERE day<?',new Date(now-7*day).toISOString().slice(0,10)],
  ]);
 }
 await sendJobs(db,env);
}
async function api(request,env,ctx,url){
 const db=database(env.DB);
 const route=url.pathname;
 const method=request.method;
 ensure(['GET','HEAD','POST'].includes(method),405,'Method unavailable.');
 if(method==='POST'){
  const origin=request.headers.get('Origin');
  const site=request.headers.get('Sec-Fetch-Site');
  ensure((!origin||origin===url.origin)&&site!=='cross-site',403,'Request origin denied.');
 }
 const input=method==='POST'?await body(request):{};
 const token=cookieToken(request);
 const user=token?await db.one('SELECT u.id,u.name,u.demo FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=? AND s.expires>?',hash(token),Date.now()):null;
 const demo=env.FAMILYHOOD_DEMO==='1';
 if(route==='/api/session'&&method==='GET'){
  const circles=user?await db.all('SELECT c.id,c.name,c.owner,c.joint FROM circles c JOIN members m ON c.id=m.circle WHERE m.user=?',user.id):[];
  return json({user:user&&{...user,demo:!!user.demo},circles,preview:demo,missyUsage:true,pushKey:pushConfig(env)?.publicKey||null});
 }
 if(route==='/api/demo'&&method==='POST'){
  ensure(demo,404,'Preview is disabled.');
  await rateLimit(db,request,'demo');
  const guest=id();
  await db.batch([["INSERT INTO users VALUES(?,NULL,'Preview Guest',NULL,1)",guest],...circleStatements(id(),'Our Family',guest)]);
  return signIn(db,url,guest);
 }
 if(route==='/api/auth'&&method==='POST'){
  await rateLimit(db,request,'auth');
  return authenticate(db,env,url,input);
 }
 ensure(user,401,'Sign in to continue.');
 if(route==='/api/logout'&&method==='POST'){
  await db.batch([
   ['DELETE FROM push WHERE user=? AND endpoint=?',user.id,clean(input.endpoint,2048)],
   ['DELETE FROM sessions WHERE token=?',hash(token)],
  ]);
  return json({ok:true},200,{'Set-Cookie':cookie(url,'',0)});
 }
 if(route==='/api/profile'&&method==='POST'){
  const name=clean(input.name,60);
  ensure(name,400,'Enter a name.');
  await db.batch([
   ['UPDATE users SET name=? WHERE id=?',name,user.id],
   ['UPDATE circles SET revision=revision+1 WHERE id IN (SELECT circle FROM members WHERE user=?)',user.id],
  ]);
  return json({ok:true});
 }
 if(route==='/api/push'&&method==='POST'){
  if(input.remove){
   await db.run('DELETE FROM push WHERE user=? AND endpoint=?',user.id,clean(input.endpoint,2048));
   return json({ok:true});
  }
  ensure(pushConfig(env),503,'Push notifications are awaiting configuration.');
  const sub=subscription(input.subscription);
  await db.run('INSERT INTO push VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user=excluded.user,data=excluded.data',user.id,sub.endpoint,JSON.stringify(sub));
  return json({ok:true});
 }
 if(route==='/api/missy/usage'&&method==='POST'){
  const feature=clean(input.feature);
  ensure(['suggestion','clarification'].includes(feature),400,'Unknown Missy feature.');
  await db.run(`INSERT INTO missy_usage VALUES(?,?,'built-in',1)
   ON CONFLICT(day,feature,provider) DO UPDATE SET calls=calls+1`,new Date().toISOString().slice(0,10),feature);
  return json({ok:true});
 }
 if(route==='/api/circles'&&method==='POST'){
  const name=clean(input.name,65);
  ensure(name,400,'Name the space.');
  const circle=id();
  await db.batch(circleStatements(circle,name,user.id,input.joint?1:0));
  return json({id:circle});
 }
 const media=route.match(/^\/api\/media\/([\w-]+)$/);
 if(media&&['GET','HEAD'].includes(method))return serveMedia(db,env,request,media[1],user);
 const match=route.match(/^\/api\/circles\/([\w-]+)(?:\/(items|invite))?$/);
 ensure(match,404,'Unknown address.');
 const circle=await db.one('SELECT c.* FROM circles c JOIN members m ON c.id=m.circle WHERE c.id=? AND m.user=?',match[1],user.id);
 ensure(circle,404,'Family circle unavailable.');
 if(method==='GET'&&!match[2])return circleRead(db,request,circle,user);
 if(method==='POST'&&match[2]==='items')return circleWrite(db,env,ctx,circle,user,input);
 if(method==='POST'&&match[2]==='invite'){
  ensure(circle.owner===user.id&&!user.demo,403,'Only a signed-in circle owner can invite members.');
  const email=clean(input.email,254).toLowerCase();
  ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),400,'Enter the invitee’s email.');
  const code=id()+id();
  await db.run('INSERT INTO invites VALUES(?,?,?,?)',hash(code),circle.id,email,Date.now()+7*day);
  return json({code});
 }
 throw status(405,'Method unavailable.');
}
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  const gate=gated(request,env,url);
  if(gate)return gate;
  try{
   if(url.pathname.startsWith('/api/'))return await api(request,env,ctx,url);
   const response=await env.ASSETS.fetch(request);
   const headers=new Headers(response.headers);
   for(const [key,value] of Object.entries(privateHeaders))headers.set(key,value);
   return new Response(response.body,{status:response.status,headers});
  }catch(error){
   const code=Number.isInteger(error.code)&&error.code>=400&&error.code<500?error.code:500;
   if(code===500)console.error('Familyhood request failed.',error.name);
   return json({error:code===500?'Something went wrong. Try again.':error.message},code);
  }
 },
 scheduled(_controller,env,ctx){
  ctx.waitUntil(scheduled(env).catch(()=>console.error('Familyhood scheduled work failed.')));
 },
};
