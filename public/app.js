import { ideas, games as catalogGames } from './catalog.js';
import { normalizePhone, formatPhone, formatPhoneInput, initials as contactInitials } from './phone-book.js';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const tabs = [
 ['home','Home','⌂','', 'M2 11 12 2l10 9h-3v10h-5v-6h-4v6H5V11z'],
 ['ideas','Idea Room','💡','Brainstorm • Discover • Get Inspired','M9 19h6m-5 3h4m-5-6c0-2-4-4-4-8a7 7 0 0 1 14 0c0 4-4 6-4 8z'],
 ['plan','Let’s Plan','🗓️','Turn Ideas into Reality','M3 5h18v16H3zM7 2v6m10-6v6M3 10h18m-13 5 3 3 5-5'],
 ['tap-in','Tap In','💬','Family Chat & Updates','M22 11c0 6-7 10-13 8l-6 3 1-6C-3 7 7 0 15 3c4 1 7 4 7 8z'],
 ['fun','Fun Room','🎮','Games • Challenges • Laughs','M8 6h8c4 0 6 6 6 11 0 4-4 4-7-1H9c-3 5-7 5-7 1 0-5 2-11 6-11zm0 3v5m-2-3h4m5 0h1m2 2h1'],
 ['memories','Scrapbook','🖼️','Photos • Videos • Traditions','M3 3h18v18H3zM3 17l5-5 5 5 3-3 5 5M15 8h.01']
];
const places=[['Munford, Alabama','(Grandparents’ House)','munford'],['Atlanta, Georgia','(Natasha’s House)','atlanta'],['On the Road','(A Different Location or Getaway)','road']];
const rounds=['location','experience','activities','availability','final decisions','budget and volunteers','countdown'];
const prompts=['Fun Christmas themes','Activities for all ages','Places between Munford & Atlanta','Budget-friendly ideas','Hilarious family games','Weekend getaway','What should I bring?'];
const responses=['In','Out','Maybe','Covered','Need babysitter','Can watch kids','Need ride','Can drive','Extra seats','Pick me up','Working','Get off late','Can leave early','Budget concerns','Remind me later'];
const expressions=['Hug','Proud of you','Thinking of you','Miss you','No hard feelings','Let’s talk'];
const albums=['Family Albums','Past Events','Family Traditions','Annual Highlights','Tributes','Raw Moments'];
const albumIcons=['🖼️','🗓️','♡','⭐','🕯️','📷'];
const games=[
 ['Don’t Laugh Challenge',catalogGames[0][1]],['Grandma & Grandpa Takeover','Take turns hosting a round. Let Grandma or Grandpa pick a challenge and judge the performances.'],
 ['Family Feud',catalogGames[4][1]],['Who Am I?','Pick a family-friendly person or character. Ask yes-or-no questions to guess your card.'],
 ['Lip Sync Battle',catalogGames[6][1]],...catalogGames.filter((_,i)=>[1,2,3,5,7].includes(i))
];
const defaultTasks=['Gourmet breads','Meats & cheeses','Drinks','Desserts','Games & supplies','Decorations','Cleanup'];
let auth={circles:[]}, active=null, circle=null, tab='home', round=0, chat='Family Chat', thread='', album='', filter='Featured', morePrompts=false, moreGames=false, installEvent, toastTimer, gameTimer, missyMode='Just Me';
const initialUrl=new URL(location.href);
let incomingSpace=initialUrl.searchParams.get('space'),incomingThread=initialUrl.searchParams.get('chat');
let initialInvite=initialUrl.searchParams.get('invite')||sessionStorage.getItem('familyhood-invite');
if(initialInvite)sessionStorage.setItem('familyhood-invite',initialInvite);
if(initialInvite||incomingSpace) history.replaceState(null,'',location.pathname+location.hash);
const readTab=()=>tabs.some(t=>t[0]===location.hash.slice(1))?location.hash.slice(1):'home';
tab=readTab();
function notice(message){
 const output=$('dialog').open?$('dialog-status'):$('toast');
 output.textContent=message;
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>output.textContent='',3500);
}
function button(label,action,cls='button',attributes=''){return `<button type="button" class="${cls}" data-action="${esc(action)}" ${attributes}>${esc(label)}</button>`;}
function row(label,action,icon='',sub=''){return `<button type="button" class="rowbtn" data-action="${esc(action)}"><span class="symbol" aria-hidden="true">${icon}</span><span><strong>${esc(label)}</strong>${sub?`<span class="sub">${esc(sub)}</span>`:''}</span><span class="arrow" aria-hidden="true">›</span></button>`;}
function chip(label,action,on=false){return button(label,action,'chip',`aria-pressed="${on}"`);}
function field(name,label,{type='text',value='',required=true,extra=''}={}){return `<label>${esc(label)}<input class="field" name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} ${extra}></label>`;}
function text(name,label){return `<label>${esc(label)}<textarea class="field" name="${name}"></textarea></label>`;}
function select(name,label,values){return `<label>${esc(label)}<select class="field" name="${name}">${values.map(([key,title])=>`<option value="${esc(key)}">${esc(title)}</option>`).join('')}</select></label>`;}
function check(name,label,value='1',checked=false){return `<label class="check"><input type="checkbox" name="${name}" value="${esc(value)}" ${checked?'checked':''}>${esc(label)}</label>`;}
function form(action,content,label){return `<form data-form="${action}">${content}<button class="button">${esc(label)}</button></form>`;}

