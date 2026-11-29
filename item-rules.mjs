export const status = (code,message) => Object.assign(new Error(message),{code});
export const ensure = (test,code,message) => { if(!test) throw status(code,message); };
export const clean = (value, max=120) => typeof value==='string' ? value.trim().slice(0,max) : '';

export const kinds=new Set(['suggestion','interest','vote','task','claim','decision','settings','thread','message','response','feed','reaction','comment','pin','memory','birthday','reminder','match','expression','venture','strength','pledge','opportunity','project-message']);
export const mine=new Set(['interest','vote','response','birthday','strength','reminder']);
export const editable=new Set([...mine,'claim','settings','decision','reaction','pin','match']);
const lengths={'project-message':2500,match:250,reminder:120,suggestion:160,task:160,message:2500,feed:4000,comment:2000,memory:2000,expression:120,venture:1500,opportunity:1500,thread:90};
const responseChoices=['In','Out','Maybe','Covered','Need babysitter','Can watch kids','Need ride','Can drive','Extra seats','Pick me up','Working','Get off late','Can leave early','Budget concerns','Remind me later'];
const expressions=['Hug','Proud of you','Thinking of you','Miss you','No hard feelings','Let’s talk'];
const places=['Munford, Alabama','Atlanta, Georgia','On the Road'];
const albumTypes=['Family Albums','Past Events','Family Traditions','Annual Highlights','Tributes','Raw Moments'];
function date(value){return /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(Date.parse(value));}
export function createItemRules({hasMember,getItem,visible,coordinator}){
function safeMember(circle,value){const user=clean(value);ensure(hasMember(circle.id,user),400,'Select a member of this circle.');return user;}
function target(circle,key,user,kinds){
 const source=getItem(key);
 ensure(source?.circle===circle.id && kinds.includes(source.kind) && visible(source,user),404,'The selected item is unavailable.');
 return source;
}
function itemData(circle, user, kind, input, existing){
 const result={text:clean(input.text,lengths[kind]||120),key:clean(input.key),value:clean(input.value,240)};
 if(kind in lengths && !(kind==='match'&&existing)) ensure(result.text || (['message','feed'].includes(kind)&&input.media),400,'Enter a message or description.');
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
return {safeMember,target,itemData};
}
