/* MathHacks OS extras: all apps, split screen, folders, wallpapers, AI */
(function(){
const icon=e=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1c1c24"/><text x="32" y="44" font-size="32" text-anchor="middle">'+e+'</text></svg>');
const add=(id,title,path,e,pinned)=>APPS[id]={title,path,icon:icon(e),pinned:!!pinned};
APPS.home.path='browser.html';
delete APPS.cinema;
add('tv','TV','/tv/index.html','📺',true);
add('wpepro','Wallpaper Engine Pro','/wallpapers/Wallpaper-Engine-PRO.html','✨',true);
add('cloud','Cloud Games','/cloud/','☁️');
[['2048','2048','🔢'],['blocks','Blocks','🧱'],['breakout','Breakout','🏓'],['flap','Flap','🐦'],['memory','Memory','🧠'],['minesweeper','Minesweeper','💣'],['pong','Pong','⚪'],['snake','Snake','🐍']].forEach(g=>add('g_'+g[0],g[1],'/games/'+g[0]+'/',g[2]));
const art=(a,b,d)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><linearGradient id="g" x2="1" y2="1"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient><rect width="64" height="64" rx="15" fill="url(#g)"/>'+d+'</svg>');
const wallArt=art('#a855f7','#4338ca','<circle cx="43" cy="21" r="6" fill="#fff"/><path d="M9 49l16-22 10 13 6-7 14 16z" fill="#fff"/>');
APPS.wpepro.icon=art('#f472b6','#6d28d9','<circle cx="43" cy="21" r="6" fill="#fff"/><path d="M9 49l16-22 10 13 6-7 14 16z" fill="#fff"/>');
APPS.games.icon=art('#0f172a','#2563eb','<path fill="#fff" d="M20 21h24c9 0 14 22 7 24-5 1-8-7-12-7H25c-4 0-7 8-12 7-7-2-2-24 7-24z"/><path stroke="#1e3a8a" stroke-width="3.5" d="M17 30h10M22 25v10"/><circle cx="41" cy="27" r="2.5" fill="#1e3a8a"/><circle cx="46" cy="32" r="2.5" fill="#1e3a8a"/>');
APPS.games.pinned=true;APPS.home.pinned=true;
for(const k in APPS){const a=APPS[k];a.title=a.title.replace('MathHacks','MathHacks');if(!a.title.includes('MathHacks'))a.title='MathHacks '+a.title}
const pins=JSON.parse(localStorage.getItem('mh_pins')||'{}');for(const k in pins)if(APPS[k])APPS[k].pinned=pins[k];

/* split screen */
const root=document.documentElement;let waiting=null;
const win=id=>document.getElementById('win-'+id);
function place(id,side){const w=win(id);if(!w)return;document.querySelectorAll('.split-'+side).forEach(o=>o.classList.remove('split-'+side));w.classList.remove('split-left','split-right','minimized');w.classList.add('active','split-'+side)}
window.splitWindow=function(id,side){const other=side==='left'?'right':'left';place(id,side);
 const next=[...document.querySelectorAll('.window')].filter(w=>w!==win(id)&&!w.classList.contains('minimized')).pop();
 document.querySelectorAll('.window').forEach(w=>{if(w!==win(id)&&w!==next)minimizeWindow(w.id.slice(4))});
 if(next)place(next.id.slice(4),other);else{waiting=other;toggleAppDrawer()}
 divider()};
window.unsplit=()=>{waiting=null;document.querySelectorAll('.window').forEach(w=>w.classList.remove('split-left','split-right'));divider()};
const bar=document.createElement('div');bar.id='split-bar';document.body.append(bar);
function divider(){bar.style.display=document.querySelector('.split-left:not(.minimized)')&&document.querySelector('.split-right:not(.minimized)')?'block':'none'}
bar.onpointerdown=e=>{bar.setPointerCapture(e.pointerId);document.body.classList.add('resizing')};
bar.onpointermove=e=>{if(document.body.classList.contains('resizing'))root.style.setProperty('--split',Math.min(75,Math.max(25,e.clientX/innerWidth*100))+'%')};
bar.onpointerup=()=>document.body.classList.remove('resizing');
const open0=openWindow;openWindow=function(id){const fresh=!win(id);open0(id);const w=win(id);
 if(fresh){const c=w.querySelector('.win-controls');[['◧','left'],['◨','right'],['▢']].forEach(([t,s])=>{const b=document.createElement('button');b.className='split-btn';b.textContent=t;b.title=s?'Split '+s:'Full screen';b.onmousedown=e=>e.stopPropagation();b.onclick=e=>{e.stopPropagation();s?splitWindow(id,s):unsplit()};c.prepend(b)})}
 if(waiting){place(id,waiting);waiting=null}divider()};
for(const n of ['closeWindow','minimizeWindow']){const f=window[n];window[n]=id=>{f(id);divider()}}
addEventListener('keydown',e=>{if(e.altKey&&activeWindowId&&/^Arrow(Left|Right)$/.test(e.key)){e.preventDefault();splitWindow(activeWindowId,e.key.slice(5).toLowerCase())}
 if(e.altKey&&e.code==='KeyD')document.querySelectorAll('.window').forEach(w=>minimizeWindow(w.id.slice(4)));
 if(e.key==='Escape')closeAllFolders()});

/* folders: close on outside click, right-click an app to move it out */
document.addEventListener('click',e=>{if(!e.target.closest('.desktop-app,.os-context-menu'))closeAllFolders()});
const expand0=expandFolder;expandFolder=function(el,dat,idx){expand0(el,dat,idx);
 const ids=dat.apps.filter(a=>APPS[a]);el.querySelectorAll('.f-app').forEach((f,i)=>{f.title='Right-click to move out';f.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();
  dat.apps.splice(dat.apps.indexOf(ids[i]),1);desktopLayout.push({type:'app',id:ids[i],x:dat.x+90,y:dat.y});
  if(dat.apps.length===1){dat.type='app';dat.id=dat.apps[0];delete dat.apps;delete dat.customName}saveDesktop()}})};

/* wallpapers, including ones sent by the MathHacks Wallpaper Engine */
const saved=JSON.parse(localStorage.getItem('mh_custom_wp')||'{}');Object.assign(wallpaperRegistry,saved);
applyMediaToElements=function(url,vid,img,isBg){if(!url)return;const isVid=/\.(mp4|webm|mov|m4v)([?#]|$)/i.test(url);
 vid.style.display=isVid?'block':'none';img.style.display=isVid?'none':'block';
 if(!isVid){vid.pause();img.src=url;return}vid.src=url;vid.load();
 if(isBg?isDesktopActive&&!sysConfig.optBg:document.getElementById('lock-screen').classList.contains('active'))vid.play().catch(()=>{})};
addEventListener('message',e=>{const d=e.data;if(e.origin!==location.origin||!d)return;
 if(d.type==='NOTI')return showNotification(d.title,d.body);
 if(d.type!=='CHANGE_WALLPAPER')return;const o=d.wallpaperObj||{},url=d.url||o.url,key=d.wallpaperKey||o.id;if(!url||!key)return;
 wallpaperRegistry[key]=saved[key]={id:key,name:o.name||key,url,locked:false};localStorage.setItem('mh_custom_wp',JSON.stringify(saved));
 const t=String(d.target||'both').toLowerCase();
 if(!t.startsWith('lock')){applyMediaToElements(url,document.getElementById('bg-video'),document.getElementById('bg-img'),true);updateSysSetting('homeWallpaper',key)}
 if(!/^(home|desk)/.test(t)){applyMediaToElements(url,document.getElementById('lock-video'),document.getElementById('lock-img'),false);updateSysSetting('lockWallpaper',key)}
 updateWallpaperLoop()});

/* MathHacks AI panel: uses this server's /api/chat */
const $=id=>document.getElementById(id),history=[];let image=null,busy=false,mode='FAST';
window.cycleMode=()=>{mode=mode==='FAST'?'DEEP':'FAST';$('mode-toggle').textContent=mode};
window.clearImage=()=>{image=null;$('img-preview-box').style.display='none';$('file-upload').value=''};
window.handleFileUpload=async e=>{const f=e.target.files[0];if(!f)return;const b=await createImageBitmap(f),s=Math.min(1,1280/Math.max(b.width,b.height)),c=document.createElement('canvas');
 c.width=b.width*s;c.height=b.height*s;c.getContext('2d').drawImage(b,0,0,c.width,c.height);image=c.toDataURL('image/jpeg',.8);$('img-preview').src=image;$('img-preview-box').style.display='block'};
const bubble=(cls,t)=>{const d=document.createElement('div');d.className='mh-msg '+cls;d.textContent=t;$('chat-history').append(d);return d};
window.handleSend=async()=>{const text=$('chat-input').value.trim()||(image?'Help me with this picture.':'');if(!text||busy)return;busy=true;
 const msg={role:'user',content:text+(mode==='DEEP'?'\n\n(Explain step by step.)':''),images:image?[image]:undefined};history.push(msg);bubble('me',text);$('chat-input').value='';clearImage();
 const out=bubble('bot','…');let answer='';
 try{const r=await fetch('/api/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({messages:history})});
  if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||'The AI could not answer.');
  const rd=r.body.getReader(),dec=new TextDecoder();let buf='';
  for(;;){const{value,done}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});const parts=buf.split('\n\n');buf=parts.pop();
   for(const p of parts)if(p.startsWith('data:')){const d=JSON.parse(p.slice(5));if(d.error)throw new Error(d.error);if(d.t)out.textContent=answer+=d.t}}
  if(!answer)throw new Error('Empty reply.');history.push({role:'assistant',content:answer});
 }catch(err){out.textContent=err.message;history.pop()}busy=false};
$('chat-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();handleSend()}});
window.checkApiKey=()=>fetch('/api/ai/status').then(r=>r.json()).then(s=>{$('status-text').textContent=s.ready?'Ready':'Needs API key'}).catch(()=>{$('status-text').textContent='Server offline'});
checkApiKey();
APPS.home.icon="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2214%22%20fill%3D%22%231a73e8%22/%3E%3Cpath%20transform%3D%22translate%2812%2012%29%20scale%281.667%29%22%20fill%3D%22%23fff%22%20d%3D%22M12%200C8.21%200%204.831%201.757%202.632%204.501l3.953%206.848A5.454%205.454%200%200%201%2012%206.545h10.691A12%2012%200%200%200%2012%200zM1.931%205.47A11.943%2011.943%200%200%200%200%2012c0%206.012%204.42%2010.991%2010.189%2011.864l3.953-6.847a5.45%205.45%200%200%201-6.865-2.29zm13.342%202.166a5.446%205.446%200%200%201%201.45%207.09l.002.001h-.002l-5.344%209.257c.206.01.413.016.621.016%206.627%200%2012-5.373%2012-12%200-1.54-.29-3.011-.818-4.364zM12%2016.364a4.364%204.364%200%201%201%200-8.728%204.364%204.364%200%200%201%200%208.728Z%22/%3E%3C/svg%3E";
APPS.games.icon="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2214%22%20fill%3D%22%23171a21%22/%3E%3Cpath%20transform%3D%22translate%2812%2012%29%20scale%281.667%29%22%20fill%3D%22%23fff%22%20d%3D%22M11.979%200C5.678%200%20.511%204.86.022%2011.037l6.432%202.658c.545-.371%201.203-.59%201.912-.59.063%200%20.125.004.188.006l2.861-4.142V8.91c0-2.495%202.028-4.524%204.524-4.524%202.494%200%204.524%202.031%204.524%204.527s-2.03%204.525-4.524%204.525h-.105l-4.076%202.911c0%20.052.004.105.004.159%200%201.875-1.515%203.396-3.39%203.396-1.635%200-3.016-1.173-3.331-2.727L.436%2015.27C1.862%2020.307%206.486%2024%2011.979%2024c6.627%200%2011.999-5.373%2011.999-12S18.605%200%2011.979%200zM7.54%2018.21l-1.473-.61c.262.543.714.999%201.314%201.25%201.297.539%202.793-.076%203.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4%201.409%201.5%201.009%202.455-.397.957-1.497%201.41-2.454%201.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665%200-3.015%201.353-3.015%203.015%200%201.665%201.35%203.015%203.015%203.015%201.663%200%203.015-1.35%203.015-3.015zm-5.273-.005c0-1.252%201.013-2.266%202.265-2.266%201.249%200%202.266%201.014%202.266%202.266%200%201.251-1.017%202.265-2.266%202.265-1.253%200-2.265-1.014-2.265-2.265z%22/%3E%3C/svg%3E";
APPS.music.icon="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2214%22%20fill%3D%22%23121212%22/%3E%3Cpath%20transform%3D%22translate%2812%2012%29%20scale%281.667%29%22%20fill%3D%22%231ed760%22%20d%3D%22M12%200C5.4%200%200%205.4%200%2012s5.4%2012%2012%2012%2012-5.4%2012-12S18.66%200%2012%200zm5.521%2017.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9%204.56-1.021%208.52-.6%2011.64%201.32.42.18.479.659.301%201.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6%209.9%2015%2010.561%2018.72%2012.84c.361.181.54.78.241%201.2zm.12-3.36C15.24%208.4%208.82%208.16%205.16%209.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381%204.26-1.26%2011.28-1.02%2015.721%201.621.539.3.719%201.02.419%201.56-.299.421-1.02.599-1.559.3z%22/%3E%3C/svg%3E";
})();

/* drop saved desktop shortcuts to apps that no longer exist */
desktopLayout=desktopLayout.filter(i=>{if(i.type!=='folder')return !!APPS[i.id];i.apps=i.apps.filter(a=>APPS[a]);return i.apps.length});