async function api(url,body){
 const response=await fetch('/api/'+url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json();
 if(!response.ok) throw Error(data.error||'Request failed.');
 return data;
}
function mine(item){return item.user===auth.user?.id;}
function items(kind){return circle?.items.filter(item=>item.kind===kind)||[];}
function entry(kind,key){return items(kind).find(item=>item.key===key);}
function own(kind,key=''){return items(kind).find(item=>mine(item)&&item.key===key);}
function named(id){return circle?.members.find(member=>member.id===id)?.name||'Family member';}
function manager(){return !!circle&&[circle.coordinator,circle.circle.owner].includes(auth.user?.id);}
function settings(key){return entry('settings',key)?.value||'';}
function eventName(){return settings('event')||'Christmas 2026';}
function dateLabel(value){return new Date(value+'T12:00').toLocaleDateString(undefined,{dateStyle:'medium'});}
function time(value){return new Date(value).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});}
function media(item){const file=item.media;if(!file)return '';return file.mime.startsWith('image/')?`<img class="media" src="${esc(file.url)}" alt="Family photo">`:`<video class="media" controls preload="metadata" src="${esc(file.url)}"></video>`;}
const mediaField=()=>field('media','Photo or video',{type:'file',required:false,extra:'accept="image/*,video/mp4,video/webm,video/quicktime"'});
function people(excludeSelf=true){return (circle?.members||[]).filter(m=>!excludeSelf||m.id!==auth.user.id).map(m=>[m.id,m.name]);}
function fileData(file){
 if(!file?.size)return '';
 const edited=mediaEdits.get(file);if(edited)return edited.toDataURL('image/jpeg',.88);
 if(file.size>8*1024*1024)throw Error('Choose media under 8 MB.');
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read the media.'));reader.readAsDataURL(file);});
}
async function load(){
 auth=await api('session');
 if(initialInvite){active=null;circle=null;render();return;}
 if(!auth.user&&auth.preview&&!initialInvite&&!sessionStorage.getItem('signed-out')){
  await api('demo',{}); auth=await api('session');
 }
 active=auth.circles.find(item=>item.id===incomingSpace)?.id||auth.circles.find(item=>item.id===active)?.id||auth.circles.find(item=>item.id===sessionStorage.getItem('familyhood-circle'))?.id||auth.circles[0]?.id;
 await refresh();
 if(incomingThread){const item=items('thread').find(item=>item.id===incomingThread);if(item){thread=item.id;chat=item.value;render();}}
 if(auth.user){incomingSpace=null;incomingThread=null;}
}
async function refresh(quiet=false){
 const selected=active;
 const next=selected?await api('circles/'+selected):null;
 if(selected!==active)return;
 const changed=JSON.stringify(circle)!==JSON.stringify(next);
 if(quiet&&(!changed||$('dialog').open||document.activeElement.closest('form')))return;
 circle=next;
 render();
}
async function write(kind,data){
 if(!active)throw Error('Choose a family space.');
 const out=await api('circles/'+active+'/items',{kind,...data});
 await refresh();
 return out;
}
function go(next){
 close();
 tab=next;
 if(location.hash!=='#'+next)history.pushState(null,'','#'+next);
 render();
 window.scrollTo(0,0);
 $('main').focus({preventScroll:true});
}
window.addEventListener('popstate',()=>{tab=readTab();close();render();});
function panel(title,html){
 $('dialog').innerHTML=`<div class="bar spread"><h2>${esc(title)}</h2>${button('Close','close','chip')}</div>${html}<p id="dialog-status" role="status"></p>`;
 if(!$('dialog').open)$('dialog').showModal();
}
function close(){if($('dialog').open)$('dialog').close();clearInterval(gameTimer);}
$('dialog').addEventListener('close',()=>clearInterval(gameTimer));
function render(){
 const current=tabs.find(t=>t[0]===tab);
 const home=tab==='home';
 const hasCircle=!!circle&&!initialInvite;
 const titles={ideas:'The Idea Room',memories:'Our Family Scrapbook'};
 $('header').className=home?'home':'';
 $('header').innerHTML=home&&hasCircle?`<div class="brand"><span class="brand-icon">♥</span><div><h1>Familyhood</h1><p>by SiteStyles</p></div></div><div class="top-links">${button('Our Family','directory','top-link')}${button('Our Events','schedule','top-link')}${button('Our Memories','scrapbook','top-link')}${button('Our Legacy','legacy','top-link')}</div><div class="top-tools">${button('⌕','search-family','round-icon','aria-label="Search family"')}${button('♧','alerts','round-icon','aria-label="Notifications"')}${button('☏','tab:tap-in','round-icon','aria-label="Family chats"')}${button('☰','menu','round-icon','aria-label="Family menu"')}<span class="preview-name">${esc(auth.user.name)}</span></div>`:!hasCircle?`<h1>Familyhood</h1><p>by SiteStyles</p>`:`${button('‹','tab:home','left','aria-label="Back to Home"')}<span class="icon" aria-hidden="true">${current[2]}</span><h1>${titles[tab]||current[1]}</h1><p>${current[3]}</p>`;
 $('nav').hidden=!hasCircle;
 $('nav').innerHTML=tabs.map(([key,label,,,shape])=>`<button type="button" data-action="tab:${key}" ${tab===key?'aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${shape}"/></svg>${label}</button>`).join('');
 $('main').className=home&&hasCircle?'home':'';
 if(!auth.user||initialInvite){$('main').innerHTML=`<section class="panel"><h2>${initialInvite?'Accept your invitation':'Family sign-in'}</h2>${authForm()}${auth.preview?button('Open sample preview','demo','link'):''}</section>`;return;}
 if(!hasCircle){$('main').innerHTML=`<section class="panel"><h2>My family profile</h2>${form('first-profile',field('name','My name',{value:auth.user.name})+field('family','Family name',{value:'Our Family'}),'Open family profiles')}${button('Sign out','logout','link')}</section>`;return;}
 $('main').innerHTML=({home:homeView,ideas:ideasView,plan:planView,'tap-in':chatView,fun:funView,memories:memoriesView})[tab]();
}
function authForm(){
 return form('auth',`${field('email','Email',{type:'email',extra:'autocomplete="email"'})}${field('password','Password',{type:'password',extra:'minlength="12" maxlength="200" autocomplete="current-password"'})}${field('name','Display name for a new account',{required:false})}${field('invite','Invitation code',{value:initialInvite||'',required:false})}`,initialInvite?'Join family circle':'Sign in');
}
function circleForm(){return form('circle',field('name','Space name')+check('joint','Create a joint event space'),'Create space');}
let slideIndex=0, feedFilter='All', calMonth=new Date();
function legacySpotlight(){
 const card=(key,name,caption)=>{const item=items('spotlight').find(x=>x.key===key);return `<article class="legacy-person ${key}">${item?.media?`<img src="${esc(item.media.url)}" alt="${esc(name)}">`:circle.circle.owner!==auth.user.id?'<span class="portrait-empty">♡</span>':`<button class="portrait-empty" data-action="spotlight:${key}" aria-label="Add portrait of ${esc(name)}">＋<small>Add portrait</small></button>`}<div class="portrait-copy"><h3>${esc(name)}</h3><span>♥</span><p>${esc(caption)}</p>${item?.media&&circle.circle.owner===auth.user.id?button('Change photo','spotlight:'+key,'portrait-edit'):''}</div></article>`;};
 return `<section class="panel legacy-spotlight"><h2>♛ Family Spotlight</h2><p class="spot-sub">Our Grandparents — The Heart of Big Glat</p>${card('gladdean','Gladdean','The Heart of Our Family')}${card('granddad','Granddad','Our Foundation, Our Legacy')}</section>`;
}
function socialNav(label,action,icon,on=false){return `<button class="side-link ${on?'active':''}" data-action="${esc(action)}"><span class="side-icon">${icon}</span><span>${esc(label)}</span></button>`;}
function actionTile(icon,label,action,variant=''){return `<button type="button" class="glow-tile ${variant}" data-action="${esc(action)}"><span aria-hidden="true">${icon}</span><strong>${esc(label)}</strong></button>`;}
function dateKey(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function projectRoom(){
 const project=items('venture').find(x=>x.text.toLowerCase().includes('big glat'));
 if(project)return action('venture',project.id);
 panel('Big Glat BBQ & Catering',`<div class="project-intro"><h3>Building our family business</h3><p>A family project inspired by Gladdean and Granddad. Contribute time, equipment, supplies or a pledge.</p><p><strong>Big Glat BBQ &amp; Catering</strong> · <a href="https://sitestyles.net/big-glat/">Visit Bill’s website</a></p></div>${form('start-big-glat','<p>Create the project in this family circle.</p>','Start family project')}`);
}
function familyBirthdays(){
 const members=items('birthday').filter(x=>x.shared||mine(x)).map(x=>({name:named(x.user),day:x.value.slice(5)}));
 const relatives=items('relative-birthday').map(x=>({name:x.text,day:x.value}));
 return members.concat(relatives).sort((a,b)=>a.day.localeCompare(b.day)||a.name.localeCompare(b.name));
}
function birthdaysPanel(){
 const birthdays=familyBirthdays();
 const months=Array.from({length:12},(_,index)=>new Date(2000,index,1).toLocaleString(undefined,{month:'long'}));
 const directory=months.map((month,index)=>{
  const entries=birthdays.filter(x=>Number(x.day.slice(0,2))===index+1);
  return entries.length ? '<section><h3>'+esc(month)+'</h3>'+entries.map(x=>'<p>'+Number(x.day.slice(3))+' · '+esc(x.name)+'</p>').join('')+'</section>' : '';
 }).join('');
 const add=circle.circle.owner===auth.user.id ? form('relative-birthday',field('name','Relative or friend’s name')+field('month','Month (1–12)',{type:'number',extra:'min="1" max="12"'})+field('day','Day',{type:'number',extra:'min="1" max="31"'}),'Add family birthday') : '';
 panel('Family birthdays',button('My birthday settings','profile','chip')+(directory||'<p>No birthdays added yet.</p>')+add);
}
function homeView(){
 const slides=[...items('slideshow'),...items('spotlight').filter(x=>['gladdean','granddad'].includes(x.key)).map(x=>({...x,text:x.key==='gladdean'?'Gladdean':'Granddad'}))].filter(x=>x.media?.mime.startsWith('image/'));
 const index=((slideIndex%(slides.length+1))+(slides.length+1))%(slides.length+1),slide=index?slides[index-1]:null,banner=items('spotlight').find(x=>x.key==='banner');
 const upcoming=settings('date'),project=items('venture').find(x=>x.text.toLowerCase().includes('big glat')),pledges=project?items('pledge').filter(x=>x.source===project.id):[];
 const events=items('calendar-event').filter(x=>x.value>=dateKey(new Date())).sort((a,b)=>a.value.localeCompare(b.value));
 const births=familyBirthdays().filter(x=>Number(x.day.slice(0,2))===new Date().getMonth()+1);
 const nav=[['Home','tab:home','⌂'],['Family Profiles','directory','♡'],['Family Tree','tree','♧'],['Phone Book','contacts','☏'],['Family Feed','feed-jump','▤'],['Family Chats','tab:tap-in','☏'],['Schedule Up','schedule','▦'],['Votes & Plans','tab:plan','☑'],['Events','schedule','✦'],['Birthdays','birthdays','♔'],['Memories','scrapbook','▧'],['Fun Room','tab:fun','◉'],['Skills & Business','ventures','▣'],['Big Glat Project','big-glat','♨'],['Contributions','big-glat','♥'],['Family Library','scrapbook','▤'],['Legacy Land','legacy','♧'],['Settings','menu','⚙']];
 const tiles=[['📷','Create a Post','post'],['▧','Upload Photos','post-photo','red'],['▶','Share a Video','post-video','red'],['▦','Update Calendar','schedule'],['▥','Start a Vote','round:0'],['✧','Plan an Event','tab:plan','orange'],['♥','Contribute','big-glat','red'],['▧','Add to Slideshow','add-slide']];
 const eventRow=(name,date,action,icon='▦')=>`<button class="event-line" data-action="${esc(action)}"><span class="event-date">${date?esc(new Date(date+'T12:00').toLocaleDateString('en-US',{month:'short'}).toUpperCase()):'TBD'}<b>${date?esc(date.slice(-2)):'–'}</b></span><span class="event-icon">${icon}</span><span><strong>${esc(name)}</strong><small>${date?esc(dateLabel(date)):'Date to be confirmed'}</small></span><b>›</b></button>`;
 return `<div class="social-layout mockup-layout"><aside class="social-sidebar"><nav aria-label="Family shortcuts">${nav.map(([n,k,i],idx)=>socialNav(n,k,i,idx===0)).join('')}</nav><button class="missy-dock" data-action="missy"><span>🧠</span><span><b>Missy</b><small>Family Assistant</small></span><span>🎙</span></button></aside><div class="social-main"><section class="family-slideshow bbq-banner ${!slide&&banner?.approvedBanner?'original-banner':''}" aria-label="Family slideshow">${slide?`<img src="${esc(slide.media.url)}" alt="${esc(slide.text)}"><div class="slide-copy"><h2>${esc(slide.text)}</h2><p>Shared by ${esc(named(slide.user))}</p></div>`:banner?.media?`<img class="custom-banner" src="${esc(banner.media.url)}" alt="Big Glat BBQ & Catering"><button class="banner-cta" data-action="big-glat">View Project ›</button>`:`<div class="bbq-glow" aria-hidden="true"></div><div class="slide-copy default-bbq"><span class="flame-mark">♨</span><h2>BIG GLAT</h2><p>BARBECUE &amp; CATERING</p><em>Building Our Family Business</em>${button('View Project ›','big-glat','button gold')}</div>`}<div class="slide-controls">${button('‹','slide:prev','chip','aria-label="Previous slide"')}${button('›','slide:next','chip','aria-label="Next slide"')}</div><div class="slide-dots">${Array.from({length:slides.length+1},(_,i)=>`<button data-action="slide-to:${i}" class="${i===index?'selected':''}" aria-label="Slide ${i+1}"></button>`).join('')}</div>${circle.circle.owner===auth.user.id?button('Change banner','spotlight:banner','banner-edit'):''}</section><section class="quick-actions" aria-label="Quick actions">${tiles.map(t=>actionTile(...t)).join('')}</section><div class="feed-events"><section class="panel timeline" id="family-timeline"><div class="bar spread"><h2>▤ Family Feed</h2><div class="chips feed-filters">${['All','Updates','Photos','Videos','Events','Projects'].map(x=>chip(x,'feed-filter:'+x,feedFilter===x)).join('')}</div></div>${feedFilter==='Projects'?`<div class="feed-empty"><h3>Big Glat — Family Project</h3><p>See family ventures and contributions.</p>${button('Open project','big-glat','button gold')}</div>`:feedView()}</section><section class="panel upcoming-card"><div class="bar spread"><h2>▦ Upcoming Events</h2>${button('View All ›','schedule','link')}</div>${events.slice(0,4).map(x=>eventRow(x.text,x.value,'calendar-day:'+x.value)).join('')}${eventRow(upcoming?eventName():'Family planning',upcoming,'schedule','🎄')}${button('＋ Add Event to Schedule Up','schedule','button full calendar-cta')}</section></div></div><aside class="social-right">${legacySpotlight()}<section class="panel birthday-card"><div class="bar spread"><h2>♔ Birthdays This Month</h2>${button('View All ›','birthdays','link')}</div>${births.map(x=>`<div class="birthday-row"><span>🎁</span><strong>${esc(x.name)}</strong><span>${esc(x.day)}</span></div>`).join('')||'<p class="muted">Add your family birthdays.</p>'}</section><section class="panel project-card"><h2>🔥 Big Glat — Family Project</h2><div class="bar spread"><span>Family contributions</span><b>${pledges.length}</b></div><div class="progress-track"><span style="width:${Math.min(100,pledges.length*10)}%"></span></div><p>Help us launch Big Glat BBQ &amp; Catering!</p>${button('Contribute Now ›','big-glat','button gold full')}</section></aside><section class="project-dock"><h2>Project<br>Quick Access</h2>${[['♨','Big Glat Project','big-glat','red'],['♥','Contributions','big-glat','orange'],['▦','Schedule Up','schedule'],['▧','Scrapbook','scrapbook','green'],['♧','Legacy Land','legacy'],['▤','Family Timeline','timeline','orange'],['♔','Birthdays','birthdays'],['✧','Idea Room','tab:ideas','orange']].map(t=>actionTile(...t)).join('')}</section></div>`;
}
const ideaTitle='Pajamas, Pancakes & Presents';
const paintTitle='Sip & Paint';
function ideasView(){
 const suggestions=items('suggestion');
 const match=filter==='Featured'?[]:ideas.filter(idea=>filter==='All'||idea[2]===filter);
 return `<div class="ideas-layout"><div>
 <button class="rowbtn missy" type="button" data-action="missy"><span class="missy-art" aria-hidden="true"></span><span><strong>Ask Missy ✨</strong><span class="sub">Let’s brainstorm together! What’s something fun we should do next?</span></span></button>
 <section class="section"><h2>Suggested Prompts</h2><div class="prompt-list">${prompts.slice(0,morePrompts?prompts.length:5).map((prompt,i)=>button('✦ '+prompt,'prompt:'+i,'chip prompt')).join('')}</div>${button(morePrompts?'Fewer Prompts ⌃':'More Prompts ⌄','more-prompts','chip full')}</section>
 </div><section><div class="bar spread"><h2>Explore Ideas</h2>${button(filter==='Featured'?'See All ›':'Featured','filter:'+(filter==='Featured'?'All':'Featured'),'link')}</div>
 ${filter==='Featured'?`<div class="grid">${[[ideaTitle,'pancakes',ideaTitle],[paintTitle,'paint','Christmas Sip & Paint']].map(([label,art,display])=>`<button type="button" class="art" data-action="idea:${esc(label)}"><img src="/art/${art}.webp" alt=""><span>${esc(display)}</span></button>`).join('')}</div>`:
 `<div class="chips">${['All','Holiday','Food','Stay in','Outdoors','Outings','Travel'].map(value=>chip(value,'filter:'+value,filter===value)).join('')}</div>
 <div class="grid section">${match.map(([icon,label,,desc])=>`<button type="button" class="panel rowbtn" data-action="idea:${esc(label)}"><span>${icon}</span><span><strong>${esc(label)}</strong><span class="sub">${esc(desc)}</span></span></button>`).join('')}</div>`}
 <section class="panel"><h2>Family Suggestions</h2>${suggestions.map(item=>row(item.text,'idea:'+item.text,'💡',named(item.user))).join('')||'<p class="muted">Share an idea to start the brainstorm.</p>'}
 ${form('suggestion',field('text','Your suggestion'),'Suggest an idea')}</section></section></div>`;
}
function options(index){
 if(index===0)return places;
 if(index===1)return [...new Set([...items('suggestion').map(idea=>idea.text),ideaTitle,'Ultimate Sandwich Bar',paintTitle,...ideas.map(idea=>idea[1])])].map(value=>[value]);
 if(index===2)return [...games.map(game=>game[0]),'Family dinner','Dessert table','Sandwich bar','Christmas photos','Holiday crafts'].map(value=>[value]);
 return [];
}
function planView(){
 const key=rounds[round], votes=own('vote',key)?.values||[], current=settings('date');
 const nextLabels=['Next: Choose the Experience','Next: Activities & Food','Next: Availability','Next: Final Decisions','Next: Budget & Volunteers','Next: Countdown'];
 let body='';
 if(round<=2){
  body=`<h2>${['Where Should We Meet?','What Should We Experience?','Activities & Food'][round]}</h2>${options(round).map(([value,details,art])=>`<button type="button" class="choice" data-action="vote:${esc(value)}" aria-pressed="${votes.includes(value)}">${art?`<img src="/art/${art}.webp" alt="">`:''}<span><strong>${esc(value)}</strong>${details?`<span class="sub">${esc(details)}</span>`:''}</span><span class="radio" aria-hidden="true">${votes.includes(value)?'●':'○'}</span></button>`).join('')}`;
 }else if(round===3){
  body=`<h2>When Can We Get Together?</h2><section class="panel">${form('availability',field('date','Add a date',{type:'date'}),'Add availability')}${votes.map(value=>row(dateLabel(value),'vote:'+value,'✓','Select to remove')).join('')}</section>`;
 }else if(round===4){
  body=`<h2>Review & Compromise</h2>${rounds.slice(0,4).map(value=>{
   const tally=new Map();
   for(const vote of items('vote').filter(item=>item.key===value))for(const choice of vote.values)tally.set(choice,(tally.get(choice)||0)+1);
   const result=entry('decision',value)?.value||'';
   return `<section class="panel"><h3>${esc(value[0].toUpperCase()+value.slice(1))}</h3>${[...tally].sort((a,b)=>b[1]-a[1]).map(([option,count])=>`<div class="bar spread"><span>${esc(option)}</span><span>${count} ${count===1?'vote':'votes'}</span></div>`).join('')||'<p class="muted">Awaiting votes.</p>'}${result?`<p>Agreed choice · ${esc(result)}</p>`:''}${manager()?form('decision',`<input type="hidden" name="key" value="${value}">`+field('value','Agreed choice',{value:result,type:value==='availability'?'date':'text'}),'Save decision'):''}</section>`;
  }).join('')}${manager()?form('review',text('note','Compromise or review notes'),'Share notes'):''}${settings('review')?`<p class="notice wrap">${esc(settings('review'))}</p>`:''}`;
 }else if(round===5){
  body=`<h2>Budget & Volunteers</h2><section class="panel"><h3>Budget per household</h3><p>${settings('budget')?'$'+esc(settings('budget')):'Awaiting a budget.'}</p>${manager()?form('budget',field('amount','Proposed amount',{type:'number',value:settings('budget'),extra:'min="0" max="1000000" step=".01"'}),'Save budget'):''}</section>
  <section class="panel"><h3>Contribution Assignments</h3>${[...new Set([...defaultTasks,...items('task').map(item=>item.text)])].map(value=>{
   const claim=entry('claim',value), ownClaim=claim&&(mine(claim)||claim.assignee===auth.user.id);
   return `<div class="section"><strong>${esc(value)}</strong><div class="bar spread"><span class="muted">${claim?esc(named(claim.assignee||claim.user)):'Still needed'}</span>${!claim||ownClaim||manager()?button(claim?'Release':'I’ll bring it','claim:'+value,'chip'):''}${manager()&&!claim&&people().length?button('Assign','assign:'+value,'chip'):''}</div></div>`;
  }).join('')}${form('task',field('text','Add a contribution'),'Add contribution')}</section>
  <section class="panel"><h3>Pass the Torch</h3><p>Coordinator · ${esc(named(circle.coordinator))}</p>${manager()?form('torch',select('member','Next coordinator',people(false)),'Pass the Torch'):''}</section>`;
 }else{
  const date=current||entry('decision','availability')?.value;
  const remaining= date?Math.round((new Date(date+'T12:00')-new Date(new Date().toDateString()+' 12:00'))/86400000):null;
  body=`<section class="panel"><h2>${esc(eventName())}</h2><p>${remaining===null?'Date to be confirmed':remaining<0?'Event date passed':remaining===0?'Today is the day!':remaining+' days to go'}</p><p>${esc(entry('decision','location')?.value||'Location to be confirmed')}</p></section>${row('Schedule Up','schedule','🗓️')}${row('Schedule to Go','travel','📍')}`;
 }
 return `<div class="plan-layout"><div class="steps" aria-label="Planning rounds">${rounds.map((title,i)=>button(String(i+1),'round:'+i,'step',`aria-label="${esc(title)}" ${i===round?'aria-current="step"':''}`)).join('')}</div>
 <p>Round ${round+1} of 7</p>${body}${round<6?button(nextLabels[round]+' →','round:'+(round+1),'button full'):''}</div>`;
}
function feedView(){
 const pinned=new Set(items('pin').map(pin=>pin.source));
 return items('feed').filter(p=>feedFilter==='All'||(feedFilter==='Photos'&&p.media?.mime.startsWith('image/'))||(feedFilter==='Videos'&&p.media?.mime.startsWith('video/'))||(feedFilter==='Events'&&p.value==='Event')||(feedFilter==='Updates'&&p.value==='Update')).sort((a,b)=>Number(pinned.has(b.id))-Number(pinned.has(a.id))||b.created-a.created).map(post=>{
  const reactions=items('reaction').filter(item=>item.source===post.id);
  return `<article class="panel wrap"><div class="bar spread"><span>${profilePhoto(post.user)}${button(named(post.user),'member:'+post.user,'link')}</span><small>${pinned.has(post.id)?'📌 ':''}${esc(post.value)} · ${esc(new Date(post.created).toLocaleString())} · ${post.audience?'Selected members':'Circle'}</small></div>
  <p>${esc(post.text)}</p>${media(post)}
  <div class="chips section">${button('♡ '+reactions.length,'react:'+post.id,'chip')}${button('Comment','comment:'+post.id,'chip')}${button('Save memory','save-memory:'+post.id,'chip')}${manager()?button(pinned.has(post.id)?'Unpin':'Pin','pin:'+post.id,'chip'):''}${post.value==='Event'?button('Plan this event','convert:'+post.id,'chip'):''}</div>
  ${items('comment').filter(item=>item.source===post.id).reverse().map(item=>`<p><strong>${esc(named(item.user))}</strong> ${esc(item.text)}</p>`).join('')}</article>`;
 }).join('')||`<div class="feed-empty"><div class="empty-avatar">♡</div><h3>Our story starts here.</h3><p>Share a family update, a favorite picture or a memory.</p><div class="chips">${button('Create first post','post','button gold')}${button('Open Scrapbook','scrapbook','chip')}</div></div>`;
}
function sampleChat(){
 return '<small>Illustrative preview conversation</small>'+[
  ['Uncle Kevin','8:14 PM','I can bring the panini press for the sandwich bar! 👍'],
  ['Aunt Natasha','8:27 PM','Perfect! I’ll handle the breads and desserts. 🍰'],
  ['Cousin Jay','8:33 PM','Don’t forget the games! Can we do the Don’t Laugh Challenge too? 🤣'],
  ['Missy ✨','8:34 PM','✅ Added! I’ve updated the activity list and supply needs for the Christmas event.']
 ].map(([name,at,body],i)=>`<article class="sample"><img src="/art/${i===3?'missy.png':'chat'+i+'.webp'}" alt=""><div><small><strong>${name}</strong> · ${at}</small><p class="bubble ${i===3?'missy-bubble':''}">${body}</p></div></article>`).join('');
}
function chatView(){
 const types=['Family Chat','Event Chat','Direct Messages','Cousin Chat','Surprise Party'];
 const activeThread=items('thread').find(item=>item.id===thread&&item.value===chat);
 const publicChat=chat==='Family Chat'||chat==='Event Chat';
 const key=activeThread?.id||chat;
 const visibleMessages=items('message').filter(item=>activeThread?item.thread===key:publicChat&&!item.thread&&item.key===chat);
 const otherTypes=items('thread').filter(item=>item.value===chat);
 return `<div class="chips">${types.slice(0,3).map(value=>chip(value,'chat:'+value,chat===value)).join('')}${button('＋','chat-tools','chip','aria-label="Chat options"')}</div>
 ${!publicChat||otherTypes.length?`<section class="panel"><h2>${esc(chat)}</h2>${otherTypes.map(item=>row(item.text,'thread:'+item.id,'💬',item.id===thread?'Open':'')).join('')}${button('New chat','new-chat','chip')}</section>`:''}
 ${activeThread?`<p class="muted">${activeThread.members.map(named).map(esc).join(' · ')}</p>`:''}
 ${publicChat||activeThread?`<div class="thread">${visibleMessages.reverse().map(item=>`<article class="bubble ${mine(item)?'mine':''}"><strong>${esc(named(item.user))}</strong> <small>${time(item.created)}</small><p>${esc(item.text)}</p>${media(item)}${item.media?button('Save to Memories','save-memory:'+item.id,'chip'):''}</article>`).join('')||(auth.user.demo&&chat==='Family Chat'&&!thread?sampleChat():'<p class="empty">Start the conversation.</p>')}</div>
 <form class="composer" data-form="message"><input class="field" name="text" spellcheck="true" autocorrect="on" autocapitalize="sentences" aria-label="Message" placeholder="Type a message…" maxlength="2500" required>${draftTools()}<button class="button">Send</button>${button('＋','attach','chip','aria-label="Attach media"')}</form>
 <div class="chips section">${button('Quick Responses','responses','chip')}${button('Expressions','expressions','chip')}${button('Lost in Translation','clarify','chip')}${button('Match offers & needs','matches','chip')}</div>`:''}
 ${items('expression').length?`<section class="panel"><h2>Expressions</h2>${items('expression').map(item=>`<p>${esc(named(item.user))} · ${esc(item.text)}</p>`).join('')}</section>`:''}
 ${items('match').map(item=>`<div class="panel"><p>${esc(item.text)} · ${esc(item.accepted?'Confirmed':'Awaiting confirmation')}</p>${!mine(item)&&!item.accepted?button('Confirm match','confirm-match:'+item.id,'chip'):''}</div>`).join('')}`;
}
function funView(){
 return `<div class="games">${games.slice(0,moreGames?games.length:5).map(([name,desc],i)=>i<5?`<button type="button" class="art" data-action="game:${i}"><img src="/art/game${i}.webp" alt="${esc(name)}"></button>`:row(name,'game:'+i,'🎮',desc)).join('')}</div><div class="section">${button(moreGames?'See Fewer Games ⌃':'See More Games ⌄','more-games','chip full')}</div>`;
}
function memoriesView(){
 if(!album)return `<div class="scrapbook-home"><section class="panel scrapbook-title"><h2>Our Family Scrapbook</h2><p>Preserve family photos, videos and stories together.</p></section><div class="scrapbook-grid">${albums.map((name,i)=>{const entries=items('memory').filter(x=>x.value===name),photo=entries.find(x=>x.media?.mime.startsWith('image/'));return `<button class="scrapbook-album" data-action="album:${esc(name)}">${photo?`<img src="${esc(photo.media.url)}" alt="">`:`<span>${albumIcons[i]}</span>`}<strong>${esc(name)}</strong><small>${entries.length} memories</small></button>`;}).join('')}</div></div>`;
 const memories=items('memory').filter(item=>item.value===album);
 return `<div class="bar spread"><h2>${esc(album)}</h2>${button('All memories','album:','chip')}</div>
 <section class="panel">${form('memory',text('text','Memory or caption')+friendlyMedia('image/*,video/mp4,video/webm,video/quicktime','Add photo or video')+audienceControls(),'Save memory')}</section>
 ${memories.map(item=>`<article class="panel wrap"><p>${esc(item.text)}</p>${media(item)}${item.source?media(circle.items.find(source=>source.id===item.source)||{}):''}<small>${esc(named(item.user))}</small></article>`).join('')||'<p class="empty">Add the first memory.</p>'}`;
}
function audienceControls(){
 return people().length?`<details class="section"><summary>Choose a limited audience</summary>${people().map(([id,name])=>check('audience',name,id)).join('')}<small>With no selections, everyone in this circle can see the post.</small></details>`:'';
}
function menu(){
 panel('Familyhood by SiteStyles',`${auth.user.owner?'<a class="button" href="/admin">Return to Owner HQ</a>':''}<section class="panel"><h3>Family spaces</h3>${auth.circles.map(item=>row(item.name,'circle:'+item.id,item.joint?'🎄':'👥',item.id===active?'Current space':'')).join('')}${circleForm()}</section>
 ${auth.user.demo?'<p class="notice">Sample preview. Use fictional information.</p>':''}
 ${row('Family timeline','timeline','♧')}${row('Profile & birthdays','profile','👤')}${row('Schedule Up','schedule','🗓️')}${row('Schedule to Go','travel','📍')}${row('Notifications','alerts','🔔')}${row('Install Familyhood','install','⬇')}${row('Family Ventures','ventures','🤝')}${row('Opportunity Watch','opportunities','🔎')}
 ${circle.circle.owner===auth.user.id&&!auth.user.demo?row('Family access & invitations','family-access','✉'):''}
 ${auth.user.demo?button('Family sign-in','logout','link'):button('Sign out','logout','link')}`);
}
function alerts(){
 const reminders=items('reminder').filter(mine);
 const birthdays=items('birthday').filter(item=>item.shared&&!mine(item));
 panel('Notifications',`<div class="chips">${button('Enable notifications','enable-push')}${button('Turn off','disable-push','chip')}</div>
 <section class="panel"><h3>Gentle reminders</h3>${form('reminder',field('text','Reminder')+field('date','Date',{type:'date'}),'Save reminder')}${reminders.map(item=>row(item.text,'remove-reminder:'+item.id,'🔔',dateLabel(item.value)+' · Select to remove')).join('')}</section>
 ${birthdays.length?`<section class="panel"><h3>Shared birthdays</h3>${birthdays.map(item=>`<p>${esc(named(item.user))} · ${new Date(item.value+'T12:00').toLocaleDateString(undefined,{month:'long',day:'numeric'})}</p>`).join('')}</section>`:''}`);
}
function profilePhoto(user){
 const photo=items('profile-photo').find(x=>x.user===user);
 return photo?.media?'<img src="'+esc(photo.media.url)+'" alt="" width="42" height="42" style="object-fit:cover;border:2px solid #d7a64f;border-radius:50%;vertical-align:middle"> ':'';
}
function profile(){
 const kin=own('kinship');
 const birthday=own('birthday');
 panel('Profile & Birthdays',profilePhoto(auth.user.id)+form('profile-photo',friendlyMedia('image/*','Choose my profile photo'),'Save profile photo')+form('profile',field('name','Display name',{value:auth.user.name}),'Save profile')+form('kinship',field('relationship','My place in the family',{value:kin?.text,extra:'placeholder="Second grandchild"'})+'<label>Parent in this circle<select name="parent"><option value="">Unlisted</option>'+people().map(([id,name])=>'<option value="'+esc(id)+'" '+(id===kin?.value?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>','Save family connection')+`<section class="panel"><h3>Birthday settings</h3>${form('birthday',field('date','Birthday',{type:'date',value:birthday?.value})+check('shared','Make my birthday visible to this circle','1',birthday?.shared)+check('notify','Remind me on my birthday','1',birthday?.notify),'Save birthday')}</section>`);
}
function schedule(){
 const y=calMonth.getFullYear(),m=calMonth.getMonth(),first=new Date(y,m,1).getDay(),last=new Date(y,m+1,0).getDate();
 const fmt=d=>[y,String(m+1).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
 const events=items('calendar-event'),date=settings('date')||entry('decision','availability')?.value,place=entry('decision','location')?.value;
 const cells=Array.from({length:first+last},(_,i)=>{const d=i-first+1;if(d<1)return '<span></span>';const key=fmt(d),e=events.filter(x=>x.value===key),photo=e.find(x=>x.media?.mime.startsWith('image/'));return `<button class="cal-day" data-action="calendar-day:${key}" aria-label="${esc(dateLabel(key))}, ${e.length} events">${photo?`<img src="${esc(photo.media.url)}" alt="">`:''}<span>${d}</span>${e.length||date===key?`<small>${e.length||1} event${e.length>1?'s':''}</small>`:''}</button>`;}).join('');
 panel('Schedule Up',`<div class="bar spread">${button('‹','calendar-month:prev','chip')}<h3>${esc(calMonth.toLocaleDateString(undefined,{month:'long',year:'numeric'}))}</h3>${button('›','calendar-month:next','chip')}</div><div class="calendar-grid">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>`<small>${x}</small>`).join('')}${cells}</div><p>Tap any date to add an event or photo.</p><section class="panel"><h3>${esc(eventName())}</h3><p>${date?dateLabel(date):'Date to be confirmed'} · ${esc(place||'Location to be confirmed')}</p>${manager()?form('schedule',field('name','Event name',{value:eventName()})+field('date','Event date',{type:'date',value:date,required:false}),'Save family plan'):''}${date?button('Add to my calendar','calendar'):''}</section>`);
}
function calendarDay(date){
 const events=items('calendar-event').filter(x=>x.value===date);
 panel(dateLabel(date),`${button('Back to calendar','schedule','chip')}${events.map(x=>`<article class="panel"><strong>${esc(x.text)}</strong>${media(x)}<small>${esc(named(x.user))}</small></article>`).join('')}${form('calendar-event',hidden('date',date)+field('text','Event or memory')+friendlyMedia('image/*','Add a photo to this date'),'Save to calendar')}`);
}
function friendlyMedia(accept='image/*,video/mp4,video/webm',label='Add photo or video'){
 return `<label class="upload-tile">📎 ${esc(label)}<input name="media" type="file" accept="${esc(accept)}" class="friendly-file"><small class="file-name">No attachment yet</small></label>`;
}
function travel(){
 const place=entry('decision','location')?.value||own('vote','location')?.values[0];
 panel('Schedule to Go',`<p>${esc(place||'Choose a location in Let’s Plan.')}</p>${place&&place!=='On the Road'?`<p><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(place)}" target="_blank" rel="noopener noreferrer">Open directions in Maps</a></p>`:''}`);
}
function ideaPanel(name){
 const idea=ideas.find(item=>item[1]===name);
 const interested=own('interest',name);
 panel(name,`<p>${esc(idea?.[3]||'Suggested by your family circle.')}</p><p>${items('interest').filter(item=>item.key===name).length} interested</p>
 <div class="chips section">${chip(interested?'♥ Interested':'♡ Interested','interest:'+name,!!interested)}${button('Add to the experience vote','idea-to-plan:'+name)}</div>`);
}
const promptIdeas=[[ideaTitle,'Christmas Color Takeover','Christmas Around the World'],['Family Game Show Night','Family Hike','Family Memory Night'],['Bowling Tournament','Aquarium Trip','Cabin Weekend'],[ideaTitle,'Backyard Movie Night','Family Bake-Off'],['Family Game Show Night','Scavenger Hunt','Family Memory Night'],['Cabin Weekend','Beach Getaway','Theme Park Adventure'],[]];
function missy(index){
 const suggestions=promptIdeas[index]||[];
 panel('Ask Missy ✨',`<div class="bar"><span class="missy-art portrait" role="img" aria-label="Missy, the gold brain mascot"></span><div class="chips">${['Just Me','Together'].map(value=>chip(value,'missy-mode:'+value,missyMode===value)).join('')}</div></div>
 <p class="notice">Built-in suggestions. Choose an idea to decide whether to share it with the circle.</p>
 <div class="prompt-list">${prompts.map((value,i)=>chip(value,'prompt:'+i,i===index)).join('')}</div>
 ${index===6?`<p>${items('claim').filter(item=>(item.assignee||item.user)===auth.user.id).map(item=>esc(item.key)).join(', ')||'You haven’t claimed a contribution yet.'}</p>`:''}
 ${suggestions.map(value=>`<div class="section">${row(value,'idea:'+value,'✨')}${missyMode==='Together'?button('Share with this circle','missy-share:'+value,'chip'):''}</div>`).join('')}`,'missy');
}
function responsePanel(){
 const current=items('response').find(item=>mine(item)&&item.key===chat&&(item.thread||'')===thread);
 const values=current?.values||[];
 const others=items('response').filter(item=>!mine(item)&&item.key===chat&&(item.thread||'')===thread);
 panel('Quick Responses',`<p>Choose as many as apply. You can edit your choices anytime.</p>${form('response',responses.map(value=>check('value',value,value,values.includes(value))).join(''),'Save responses')}
 ${others.map(item=>`<p><strong>${esc(named(item.user))}</strong> · ${item.values.map(esc).join(', ')}</p>`).join('')}`);
}
function newChat(){
 panel('New chat',people().length?form('thread',field('text','Chat name')+select('type','Chat type',['Family Chat','Event Chat','Direct Messages','Cousin Chat','Surprise Party'].map(value=>[value,value]))+'<fieldset><legend>Who can see this chat?</legend>'+people().map(([id,name])=>check('member',name,id)).join('')+'</fieldset>','Create chat'):'<p>Invite family members to create a shared or private chat.</p>');
}
function expressionsPanel(){
 panel('Expressions',people().length?form('expression',select('member','Recipient',people())+select('text','Expression',expressions.map(value=>[value,value])),'Send privately'):'<p>Invite a family member to send an expression.</p>');
}
function clarify(){
 panel('Lost in Translation',`<p>Take a moment to check what the other person meant before replying.</p>
 ${form('clarify',text('text','What would you like to clarify?'),'Draft privately')}`);
}
function matches(){
 const available=items('response').filter(item=>item.key===chat&&(item.thread||'')===thread&&!mine(item)&&item.values.length);
 panel('Match offers & needs',available.length?`<p>${available.map(item=>esc(named(item.user))+': '+item.values.map(esc).join(', ')).join('<br>')}</p>${form('match',select('member','Ask to match',available.map(item=>[item.user,named(item.user)]))+field('text','Proposed match'),'Request confirmation')}`:'<p>Family responses appear here when members share an offer or need in this chat.</p>');
}
const strengths=['Finance','Reading & writing','Communications','Building & DIY','Networking','Hands-on','Cooking','Email & admin','Sign-ups & follow-ups','Leadership','Learning'];
function ventures(){
 const profile=own('strength');
 panel('Family Ventures',`<h3>Proposal board</h3>${items('venture').map(item=>row(item.text,'venture:'+item.id,'🤝')).join('')||'<p class="muted">No proposals yet.</p>'}
 <section class="panel">${form('venture',text('text','Proposal')+field('link','Optional HTTPS resource',{type:'url',required:false})+audienceControls(),'Share proposal')}</section>
 <section class="panel"><h3>Our Strengths</h3>${form('strength',strengths.map(value=>check('strength',value,value,profile?.values.includes(value))).join('')+check('shared','Opt in to share my strengths for matching','1',profile?.shared),'Save strengths')}
 ${items('strength').filter(item=>!mine(item)).map(item=>`<p>${esc(named(item.user))} · ${item.values.map(esc).join(', ')}</p>`).join('')}</section>`);
}
function opportunities(){
 panel('Opportunity Watch',`<p>Share a sourced opportunity after reviewing its dates, eligibility and link.</p>
 ${items('opportunity').map(item=>`<article class="panel"><p>${esc(item.text)}</p><p>${esc(item.key)}</p><a href="${esc(item.value)}" target="_blank" rel="noopener noreferrer">Source</a><div class="chips section">${button('Convert to plan','convert:'+item.id,'chip')}${button('Reshare','reshare:'+item.id,'chip')}</div></article>`).join('')}
 ${form('opportunity',text('text','Opportunity and eligibility')+field('date','Date or deadline',{type:'date'})+field('link','Source URL',{type:'url'})+check('approved','I reviewed the source and approve sharing'),'Share opportunity')}`);
}
async function familyAccess(){
 const {pending}=await api('circles/'+active+'/invite');
 return panel('Family access & invitations',form('invite',field('email','Invitee email',{type:'email'}),'Create invitation')+'<h3>Joined family members</h3>'+circle.members.map(m=>row(m.name,'member:'+m.id,'♡')).join('')+'<h3>Pending invitations</h3>'+pending.map(i=>'<article><strong>'+esc(i.email)+'</strong><small> · Expires '+esc(new Date(i.expires).toLocaleDateString())+'</small><div>'+button('New link','renew-invite:'+i.email,'chip')+button('Revoke','revoke-invite:'+i.email,'chip')+'</div></article>').join(''));
}
async function issueInvite(email){
 const item=await api('circles/'+active+'/invite',{email}),url=new URL(location.pathname,location.origin);
 url.searchParams.set('invite',item.code);
 panel('Invitation ready','<p>Share privately with '+esc(email)+'. This link expires in seven days.</p>'+field('link','Invitation link',{value:url.href,extra:'readonly'})+button('Copy link','copy-invite')+(navigator.share?button('Share link','share-invite'):'')+button('View invitations','family-access','chip'));
}
function canEditContact(x){return mine(x)||manager();}
function phoneBook(){
 const contacts=items('contact').slice().sort((a,b)=>a.text.localeCompare(b.text,undefined,{sensitivity:'base'}));
 const cards=contacts.map(x=>{
  const number=normalizePhone(x.phone);
  const match=[x.text,x.phone,x.email,formatPhone(x.phone)].filter(Boolean).join(' ').toLowerCase();
  const detail=(x.phone?'<span class="contact-number">'+esc(formatPhone(x.phone))+'</span>':'')+(x.email?'<span class="contact-email">'+esc(x.email)+'</span>':'');
  const links=(number?'<a class="contact-action" href="tel:'+esc(number)+'">Call</a><a class="contact-action" href="sms:'+esc(number)+'">Text</a>':'')+(x.email?'<a class="contact-action" href="mailto:'+esc(x.email)+'">Email</a>':'')+(canEditContact(x)?button('Edit','contact-edit:'+x.id,'contact-action'):'');
  return '<article class="contact-card" data-contact-search="'+esc(match)+'"><div class="contact-info"><span class="contact-avatar" aria-hidden="true">'+esc(contactInitials(x.text))+'</span><div class="contact-details"><strong>'+esc(x.text)+'</strong>'+detail+'</div></div><div class="contact-actions">'+links+'</div></article>';
 }).join('');
 panel('Family phone book','<div class="phone-book"><div class="contact-toolbar"><label>Search contacts<input class="field" type="search" data-contact-filter placeholder="Name, phone or email"></label>'+button('+ Add contact','contact-add','button')+'</div><p data-contact-count role="status">'+contacts.length+' contacts</p><div class="contact-list">'+cards+'</div><p data-contact-empty '+(contacts.length?'hidden':'')+'>No contacts to show.</p></div>');
}
function contactForm(item){
 const id=item?.id||'';
 panel(id?'Edit contact':'Add contact',button('Back to contacts','contacts','chip')+'<p>Enter a name and at least one way to reach this person.</p>'+form('contact','<input type="hidden" name="contactId" value="'+esc(id)+'">'+field('name','Full name',{value:item?.text||'',extra:'autocomplete="name" maxlength="120"'})+field('phone','Phone number',{type:'tel',required:false,value:formatPhone(item?.phone),extra:'inputmode="tel" autocomplete="tel" aria-describedby="contact-phone-help" maxlength="40" data-contact-phone'})+'<p id="contact-phone-help">U.S. numbers need 10 digits. International numbers should start with + and country code.</p>'+field('email','Email',{type:'email',required:false,value:item?.email||'',extra:'autocomplete="email" maxlength="254"'}),id?'Save changes':'Save contact'));
 $('dialog').querySelector('input[name="name"]')?.focus();
}
document.addEventListener('input',event=>{
 const el=event.target;
 if(el.matches('[data-contact-phone]')){
  if(el.selectionStart===el.value.length&&!String(event.inputType||'').startsWith('delete'))el.value=formatPhoneInput(el.value);
  el.setCustomValidity('');return;
 }
 if(!el.matches('[data-contact-filter]'))return;
 const q=el.value.trim().toLowerCase(),d=q.replace(/\D/g,'');let shown=0;
 for(const item of $('dialog').querySelectorAll('[data-contact-search]')){
  const s=item.dataset.contactSearch;
  item.hidden=!(s.includes(q)||(d&&/^[+\d().\s-]+$/.test(q)&&s.replace(/\D/g,'').includes(d)));
  if(!item.hidden)shown++;
 }
 $('dialog').querySelector('[data-contact-count]').textContent=shown+' contacts';
 $('dialog').querySelector('[data-contact-empty]').hidden=shown!==0;
});

async function action(key,value){
 if(key==='family-access')return familyAccess();
 if(key==='renew-invite')return issueInvite(value);
 if(key==='revoke-invite'){await api('circles/'+active+'/invite',{email:value,revoke:true});return familyAccess();}
 if(key==='copy-invite'||key==='share-invite'){
   const input=$('dialog').querySelector('input[name=link]');if(!input)return;
   if(key==='share-invite')return navigator.share({title:'Join our family circle',url:input.value});
   try{await navigator.clipboard.writeText(input.value);notice('Invitation copied.');}catch{input.select();notice('Select Copy to copy this invitation.');}return;
 }

 if(key==='directory')return panel('Family profiles',circle.members.map(m=>row(m.name,'member:'+m.id,'♡',items('kinship').find(x=>x.user===m.id)?.text)).join('')+button('My profile','profile'));
 if(key==='member'){
   const m=circle.members.find(m=>m.id===value);
   if(m)return panel(m.name,profilePhoto(m.id)+'<p>'+esc(items('kinship').find(x=>x.user===value)?.text||'Family member')+'</p>'+button('Family tree','tree')+(m.id===auth.user.id?button('Edit my profile','profile'):''));
 }
 if(key==='tree'){
   const kin=new Map(items('kinship').map(x=>[x.user,x])),seen=new Set();
   function branch(m){
     if(seen.has(m.id))return '';
     seen.add(m.id);
     const children=circle.members.filter(n=>kin.get(n.id)?.value===m.id).map(branch).join('');
     return '<li>'+button(m.name,'member:'+m.id,'link')+' '+esc(kin.get(m.id)?.text||'')+(children?'<ul>'+children+'</ul>':'')+'</li>';
   }
   const roots=circle.members.filter(m=>!kin.get(m.id)?.value);
   return panel('Family tree','<h3>Gladdean &amp; William</h3><ul>'+roots.map(branch).join('')+circle.members.map(branch).join('')+'</ul>'+button('Add my family connection','profile'));
 }
 if(key==='contacts')return phoneBook();
 if(key==='contact-add')return contactForm();
 if(key==='contact-edit'){
  const item=items('contact').find(x=>x.id===value);
  if(!item||!canEditContact(item))throw Error('You cannot edit this contact.');
  return contactForm(item);
 }
 if(key==='tab')return go(value);
 if(key==='close')return close();
 if(key==='menu')return menu();
 if(key==='alerts')return alerts();
 if(key==='profile')return profile();
 if(key==='schedule')return schedule();
 if(key==='search-family')return panel('Search family',form('search-family',field('text','Search posts, memories and projects'),'Search'));
 if(key==='feed-jump'){if(tab!=='home')go('home');$('family-timeline')?.scrollIntoView({behavior:'smooth'});return;}
 if(key==='scrapbook'){album='';return go('memories');}
 if(key==='birthdays')return birthdaysPanel();
 if(key==='big-glat')return projectRoom();
 if(key==='slide-to'){slideIndex=Number(value);return render();}
 if(key==='spotlight'){const names={gladdean:'Gladdean',granddad:'Granddad',banner:'Big Glat banner'};if(!names[value])return;return panel('Add '+names[value],form('spotlight',hidden('key',value)+friendlyMedia('image/png,image/jpeg,image/webp,image/gif','Select a photo'),'Save photo')+'<p>Visible only inside this family circle.</p>');}

 if(key==='slide'){slideIndex+=value==='next'?1:-1;return render();}
 if(key==='feed-filter'){feedFilter=value;return render();}
 if(key==='post-photo')return postPanel('','photo');
 if(key==='post-video')return postPanel('','video');
 if(key==='add-slide')return panel('Add to family slideshow',form('slideshow',field('text','Photo caption',{required:false})+friendlyMedia('image/*','Select a family photo'),'Share to slideshow')+'<p>Everyone in this family circle can see this photo.</p>');
 if(key==='calendar-month'){calMonth=new Date(calMonth.getFullYear(),calMonth.getMonth()+(value==='next'?1:-1),1);return schedule();}
 if(key==='calendar-day')return calendarDay(value);
 if(key==='legacy')return panel('Legacy Land',`<p>Where generations grow together.</p>${row('Big Glat & family ventures','ventures','🔥')}${row('Family timeline','timeline','🌳')}${row('Tributes','album:Tributes','♡')}${row('Contribute skills or resources','ventures','🤝')}${row('Family opportunities','opportunities','✦')}`);
 if(key==='timeline'){
  const memories=[...items('milestone'),...items('feed').filter(x=>x.value==='Milestone')].sort((a,b)=>(a.kind==='milestone'?a.value:dateKey(new Date(a.created))).localeCompare(b.kind==='milestone'?b.value:dateKey(new Date(b.created))));
  return panel('Family timeline',memories.map(x=>`<article class="panel"><small>${dateLabel(x.kind==='milestone'?x.value:dateKey(new Date(x.created)))}</small><h3>${esc(x.text)}</h3>${media(x)}</article>`).join('')+form('milestone',field('date','Milestone date',{type:'date'})+field('text','Family milestone')+friendlyMedia(),'Add to timeline'));
 }
 if(key==='travel')return travel();
 if(key==='ventures')return ventures();
 if(key==='opportunities')return opportunities();
 if(key==='cancel-invite'){sessionStorage.removeItem('familyhood-invite');initialInvite=null;return load();}
 if(key==='demo'){initialInvite=null;await api('demo',{});sessionStorage.removeItem('signed-out');await load();return;}
 if(key==='logout'){
  const registration='serviceWorker' in navigator?await navigator.serviceWorker.getRegistration():null;
  const subscription=registration?.pushManager?await registration.pushManager.getSubscription():null;
  await api('logout',{endpoint:subscription?.endpoint});
  await subscription?.unsubscribe().catch(()=>{});sessionStorage.setItem('signed-out','1');active=null;close();await load();return;}
 if(key==='circle'){active=value;sessionStorage.setItem('familyhood-circle',active);thread='';chat='Family Chat';album='';await refresh();return go('home');}
 if(key==='round'){round=Number(value);return go('plan');}
 if(key==='filter'){filter=value;return render();}
 if(key==='more-prompts'){morePrompts=!morePrompts;return render();}
 if(key==='random-game')return action('game',String(Math.floor(Math.random()*games.length)));
 if(key==='more-games'){moreGames=!moreGames;return render();}
 if(key==='missy')return missy();
 if(key==='missy-mode'){missyMode=value;return missy();}
 if(key==='prompt')return missy(Number(value));
 if(key==='missy-share')return panel('Share a Missy suggestion',form('suggestion',field('text','Suggestion to share',{value}),'Share with circle'));
 if(key==='idea')return ideaPanel(value);
 if(key==='interest'){const item=own('interest',value);await write('interest',{key:value,remove:!!item});return ideaPanel(value);}
 if(key==='idea-to-plan'){
  if(!items('suggestion').some(item=>item.text===value))await write('suggestion',{text:value});
  round=1;return go('plan');
 }
 if(key==='vote'){
  const roundKey=rounds[round], values=own('vote',roundKey)?.values||[], selected=values.includes(value);
  await write('vote',{key:roundKey,values:selected?values.filter(item=>item!==value):round<2?[value]:[...values,value]});
  document.querySelectorAll('[data-action]').forEach(button=>{if(button.dataset.action==='vote:'+value)button.focus();});
  return notice('Vote updated.');
 }
 if(key==='claim'){
  const claim=entry('claim',value);
  await write('claim',{id:claim?.id,key:value,remove:!!claim});return notice(claim?'Contribution released.':'Contribution claimed.');
 }
 if(key==='assign')return panel('Assign Contribution',form('assign',`<input type="hidden" name="key" value="${esc(value)}">`+select('member','Assign to',people(false)),'Save assignment'));
 if(key==='post')return postPanel();
 if(key==='comment')return panel('Comment',form('comment',hidden('source',value)+text('text','Your comment'),'Post comment'));
 if(key==='react'||key==='pin'){
  const type=key==='pin'?'pin':'reaction', existing=items(type).find(item=>item.source===value&&(type==='pin'||mine(item)));
  return write(type,{source:value,remove:!!existing});
 }
 if(key==='save-memory')return panel('Save to Memories',form('saved-memory',hidden('source',value)+text('text','Memory or caption')+select('album','Album',albums.map(item=>[item,item])),'Save memory'));
 if(key==='convert'){
  const item=circle.items.find(item=>item.id===value);
  return panel('Plan This Event',`<p class="notice">This creates a private joint event space. Its details stay within the new space until you invite family members.</p>`+form('convert',field('name','Event name',{value:item.text.slice(0,65)})+hidden('source',value),'Create event space'));
 }
 if(key==='chat'){chat=value;thread='';close();return render();}
 if(key==='thread'){const item=items('thread').find(item=>item.id===value);chat=item.value;thread=item.id;close();return render();}
 if(key==='chat-tools')return panel('Tap In',row('Cousin Chats','chat:Cousin Chat','💬')+row('Surprise Parties','chat:Surprise Party','🎁')+row('Direct Messages','chat:Direct Messages','✉️')+row('Create a private chat','new-chat','＋'));
 if(key==='new-chat')return newChat();
 if(key==='responses')return responsePanel();
 if(key==='expressions')return expressionsPanel();
 if(key==='clarify')return clarify();
 if(key==='matches')return matches();
 if(key==='confirm-match'){await write('match',{id:value,accepted:true});return notice('Match confirmed.');}
 if(key==='attach')return panel('Add Media',form('attachment',text('text','Message')+mediaField(),'Send'));
 if(key==='album'){album=value;close();return go('memories');}
 if(key==='game'){
  const [name,description]=games[Number(value)];
  clearInterval(gameTimer);
  return panel(name,`<p>${esc(description)}</p><h2 id="timer" class="section">01:00</h2>${button('Start 60-second timer','timer')} ${button('Another game','random-game','chip')}`);
 }
 if(key==='timer'){
  clearInterval(gameTimer);
  const deadline=Date.now()+60000;
  const tick=()=>{const past=Math.max(0,Math.ceil((deadline-Date.now())/1000)); if($('timer'))$('timer').textContent=past?'0'+Math.floor(past/60)+':'+String(past%60).padStart(2,'0'):'Time’s up!';if(!past)clearInterval(gameTimer);};
  tick();gameTimer=setInterval(tick,250);return;
 }
 if(key==='enable-push'||key==='disable-push')return push(key==='enable-push');
 if(key==='remove-reminder'){await write('reminder',{id:value,remove:true});return alerts();}
 if(key==='install'){
  if(!installEvent)return panel('Install Familyhood','<p>Open the browser menu and look for Install app or Add to Home Screen. On iPhone, use Safari’s Share menu and choose Add to Home Screen.</p>');
  await installEvent.prompt();installEvent=null;return;
 }
 if(key==='calendar'){
  const date=settings('date')||entry('decision','availability')?.value;
  const day=date.replaceAll('-','');
  const title=eventName().replace(/[\r\n]/g,' ').replace(/[,;\\]/g,'\\$&');
  const content=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//SiteStyles//Familyhood//EN','BEGIN:VEVENT','UID:'+active+'@familyhood','DTSTAMP:'+new Date().toISOString().replace(/[-:]|\.\d{3}/g,''),'DTSTART;VALUE=DATE:'+day,'SUMMARY:'+title,'END:VEVENT','END:VCALENDAR'].join('\r\n');
  const url=URL.createObjectURL(new Blob([content],{type:'text/calendar'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='familyhood-event.ics';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
 }
 if(key==='venture'){
  const item=items('venture').find(item=>item.id===value);
  return panel('Who’s With Me',`<p>${esc(item.text)}</p>${item.value?`<a href="${esc(item.value)}" target="_blank" rel="noopener noreferrer">Resource</a>`:''}
  ${items('pledge').filter(pledge=>pledge.source===value).map(pledge=>`<p>${esc(named(pledge.user))} · ${esc(pledge.value)} · ${esc(pledge.text)}</p>`).join('')}
  ${form('pledge',hidden('source',value)+select('type','Contribution',['Skills','Time','Equipment','Pledge'].map(type=>[type,type]))+field('text','What you can contribute'),'Join this project')}<section class="panel"><h3>Project Room</h3><p class="muted">Visible to the people who can see this proposal.</p>${items('project-message').filter(message=>message.source===value).reverse().map(message=>`<p><strong>${esc(named(message.user))}</strong> · ${esc(message.text)}</p>`).join('')}${form('project-message',hidden('source',value)+text('text','Project message'),'Send message')}</section>`);
 }
 if(key==='reshare'){const item=items('opportunity').find(item=>item.id===value);return postPanel(item.text+'\n'+item.value);}
}
function hidden(name,value){return `<input type="hidden" name="${name}" value="${esc(value)}">`;}
function postPanel(value='',mode=''){
 const accept=mode==='photo'?'image/*':mode==='video'?'video/mp4,video/webm,video/quicktime':'image/*,video/mp4,video/webm';
 panel('Share with your family',`<form data-form="feed" class="social-composer"><textarea class="field" spellcheck="true" autocorrect="on" autocapitalize="sentences" aria-label="Your post" name="text" placeholder="What’s happening with the family?" maxlength="4000">${esc(value)}</textarea>${draftTools()}<div class="chips post-types">${['Update','Milestone','Birth','Health & Prayer','Event'].map((type,i)=>`<label class="post-type"><input type="radio" name="type" value="${esc(type)}" ${i===0?'checked':''}>${esc(type)}</label>`).join('')}</div>${friendlyMedia(accept,mode==='photo'?'Select a photo':mode==='video'?'Select a video':'Add photo or video')}<details><summary>Sharing privacy</summary>${audienceControls()}</details><button class="button full">Share with family</button></form>`);
}
async function push(enable){
 if(!('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window))throw Error('Push is unavailable in this browser.');
 const registration=await navigator.serviceWorker.getRegistration();
 if(!registration?.active)throw Error('Reload the app before enabling notifications.');
 let subscription=await registration.pushManager.getSubscription();
 if(enable){
  if(await Notification.requestPermission()!=='granted')throw Error('Browser notification permission is off.');
  const encoded=auth.pushKey.replace(/-/g,'+').replace(/_/g,'/');
  const key=Uint8Array.from(atob(encoded.padEnd(Math.ceil(encoded.length/4)*4,'=')),c=>c.charCodeAt(0));
  subscription ||= await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  await api('push',{subscription:subscription.toJSON()});
 }else{
  await api('push',{remove:true,endpoint:subscription?.endpoint});
  await subscription?.unsubscribe();
 }
 notice(enable?'Notifications enabled.':'Notifications turned off.');
}
async function submit(formElement){
 const data=new FormData(formElement);
 const get=key=>String(data.get(key)||'').trim();
 const audience=data.getAll('audience');
 const limit=audience.length?{audience}:{};
 const file=()=>fileData(data.get('media'));
 const context=()=>({key:chat,thread:thread||undefined});
 const kind=formElement.dataset.form;
 switch(kind){
  case 'auth':
   await api('auth',{email:get('email'),password:data.get('password'),name:get('name'),invite:get('invite')});initialInvite=null;sessionStorage.removeItem('familyhood-invite');sessionStorage.removeItem('signed-out');close();await load();return;
  case 'invite':return issueInvite(get('email'));
  case 'circle':
  case 'convert':{
   const out=await api('circles',{name:get('name'),joint:kind==='convert'||data.has('joint')});
   active=out.id;sessionStorage.setItem('familyhood-circle',active);thread='';await load();
   if(kind==='convert'){await write('settings',{key:'event',value:get('name')});round=0;go('plan');}
   else go('home');
   return;
  }
  case 'first-profile':await api('profile',{name:get('name')});active=(await api('circles',{name:get('family'),joint:false})).id;await load();return action('directory');
  case 'profile-photo':await write('profile-photo',{media:await file()});return profile();
 case 'contact':{
  const raw=get('phone'),phone=normalizePhone(raw);
  if(raw&&!phone){const input=formElement.elements.phone;input.setCustomValidity('Enter a valid 10-digit U.S. number or an international number beginning with +.');input.reportValidity();return;}
  if(!phone&&!get('email'))throw Error('Enter a phone number or email.');
  await write('contact',{...(get('contactId')?{id:get('contactId')}:{}),text:get('name'),phone:phone||'',email:get('email')});
  return action('contacts');
 }
  case 'kinship':await write('kinship',{text:get('relationship'),value:get('parent')});return action('tree');
  case 'profile':await api('profile',{name:get('name')});await load();break;
  case 'relative-birthday':await write('relative-birthday',{text:get('name'),value:get('month').padStart(2,'0')+'-'+get('day').padStart(2,'0')});return birthdaysPanel();
  case 'birthday':await write('birthday',{value:get('date'),shared:data.has('shared'),notify:data.has('notify')});break;
  case 'schedule':
   await write('settings',{key:'event',value:get('name')});
   if(get('date'))await write('settings',{key:'date',value:get('date')});
   return schedule();
  case 'budget':await write('settings',{key:'budget',value:get('amount')});break;
  case 'torch':await write('settings',{key:'coordinator',value:get('member')});break;
  case 'review':await write('settings',{key:'review',value:get('note')});break;
  case 'decision':await write('decision',{key:get('key'),value:get('value')});break;
  case 'assign':await write('claim',{key:get('key'),assignee:get('member')});break;
  case 'suggestion':
  case 'task':await write(kind,{text:get('text')});break;
  case 'availability':{
   const values=own('vote','availability')?.values||[];
   await write('vote',{key:'availability',values:[...new Set([...values,get('date')])]});
   break;
  }
  case 'thread':{
   if(!data.getAll('member').length)throw Error('Select at least one participant.');
   const out=await write('thread',{text:get('text'),value:get('type'),members:data.getAll('member')});
   return action('thread',out.id);
  }
  case 'attachment':
  case 'message':await write('message',{...context(),text:get('text'),media:await file()});break;
  case 'response':await write('response',{...context(),values:data.getAll('value')});break;
  case 'search-family':{const term=get('text').toLowerCase();const results=(circle?.items||[]).filter(x=>['feed','memory','venture','calendar-event'].includes(x.kind)&&String(x.text||'').toLowerCase().includes(term));return panel('Search results',results.map(x=>`<article class="panel"><small>${esc(x.kind)}</small><p>${esc(x.text)}</p>${media(x)}</article>`).join('')||'<p>No matching results.</p>');}
  case 'start-big-glat':{await write('venture',{text:'Big Glat BBQ & Catering — Building our family business',value:'https://bigglatbbq.com'});return projectRoom();}
  case 'spotlight':{const photo=await file();if(!photo||!photo.startsWith('data:image/'))throw Error('Choose a supported photo.');await write('spotlight',{key:get('key'),media:photo});break;}
  case 'slideshow':{const photo=await file();if(!photo)throw Error('Select a photo.');await write('slideshow',{text:get('text')||'Family memory',media:photo});slideIndex=1;break;}
  case 'milestone':await write('milestone',{value:get('date'),text:get('text'),media:await file()});return action('timeline');
  case 'calendar-event':await write('calendar-event',{text:get('text'),value:get('date'),media:await file()});return calendarDay(get('date'));
  case 'feed':await write('feed',{text:get('text'),value:get('type'),media:await file(),...limit});break;
  case 'comment':await write('comment',{text:get('text'),source:get('source')});break;
  case 'memory':await write('memory',{text:get('text'),value:album,media:await file(),...limit});break;
  case 'saved-memory':{
   const source=circle.items.find(item=>item.id===get('source'));
   await write('memory',{text:get('text')||source.text||'Saved memory',source:source.id,value:get('album')});break;
  }
  case 'expression':await write('expression',{text:get('text'),recipient:get('member')});break;
  case 'match':await write('match',{text:get('text'),recipient:get('member')});break;
  case 'clarify':{
   const note=get('text');
   if(!note)throw Error('Enter what you’d like to clarify.');
   panel('Review your private draft',form('message',`<label>Draft<textarea class="field" name="text" required>${esc('Hey, I’d like to make sure I understood you. Could we talk about this? '+note)}</textarea></label>`,'Approve and send to this chat')+'<p class="notice">The draft stays here until you approve and send it.</p>');
   return;
  }
  case 'reminder':await write('reminder',{key:crypto.randomUUID(),text:get('text'),value:get('date')});return alerts();
  case 'venture':await write('venture',{text:get('text'),value:get('link'),...limit});return ventures();
  case 'strength':await write('strength',{values:data.getAll('strength'),shared:data.has('shared')});return ventures();
  case 'project-message':await write('project-message',{source:get('source'),text:get('text')});return action('venture',get('source'));
  case 'pledge':await write('pledge',{source:get('source'),text:get('text'),value:get('type')});return action('venture',get('source'));
  case 'opportunity':
   if(!data.has('approved')||!get('link')||!get('date'))throw Error('Enter a source, add its date and approve sharing.');
   await write('opportunity',{text:get('text'),key:get('date'),value:get('link')});return opportunities();
 }
 close();
 notice('Saved.');
}
document.addEventListener('change',event=>{const input=event.target;if(input.matches('.friendly-file'))input.closest('label').querySelector('.file-name').textContent=input.files?.[0]?.name||'No attachment yet';});
document.addEventListener('click',async event=>{
 const target=event.target.closest('[data-action]');
 if(!target||target.disabled)return;
 const [key,...parts]=target.dataset.action.split(':');
 target.disabled=true;
 try{await action(key,parts.join(':'));}
 catch(error){notice(error.message);}
 finally{target.disabled=false;}
});
document.addEventListener('submit',async event=>{
 const target=event.target.closest('[data-form]');
 if(!target)return;
 event.preventDefault();
 const button=event.submitter;
 if(button)button.disabled=true;
 try{await submit(target);}
 catch(error){notice(error.message);}
 finally{if(button)button.disabled=false;}
});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installEvent=event;});
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(console.error);
load().catch(error=>{render();notice(error.message);});
setInterval(()=>{if(active&&!document.hidden)refresh(true).catch(()=>{});},5000);

function draftTools() {
 return '<div class="draft-tools"><button type="button" class="chip" data-dictate aria-pressed="false">🎙 Dictate</button> <span data-suggestions aria-label="Word suggestions"></span><span role="status" data-voice-status></span></div>';
}

const draftWords = 'about afternoon album amazing another anyone around barbecue beautiful because birthday bring bringing celebrate celebration children coming congratulations dinner everyone family favorite gathering grandparents happy heading looking memories memory morning pictures please reunion Saturday Sunday thanks Thanksgiving together tomorrow tonight weekend welcome wonderful yesterday'.split(' ');
document.addEventListener('input', event => {
 const field = event.target;
 const box = field.form?.querySelector('[data-suggestions]');
 if (!box || field.name !== 'text') return;
 box.replaceChildren();
 const prefix = field.value.slice(0, field.selectionStart).match(/[a-z]+$/i)?.[0];
 if (!prefix || prefix.length < 2 || /[a-z]/i.test(field.value.charAt(field.selectionStart))) return;
 for (const word of draftWords.filter(w => w.startsWith(prefix.toLowerCase()) && w.length > prefix.length).slice(0,3)) {
  const choice = document.createElement('button');
  choice.type = 'button';
  choice.className = 'chip';
  choice.textContent = word;
  const end = field.selectionStart;
  choice.onclick = () => {
   if (field.value.slice(end-prefix.length,end) !== prefix) return;
   const completion = word.slice(prefix.length) + ' ';
   if (field.maxLength >= 0 && field.value.length + completion.length > field.maxLength) return;
   field.setRangeText(completion,end,end,'end');
   box.replaceChildren();
   field.focus();
  };
  box.append(choice);
 }
});

let activeDictation;
document.addEventListener('click', event => {
 const mic = event.target.closest('[data-dictate]');
 if (!mic) return;
 const field = mic.form.elements.namedItem('text');
 const status = mic.parentElement.querySelector('[data-voice-status]');
 if (activeDictation) { activeDictation.stop(); return; }
 const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
 if (!Recognition) {
  field.focus();
  status.textContent = 'Use your keyboard microphone to dictate.';
  return;
 }
 const recognition = new Recognition();
 recognition.lang = document.documentElement.lang || 'en-US';
 recognition.onresult = e => {
  if (!field.isConnected || !mic.isConnected) return;
  const start = field.selectionStart;
  const gap = start && !/\s/.test(field.value[start-1]) ? ' ' : '';
  const spoken = gap + e.results[e.resultIndex][0].transcript;
  if (field.maxLength >= 0 && field.value.length - (field.selectionEnd-start) + spoken.length > field.maxLength) {
   status.textContent = 'That phrase exceeds the draft length.';
   return;
  }
  field.setRangeText(spoken,start,field.selectionEnd,'end');
  field.dispatchEvent(new Event('input',{bubbles:true}));
  status.textContent = 'Draft updated.';
 };
 recognition.onerror = () => {status.textContent = 'Dictation unavailable. You can use the keyboard microphone.';};
 recognition.onend = () => {
  activeDictation = null;
  mic.setAttribute('aria-pressed','false');
  mic.textContent = '🎙 Dictate';
  if (status.textContent === 'Listening…') status.textContent = '';
 };
 try {
  recognition.start();
  activeDictation = recognition;
  mic.textContent = 'Stop dictation';
  mic.setAttribute('aria-pressed','true');
  status.textContent = 'Listening…';
 } catch { status.textContent = 'Microphone unavailable.'; }
});

// Draft media stays in the browser until the author submits the post.
const mediaEdits = new WeakMap();
let previewUrl;
function releasePreview(){
 if(previewUrl)URL.revokeObjectURL(previewUrl);
 previewUrl=null;
}
$('dialog').addEventListener('close',releasePreview);
document.addEventListener('change',event=>{
 const input=event.target;
 if(!input.matches('.friendly-file'))return;
 const label=input.closest('label'), file=input.files[0];
 label.nextElementSibling?.matches('.media-editor')&&label.nextElementSibling.remove();
 releasePreview();
 if(!file)return;
 const box=document.createElement('section');
 box.className='media-editor';
 label.after(box);
 previewUrl=URL.createObjectURL(file);
 if(file.type.startsWith('video/')){
   const video=document.createElement('video');video.controls=true;video.src=previewUrl;
   video.style.maxWidth='100%';video.playsInline=true;box.append(video);return;
 }
 const photo=new Image();photo.src=previewUrl;
 photo.onerror=()=>{box.textContent='This device could not decode the photo. Choose a JPEG, PNG or WebP copy.';};
 photo.onload=()=>{
  if(!box.isConnected)return;
  box.innerHTML='<canvas style="max-width:100%;max-height:360px"></canvas><div class="chips"><button type="button" class="chip" data-rotate>Rotate</button><label><input type="checkbox" data-square> Square crop</label><label>Filter <select data-filter><option value="none">Original</option><option value="grayscale(1)">Black and white</option><option value="sepia(.8)">Sepia</option></select></label><label>Photo text <input maxlength="90" data-overlay></label></div>';
  const canvas=box.querySelector('canvas'),ctx=canvas.getContext('2d');
  let turns=0;
  function draw(){
   const square=box.querySelector('[data-square]').checked;
   const w=square?Math.min(photo.width,photo.height):photo.width,h=square?w:photo.height;
   const scale=Math.min(1,1920/Math.max(w,h));
   canvas.width=Math.max(1,Math.round((turns%2?h:w)*scale));canvas.height=Math.max(1,Math.round((turns%2?w:h)*scale));
   ctx.save();ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(turns*Math.PI/2);
   ctx.filter=box.querySelector('select').value;
   ctx.drawImage(photo,(photo.width-w)/2,(photo.height-h)/2,w,h,-w*scale/2,-h*scale/2,w*scale,h*scale);ctx.restore();
   const caption=box.querySelector('[data-overlay]').value;
   if(caption){const size=Math.max(12,canvas.width/18);ctx.font='bold '+size+'px sans-serif';ctx.textAlign='center';ctx.lineWidth=Math.max(2,size/13);ctx.strokeStyle='black';ctx.fillStyle='white';ctx.strokeText(caption,canvas.width/2,canvas.height*.9,canvas.width*.94);ctx.fillText(caption,canvas.width/2,canvas.height*.9,canvas.width*.94);}
   if(turns||square||caption||box.querySelector('select').value!=='none'||!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||file.size>8*1024*1024)mediaEdits.set(file,canvas);else mediaEdits.delete(file);
  }
  box.querySelector('[data-rotate]').onclick=()=>{turns=(turns+1)%4;draw();};
  box.oninput=draw;draw();
 };
});
