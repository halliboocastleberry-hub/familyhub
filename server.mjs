import { normalizePhone } from './public/phone-book.js';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';

const directory = process.env.FAMILYHOOD_DATA || '.data';
mkdirSync(directory, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(directory, 'familyhood.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT NOT NULL, password TEXT, demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS circles(id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL REFERENCES users(id), joint INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS members(circle TEXT REFERENCES circles(id), user TEXT REFERENCES users(id), PRIMARY KEY(circle,user));
CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY, circle TEXT REFERENCES circles(id), email TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, circle TEXT NOT NULL REFERENCES circles(id), user TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS circle_items ON items(circle,kind,created);
CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, item TEXT UNIQUE REFERENCES items(id), mime TEXT NOT NULL, contents BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS push(user TEXT REFERENCES users(id), endpoint TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
const one = (q,...args) => db.prepare(q).get(...args);
const all = (q,...args) => db.prepare(q).all(...args);
const run = (q,...args) => db.prepare(q).run(...args);
const id = () => randomBytes(18).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const password = (value, salt = id()) => salt + ':' + scryptSync(value,salt,64).toString('hex');
const day = 86400000;
const publicDir = path.resolve('public');
const status = (code,message) => Object.assign(new Error(message),{code});
const ensure = (test,code,message) => { if(!test) throw status(code,message); };
const clean = (value, max=120) => typeof value==='string' ? value.trim().slice(0,max) : '';
const demoEnabled = process.env.FAMILYHOOD_PREVIEW !== '0';
let vapid = one("SELECT value FROM config WHERE key='vapid'")?.value;
if(!vapid){vapid=JSON.stringify(webpush.generateVAPIDKeys());run("INSERT INTO config VALUES('vapid',?)",vapid);}
const keys=JSON.parse(vapid);
webpush.setVapidDetails(process.env.FAMILYHOOD_PUSH_CONTACT || 'https://sitestyles.com',keys.publicKey,keys.privateKey);
function transaction(callback){
 db.exec('BEGIN IMMEDIATE');
 try{const value=callback();db.exec('COMMIT');return value;}
 catch(error){db.exec('ROLLBACK');throw error;}
}
function createCircle(name,user,joint=0){
 const circle=id();
 run('INSERT INTO circles VALUES(?,?,?,?)',circle,name,user,joint);
 run('INSERT INTO members VALUES(?,?)',circle,user);
 return circle;
}
const bootstrap=process.env.FAMILYHOOD_OWNER_INVITE;
if(bootstrap && !one("SELECT value FROM config WHERE key='bootstrapped'")){
 ensure(bootstrap.length>=24,500,'Owner invite needs at least 24 characters.');
 run('INSERT OR IGNORE INTO invites VALUES(?,NULL,NULL,?)',hash(bootstrap),Date.now()+7*day);
}
function getItem(key){const row=one('SELECT * FROM items WHERE id=?',key);return row && {...row,data:JSON.parse(row.data)};}
function members(circle){return all('SELECT u.id,u.name FROM users u JOIN members m ON m.user=u.id WHERE m.circle=? ORDER BY u.name',circle);}
function hasMember(circle,user){return !!one('SELECT 1 FROM members WHERE circle=? AND user=?',circle,user);}
function visible(item,user){
 if(!item||!hasMember(item.circle,user)) return false;
 if(item.user!==user && item.data.audience && !item.data.audience.includes(user)) return false;
 if(item.kind==='thread') return item.data.members.includes(user);
 if(item.data.thread && !visible(getItem(item.data.thread),user)) return false;
 if(item.data.source && !visible(getItem(item.data.source),user)) return false;
 return true;
}
const kinds=new Set(['profile-photo','kinship','contact','relative-birthday','suggestion','interest','vote','task','claim','decision','settings','thread','message','response','feed','reaction','comment','pin','memory','birthday','reminder','match','expression','venture','strength','pledge','opportunity','project-message','slideshow','milestone','spotlight','calendar-event']);
const mine=new Set(['profile-photo','kinship','interest','vote','response','birthday','strength','reminder']);
const editable=new Set([...mine,'claim','settings','decision','reaction','pin','match','spotlight','contact']);
const lengths={'project-message':2500,match:250,reminder:120,suggestion:160,task:160,message:2500,feed:4000,comment:2000,memory:2000,expression:120,venture:1500,opportunity:1500,thread:90};
const responseChoices=['In','Out','Maybe','Covered','Need babysitter','Can watch kids','Need ride','Can drive','Extra seats','Pick me up','Working','Get off late','Can leave early','Budget concerns','Remind me later'];
const expressions=['Hug','Proud of you','Thinking of you','Miss you','No hard feelings','Let’s talk'];
const places=['Munford, Alabama','Atlanta, Georgia','On the Road'];
const albumTypes=['Family Albums','Past Events','Family Traditions','Annual Highlights','Tributes','Raw Moments'];
function date(value){return /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(Date.parse(value));}
function safeMember(circle,value){const user=clean(value);ensure(hasMember(circle.id,user),400,'Select a member of this circle.');return user;}
function target(circle,key,user,kinds){
 const source=getItem(key);
 ensure(source?.circle===circle.id && kinds.includes(source.kind) && visible(source,user),404,'The selected item is unavailable.');
 return source;
}
function itemData(circle, user, kind, input, existing){
 const result={text:clean(input.text,lengths[kind]||120),key:clean(input.key),value:clean(input.value,240)};
 if(kind in lengths && !(kind==='match'&&existing)) ensure(result.text || (['message','feed','memory'].includes(kind)&&input.media),400,'Enter a message or description.');
 if(kind==='spotlight')ensure(circle.owner===user&&['gladdean','granddad','banner'].includes(result.key),403,'Only the circle owner can change the spotlight.');
 if(kind==='slideshow'||kind==='spotlight')ensure(input.media?.startsWith('data:image/'),400,'Choose a photo.');
 if(kind==='milestone'||kind==='calendar-event')ensure(result.text&&date(result.value),400,'Enter a date and title.');
 if(input.audience){ensure(Array.isArray(input.audience) && input.audience.length,400,'Choose who can see this.');result.audience=[...new Set(input.audience.map(value=>safeMember(circle,value)))];}
 if(input.thread) result.thread=target(circle,input.thread,user,['thread']).id;
 if(input.source && !['pledge','project-message'].includes(kind)) result.source=target(circle,input.source,user,['feed','message','opportunity']).id;
 if(kind==='thread'){
   ensure(['Family Chat','Event Chat','Direct Messages','Cousin Chat','Surprise Party'].includes(result.value),400,'Choose a chat type.');
   ensure(Array.isArray(input.members)&&input.members.length,400,'Add at least one participant.');
   result.members=[...new Set([user,...input.members.map(value=>safeMember(circle,value))])];
   if(result.value==='Direct Messages') ensure(result.members.length===2,400,'Choose one recipient.');
 }
 if(kind==='vote'){
   ensure(['location','experience','activities','availability'].includes(result.key),400,'Choose a voting round.');
   ensure(Array.isArray(input.values)&&input.values.length<=16,400,'Invalid vote.');
   result.values=[...new Set(input.values.map(value=>clean(value,180)).filter(Boolean))];
   if(result.key==='location') ensure(result.values.length<=1&&result.values.every(value=>places.includes(value)),400,'Choose one location.');
   if(result.key==='experience') ensure(result.values.length<=1,400,'Choose one experience.');
   if(result.key==='availability') ensure(result.values.every(date),400,'Enter a valid date.');
 }
 if(kind==='response'){
   ensure(Array.isArray(input.values)&&input.values.every(value=>responseChoices.includes(value)),400,'Invalid quick response.');
   result.values=[...new Set(input.values)];
 }
 if(kind==='settings'||kind==='decision'){
   ensure(circle.owner===user || coordinator(circle)===user,403,'Only the coordinator can edit this.');
   const keys=kind==='settings'?['budget','date','coordinator','review','event']:['location','experience','activities','availability'];
   ensure(keys.includes(result.key),400,'Invalid plan field.');
   if(result.key==='coordinator') result.value=safeMember(circle,result.value);
   if(result.key==='date') ensure(date(result.value),400,'Enter a valid date.');
   if(result.key==='budget') ensure(/^\d+(\.\d{1,2})?$/.test(result.value)&&Number(result.value)<=1000000,400,'Enter a valid amount.');
 }
 if(kind==='claim') ensure(result.key,400,'Select a contribution.');
 if(kind==='decision'&&result.key==='availability') ensure(date(result.value),400,'Enter a valid decision date.');
 if(kind==='opportunity') ensure(result.value&&date(result.key),400,'Add the source link and date.');
 if(kind==='message'||kind==='response'){
   if(result.thread){const thread=getItem(result.thread);ensure(thread.data.value===result.key,400,'Chat type mismatch.');}
   else ensure(['Family Chat','Event Chat'].includes(result.key),400,'Choose a chat.');
 }
 if(kind==='expression'){ensure(expressions.includes(result.text),400,'Choose an expression.');result.audience=[safeMember(circle,input.recipient)];}
 if(['reaction','comment','pin'].includes(kind)) result.source=target(circle,input.source,user,['feed']).id;
 if(kind==='pin') ensure(circle.owner===user||coordinator(circle)===user,403,'Only the coordinator can pin posts.');
 if(kind==='feed'){result.value=['Update','Milestone','Birth','Health & Prayer','Event'].includes(result.value)?result.value:'Update';}
 if(kind==='memory') ensure(albumTypes.includes(result.value),400,'Choose an album.');
 if(kind==='relative-birthday'){
   ensure(circle.owner===user||coordinator(circle)===user,403,'Only a family organizer can add a relative.');
   const day=new Date('2000-'+result.value+'T12:00:00Z');
   ensure(result.text && /^\d{2}-\d{2}$/.test(result.value) && Number.isFinite(day.getTime()) && day.toISOString().slice(5,10)===result.value,400,'Enter a name and valid month and day.');
 }
 if(kind==='contact'){
   result.phone=clean(input.phone,40);
   result.email=clean(input.email,254);
   ensure(result.text && (result.phone || result.email),400,'Enter a name and a phone number or email.');
   const phone=normalizePhone(result.phone);
   ensure(!result.phone||phone,400,'Enter a valid 10-digit U.S. number or an international number beginning with +.');
   result.phone=phone||'';
   ensure(!result.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email),400,'Check the email address.');
 }
 if(kind==='profile-photo')ensure(!result.key&&input.media?.startsWith('data:image/'),400,'Choose a profile photo.');
 if(kind==='kinship'){
   ensure(!result.key && result.text,400,'Describe your place in the family.');
   if(result.value){safeMember(circle,result.value);ensure(result.value!==user,400,'Choose another family member as parent.');}
 }
 if(kind==='birthday'){ensure(date(result.value),400,'Enter a valid birthday.');result.shared=!!input.shared;result.notify=!!input.notify;}
 if(kind==='reminder'){ensure(date(result.value),400,'Choose a reminder date.');result.audience=[user];}
 if(kind==='strength'){ensure(Array.isArray(input.values),400,'Select strengths.');result.values=input.values.map(value=>clean(value,50)).slice(0,24);result.shared=!!input.shared;}
 if(kind==='pledge'||kind==='project-message') result.source=target(circle,input.source,user,['venture']).id;
 if(kind==='venture'||kind==='opportunity'){
   if(result.value){let url;try{url=new URL(result.value);}catch{}ensure(url?.protocol==='https:',400,'Use an HTTPS resource link.');}
 }
 if(kind==='match'){
   if(existing){ensure(existing.data.recipient===user,403,'Only the recipient can confirm.');return {...existing.data,accepted:!!input.accepted};}
   result.recipient=safeMember(circle,input.recipient);
   result.audience=[result.recipient,user];
   result.accepted=false;
 }
 if(existing){
   ensure(JSON.stringify(existing.data.audience||null)===JSON.stringify(result.audience||null) || kind==='reminder',403,'The original audience cannot be changed.');
   ensure((existing.data.source||'')===(result.source||'')&&(existing.data.thread||'')===(result.thread||''),403,'The original context cannot be changed.');
 }
 return result;
}
function coordinator(circle){
 const rows=all("SELECT data FROM items WHERE circle=? AND kind='settings' ORDER BY created DESC",circle.id);
 return rows.map(row=>JSON.parse(row.data)).find(data=>data.key==='coordinator')?.value || circle.owner;
}
function mimeOf(value){
 const allowed=/^data:(image\/(?:png|jpeg|webp|gif)|video\/(?:mp4|webm|quicktime));base64,([A-Za-z0-9+/=]+)$/;
 const match=typeof value==='string'&&value.match(allowed);
 ensure(match,400,'Choose a supported photo or video.');
 const bytes=Buffer.from(match[2],'base64');
 ensure(bytes.length<=8*1024*1024,413,'Media must be 8 MB or smaller.');
 return [match[1],bytes];
}
function notify(user, title, url){
 for(const subscription of all('SELECT * FROM push WHERE user=?',user)){
  webpush.sendNotification(JSON.parse(subscription.data),JSON.stringify({title,url})).catch(error=>{
   if(error.statusCode===404||error.statusCode===410) run('DELETE FROM push WHERE endpoint=?',subscription.endpoint);
  });
 }
}
function serialized(item, user){
 const data={...item.data};
 if((item.kind==='birthday'||item.kind==='strength')&&item.user!==user&&!data.shared) return null;
 const asset=one('SELECT id,mime FROM assets WHERE item=?',item.id);
 if(asset) data.media={url:'/api/media/'+asset.id,mime:asset.mime};
 return {id:item.id,kind:item.kind,user:item.user,created:item.created,...data};
}
function session(req){
 const cookie=req.headers.cookie?.match(/(?:^|;\s*)familyhood=([\w-]+)/)?.[1];
 return cookie&&one('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=? AND s.expires>?',hash(cookie),Date.now());
}
function cookie(req,value,age){
 const secure=req.socket.encrypted||req.headers['x-forwarded-proto']==='https';
 return 'familyhood='+value+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+age+(secure?'; Secure':'');
}
function signIn(req,res,user){
 const token=id()+id();
 run('INSERT INTO sessions VALUES(?,?,?)',hash(token),user,Date.now()+30*day);
 res.setHeader('Set-Cookie',cookie(req,token,30*86400));
 return {ok:true};
}
const attempts=new Map();
function rateLimit(req){
 const ip=req.socket.remoteAddress, now=Date.now(), state=attempts.get(ip)||{until:0,count:0};
 if(now>state.until){state.count=0;state.until=now+60000;}
 ensure(++state.count<=35,429,'Please wait a minute before trying again.');
 attempts.set(ip,state);
}
async function body(req){
 ensure(req.headers['content-type']==='application/json',415,'Expected JSON.');
 let size=0;
 const chunks=[];
 for await(const chunk of req){size+=chunk.length;ensure(size<=12*1024*1024,413,'Upload is too large.');chunks.push(chunk);}
 try{return JSON.parse(Buffer.concat(chunks).toString()||'{}');}
 catch{throw status(400,'Invalid request.');}
}
async function api(req,res,url){
 const p=url.pathname;
 const user=session(req);
 let input={};
 if(req.method==='POST'){
   const origin=req.headers.origin;
   ensure(!origin || new URL(origin).host===req.headers.host || new URL(origin).host===req.headers['x-forwarded-host'],403,'Request origin denied.');
   input=await body(req);
 }
 if(p==='/api/session'&&req.method==='GET'){
   return {user:user&&{id:user.id,name:user.name,demo:!!user.demo},preview:demoEnabled,pushKey:keys.publicKey,circles:user?all('SELECT c.* FROM circles c JOIN members m ON c.id=m.circle WHERE m.user=?',user.id):[]};
 }
 if(p==='/api/demo'&&req.method==='POST'){
   ensure(demoEnabled,404,'Preview is disabled.');
   rateLimit(req);
   const key=id();
   transaction(()=>{run("INSERT INTO users VALUES(?,NULL,'Preview Guest',NULL,1)",key);createCircle('Our Family',key);});
   return signIn(req,res,key);
 }
 if(p==='/api/auth'&&req.method==='POST'){
   rateLimit(req);
   const email=clean(input.email,254).toLowerCase(), pass=typeof input.password==='string'?input.password:'';
   ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&pass.length>=12&&pass.length<=200,400,'Enter an email and a password of 12 to 200 characters.');
   let account=one('SELECT * FROM users WHERE email=?',email);
   const stored=account?.password||password('unused','fixed-preview-salt');
   const valid=timingSafeEqual(Buffer.from(stored),Buffer.from(password(pass,stored.split(':')[0])));
   if(input.invite){
    const token=hash(clean(input.invite,200));
    account=transaction(()=>{
     const invite=one('SELECT * FROM invites WHERE token=? AND expires>?',token,Date.now());
     ensure(invite&&(!invite.email||invite.email===email),403,'The invitation is invalid or expired.');
     ensure(!account||valid,401,'Check your email and password.');
     if(!account){const key=id();run('INSERT INTO users VALUES(?,?,?,?,0)',key,email,clean(input.name)||email.split('@')[0],password(pass));account={id:key};}
     if(invite.circle) run('INSERT OR IGNORE INTO members VALUES(?,?)',invite.circle,account.id);
     else {createCircle('Our Family',account.id);run("INSERT OR REPLACE INTO config VALUES('bootstrapped','yes')");}
     run('DELETE FROM invites WHERE token=?',token);
     return account;
    });
   }else ensure(account&&valid,401,'Check your email and password.');
   return signIn(req,res,account.id);
 }
 ensure(user,401,'Sign in to continue.');
 if(p==='/api/logout'&&req.method==='POST'){if(typeof input.endpoint==='string')run('DELETE FROM push WHERE user=? AND endpoint=?',user.id,input.endpoint);const token=req.headers.cookie?.match(/(?:^|;\s*)familyhood=([\w-]+)/)?.[1];if(token)run('DELETE FROM sessions WHERE token=?',hash(token));res.setHeader('Set-Cookie',cookie(req,'',0));return {ok:true};}
 if(p==='/api/profile'&&req.method==='POST'){const name=clean(input.name,60);ensure(name,400,'Enter a name.');run('UPDATE users SET name=? WHERE id=?',name,user.id);return {ok:true};}
 if(p==='/api/push'&&req.method==='POST'){
   if(input.remove){if(typeof input.endpoint==='string')run('DELETE FROM push WHERE user=? AND endpoint=?',user.id,input.endpoint);return {ok:true};}
   const endpoint=input.subscription?.endpoint;
   let host;try{host=new URL(endpoint);}catch{}
   ensure(host?.protocol==='https:'&&!host.port&&(/(^|\.)(push\.services\.mozilla\.com|fcm\.googleapis\.com|push\.apple\.com|notify\.windows\.com)$/.test(host.hostname))&&input.subscription?.keys?.auth&&input.subscription?.keys?.p256dh,400,'Unsupported browser push subscription.');
   run('INSERT INTO push VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user=excluded.user,data=excluded.data',user.id,endpoint,JSON.stringify(input.subscription));return {ok:true};
 }
 if(p==='/api/circles'&&req.method==='POST'){
   const name=clean(input.name,65);ensure(name,400,'Name the space.');
   return {id:transaction(()=>createCircle(name,user.id,input.joint?1:0))};
 }
 const media=p.match(/^\/api\/media\/([\w-]+)$/);
 if(media&&req.method==='GET'){
   const asset=one('SELECT * FROM assets WHERE id=?',media[1]);
   const record=asset&&getItem(asset.item);
   ensure(visible(record,user.id),404,'Media unavailable.');
   res.setHeader('Content-Type',asset.mime);
   res.setHeader('Content-Length',asset.contents.length);
   res.end(Buffer.from(asset.contents));
   return;
 }
 const route=p.match(/^\/api\/circles\/([\w-]+)(?:\/(invite|items))?$/);
 ensure(route,404,'Unknown address.');
 const circle=one('SELECT * FROM circles WHERE id=?',route[1]);
 ensure(circle&&hasMember(circle.id,user.id),404,'Family circle unavailable.');
 if(req.method==='GET'&&!route[2]){
   const rows=all('SELECT * FROM items WHERE circle=? ORDER BY created DESC',circle.id);
   const items=rows.map(row=>({...row,data:JSON.parse(row.data)})).filter(row=>visible(row,user.id)).map(row=>serialized(row,user.id)).filter(Boolean);
   return {circle,members:members(circle.id),coordinator:coordinator(circle),items};
 }
 if(['GET','POST'].includes(req.method)&&route[2]==='invite'){
   ensure(circle.owner===user.id&&!user.demo,403,'Only a signed-in circle owner can invite members.');
   if(req.method==='GET')return {pending:all('SELECT email,expires FROM invites WHERE circle=? AND expires>? GROUP BY email ORDER BY email',circle.id,Date.now())};
   const email=clean(input.email,254).toLowerCase();
   ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),400,'Enter the invitee’s email.');
   const code=id()+id();transaction(()=>{run('DELETE FROM invites WHERE circle=? AND email=?',circle.id,email);if(input.revoke!==true)run('INSERT INTO invites VALUES(?,?,?,?)',hash(code),circle.id,email,Date.now()+7*day);});
   if(input.revoke===true)return {ok:true};
   return {code};
 }
 ensure(req.method==='POST'&&route[2]==='items',405,'Method unavailable.');
 const kind=clean(input.kind);
 ensure(kinds.has(kind),400,'Unknown item type.');
 let existing=input.id?target(circle,input.id,user.id,[kind]):null;
 const singleton=mine.has(kind)||['claim','settings','decision','reaction','pin','spotlight'].includes(kind);
 const candidates=singleton?all('SELECT * FROM items WHERE circle=? AND kind=? ORDER BY created DESC',circle.id,kind).map(row=>({...row,data:JSON.parse(row.data)})):[];
 if(!existing&&singleton){
   existing=candidates.find(row=>{
     if(kind==='reaction') return row.user===user.id&&row.data.source===input.source;
     if(kind==='pin') return row.data.source===input.source;
     if(kind==='spotlight'||kind==='claim'||kind==='settings'||kind==='decision') return row.data.key===input.key;
     return row.user===user.id&&row.data.key===clean(input.key)&&(row.data.thread||'')===(input.thread||'');
   });
 }
 if(existing){
   ensure(editable.has(kind),403,'This entry cannot be edited.');
   const manager=(circle.owner===user.id||coordinator(circle)===user.id)&&['claim','settings','decision','pin','contact'].includes(kind);
   const recipient=kind==='match'&&existing.data.recipient===user.id;
   const assignee=kind==='claim'&&input.remove&&existing.data.assignee===user.id;
   ensure(existing.user===user.id||manager||recipient||assignee,403,'Only the owner of this entry can change it.');
 }
 if(input.remove===true){
   ensure(existing && ['claim','interest','reaction','pin','reminder'].includes(kind),400,'This entry cannot be removed.');
   run('DELETE FROM items WHERE id=?',existing.id);return {ok:true};
 }
 const data=itemData(circle,user.id,kind,input,existing);
 if(kind==='claim'&&input.assignee) data.assignee=safeMember(circle,input.assignee);
 if(kind==='claim'&&data.assignee&&data.assignee!==user.id) ensure(circle.owner===user.id||coordinator(circle)===user.id,403,'Only the coordinator can assign contributions.');
 if(kind==='spotlight'&&data.key==='banner')data.approvedBanner=hash(mimeOf(input.media)[1])==='81e2da008351b041eee7d3606ed2cf6ce7da91f6a01383b91c11b367a46f9b17';
 const key=existing?.id||id(), now=Date.now();
 transaction(()=>{
   if(existing) run('UPDATE items SET data=? WHERE id=?',JSON.stringify(data),key);
   else run('INSERT INTO items VALUES(?,?,?,?,?,?)',key,circle.id,user.id,kind,JSON.stringify(data),now);
   if(input.media){
     ensure(['profile-photo','feed','memory','message','spotlight','slideshow','calendar-event','milestone'].includes(kind),400,'Media is unsupported here.');
     const [mime,bytes]=mimeOf(input.media);
     run('INSERT INTO assets VALUES(?,?,?,?) ON CONFLICT(item) DO UPDATE SET mime=excluded.mime,contents=excluded.contents',id(),key,mime,bytes);
   }
 });
 if(!existing&&['expression','match','message'].includes(kind)){
   const record=getItem(key);
   const deepLink=new URLSearchParams({space:circle.id});
   if(data.thread)deepLink.set('chat',data.thread);
   for(const other of members(circle.id)){
    if(other.id!==user.id&&visible(record,other.id)) notify(other.id,'New activity in Familyhood','/?'+deepLink+'#tap-in');
   }
 }
 return {id:key};
}
function reminders(){
 const today=new Date().toISOString().slice(0,10);
 for(const row of all("SELECT * FROM items WHERE kind IN ('reminder','birthday')")){
   const data=JSON.parse(row.data);
   if(data.sent===today||!(row.kind==='reminder'?data.value===today:data.notify&&data.value.slice(5)===today.slice(5)))continue;
   notify(row.user,row.kind==='birthday'?'You have a birthday reminder':'You have a Familyhood reminder','/#plan');
   run('UPDATE items SET data=? WHERE id=?',JSON.stringify({...data,sent:today}),row.id);
 }
}
setInterval(reminders,60000).unref();
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; media-src 'self'; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
 try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname.startsWith('/api/')){
   res.setHeader('Cache-Control','private, no-store');
   const out=await api(req,res,url);
   if(!res.writableEnded){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(out));}
   return;
  }
  const filename=path.resolve(publicDir,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
  ensure(filename.startsWith(publicDir+path.sep)&&types[path.extname(filename)],404,'Page unavailable.');
  const contents=await readFile(filename).catch(()=>{throw status(404,'Page unavailable.');});
  res.setHeader('Content-Type',types[path.extname(filename)]);
  res.setHeader('Cache-Control','no-cache');
  res.end(contents);
 }catch(error){
  if(res.writableEnded)return;
  res.statusCode=Number.isInteger(error.code)?error.code:500;
  if(res.statusCode===500)console.error(error);
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({error:res.statusCode===500?'Something went wrong. Try again.':error.message}));
 }
}).listen(Number(process.env.PORT||4173),process.env.FAMILYHOOD_HOST||'127.0.0.1');
