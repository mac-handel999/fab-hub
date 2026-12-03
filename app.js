const $=s=>document.querySelector(s),$$=s=>document.querySelectorAll(s);
const LS='fabhub.apps',LS_TRASH='fabhub.trash',LS_RECENTS='fabhub.recents',LS_SESSION='fabhub.session',LS_DARK='fabhub.dark',LS_ICON_CACHE='fabhub.iconCache',LS_APP_SETTINGS='fabhub.appSettings',LS_PINNED='fabhub.pinned',LS_FOLDERS='fabhub.folders',LS_BLOCKED='fabhub.blocked',enc=encodeURIComponent;
function sanitize(arr){return (arr||[]).filter(x=>x&&x.url)}
let mine=sanitize(JSON.parse(localStorage.getItem(LS)||'[]')),trash=sanitize(JSON.parse(localStorage.getItem(LS_TRASH)||'[]')),recents=sanitize(JSON.parse(localStorage.getItem(LS_RECENTS)||'[]')),tabs=[],ai=-1,timer,editing=false,suppress=false,currentPage=0;
let darkPrefs=JSON.parse(localStorage.getItem(LS_DARK)||'{}'),iconCache=JSON.parse(localStorage.getItem(LS_ICON_CACHE)||'{}'),appSettings=JSON.parse(localStorage.getItem(LS_APP_SETTINGS)||'{}'),pinned=JSON.parse(localStorage.getItem(LS_PINNED)||'[]'),folders=JSON.parse(localStorage.getItem(LS_FOLDERS)||'{}'),blockedSites=JSON.parse(localStorage.getItem(LS_BLOCKED)||'[]');
const save=()=>localStorage.setItem(LS,JSON.stringify(mine));
const saveTrash=()=>localStorage.setItem(LS_TRASH,JSON.stringify(trash));
const saveRecents=()=>localStorage.setItem(LS_RECENTS,JSON.stringify(recents));
const saveIconCache=()=>localStorage.setItem(LS_ICON_CACHE,JSON.stringify(iconCache));
const saveAppSettings=()=>localStorage.setItem(LS_APP_SETTINGS,JSON.stringify(appSettings));
const savePinned=()=>localStorage.setItem(LS_PINNED,JSON.stringify(pinned));
const saveFolders=()=>localStorage.setItem(LS_FOLDERS,JSON.stringify(folders));
const saveBlocked=()=>localStorage.setItem(LS_BLOCKED,JSON.stringify(blockedSites));
function addRecent(app){if(!app||!app.url)return;recents=recents.filter(r=>r.url!==app.url);recents.unshift({url:app.url,name:app.name,icon:app.icon,color:app.color,ts:Date.now()});if(recents.length>20)recents.pop();saveRecents();renderRecents()}
function saveSession(){const session={tabs:tabs.map(t=>t.app.url),active:ai>=0?tabs[ai].app.url:null};localStorage.setItem(LS_SESSION,JSON.stringify(session))}
function restoreSession(){try{const s=JSON.parse(localStorage.getItem(LS_SESSION)||'null');if(!s||!s.tabs?.length)return;s.tabs.forEach(url=>{const a=mine.find(m=>m.url===url);if(a)open(a)});if(s.active){const idx=tabs.findIndex(t=>t.app.url===s.active);if(idx>=0)activate(idx)}}catch{}}
function purgeOldTrash(){const now=Date.now(),cutoff=30*24*60*60*1000;trash=trash.filter(t=>now-t.ts<cutoff);saveTrash()}
purgeOldTrash();
const DEFAULT_THEME='#0b1020';
const themeMeta=document.getElementById('theme-color-meta');
function setThemeColor(c){
  if(!themeMeta)return;
  const theme=localStorage.getItem('fabhub-theme')||'system';
  const isDark=theme==='system'?window.matchMedia('(prefers-color-scheme:dark)').matches:theme==='dark';
  themeMeta.content=c||(isDark?'#0b1020':'#f4f6fb');
}
function getDark(url){return !!darkPrefs[url]}
function setDark(url,on){darkPrefs[url]=on;localStorage.setItem(LS_DARK,JSON.stringify(darkPrefs))}
function applyDark(t){if(t.frame)t.frame.style.filter=t.dark?'invert(1) hue-rotate(180deg)':'none'}
const cur=()=>tabs[ai]&&tabs[ai].app;
const gen=a=>`/api/icon?n=${enc(a.name)}&c=${enc(a.color||'#0f172a')}`;
function getDomain(u){try{return new URL(u).hostname.replace(/^www\./,'')}catch{return ''}}
function getFaviconUrl(u){const d=getDomain(u);return d?`/api/icon?domain=${encodeURIComponent(d)}`:''}
const has=a=>mine.some(m=>m.url===a.url);
const installUrl=a=>a.id?`/a/${a.id}`:'/a/site?'+new URLSearchParams({u:a.url,n:a.name,c:a.color,i:a.icon||''});
const api=async p=>{try{const r=await fetch(p);if(!r.ok)return null;return r.json()}catch{return null}};
const urlLike=v=>/^(https?:\/\/)?[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(v);
const ICON_TTL=24*60*60*1000;
const iconMem=new Map();
function iconStoreKey(d){return 'fabhub-icons:'+d}
function readIconEntry(d){
  if(iconMem.has(d))return iconMem.get(d);
  let v=null;try{v=JSON.parse(localStorage.getItem(iconStoreKey(d))||'null')}catch{}
  const entry=(v&&typeof v.ts==='number')?v:null;
  iconMem.set(d,entry);
  return entry;
}
function writeIconEntry(d,entry){
  if(!d)return;
  iconMem.set(d,entry);
  try{localStorage.setItem(iconStoreKey(d),JSON.stringify(entry))}catch{}
}
function resolveIcon(a){
  if(a.icon&&/^data:/i.test(a.icon))return a.icon;
  const d=getDomain(a.url);
  if(d){
    const e=readIconEntry(d);
    const fresh=e&&Date.now()-e.ts<ICON_TTL;
    if(fresh&&e.ok&&e.src)return e.src;
    if(fresh&&!e.ok)return gen(a);
    return '/api/icon?domain='+enc(d);
  }
  return gen(a);
}
function createIconEl(a){
  if(a&&a.glyph){
    const s=document.createElement('span');
    s.className='app-glyph';
    s.style.background=a.bg||a.color||'#0f172a';
    s.innerHTML=a.glyph;
    return s;
  }
  const i=document.createElement('img');
  const tile=gen(a);
  i.src=tile;
  i.alt='';
  i.draggable=false;
  i.loading='lazy';
  i.width=60;
  i.height=60;
  i.classList.add('fallback');
  const real=resolveIcon(a);
  if(real&&real!==tile){
    const probe=new Image();
    probe.onload=()=>{i.src=real;i.classList.remove('fallback');writeIconEntry(getDomain(a.url),{ok:true,src:real,ts:Date.now()})};
    probe.onerror=()=>writeIconEntry(getDomain(a.url),{ok:false,ts:Date.now()});
    probe.src=real;
  }
  return i;
}
function updateTileIcon(tileEl, app){
  const img=tileEl.querySelector('img');
  if(!img)return;
  const real=resolveIcon(app);
  const tile=gen(app);
  const target=(real&&real!==tile)?real:tile;
  if(img.getAttribute('src')!==target){
    img.classList.remove('fallback');
    img.onerror=()=>{img.onerror=null;img.src=gen(app);img.classList.add('fallback')};
    img.src=target;
  }
}
function notice(msg){const n=$('#notice');if(n)n.remove();const d=document.createElement('p');d.id='notice';d.className='notice';d.textContent=msg;$('#homeSearchResults').prepend(d)}

/* ---- reorder (press and hold, then drag) ---- */
const rects=()=>new Map([...$$('.page:not([hidden]) .app-tile')].map(c=>[c,c.getBoundingClientRect()]));
function flip(f){for(const [c,r] of f){const n=c.getBoundingClientRect(),dx=r.left-n.left,dy=r.top-n.top;if(dx||dy)c.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],{duration:200,easing:'ease'})}}
let wakeLock=null;
async function requestWakeLock(){
  if(!('wakeLock' in navigator))return;
  try{wakeLock=await navigator.wakeLock.request('screen');wakeLock.addEventListener('release',()=>{wakeLock=null})}catch{}
}
function releaseWakeLock(){if(wakeLock){wakeLock.release();wakeLock=null}}

function startDrag(el){
  el.classList.add('drag');
  const pageEl=el.closest('.page');
  let targetTile=null;
  const mv=e=>{
    const t=document.elementFromPoint(e.clientX,e.clientY)?.closest('.app-tile');
    if(t&&t!==el&&t.closest('.page')===pageEl){
      targetTile=t;
      t.classList.add('drag-over');
    }else if(targetTile){
      targetTile.classList.remove('drag-over');
      targetTile=null;
    }
    if(targetTile){const f=rects();const k=[...pageEl.children];if(k.indexOf(targetTile)>k.indexOf(el))pageEl.insertBefore(targetTile,el);else pageEl.insertBefore(targetTile,el.nextSibling);flip(f)}
  };
  const up=()=>{
    removeEventListener('pointermove',mv);
    removeEventListener('pointerup',up);
    removeEventListener('pointercancel',up);
    el.classList.remove('drag');
    if(targetTile){
      targetTile.classList.remove('drag-over');
      const url1=el.dataset.url;
      const url2=targetTile.dataset.url;
      if(url1!==url2 && !folders[url1] && !folders[url2] && !mine.find(m=>m.url===url1)?.folder && !mine.find(m=>m.url===url2)?.folder){
        createFolder(url1,url2);
      }
    }
    savePageOrder(pageEl)
  };
  addEventListener('pointermove',mv);addEventListener('pointerup',up);addEventListener('pointercancel',up);
}
function savePageOrder(pageEl){
  const urls=[...pageEl.children].map(c=>c.dataset.url).filter(Boolean);
  const pageIdx=[...$$('.page')].indexOf(pageEl);
  if(pageIdx<0)return;
  let start=pageIdx*iconsPerPage();
  mine=mine.filter((_,i)=>i<start||i>=start+urls.length);
  urls.forEach((url,i)=>{const app=mine.find(m=>m.url===url);if(app)mine.splice(start+i,0,app)});
  save();
  renderPages();
}

/* ---- Tile rendering ---- */
let iconsPerPage=()=>{const w=window.innerWidth;if(w<400)return 16;if(w<600)return 20;if(w<900)return 24;if(w<1200)return 28;return 32};
function tile(a,m,inTrash){
  const d=document.createElement('div');
  const isFolder=a.folder && folders[a.url];
  d.className='app-tile'+(isFolder?' folder':'');
  d.dataset.url=a.url;
  d.tabIndex=0;
  const iconEl=createIconEl(a);
  if(isFolder){
    const preview=document.createElement('div');
    preview.className='folder-preview';
    const apps=folders[a.url]||[];
    apps.slice(0,4).forEach(u=>{
      const app=mine.find(m=>m.url===u);
      if(app){
        const img=document.createElement('img');
        img.src=resolveIcon(app);
        img.alt='';
        preview.append(img);
      }
    });
    iconEl.append(preview);
  }
  d.append(iconEl);
  const s=document.createElement('span');
  s.textContent=a.name;
  d.append(s);
  if(!inTrash){
    const del=document.createElement('button');
    del.className='delete-btn';
    del.innerHTML='×';
    del.onclick=e=>{e.stopPropagation();e.preventDefault();if(mine.some(m=>m.url===a.url))moveToTrash(a.url);else hideCatalog(a.url)};
    d.append(del);
  }
  if(inTrash){
    d.onclick=()=>{};
  }else if(isFolder){
    d.onclick=()=>openFolder(a.url);
  }else{
    d.onclick=()=>{if(editing){openEditDialog(a.url);return}if(suppress){suppress=false;return}open(a)};
    d.oncontextmenu=e=>{e.preventDefault();openAppSettings(a.url)};
  }
  let t,sx,sy;
  d.onpointerdown=e=>{if(editing)return startDrag(d);sx=e.clientX;sy=e.clientY;t=setTimeout(()=>{suppress=true;edit(true)},500)};
  d.onpointermove=e=>{if(Math.hypot(e.clientX-sx,e.clientY-sy)>8)clearTimeout(t)};
  d.onpointerup=d.onpointercancel=()=>{clearTimeout(t);if(suppress)setTimeout(()=>suppress=false,50)};
  return d;
}
function moveToTrash(url){const i=mine.findIndex(m=>m.url===url);if(i===-1)return;const [a]=mine.splice(i,1);a.ts=Date.now();trash.unshift(a);save();saveTrash();renderPages();renderTrash();renderPinned();renderRecents();toast('Moved to Trash')}
function restoreFromTrash(url){const i=trash.findIndex(t=>t.url===url);if(i===-1)return;const [a]=trash.splice(i,1);delete a.ts;mine.push(a);save();saveTrash();renderPages();renderTrash();renderPinned();renderRecents();toast('Restored from Trash')}
function deleteForever(url){const i=trash.findIndex(t=>t.url===url);if(i===-1)return;trash.splice(i,1);saveTrash();renderTrash();toast('Deleted forever')}

/* ---- Pinned Apps ---- */
function togglePinned(url){
  const i=pinned.indexOf(url);
  if(i>=0){pinned.splice(i,1);toast('Unpinned')}else{pinned.unshift(url);if(pinned.length>8)pinned.pop();toast('Pinned')}
  savePinned();renderPinned();
}
function renderPinned(){
  const el=$('#pinnedGrid');
  if(!el)return;
  const pinnedApps=pinned.map(u=>mine.find(m=>m.url===u)).filter(Boolean);
  if(!pinnedApps.length){$('#pinnedSection')?.classList.add('hidden');return}
  $('#pinnedSection')?.classList.remove('hidden');
  fill(el,pinnedApps,true);
  el.querySelectorAll('.app-tile').forEach(tileEl=>{
    const url=tileEl.dataset.url;
    if(!tileEl.querySelector('.unpin-btn')){
      const btn=document.createElement('button');
      btn.className='unpin-btn';
      btn.innerHTML='×';
      btn.onclick=e=>{e.stopPropagation();e.preventDefault();togglePinned(url)};
      tileEl.style.position='relative';
      tileEl.append(btn);
    }
  });
}

/* ---- Recents Row ---- */
function renderRecents(){
  const el=$('#recentsGrid');
  if(!el)return;
  const recentApps=recents.slice(0,10).map(r=>mine.find(m=>m.url===r.url)).filter(Boolean);
  if(!recentApps.length){$('#recentsSection')?.classList.add('hidden');return}
  $('#recentsSection')?.classList.remove('hidden');
  fill(el,recentApps,true);
}

/* ---- Folders ---- */
function openFolder(url){
  const folder=folders[url];
  if(!folder||!folder.length)return;
  const dialog=document.createElement('dialog');
  dialog.className='folder-dialog';
  dialog.innerHTML=`
    <form method="dialog">
      <header class="dialog-header">
        <h3 class="folder-title">${mine.find(m=>m.url===url)?.name||'Folder'}</h3>
        <button value="cancel" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
      </header>
      <div class="dialog-body">
        <div class="folder-apps">${folder.map(u=>{
          const app=mine.find(m=>m.url===u);
          if(!app)return '';
          return `<div class="folder-app" data-url="${u}"><img src="${resolveIcon(app)}" alt="" onerror="this.onerror=null;this.src='${gen(app)}'"><span>${app.name}</span><button aria-label="Remove from folder">×</button></div>`;
        }).join('')}</div>
      </div>
    </form>
  `;
  dialog.querySelectorAll('.folder-app button').forEach(btn=>{
    btn.onclick=e=>{e.stopPropagation();e.preventDefault();removeFromFolder(url,btn.closest('.folder-app').dataset.url);dialog.close();openFolder(url)};
  });
  document.body.append(dialog);
  dialog.showModal();
  dialog.addEventListener('close',()=>dialog.remove());
}
function createFolder(url1,url2){
  const name=mine.find(m=>m.url===url1)?.name||'Folder';
  const folderUrl='folder:'+Date.now();
  folders[folderUrl]=[url1,url2];
  saveFolders();
  const folderApp={url:folderUrl,name,name:folderUrl,name:name,icon:'',color:'#0f172a',folder:true};
  mine.push(folderApp);
  mine=mine.filter(m=>m.url!==url1 && m.url!==url2);
  save();
  renderPages();
  toast('Folder created');
}
function removeFromFolder(folderUrl,appUrl){
  if(!folders[folderUrl])return;
  folders[folderUrl]=folders[folderUrl].filter(u=>u!==appUrl);
  if(folders[folderUrl].length<=1){
    const remaining=folders[folderUrl][0];
    delete folders[folderUrl];
    mine=mine.filter(m=>m.url!==folderUrl);
    if(remaining){
      const app=mine.find(m=>m.url===remaining);
      if(app)app.folder=false;
    }
  }
  saveFolders();save();renderPages();toast('Removed from folder');
}

/* ---- Quick-add paste ---- */
function initQuickAddPaste(){
  document.addEventListener('paste',async e=>{
    if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.target.isContentEditable)return;
    if(editing||!$('#home')?.hidden)return;
    const text=e.clipboardData.getData('text').trim();
    if(urlLike(text)){
      e.preventDefault();
      openAddDialog(text);
    }
  });
}

const fill=(el,list,m,inTrash)=>{
  const existing=new Map([...el.children].map(c=>[c.dataset.url,c]));
  const frag=document.createDocumentFragment();
  (list||[]).filter(Boolean).forEach(a=>{
    let tileEl=existing.get(a.url);
    if(tileEl){
      existing.delete(a.url);
      tileEl.querySelector('span').textContent=a.name;
      updateTileIcon(tileEl,a);
    }else{
      tileEl=tile(a,m,inTrash);
    }
    frag.append(tileEl);
  });
  existing.forEach(t=>t.remove());
  el.replaceChildren(frag);
};

function edit(on){
  editing=!!on;
  document.body.classList.toggle('edit',editing);
  if(!editing)suppress=false;
}

let catalog=[],hiddenCatalog=[];
try{hiddenCatalog=JSON.parse(localStorage.getItem('fabhub-hidden-catalog')||'[]')}catch{}
function loadCatalog(){
  fetch('/catalog.json').then(r=>r.json()).then(list=>{
    catalog=Array.isArray(list)?list:[];
    renderPages();
  }).catch(()=>{});
}
function homeApps(){
  const seen=new Set(),out=[];
  mine.forEach(a=>{if(a&&a.url&&!seen.has(a.url)){seen.add(a.url);out.push(a)}});
  catalog.forEach(c=>{if(c&&c.url&&!seen.has(c.url)&&hiddenCatalog.indexOf(c.url)<0){seen.add(c.url);out.push(c)}});
  return out;
}
function hideCatalog(url){
  if(hiddenCatalog.indexOf(url)<0)hiddenCatalog.push(url);
  try{localStorage.setItem('fabhub-hidden-catalog',JSON.stringify(hiddenCatalog))}catch{}
  renderPages();toast('Removed');
}
function renderPages(){
  const pagesEl=$('#pages');
  const perPage=iconsPerPage();
  const apps=homeApps();
  const pageCount=Math.max(1,Math.ceil(apps.length/perPage));
  if(currentPage>=pageCount)currentPage=pageCount-1;
  let pageEls=[...pagesEl.children];
  if(pageEls.length!==pageCount){
    pagesEl.innerHTML='';
    pageEls=[];
    for(let p=0;p<pageCount;p++){
      const page=document.createElement('div');
      page.className='page';
      page.setAttribute('role','listitem');
      pagesEl.append(page);
      pageEls.push(page);
    }
  }
  pageEls.forEach((page,p)=>{
    page.hidden=p!==currentPage;
    page.setAttribute('aria-label',`Page ${p+1} of ${pageCount}`);
    const start=p*perPage;
    fill(page,apps.slice(start,start+perPage),true);
  });
  renderPageDots(pageCount);
  updateDockCurrent();
}
function renderPageDots(count){
  const dots=$('#pageDots');
  if(count<=1){dots.innerHTML='';return}
  dots.innerHTML='';
  for(let i=0;i<count;i++){
    const d=document.createElement('span');
    d.className='page-dot'+(i===currentPage?' active':'');
    dots.append(d);
  }
}
function goToPage(idx){
  const perPage=iconsPerPage();
  const pageCount=Math.max(1,Math.ceil(homeApps().length/perPage));
  if(idx<0||idx>=pageCount)return;
  currentPage=idx;
  $$('.page').forEach((p,i)=>p.hidden=i!==currentPage);
  renderPageDots(pageCount);
}
function nextPage(){goToPage(currentPage+1)}
function prevPage(){goToPage(currentPage-1)}

/* ---- Pull-down search ---- */
let pullStartY=0,pullActive=false;
function initPullSearch(){
  const pullEl=$('#pullSearch');
  const hint=pullEl.querySelector('.pull-search-hint');
  const bar=pullEl.querySelector('.pull-search-bar');
  const results=$('#homeSearchResults');
  const input=$('#homeSearch');
  const clearBtn=pullEl.querySelector('.clear-search');
  
  document.addEventListener('touchstart',e=>{
    if(window.scrollY>0||pullActive)return;
    pullStartY=e.touches[0].clientY;
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(pullActive)return;
    const dy=e.touches[0].clientY-pullStartY;
    if(dy>20){
      pullActive=true;
      pullEl.classList.add('active');
      input.focus();
    }
  },{passive:true});
  document.addEventListener('touchend',()=>{
    if(pullActive&&window.scrollY===0){
      pullActive=false;
      pullEl.classList.remove('active');
    }
  });
  
  input.addEventListener('input',()=>{
    clearBtn.hidden=!input.value;
    debouncedHomeSearch(input.value);
  });
  clearBtn.onclick=()=>{input.value='';clearBtn.hidden=true;results.innerHTML=''};
  pullEl.querySelector('.pull-search-content').addEventListener('click',e=>{if(e.target===pullEl.querySelector('.pull-search-content'))closePullSearch()});
}
function closePullSearch(){
  $('#pullSearch').classList.remove('active');
  pullActive=false;
  $('#homeSearch').value='';
  $('#homeSearchResults').innerHTML='';
  $('#homeSearch').blur();
}
async function debouncedHomeSearch(v){
  clearTimeout(timer);
  timer=setTimeout(async()=>{
    v=v.trim();
    const r=$('#homeSearchResults');
    if(!v){r.innerHTML='';return}
    r.innerHTML='<p class="loading">Searching…</p>';
    const q=v.toLowerCase();
    const mineResults=mine.filter(a=>!q||a.name.toLowerCase().includes(q)||a.url.toLowerCase().includes(q));
    const recentResults=recents.filter(a=>!q||a.name.toLowerCase().includes(q)||a.url.toLowerCase().includes(q));
    try{
      const res=await api('/api/search?q='+enc(v));
      if(res&&res.apps){res.apps.forEach(a=>{if(!mineResults.some(m=>m.url===a.url))mineResults.push(a)})}
      if(res&&res.web){res.web.forEach(w=>{if(!mineResults.some(m=>m.url===w.url))mineResults.push({name:w.title,url:w.url,icon:'',color:'#0f172a'})})}
    }catch{}
    r.innerHTML='';
    if(mineResults.length){
      const h=document.createElement('h3');h.textContent='Apps';r.append(h);
      mineResults.forEach(a=>r.append(createSearchResult(a)));
    }
    if(recentResults.length){
      const h=document.createElement('h3');h.textContent='Recents';r.append(h);
      recentResults.forEach(a=>r.append(createSearchResult(a)));
    }
    if(!mineResults.length&&!recentResults.length&&urlLike(v)){
      r.append(createSearchResult({name:'Open '+v,url:v,icon:'',color:'#0f172a',isAction:true}));
    }
    if(r.children.length===0){r.innerHTML='<p class="empty">No results</p>'}
  },200);
}
function createSearchResult(a){
  const el=document.createElement('div');
  el.className='search-result-item';
  const img=document.createElement('img');
  img.src=resolveIcon(a);
  img.alt='';
  img.onerror=()=>{img.onerror=null;img.src=gen(a)};
  const span=document.createElement('span');
  span.textContent=a.name;
  el.append(img,span);
  el.onclick=()=>{closePullSearch();if(a.isAction){addSite(a.url)}else{open(a)}};
  return el;
}

/* ---- Dock ---- */
const ROUTES=['home','add','search','settings','apk'];
function currentRoute(){const h=(location.hash||'').replace(/^#\/?/,'');return ROUTES.includes(h)?h:null}
function syncNav(r){
  $$('.dock-item[data-dock]').forEach(b=>{
    const on=b.dataset.dock===r;
    b.classList.toggle('active',on);
    if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
}
function resetRouteHome(){
  const r=currentRoute();
  if(r==='add'||r==='settings'||r==='search'||r==='apk'){history.replaceState(null,'','#/home');syncNav('home')}
}
function setRoute(r){if(currentRoute()===r){applyRoute(r);return}location.hash='#/'+r}
function goHome(){
  closeViewer();closeTabSwitcher();closePullSearch();closeAppLibrary();closeAddDialog();closeSettingsDialog();closeApkScreen();edit(false);
  currentPage=0;renderPages();
  window.scrollTo(0,0);
}
function openSearchScreen(){
  openAppLibrary();
  const inp=$('#librarySearch');if(inp)inp.focus();
}
function handleCurrent(){
  const c=cur();
  if(c){open(c);return}
  if(tabs.length>1){openTabSwitcher();return}
  if(tabs.length===1){activate(0)}
}
function applyRoute(r){
  r=r||currentRoute()||'home';
  syncNav(r);
  if(r==='home'){goHome()}
  else if(r==='add'){goHome();openAddDialog()}
  else if(r==='search'){goHome();openSearchScreen()}
  else if(r==='settings'){goHome();openSettings()}
  else if(r==='apk'){goHome();openApkScreen(apkTarget)}
}
function initDock(){
  const nav=$('#dock');
  if(nav){
    nav.addEventListener('click',e=>{
      const b=e.target.closest('[data-dock]');
      if(!b||!nav.contains(b))return;
      const action=b.dataset.dock;
      if(action==='current'){handleCurrent();return}
      if(action==='apk')apkTarget=null;
      setRoute(action);
    });
  }
  window.addEventListener('hashchange',()=>applyRoute());
  if(currentRoute())applyRoute();else syncNav('home');
  $('#libraryBack').onclick=()=>{closeAppLibrary();resetRouteHome()};
  $$('#librarySeg button').forEach(b=>{b.onclick=()=>setLibrarySeg(b.dataset.seg)});
  $('#emptyTrash').onclick=()=>{if(confirm('Permanently delete all items in Trash?')){trash=[];saveTrash();renderTrashList();toast('Trash emptied')}};
  $('#librarySearch').addEventListener('input',onLibrarySearch);
}
function updateDockCurrent(){
  const c=cur();
  const dockCurrent=$('#dockCurrent');
  if(!dockCurrent)return;
  const iconEl=dockCurrent.querySelector('.dock-current-icon');
  if(!c){
    iconEl.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>';
    iconEl.classList.add('empty');
    dockCurrent.title='No app open';
  }else{
    iconEl.innerHTML='';
    iconEl.append(createIconEl(c));
    iconEl.classList.remove('empty');
    dockCurrent.title=c.name;
  }
}

/* ---- App Library ---- */
let librarySeg='active',librarySearchTimer=null;
function domainOf(u){try{return new URL(u).hostname.replace(/^www\./,'')}catch{return ''}}
function openAppLibrary(){
  $('#appLibrary').hidden=false;
  $('#librarySearch').value='';
  $('#librarySearchResults').hidden=true;
  setLibrarySeg('active');
}
function closeAppLibrary(){ $('#appLibrary').hidden=true; }
function setLibrarySeg(seg){
  librarySeg=seg;
  $$('#librarySeg button').forEach(b=>{const on=b.dataset.seg===seg;b.classList.toggle('active',on);b.setAttribute('aria-selected',on?'true':'false')});
  $('#libraryActive').hidden=seg!=='active';
  $('#libraryTrash').hidden=seg!=='trash';
  if(seg==='trash')renderTrashList();else renderLibraryList();
}
function libraryRow(a){
  return `<div class="lib-row" data-url="${esc(a.url)}"><span class="lib-main">${iconHtml(a)}<span class="lib-meta"><span class="lib-name">${esc(a.name)}</span><span class="lib-domain">${esc(domainOf(a.url))}</span></span></span><button class="lib-chev" aria-label="Settings for ${esc(a.name)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg></button></div>`;
}
function renderLibraryList(filter=''){
  const el=$('#libraryList'); if(!el)return;
  const q=filter.trim().toLowerCase();
  const apps=mine.filter(a=>!q||a.name.toLowerCase().includes(q)||a.url.toLowerCase().includes(q))
    .slice().sort((a,b)=>a.name.localeCompare(b.name));
  const groups={},letters=[];
  apps.forEach(a=>{const l=(a.name[0]||'#').toUpperCase();const k=/[A-Z]/.test(l)?l:'#';if(!groups[k]){groups[k]=[];letters.push(k)}groups[k].push(a)});
  letters.sort((x,y)=>x==='#'?1:y==='#'?-1:x.localeCompare(y));
  let html='';
  letters.forEach(k=>{
    html+=`<div class="az-group" data-letter="${k}"><h3 class="az-letter">${k}</h3>`;
    groups[k].forEach(a=>{html+=libraryRow(a)});
    html+='</div>';
  });
  el.innerHTML=html||'<p class="empty">No apps yet. Tap Add to create one.</p>';
  el.querySelectorAll('.lib-row').forEach(row=>{
    const url=row.dataset.url;
    row.querySelector('.lib-main').onclick=()=>{closeAppLibrary();open(mine.find(m=>m.url===url))};
    row.querySelector('.lib-chev').onclick=e=>{e.stopPropagation();openEditDialog(url)};
  });
  renderAzIndex(letters);
  wireAzDrag();
}
function renderTrashList(){
  const el=$('#trashList'); if(!el)return;
  const apps=trash.slice().sort((a,b)=>(b.ts||0)-(a.ts||0));
  el.innerHTML=apps.map(a=>`<div class="lib-row trash-row" data-url="${esc(a.url)}">${iconHtml(a)}<span class="lib-meta"><span class="lib-name">${esc(a.name)}</span><span class="lib-domain">${esc(domainOf(a.url))}</span></span><span class="trash-inline"><button data-act="restore">Restore</button><button data-act="delete" class="danger">Delete</button></span></div>`).join('')||'<p class="empty">Trash is empty</p>';
  $('#trashEmpty').hidden=apps.length>0;
  $('#emptyTrash').hidden=apps.length===0;
  el.querySelectorAll('.trash-row').forEach(row=>{
    const url=row.dataset.url;
    row.querySelector('[data-act="restore"]').onclick=()=>{restoreFromTrash(url);renderTrashList()};
    row.querySelector('[data-act="delete"]').onclick=()=>{if(confirm('Delete forever?')){deleteForever(url);renderTrashList()}};
  });
}
function renderAzIndex(letters){
  const idx=$('#azIndex'); if(!idx)return;
  idx.innerHTML=letters.map(l=>`<button type="button" data-letter="${l}">${l}</button>`).join('');
  idx.querySelectorAll('button').forEach(b=>{b.onclick=()=>jumpToLetter(b.dataset.letter)});
}
function jumpToLetter(letter){
  const g=$(`#libraryList .az-group[data-letter="${letter}"]`);
  if(g)g.scrollIntoView({block:'start'});
}
function wireAzDrag(){
  const idx=$('#azIndex'); if(!idx)return;
  let down=false;
  const jumpAt=y=>{
    const r=idx.getBoundingClientRect();
    const el=document.elementFromPoint(r.left+r.width/2,y);
    const b=el&&el.closest('button');
    if(b)jumpToLetter(b.dataset.letter);
  };
  idx.onpointerdown=e=>{down=true;idx.setPointerCapture(e.pointerId);jumpAt(e.clientY);e.preventDefault()};
  idx.onpointermove=e=>{if(down)jumpAt(e.clientY)};
  idx.onpointerup=e=>{down=false;try{idx.releasePointerCapture(e.pointerId)}catch{}};
  idx.onpointercancel=()=>{down=false};
}
function renderTrash(){ if(!$('#libraryTrash').hidden) renderTrashList(); }
/* bottom floating search: my apps first, then catalog, then web */
function onLibrarySearch(){
  const v=$('#librarySearch').value.trim();
  renderLibraryList(v);
  const box=$('#librarySearchResults');
  clearTimeout(librarySearchTimer);
  if(!v){box.hidden=true;box.innerHTML='';return}
  librarySearchTimer=setTimeout(async()=>{
    const res=await api('/api/search?q='+enc(v));
    let html='';
    if(res&&res.apps&&res.apps.length){
      html+='<h4>Catalog</h4>';
      res.apps.forEach(a=>{html+=`<div class="lib-search-item" data-url="${esc(a.url)}">${iconHtml(a)}<span>${esc(a.name)}</span></div>`});
    }
    if(res&&res.web&&res.web.length){
      html+='<h4>Web</h4>';
      res.web.forEach(w=>{html+=`<div class="lib-search-item" data-url="${esc(w.url)}"><span class="globe">◍</span><span>${esc(w.title||w.url)}</span></div>`});
    }
    if(!html&&urlLike(v))html=`<div class="lib-search-item" data-url="${esc(v)}"><span class="globe">◍</span><span>Open ${esc(v)}</span></div>`;
    box.innerHTML=html||'<p class="empty">No results</p>';
    box.hidden=false;
    box.querySelectorAll('.lib-search-item').forEach(it=>{it.onclick=()=>{const url=it.dataset.url;closeAppLibrary();if(mine.some(m=>m.url===url))open(mine.find(m=>m.url===url));else addSite(url)}});
  },250);
}
function tileHtml(a){
  return `<div class="app-tile" data-url="${a.url}" tabindex="0">${iconHtml(a)}<span>${esc(a.name)}</span></div>`;
}
function iconHtml(a){
  if(a&&a.glyph){
    return `<span class="app-glyph" style="background:${esc(a.bg||a.color||'#0f172a')}">${a.glyph}</span>`;
  }
  const src=resolveIcon(a);
  return `<img src="${esc(src)}" alt="" width="60" height="60" loading="lazy" onerror="this.onerror=null;this.src='${esc(gen(a))}';this.classList.add('fallback')">`;
}
function esc(s){return String(s??'').replace(/&/g,'&').replace(/</g,'<').replace(/>/g,'>').replace(/"/g,'"').replace(/'/g,"'")}

/* ---- Fullscreen Viewer (Part 2) ---- */
const VIEWER_HANDLE_LS='fabhub.viewerHandle';
let viewerHandleDrag=false,viewerToolbarVisible=false,viewerToolbarPaused=false,viewerFullscreen=false,viewerHideTimer=null,viewerIdleTimer=null,viewerSuspendTimers={};
const VIEWER_IDLE_MS=5*60*1000; // 5 minutes
const NAV_AUTOHIDE_MS=7000; // toolbar stays open this long, reset on interaction

function getViewerHandlePos(){
  try{return JSON.parse(localStorage.getItem(VIEWER_HANDLE_LS)||'{}')}catch{return {}}
}
function saveViewerHandlePos(pos){
  localStorage.setItem(VIEWER_HANDLE_LS,JSON.stringify(pos))
}
function applyViewerHandlePos(){
  const pos=getViewerHandlePos();
  const handle=$('#viewerHandle');
  if(!handle)return;
  handle.classList.remove('pos-left','pos-right','pos-top','pos-bottom');
  const position=pos.position||'right';
  handle.classList.add('pos-'+position);
  if(pos.x!==undefined&&pos.y!==undefined){
    handle.style.left=pos.x+'px';
    handle.style.top=pos.y+'px';
    handle.style.transform='none';
  }
}

function initViewer(){
  const handle=$('#viewerHandle');
  const toolbar=$('#viewerToolbar');
  const centerInfo=$('#viewerCenterInfo');
  
  applyViewerHandlePos();
  
  // Handle drag
  let dragStartX=0,dragStartY=0,handleStartX=0,handleStartY=0;
  handle.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    viewerHandleDrag=true;
    handle.setPointerCapture(e.pointerId);
    dragStartX=e.clientX;
    dragStartY=e.clientY;
    const rect=handle.getBoundingClientRect();
    handleStartX=rect.left;
    handleStartY=rect.top;
    handle.classList.add('dragging');
    e.preventDefault();
  });
  handle.addEventListener('pointermove',e=>{
    if(!viewerHandleDrag)return;
    const dx=e.clientX-dragStartX;
    const dy=e.clientY-dragStartY;
    const newX=handleStartX+dx;
    const newY=handleStartY+dy;
    handle.style.left=newX+'px';
    handle.style.top=newY+'px';
    handle.style.transform='none';
    handle.classList.remove('pos-left','pos-right','pos-top','pos-bottom');
  });
  handle.addEventListener('pointerup',e=>{
    if(!viewerHandleDrag)return;
    viewerHandleDrag=false;
    handle.releasePointerCapture(e.pointerId);
    handle.classList.remove('dragging');
    snapHandleToEdge(handle);
    showViewerToolbar();
  });
  handle.addEventListener('pointercancel',()=>{
    viewerHandleDrag=false;
    handle.classList.remove('dragging');
  });
  handle.addEventListener('click',e=>{
    if(Math.abs(e.clientX-dragStartX)>5||Math.abs(e.clientY-dragStartY)>5)return;
    toggleViewerToolbar();
  });
  handle.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleViewerToolbar()}
  });
  
  // Toolbar buttons
  $('#vHome').onclick=()=>{closeViewer();closeTabSwitcher();closePullSearch();closeAppLibrary()};
  $('#vBack').onclick=()=>{const f=tabs[ai]?.frame;if(f&&f.contentWindow){try{f.contentWindow.history.back()}catch{}}updateForwardButton()};
  $('#vForward').onclick=()=>{const f=tabs[ai]?.frame;if(f&&f.contentWindow){try{f.contentWindow.history.forward()}catch{}}updateForwardButton()};
  $('#vReload').onclick=()=>{const f=tabs[ai]?.frame;if(f)f.src=f.src};
  $('#vTabs').onclick=()=>{hideViewerToolbar();openTabSwitcher()};
  $('#vFullscreen').onclick=toggleFullscreen;
  $('#vNewTab').onclick=()=>{const c=cur();if(c)window.open(c.url,'_blank','noopener')};
  $('#vCopyLink').onclick=async()=>{const c=cur();if(c){try{await navigator.clipboard.writeText(c.url);toast('Link copied')}catch{toast('Failed to copy','error')}}};
  $('#vClose').onclick=closeViewer;
  
  $('#bOpen').onclick=()=>cur()&&window.open(cur().url,'_blank','noopener');
  $('#bInstall').onclick=()=>{const t=tabs[ai];if(t)window.open(installUrl(t.app),'_blank')};
  $('#bAddAnyway').onclick=()=>{const t=tabs[ai];if(t&&!has(t.app)){mine.push(t.app);save();renderPages()}closeBlocked();if(t){const f=document.createElement('iframe');f.sandbox='allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads';f.src=t.app.url;$('#frames').append(f);t.frame=f;applyDark(t);activate(tabs.indexOf(t))}};
  
  // Click outside to hide toolbar
  document.addEventListener('click',e=>{
    if(viewerToolbarVisible&&!toolbar.contains(e.target)&&!handle.contains(e.target)&&!centerInfo.contains(e.target)){
      hideViewerToolbar();
    }
  });

  // Keep the toolbar open while it is being used: pause while hovered/focused,
  // reset the countdown on any tap/drag inside it.
  toolbar.addEventListener('pointerenter',pauseToolbarHide);
  toolbar.addEventListener('pointerleave',resumeToolbarHide);
  toolbar.addEventListener('focusin',pauseToolbarHide);
  toolbar.addEventListener('focusout',e=>{
    if(!toolbar.contains(e.relatedTarget))resumeToolbarHide();
  });
  toolbar.addEventListener('pointerdown',resetToolbarHide,{passive:true});
  toolbar.addEventListener('pointermove',resetToolbarHide,{passive:true});
  handle.addEventListener('pointerdown',resetToolbarHide,{passive:true});
  
  // Fullscreen change event
  document.addEventListener('fullscreenchange',onFullscreenChange);
  
  // Keyboard shortcuts for viewer
  document.addEventListener('keydown',onViewerKeydown);
}

function snapHandleToEdge(handle){
  const rect=handle.getBoundingClientRect();
  const vw=window.innerWidth;
  const vh=window.innerHeight;
  const centerX=rect.left+rect.width/2;
  const centerY=rect.top+rect.height/2;
  const distLeft=centerX;
  const distRight=vw-centerX;
  const distTop=centerY;
  const distBottom=vh-centerY;
  const minDist=Math.min(distLeft,distRight,distTop,distBottom);
  const safeL=envSafeLeft(),safeR=envSafeRight(),safeT=envSafeTop(),safeB=envSafeBottom();
  const maxX=Math.max(safeL,vw-rect.width-safeR);
  const maxY=Math.max(safeT,vh-rect.height-safeB);
  let position='right';
  let x=rect.left,y=rect.top;
  if(minDist===distLeft){
    position='left';
    x=safeL;
    y=Math.max(safeT,Math.min(maxY,centerY-rect.height/2));
  }else if(minDist===distRight){
    position='right';
    x=maxX;
    y=Math.max(safeT,Math.min(maxY,centerY-rect.height/2));
  }else if(minDist===distTop){
    position='top';
    x=Math.max(safeL,Math.min(maxX,centerX-rect.width/2));
    y=safeT;
  }else{
    position='bottom';
    x=Math.max(safeL,Math.min(maxX,centerX-rect.width/2));
    y=Math.max(safeT,vh-rect.height-safeB-80); // above dock / home indicator
  }
  handle.style.left=x+'px';
  handle.style.top=y+'px';
  handle.style.transform='none';
  handle.classList.remove('pos-left','pos-right','pos-top','pos-bottom');
  handle.classList.add('pos-'+position);
  saveViewerHandlePos({position,x,y});
}

function envSafeTop(){return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sat-top')||'0')||0}
function envSafeLeft(){return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sat-left')||'0')||0}
function envSafeRight(){return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sat-right')||'0')||0}
function envSafeBottom(){return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sat-bottom')||'0')||0}

function scheduleToolbarHide(){
  clearTimeout(viewerHideTimer);
  if(!viewerToolbarVisible||viewerToolbarPaused)return;
  viewerHideTimer=setTimeout(hideViewerToolbar,NAV_AUTOHIDE_MS);
}
function pauseToolbarHide(){
  viewerToolbarPaused=true;
  clearTimeout(viewerHideTimer);
}
function resumeToolbarHide(){
  if(!viewerToolbarPaused)return;
  viewerToolbarPaused=false;
  scheduleToolbarHide();
}
function resetToolbarHide(){
  if(!viewerToolbarVisible)return;
  scheduleToolbarHide();
}
function showViewerToolbar(){
  const toolbar=$('#viewerToolbar');
  const handle=$('#viewerHandle');
  const centerInfo=$('#viewerCenterInfo');
  if(!toolbar)return;
  toolbar.hidden=false;
  toolbar.classList.add('visible');
  handle.classList.add('expanded');
  handle.classList.remove('collapsed');
  handle.setAttribute('aria-expanded','true');
  if(centerInfo)centerInfo.classList.add('hidden');
  viewerToolbarVisible=true;
  viewerToolbarPaused=false;
  updateForwardButton();
  scheduleToolbarHide();
}
function hideViewerToolbar(immediate){
  const toolbar=$('#viewerToolbar');
  const handle=$('#viewerHandle');
  const centerInfo=$('#viewerCenterInfo');
  if(!toolbar)return;
  const hadFocus=toolbar.contains(document.activeElement);
  clearTimeout(viewerHideTimer);
  toolbar.classList.remove('visible');
  if(handle){
    handle.classList.remove('expanded');
    handle.classList.add('collapsed');
    handle.setAttribute('aria-expanded','false');
  }
  if(centerInfo)centerInfo.classList.remove('hidden');
  viewerToolbarVisible=false;
  viewerToolbarPaused=false;
  setTimeout(()=>{if(!viewerToolbarVisible)toolbar.hidden=true},immediate?0:200);
  if(hadFocus&&handle)handle.focus({preventScroll:true});
}
function toggleViewerToolbar(){
  if(viewerToolbarVisible)hideViewerToolbar(true);else showViewerToolbar();
}

function updateForwardButton(){
  const btn=$('#vForward');
  const f=tabs[ai]?.frame;
  // Can't reliably detect forward availability in cross-origin iframes
  // Enable if we have a frame (best effort)
  if(btn&&f)btn.disabled=false;else if(btn)btn.disabled=true;
}

async function toggleFullscreen(){
  const viewer=$('#viewer');
  if(!viewer)return;
  if(!document.fullscreenElement){
    try{
      await viewer.requestFullscreen({navigationUI:'hide'});
      viewer.classList.add('fullscreen-api');
      viewerFullscreen=true;
      $('#vFullscreen').innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/><line x1="4" y1="21" x2="20" y2="21"/><line x1="4" y1="3" x2="20" y2="3"/><line x1="3" y1="4" x2="3" y2="20"/><line x1="21" y1="4" x2="21" y2="20"/></svg>';
      $('#vFullscreen').title='Exit fullscreen';
      $('#vFullscreen').setAttribute('aria-label','Exit fullscreen');
      hideViewerToolbar();
    }catch(e){
      // Fallback to pseudo-fullscreen (already default)
      console.log('Fullscreen API not available:',e);
    }
  }else{
    try{
      await document.exitFullscreen();
    }catch(e){
      console.log('Exit fullscreen failed:',e);
    }
  }
}

function onFullscreenChange(){
  const viewer=$('#viewer');
  if(!viewer)return;
  if(document.fullscreenElement===viewer){
    viewer.classList.add('fullscreen-api');
    viewerFullscreen=true;
    $('#vFullscreen').innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/><line x1="4" y1="21" x2="20" y2="21"/><line x1="4" y1="3" x2="20" y2="3"/><line x1="3" y1="4" x2="3" y2="20"/><line x1="21" y1="4" x2="21" y2="20"/></svg>';
    $('#vFullscreen').title='Exit fullscreen';
    $('#vFullscreen').setAttribute('aria-label','Exit fullscreen');
    hideViewerToolbar();
  }else{
    viewer.classList.remove('fullscreen-api');
    viewerFullscreen=false;
    $('#vFullscreen').innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
    $('#vFullscreen').title='Fullscreen';
    $('#vFullscreen').setAttribute('aria-label','Fullscreen');
  }
}

function onViewerKeydown(e){
  if($('#viewer').hidden)return;
  // Don't intercept if typing in input
  if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.target.isContentEditable)return;
  
  if(e.key==='Escape'){
    e.preventDefault();
    if(viewerToolbarVisible){hideViewerToolbar();return}
    if(!$('#tabSwitcher').hidden){closeTabSwitcher();return}
    closeViewer();
  }else if(e.key==='w'&&(e.ctrlKey||e.metaKey)){
    e.preventDefault();
    if(tabs.length)closeTab(ai);
  }else if(e.key==='Tab'&&e.ctrlKey){
    e.preventDefault();
    if(tabs.length>1){
      const next=e.shiftKey?ai-1:ai+1;
      activate((next+tabs.length)%tabs.length);
    }
  }else if(e.key==='f'||e.key==='F'){
    e.preventDefault();
    toggleFullscreen();
  }else if(e.key==='?'){
    e.preventDefault();
    $('#shortcutsOverlay').hidden=false;
  }else if(e.key==='ArrowLeft'){
    e.preventDefault();
    $('#vBack').click();
  }else if(e.key==='ArrowRight'){
    e.preventDefault();
    $('#vForward').click();
  }else if(e.key==='r'||e.key==='R'){
    e.preventDefault();
    $('#vReload').click();
  }else if(e.key==='t'||e.key==='T'){
    e.preventDefault();
    openTabSwitcher();
  }
}

function openViewer(){
  const viewer=$('#viewer');
  viewer.hidden=false;
  document.body.classList.add('viewer-open');
  document.body.style.top=-window.scrollY+'px';
  showViewerToolbar();
  applyViewerHandlePos();
  // Enter pseudo-fullscreen on mobile (iOS Safari)
  if(/iPhone|iPad|iPod/.test(navigator.userAgent)&&!window.MSStream){
    viewer.style.width='100vw';
    viewer.style.height='100dvh';
    viewer.style.maxWidth='100vw';
    viewer.style.maxHeight='100dvh';
  }
  startIdleTimer();
}

function closeViewer(){
  const viewer=$('#viewer');
  viewer.hidden=true;
  document.body.classList.remove('viewer-open');
  const scrollY=-parseInt(document.body.style.top||'0');
  document.body.style.top='';
  window.scrollTo(0,scrollY);
  hideViewerToolbar();
  setThemeColor(DEFAULT_THEME);
  clearIdleTimer();
  clearSuspendTimers();
}

function startIdleTimer(){
  clearIdleTimer();
  viewerIdleTimer=setTimeout(suspendAllTabs,VIEWER_IDLE_MS);
}

function clearIdleTimer(){
  if(viewerIdleTimer){clearTimeout(viewerIdleTimer);viewerIdleTimer=null}
}

function resetIdleTimer(){
  if(!$('#viewer').hidden){
    clearIdleTimer();
    startIdleTimer();
    resumeAllTabs();
  }
}

function suspendAllTabs(){
  tabs.forEach((t,i)=>{
    if(i!==ai&&t.frame&&!viewerSuspendTimers[i]){
      viewerSuspendTimers[i]=setTimeout(()=>{
        suspendTab(i);
      },1000);
    }
  });
}

function suspendTab(index){
  const t=tabs[index];
  if(t&&t.frame){
    t.suspended=true;
    t.frame.hidden=true;
    // Save memory by removing iframe src (but keep reference for restore)
    t.suspendedSrc=t.frame.src;
    t.frame.removeAttribute('src');
    renderTabSwitcher();
  }
}

function resumeAllTabs(){
  tabs.forEach((t,i)=>{
    if(t.suspended){
      resumeTab(i);
    }
  });
}

function resumeTab(index){
  const t=tabs[index];
  if(t&&t.suspended){
    t.suspended=false;
    if(t.frame){
      t.frame.hidden=false;
      if(t.suspendedSrc){
        t.frame.src=t.suspendedSrc;
        t.suspendedSrc=null;
      }
    }
    clearTimeout(viewerSuspendTimers[index]);
    delete viewerSuspendTimers[index];
    renderTabSwitcher();
  }
}

function clearSuspendTimers(){
  Object.values(viewerSuspendTimers).forEach(clearTimeout);
  viewerSuspendTimers={};
}

/* ---- Tab Switcher ---- */
function openTabSwitcher(){
  $('#tabSwitcher').hidden=false;
  renderTabSwitcher();
  hideViewerToolbar();
}
function closeTabSwitcher(){$('#tabSwitcher').hidden=true}
function renderTabSwitcher(){
  const grid=$('#tabSwitcherGrid');
  grid.innerHTML='';
  tabs.forEach((t,i)=>{
    const card=document.createElement('div');
    card.className='tab-card'+(i===ai?' active':'')+(t.suspended?' suspended':'');
    card.dataset.index=i;
    const preview=document.createElement('div');
    preview.className='tab-card-preview';
    const img=document.createElement('img');
    img.src=resolveIcon(t.app);
    img.alt='';
    img.loading='lazy';
    preview.append(img);
    const info=document.createElement('div');
    info.className='tab-card-info';
    const title=document.createElement('span');
    title.className='tab-card-title';
    title.textContent=t.app.name;
    const close=document.createElement('button');
    close.className='tab-card-close';
    close.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    close.setAttribute('aria-label','Close tab');
    close.onclick=e=>{e.stopPropagation();closeTab(i);renderTabSwitcher()};
    info.append(title,close);
    card.append(preview,info);
    card.onclick=()=>{closeTabSwitcher();activate(i)};
    card.setAttribute('tabindex','0');
    card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();closeTabSwitcher();activate(i)}};
    grid.append(card);
  });
}

/* ---- Tabs ---- */
function renderTabs(){
  // New design uses dock current button and tab switcher instead of tab bar
  // updateDockCurrent() is called from activate() to update the dock
}
function activate(i){
  ai=i;
  const t=tabs[i];
  $('#viewer').hidden=false;
  tabs.forEach((z,zi)=>{
    if(z.frame){
      z.frame.hidden=zi!==i;
      if(zi===i)resumeTab(zi);
    }
  });
  $('#blocked').hidden=!t.blocked;
  t.dark=getDark(t.app.url);
  applyDark(t);
  $('#vName').textContent=t.app.name;
  $('#vUrl').textContent=new URL(t.app.url).hostname;
  saveSession();
  setThemeColor(t.app.color||DEFAULT_THEME);
  updateDockCurrent();
  openViewer();
  // Push state for back button handling
  history.pushState({viewer:true,tabIndex:i},'',location.href);
}
function closeTab(i){
  const [t]=tabs.splice(i,1);
  if(t.settings?.wakeLock)releaseWakeLock();
  if(t.loadTimer)clearTimeout(t.loadTimer);
  t.frame&&t.frame.remove();
  hideOffline(t);
  clearTimeout(viewerSuspendTimers[i]);
  delete viewerSuspendTimers[i];
  if(!tabs.length){ai=-1;$('#viewer').hidden=true;document.body.classList.remove('viewer-open');setThemeColor(DEFAULT_THEME);saveSession();closeViewer();return}
  if(i<ai)ai--;else if(i===ai)ai=Math.min(ai,tabs.length-1);
  activate(ai);
}

/* ---- History / Back Button ---- */
window.addEventListener('popstate',e=>{
  if(e.state&&e.state.viewer){
    // Viewer was open, check if we should close it or switch tabs
    if(e.state.tabIndex!==undefined&&tabs[e.state.tabIndex]){
      activate(e.state.tabIndex);
    }else{
      closeViewer();
    }
  }else if(!e.state||!e.state.viewer){
    // Navigated away from viewer
    if(!$('#viewer').hidden){
      closeViewer();
    }
  }
});

/* ---- Interaction listeners to reset idle timer ---- */
document.addEventListener('pointerdown',resetIdleTimer,{passive:true});
document.addEventListener('keydown',resetIdleTimer,{passive:true});
document.addEventListener('scroll',resetIdleTimer,{passive:true});
async function open(a){
  if(!a||!a.url)return;
  addRecent(a);
  let i=tabs.findIndex(t=>t.app.url===a.url);
  if(i>=0)return activate(i);
  const s=appSettings[a.url]||{};
  const t={app:a,frame:null,blocked:false,offline:false,dark:getDark(a.url),settings:s};
  tabs.push(t);
  activate(tabs.length-1);
  const j=await api('/api/frameable?url='+enc(a.url)).catch(()=>({ok:false,reason:'fetch failed'}));
  if(!j||!tabs.includes(t))return;
  if(j.ok){
    const f=document.createElement('iframe');
    f.sandbox='allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads';
    const startUrl=(a.saveLocation&&tabLocations[a.url])?tabLocations[a.url]:a.url;
    f.src=startUrl;
    f.hidden=tabs[ai]!==t;
    t.loaded=false;
    t.loadTimer=setTimeout(()=>{if(!t.loaded&&!t.offline){t.offline=true;showOffline(t,a)}},15000);
    f.onerror=()=>{if(!t.offline){t.offline=true;showOffline(t,a)}};
    f.onload=()=>{
      t.loaded=true;clearTimeout(t.loadTimer);
      if(t.offline)return;
      hideOffline(t);
      if(a.saveLocation&&tabLocations[a.url]){try{f.contentWindow.postMessage({type:'fabhub:restore',scrollY:tabScroll[a.url]||0},'*')}catch{}}
      if(s.fullscreen&&document.fullscreenElement!==f){try{f.requestFullscreen()}catch{}}
    };
    t.frame=f;
    $('#frames').append(f);
    applyDark(t);
    if(s.wakeLock)requestWakeLock();
  }else{
    t.blocked=true;
    t.blockReason=j.reason||'This site does not allow embedding';
    if(!blockedSites.includes(a.url)){blockedSites.push(a.url);saveBlocked()}
    showBlocked(t);
  }
  saveSession();
}
function showBlocked(t){const b=$('#blocked');$('#blockedReason').textContent=t.blockReason;b.hidden=false}
function hideBlocked(){$('#blocked').hidden=true}
function closeBlocked(){hideBlocked();closeTab(ai)}
function showOffline(t,a){
  const url=a.url,off=a.offlineUrl;
  const target=off||('/offline.html?url='+enc(url));
  const o=document.createElement('div');
  o.id='offline-'+tabs.indexOf(t);
  o.innerHTML=`<div style="display:grid;place-content:center;gap:12px;height:100%;padding:24px;text-align:center"><h1>Offline</h1><p style="color:var(--mut);margin:0">${off?'Showing your offline page.':"This site can't be loaded right now."}</p><a class="primary" href="${esc(target)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:var(--acc);color:#fff">Open offline page</a><button onclick="window.open('${url.replace(/'/g,"\\'")}','_blank','noopener')">Open in new tab</button><button onclick="location.reload()">Retry</button></div>`;
  o.style.cssText='position:absolute;inset:0;background:var(--bg);z-index:5;display:grid;place-items:center';
  $('#frames').append(o);t.offlineEl=o;
}
function hideOffline(t){if(t.offlineEl){t.offlineEl.remove();t.offlineEl=null}}
/* ---- Fab Hub bridge: receive location from embedded sites that opt in ---- */
const tabLocations={},tabScroll={};
function initBridge(){
  window.addEventListener('message',e=>{
    const t=tabs[ai];
    if(!t||!t.frame||e.source!==t.frame.contentWindow)return;
    let appOrigin;
    try{appOrigin=new URL(t.app.url).origin}catch{return}
    if(e.origin!==appOrigin)return;
    const d=e.data;
    if(!d||typeof d!=='object'||d.type!=='fabhub:location')return;
    if(typeof d.href!=='string'||d.href.length>2048)return;
    let sameOrigin=false;
    try{sameOrigin=new URL(d.href).origin===appOrigin}catch{}
    if(!sameOrigin)return;
    tabLocations[t.app.url]=d.href;
    tabScroll[t.app.url]=Number(d.scrollY)||0;
  });
  window.addEventListener('offline',()=>{
    if(navigator.onLine===false){const t=tabs[ai];if(t&&t.frame&&!t.offline){t.offline=true;showOffline(t,t.app)}}
  });
  window.addEventListener('online',()=>{
    const t=tabs[ai];
    if(t&&t.frame&&t.offline){t.offline=false;hideOffline(t);try{t.frame.src=t.frame.src}catch{}}
  });
}

/* ---- Add App Screen ---- */
let addDialogApp=null,addFetchTimer=null,addLastValid=null;
function addSite(url){openAddDialog(url)}
function cleanName(n){return String(n||'').replace(/\s*[|–—-]\s*(home|official (site|website)).*$/i,'').replace(/\s*\|.*$/,'').replace(/\s*[-–—]\s*$/,'').trim().slice(0,40)}
function normalizeAddUrl(v){
  v=(v||'').trim(); if(!v)return null;
  if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(v))v='https://'+v;
  try{
    const u=new URL(v);
    if(!/^https?:$/.test(u.protocol))return null;
    ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','fbclid','gclid','ref','ref_src'].forEach(p=>u.searchParams.delete(p));
    return u.href;
  }catch{return null}
}
function isLocalBlocked(url){
  try{
    const h=new URL(url).hostname.toLowerCase();
    return !h.includes('.')||h==='localhost'||/^(127|10|0)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^\[|\.local$|\.internal$/.test(h);
  }catch{return true}
}
function openAddDialog(prefill=''){
  const s=$('#addScreen'); if(!s)return;
  s.hidden=false;
  resetAddForm();
  if(prefill){$('#addUrl').value=prefill;onAddUrlInput()}
  $('#addUrl').focus();
}
function closeAddDialog(){const s=$('#addScreen');if(s)s.hidden=true;resetAddForm()}
function resetAddForm(){
  addDialogApp=null;addLastValid=null;clearTimeout(addFetchTimer);
  $('#addUrl').value='';$('#addName').value='';$('#addIconUrl').value='';$('#addIconFile').value='';
  $('#addSaveLoc').checked=false;$('#addOffline').checked=false;$('#addOfflineUrl').value='';$('#addOfflineWrap').hidden=true;
  $('#addUrlErr').hidden=true;$('#addSave').disabled=true;
  renderPreviewTile('#addPreviewTile',{name:'?',color:'#0f172a'});
}
function onAddUrlInput(){
  const raw=$('#addUrl').value;
  const err=$('#addUrlErr');
  const norm=normalizeAddUrl(raw);
  if(!raw.trim()){err.hidden=true;$('#addSave').disabled=true;addLastValid=null;return}
  if(!norm||isLocalBlocked(norm)){err.textContent='Enter a valid public URL (private/localhost blocked)';err.hidden=false;$('#addSave').disabled=true;addLastValid=null;return}
  err.hidden=true;addLastValid=norm;$('#addSave').disabled=false;
  clearTimeout(addFetchTimer);
  addFetchTimer=setTimeout(()=>fetchAddMeta(norm),400);
}
async function fetchAddMeta(norm){
  if(!norm||norm!==addLastValid)return;
  const a=await api('/api/meta?url='+enc(norm));
  if(!a||a.error||norm!==addLastValid)return;
  addDialogApp=a;
  if(!$('#addName').value.trim())$('#addName').value=cleanName(a.name);
  if(!$('#addIconUrl').value.trim()&&a.icon)$('#addIconUrl').value=a.icon;
  a.color=a.color||'#0f172a';
  renderPreviewTile('#addPreviewTile',{url:norm,name:$('#addName').value||a.name,icon:$('#addIconUrl').value||a.icon,color:a.color});
}
function currentAddApp(){
  const url=addLastValid; if(!url)return null;
  const name=$('#addName').value.trim()||(addDialogApp&&cleanName(addDialogApp.name))||domainOf(url);
  const icon=$('#addIconUrl').value.trim()||(addDialogApp&&addDialogApp.icon)||undefined;
  const color=(addDialogApp&&addDialogApp.color)||'#0f172a';
  const offlineUrl=$('#addOfflineUrl').value.trim()||undefined;
  return {url,name:name.slice(0,40),icon,color,saveLocation:$('#addSaveLoc').checked,offline:$('#addOffline').checked,offlineUrl};
}
function saveAddApp(){
  const a=currentAddApp(); if(!a)return;
  const existing=mine.find(m=>m.url===a.url);
  if(existing){Object.assign(existing,a)}else{mine.push(a)}
  save();renderPages();closeAddDialog();goHome();toast('App added');
  const tile=[...$$('.page:not([hidden]) .app-tile')].find(t=>t.dataset.url===a.url);
  if(tile){tile.classList.add('just-added');setTimeout(()=>tile.classList.remove('just-added'),1200)}
}
$('#addUrl').addEventListener('input',onAddUrlInput);
$('#addScreen .screen-form').addEventListener('submit',e=>{e.preventDefault();saveAddApp()});
$('#addClose').onclick=()=>{closeAddDialog();resetRouteHome()};
$('#addSave').onclick=saveAddApp;
$('#addIconFile').onchange=async e=>{const f=e.target.files[0];if(f){try{const data=await dataUrlFromFile(f,192);$('#addIconUrl').value=data;$('#addIconFile').value='';renderPreviewTile('#addPreviewTile',{url:addLastValid,name:$('#addName').value||'?',icon:data,color:(addDialogApp&&addDialogApp.color)||'#0f172a'})}catch{}}};
$('#addIconUrl').addEventListener('input',()=>{renderPreviewTile('#addPreviewTile',{url:addLastValid,name:$('#addName').value||'?',icon:$('#addIconUrl').value||undefined,color:(addDialogApp&&addDialogApp.color)||'#0f172a'})});
$('#addUploadBtn').onclick=()=>$('#addIconFile').click();
$('#addResetIcon').onclick=()=>{$('#addIconUrl').value='';renderPreviewTile('#addPreviewTile',{url:addLastValid,name:$('#addName').value||'?',icon:undefined,color:(addDialogApp&&addDialogApp.color)||'#0f172a'})};
$('#addOffline').onchange=()=>{$('#addOfflineWrap').hidden=!$('#addOffline').checked};
function renderPreviewTile(sel,a){
  const el=$(sel);
  el.innerHTML='';
  const tile=document.createElement('div');
  tile.className='app-tile';
  const img=createIconEl(Object.assign({name:a.name||'?',color:a.color||'#0f172a'},a.url?{url:a.url}:{}));
  img.classList.add('preview-icon');
  tile.append(img);
  const s=document.createElement('span');
  s.textContent=a.name||'?';
  tile.append(s);
  el.append(tile);
}

/* ---- Edit Dialog ---- */
let editDialogUrl=null;
function openEditDialog(url){
  const a=mine.find(m=>m.url===url);
  if(!a)return;
  editDialogUrl=url;
  $('#editDialog').showModal();
  $('#editAppUrl').value=url;
  $('#editName').value=a.name;
  $('#editIconUrl').value=a.icon||'';
  $('#editColor').value=a.color||'#0f172a';
  $('#editSaveLoc').checked=!!a.saveLocation;
  $('#editOffline').checked=!!a.offline;
  $('#editOfflineUrl').value=a.offlineUrl||'';
  $('#editOfflineWrap').hidden=!a.offline;
  renderPreviewTile('#editPreviewTile',a);
}
function closeEditDialog(){$('#editDialog').close();editDialogUrl=null;$('#editIconFile').value='';$('#editIconUrl').value='';$('#editColor').value='#0f172a'}
$('#editIconFile').onchange=async e=>{const f=e.target.files[0];if(f){const data=await dataUrlFromFile(f);$('#editIconUrl').value=data;$('#editIconFile').value=''}};
$('#editOffline').onchange=()=>{$('#editOfflineWrap').hidden=!$('#editOffline').checked};
$('#editReset').onclick=async()=>{if(!editDialogUrl)return;try{const a=await api('/api/meta?url='+enc(editDialogUrl));if(a.icon){$('#editIconUrl').value=a.icon;$('#editIconFile').value='';renderPreviewTile('#editPreviewTile',a)}}catch{}};
$('#editDelete').onclick=()=>{if(!editDialogUrl)return;moveToTrash(editDialogUrl);closeEditDialog()};
$('#editDialog').addEventListener('close',()=>{if($('#editDialog').returnValue==='default'&&editDialogUrl){const a=mine.find(m=>m.url===editDialogUrl);if(a){a.name=$('#editName').value.trim()||a.name;const iconUrl=$('#editIconUrl').value.trim();a.icon=iconUrl||undefined;a.color=$('#editColor').value||'#0f172a';a.saveLocation=$('#editSaveLoc').checked;a.offline=$('#editOffline').checked;a.offlineUrl=$('#editOfflineUrl').value.trim()||undefined;save();renderPages();renderTrash();toast('App updated')}}editDialogUrl=null});

/* ---- App Settings Dialog ---- */
let appSettingsUrl=null;
function openAppSettings(url){
  const a=mine.find(m=>m.url===url);
  if(!a)return;
  appSettingsUrl=url;
  const s=appSettings[url]||{};
  $('#appSettingsDialog').showModal();
  $('#appSettingsTitle').textContent=a.name;
  $('#appSettingsUrl').value=url;
  $('#appSetFullscreen').checked=!!s.fullscreen;
  $('#appSetDark').checked=!!s.dark;
  $('#appSetWakeLock').checked=!!s.wakeLock;
  $('#appSetLock').checked=!!s.lock;
}
function closeAppSettingsDialog(){$('#appSettingsDialog').close();appSettingsUrl=null}
$('#appSettingsDialog').addEventListener('close',()=>{if($('#appSettingsDialog').returnValue==='default'&&appSettingsUrl){const s={fullscreen:$('#appSetFullscreen').checked,dark:$('#appSetDark').checked,wakeLock:$('#appSetWakeLock').checked,lock:$('#appSetLock').checked};appSettings[appSettingsUrl]=s;saveAppSettings();toast('Settings saved')}});
$('#appSetDelete').onclick=()=>{if(!appSettingsUrl)return;moveToTrash(appSettingsUrl);closeAppSettingsDialog()};

/* ---- Settings Screen ---- */
function openSettings(){
  $('#settingsScreen').hidden=false;
  renderThemeOptions();
}
function closeSettingsDialog(){ $('#settingsScreen').hidden=true; }
function renderThemeOptions(){
  const current=localStorage.getItem('fabhub-theme')||'system';
  $$('#themeSeg button').forEach(btn=>{
    const on=btn.dataset.theme===current;
    btn.classList.toggle('active',on);
    btn.setAttribute('aria-selected',on?'true':'false');
  });
  const isDark=document.documentElement.getAttribute('data-theme')==='dark';
  const chip=$('#themeChip');
  if(chip){
    const label=current.charAt(0).toUpperCase()+current.slice(1);
    chip.textContent=label+' active'+(current==='system'?' ('+(isDark?'Dark':'Light')+')':'');
  }
}
$$('#themeSeg button').forEach(btn=>{
  btn.onclick=()=>{
    const next=btn.dataset.theme;
    localStorage.setItem('fabhub-theme',next);
    applyTheme(next);
    renderThemeOptions();
    toast(`Theme: ${btn.querySelector('span').textContent}`);
  };
});
$('#exportBtn').onclick=()=>{
  const data={apps:mine,trash,recents,settings:{theme:localStorage.getItem('fabhub-theme'),darkPrefs,appSettings}};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download='fabhub-backup.json';a.click();
  URL.revokeObjectURL(url);
  toast('Data exported');
};
$('#importInput').onchange=async e=>{
  const f=e.target.files[0];
  if(!f)return;
  try{
    if(f.size>2*1024*1024)throw new Error('too big');
    const data=JSON.parse(await f.text());
    if(!data||!Array.isArray(data.apps))throw new Error('bad schema');
    let added=0,skipped=0;
    data.apps.forEach(a=>{
      const clean=sanitize([a])[0];
      if(clean&&urlLike(clean.url)&&!has(clean)){mine.push(clean);added++}else skipped++;
    });
    if(Array.isArray(data.trash))data.trash.forEach(a=>{const clean=sanitize([a])[0];if(clean&&clean.url&&!trash.some(t=>t.url===clean.url))trash.push(clean)});
    save();saveTrash();renderPages();renderTrash();
    toast(`Imported ${added} app${added===1?'':'s'}${skipped?', '+skipped+' skipped':''}`);
  }catch{toast('Invalid file','error')}
  e.target.value='';
};
$('#clearCacheBtn').onclick=async()=>{
  if(!confirm('Clear Fab Hub cache? This clears Cache Storage and the icon cache only. Other sites\' logins cannot be cleared here.'))return;
  try{const keys=await caches.keys();await Promise.all(keys.map(k=>caches.delete(k)))}catch{}
  try{Object.keys(localStorage).filter(k=>k.indexOf('fabhub-icons:')===0).forEach(k=>localStorage.removeItem(k))}catch{}
  iconMem.clear();
  toast('Cache cleared');
};
$('#resetAllBtn').onclick=()=>{
  if(!confirm('Reset ALL data? This cannot be undone.'))return;
  if(!confirm('Are you absolutely sure? Every app and setting will be removed.'))return;
  localStorage.clear();
  mine=[];trash=[];recents=[];tabs=[];darkPrefs={};appSettings={};iconMem.clear();
  renderPages();renderTrash();closeSettingsDialog();goHome();
  toast('All data cleared');
};
$('#settingsBack').onclick=()=>{closeSettingsDialog();resetRouteHome()};

/* ---- Convert to Android App (APK) ---- */
 /* ---- Web-to-APK Builder (Phase 1: configuration only) ---- */
const APK_LS='fabhub.apk.draft';
const APK_MAX_BYTES=20*1024*1024,APK_MAX_FILES=500;
const APK_PKG_RE=/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
let apkTarget=null,apkStep=1,apkMethod='url',apkZipInfo=null,apkZipFile=null,apkIconData=null,apkMetaTimer=null,apkMetaReq=null,apkMetaCtrl=null,apkMetaCache=new Map(),apkJobId=null,apkPoll=null;
function pkgIdFromUrl(url){
  try{
    const h=new URL(url).hostname.replace(/^www\./,'');
    const rev=h.split('.').reverse().join('.').replace(/[^a-zA-Z0-9.]/g,'');
    return 'app.fabhub.'+rev.replace(/\.+$/,'');
  }catch{return 'app.fabhub.app'}
}
function openApkScreen(app){
  const s=$('#apkScreen'); if(!s)return;
  apkTarget=app||null;
  resetApkBuilder();
  if(app){
    $('#apkUrl').value=app.url||'';
    $('#apkName').value=app.name||'';
    $('#apkPackage').value=app.packageId||pkgIdFromUrl(app.url||'');
    if(app.icon&&/^(https?:|data:)/i.test(app.icon))apkIconData=app.icon;
    if(app.color&&/^#[0-9a-f]{6}$/i.test(app.color))$('#apkStatusColor').value=app.color;
    renderApkPreview();
    if(app.url)fetchApkMeta(app.url);
  }
  s.hidden=false;
  goApkStep(1);
  setTimeout(()=>$('#apkUrl').focus(),60);
}
function closeApkScreen(){clearTimeout(apkMetaTimer);clearInterval(apkPoll);if(apkMetaCtrl)apkMetaCtrl.abort();apkMetaReq=null;const s=$('#apkScreen');if(s)s.hidden=true}
function resetApkBuilder(){
  apkStep=1;apkMethod='url';apkZipInfo=null;apkZipFile=null;apkIconData=null;apkJobId=null;clearInterval(apkPoll);clearTimeout(apkMetaTimer);if(apkMetaCtrl)apkMetaCtrl.abort();apkMetaReq=null;apkMetaCache.clear();
  $('#apkUrl').value='';$('#apkUrlErr').hidden=true;
  $('#apkName').value='';$('#apkPackage').value='';$('#apkPackageErr').hidden=true;
  $('#apkVersionName').value='1.0.0';$('#apkVersionCode').value='1';
  $('#apkTheme').value='system';$('#apkOrientation').value='default';
  $('#apkStatusColor').value='#0f172a';$('#apkNavColor').value='#0f172a';
  $('#apkSplash').checked=false;$('#apkSplashWrap').hidden=true;$('#apkSplashColor').value='#0b1020';
  $('#apkJs').checked=true;$('#apkDom').checked=true;
  $('#apkUploads').checked=false;$('#apkDownloads').checked=false;
  $('#apkCamera').checked=false;$('#apkLocation').checked=false;
  $('#apkExternal').value='browser';
  $('#apkOffline').checked=false;$('#apkOfflineWrap').hidden=true;$('#apkOfflineUrl').value='';
  $('#apkBackNav').checked=true;$('#apkFullscreen').checked=true;
  $('#apkZip').value='';$('#apkZipLabel').textContent='Choose a .zip of your website';
  $('#apkZipInfo').hidden=true;$('#apkZipInfo').textContent='';
  $('#apkEntryWrap').hidden=true;$('#apkEntry').value='';
  $('#apkNote').hidden=true;$('#apkNote').textContent='';
  $('#apkProgress').hidden=true;$('#apkProgressBar').style.width='0%';$('#apkPercent').textContent='0%';$('#apkStage').textContent='Queued…';
  $('#apkDownload').hidden=true;$('#apkDownload').removeAttribute('href');
  $('#apkMeta').textContent='Enter a URL to fetch the title, icon and metadata.';
  setApkMethod('url');
  renderApkPreview();
}
function setApkMethod(m){
  apkMethod=m;
  $$('#apkMethodSeg button').forEach(b=>{const on=b.dataset.method===m;b.classList.toggle('active',on);b.setAttribute('aria-selected',on?'true':'false')});
  $('#apkUrlPane').hidden=m!=='url';
  $('#apkFilesPane').hidden=m!=='files';
  renderApkPreview();
}
function goApkStep(n){
  apkStep=Math.max(1,Math.min(4,n));
  $$('.apk-step').forEach(s=>s.hidden=+s.dataset.step!==apkStep);
  $$('#apkSteps li').forEach(li=>{
    const on=+li.dataset.step===apkStep;
    li.classList.toggle('active',on);
    if(on)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current');
  });
  $('#apkBack').hidden=apkStep===1;
  $('#apkNext').hidden=apkStep===4;
  $('#apkGenerate').hidden=apkStep!==4;
  const hints={1:'Choose a website URL or upload static files.',2:'Set the Android app identity and look.',3:'Configure how the website behaves inside the app.',4:'Review everything before generating.'};
  $('#apkStepHint').textContent=hints[apkStep]||'';
  if(apkStep===4)renderApkReview();
}
function apkUrlValid(){
  const raw=$('#apkUrl').value.trim();
  if(!raw)return false;
  const norm=normalizeAddUrl(raw);
  return !!norm&&!isLocalBlocked(norm);
}
function validateApkStep(n){
  if(n===1){
    if(apkMethod==='url')return apkUrlValid()?{ok:true}:{ok:false,msg:'Enter a valid public URL (private/localhost blocked).',el:'#apkUrlErr'};
    if(!apkZipInfo)return {ok:false,msg:'Choose a .zip of your website first.'};
    return {ok:true};
  }
  if(n===2){
    if(!$('#apkName').value.trim())return {ok:false,msg:'Enter an app name.',focus:'#apkName'};
    const pkg=$('#apkPackage').value.trim();
    if(!pkg.startsWith('app.fabhub.'))return {ok:false,msg:'Package ID must start with "app.fabhub.".',el:'#apkPackageErr'};
    if(!APK_PKG_RE.test(pkg))return {ok:false,msg:'Package ID must look like app.fabhub.example (lowercase, dots).',el:'#apkPackageErr'};
    const vc=parseInt($('#apkVersionCode').value,10);
    if(!Number.isInteger(vc)||vc<1)return {ok:false,msg:'Version code must be a whole number ≥ 1.',focus:'#apkVersionCode'};
    if(!$('#apkVersionName').value.trim())return {ok:false,msg:'Enter a version name.',focus:'#apkVersionName'};
    return {ok:true};
  }
  return {ok:true};
}
function apkNext(){
  const v=validateApkStep(apkStep);
  if(!v.ok){apkShowErr(v);return}
  goApkStep(apkStep+1);
}
function apkBack(){goApkStep(apkStep-1)}
function apkShowErr(v){
  if(v.el){const e=$(v.el);if(e){e.textContent=v.msg;e.hidden=false}}
  if(v.focus){const f=$(v.focus);if(f)f.focus()}
  toast(v.msg,'error');
}
function collectApkConfig(){
  const url=apkMethod==='url'?normalizeAddUrl($('#apkUrl').value):null;
  return {
    method:apkMethod,
    source:url?{type:'url',url}:{type:'files',file:apkZipInfo&&apkZipInfo.name,entry:$('#apkEntry').value.trim()||(apkZipInfo&&apkZipInfo.index)||'index.html',files:apkZipInfo&&apkZipInfo.count,bytes:apkZipInfo&&apkZipInfo.total},
    name:$('#apkName').value.trim(),
    packageId:$('#apkPackage').value.trim(),
    versionName:$('#apkVersionName').value.trim(),
    versionCode:parseInt($('#apkVersionCode').value,10)||1,
    icon:apkIconData||undefined,
    theme:$('#apkTheme').value,
    orientation:$('#apkOrientation').value,
    statusBar:$('#apkStatusColor').value,
    navBar:$('#apkNavColor').value,
    splash:{enabled:$('#apkSplash').checked,color:$('#apkSplashColor').value},
    webview:{
      javascript:$('#apkJs').checked,
      domStorage:$('#apkDom').checked,
      fileUploads:$('#apkUploads').checked,
      downloads:$('#apkDownloads').checked,
      camera:$('#apkCamera').checked,
      location:$('#apkLocation').checked,
      externalLinks:$('#apkExternal').value,
      offlineFallback:$('#apkOffline').checked,
      offlineUrl:$('#apkOfflineUrl').value.trim()||undefined,
      backNavigation:$('#apkBackNav').checked,
      fullscreen:$('#apkFullscreen').checked
    },
    buildType:'webview',
    createdAt:Date.now()
  };
}
function apkReviewRow(label,value){
  const row=document.createElement('div');row.className='apk-review-row';
  const dt=document.createElement('span');dt.className='apk-review-k';dt.textContent=label;
  const dd=document.createElement('span');dd.className='apk-review-v';dd.textContent=value;
  row.append(dt,dd);return row;
}
function renderApkReview(){
  const c=collectApkConfig();
  const box=$('#apkReview');box.innerHTML='';
  const head=document.createElement('div');head.className='apk-review-head';
  const tile=document.createElement('div');tile.className='preview-tile';
  tile.append(createIconEl({url:c.source.url,name:c.name,icon:c.icon,color:'#0f172a'}));
  const title=document.createElement('div');
  const b=document.createElement('strong');b.textContent=c.name||'(unnamed)';
  const sm=document.createElement('small');sm.textContent=c.packageId||'';
  title.append(b,sm);head.append(tile,title);box.append(head);
  box.append(apkReviewRow('Source',c.source.type==='url'?c.source.url:(c.source.file+' · '+c.source.files+' files')));
  if(c.source.type==='files')box.append(apkReviewRow('Entry file',c.source.entry));
  box.append(apkReviewRow('Version',c.versionName+' (code '+c.versionCode+')'));
  box.append(apkReviewRow('Appearance',c.theme+' · '+c.orientation));
  box.append(apkReviewRow('System bars',c.statusBar+' / '+c.navBar));
  const perms=[];
  if(c.webview.camera)perms.push('camera');
  if(c.webview.location)perms.push('location');
  if(c.webview.fileUploads)perms.push('file uploads');
  if(c.webview.downloads)perms.push('downloads');
  box.append(apkReviewRow('Permissions',perms.length?perms.join(', '):'none'));
  box.append(apkReviewRow('Build type','Website WebView APK'));
}
function renderApkPreview(){
  const name=$('#apkName').value.trim();
  let a;
  if(apkMethod==='url'){
    const url=$('#apkUrl').value.trim();
    a={url:url||undefined,name:name||(apkTarget&&apkTarget.name)||'?',icon:apkIconData,color:(apkTarget&&apkTarget.color)||'#0f172a'};
  }else{
    a={name:name||(apkZipInfo&&apkZipInfo.name)||'Website files',icon:apkIconData,color:'#0f172a'};
  }
  renderPreviewTile('#apkPreviewTile',a);
  const t2=$('#apkPreviewTile2');if(t2)renderPreviewTile('#apkPreviewTile2',a);
}
function isCompleteUrl(v){
  const norm=normalizeAddUrl(v);
  if(!norm||isLocalBlocked(norm))return null;
  try{
    const h=new URL(norm).hostname;
    if(!h.includes('.'))return null;
    const tld=h.split('.').pop();
    if(tld.length<2||!/^[a-z]{2,}$/i.test(tld))return null;
    return norm;
  }catch{return null}
}
async function fetchApkMeta(url){
  const norm=isCompleteUrl(url);
  if(!norm)return;
  const host=new URL(norm).hostname;
  if(apkMetaCache.has(host)){
    const cached=apkMetaCache.get(host);
    applyApkMeta(cached,norm);
    return;
  }
  apkMetaReq=norm;
  $('#apkMeta').textContent='Fetching title, icon and metadata…';
  clearTimeout(apkMetaTimer);
  if(apkMetaCtrl)apkMetaCtrl.abort();
  apkMetaCtrl=new AbortController();
  const ctrl=apkMetaCtrl;
  apkMetaTimer=setTimeout(async()=>{
    if(apkMetaReq!==norm||ctrl.signal.aborted)return;
    try{
      const r=await fetch('/api/meta?url='+enc(norm),{signal:ctrl.signal});
      const m=await r.json().catch(()=>({}));
      if(ctrl.signal.aborted||apkMetaReq!==norm)return;
      const result=(m&&m.ok!==false)?m:{ok:false,reason:(m&&m.reason)||'unreachable'};
      apkMetaCache.set(host,result);
      applyApkMeta(result,norm);
    }catch(e){
      if(e.name==='AbortError'||apkMetaReq!==norm)return;
      const result={ok:false,reason:'network error'};
      apkMetaCache.set(host,result);
      applyApkMeta(result,norm);
    }
  },800);
}
function applyApkMeta(m,norm){
  if(!$('#apkName').value.trim()&&m.name)$('#apkName').value=cleanName(m.name);
  if(!apkIconData&&m.icon)apkIconData=m.icon;
  const domain=domainOf(norm);
  $('#apkMeta').textContent=m.ok===false?(domain+' · metadata unavailable'):(cleanName(m.name)||domain)+' · '+domain;
  renderApkPreview();
}
function parseZipEntries(buf){
  const dv=new DataView(buf),len=buf.byteLength;
  let eocd=-1;
  for(let i=len-22;i>=Math.max(0,len-22-65535);i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}}
  if(eocd<0)throw new Error('Not a valid .zip (missing end record).');
  const count=dv.getUint16(eocd+10,true);
  let off=dv.getUint32(eocd+16,true);
  const names=[];let total=0;
  for(let i=0;i<count;i++){
    if(off+46>len||dv.getUint32(off,true)!==0x02014b50)throw new Error('Corrupt .zip central directory.');
    const nlen=dv.getUint16(off+28,true),elen=dv.getUint16(off+30,true),clen=dv.getUint16(off+32,true);
    const usize=dv.getUint32(off+24,true);
    const name=new TextDecoder('utf-8').decode(new Uint8Array(buf,off+46,nlen));
    if(!name.endsWith('/')){names.push(name);total+=usize}
    off+=46+nlen+elen+clen;
  }
  return {names,total,count:names.length};
}
function zipNamesSafe(names){
  for(const n of names){
    if(n.startsWith('/')||/^[a-zA-Z]:/.test(n)||n.includes('\\'))return false;
    if(n.split('/').includes('..'))return false;
  }
  return true;
}
async function handleApkZip(file){
  const info=$('#apkZipInfo');info.hidden=true;info.classList.remove('err');apkZipFile=null;
  if(!file)return;
  if(!/\.zip$/i.test(file.name)){info.textContent='Please choose a .zip file.';info.classList.add('err');info.hidden=false;apkZipInfo=null;return}
  if(file.size>APK_MAX_BYTES){info.textContent='That archive is larger than 20 MB.';info.classList.add('err');info.hidden=false;apkZipInfo=null;return}
  try{
    const buf=await file.arrayBuffer();
    const z=parseZipEntries(buf);
    if(z.count>APK_MAX_FILES){info.textContent='That archive has more than 500 files.';info.classList.add('err');info.hidden=false;apkZipInfo=null;return}
    if(z.total>APK_MAX_BYTES){info.textContent='The uncompressed files exceed 20 MB.';info.classList.add('err');info.hidden=false;apkZipInfo=null;return}
    if(!zipNamesSafe(z.names)){info.textContent='The archive contains unsafe paths (absolute or "..").';info.classList.add('err');info.hidden=false;apkZipInfo=null;return}
    const idx=z.names.find(n=>/index\.html$/i.test(n))||null;
    apkZipInfo={name:file.name,count:z.count,total:z.total,index:idx,sample:z.names.slice(0,8)};
    apkZipFile=file;
    info.textContent=file.name+' · '+z.count+' files · '+(z.total/1024).toFixed(0)+' KB'+(idx?' · entry: '+idx:' · no index.html found');
    info.hidden=false;
    $('#apkEntryWrap').hidden=!idx;$('#apkEntry').value=idx||'';
    $('#apkZipLabel').textContent=file.name;
    renderApkPreview();
  }catch(e){
    info.textContent='Could not read that archive: '+((e&&e.message)||e);info.classList.add('err');info.hidden=false;apkZipInfo=null;
  }
}
function deviceUid(){
  let id=localStorage.getItem('fabhub.uid');
  if(!id||!/^[0-9a-f-]{36}$/i.test(id)){
    id=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16)});
    localStorage.setItem('fabhub.uid',id);
  }
  return id;
}
function apkProgress(pct,stage){
  $('#apkProgress').hidden=false;
  $('#apkProgressBar').style.width=String(pct)+'%';
  $('#apkPercent').textContent=String(pct)+'%';
  if(stage)$('#apkStage').textContent=stage;
}
async function uploadApkZip(){
  const r=await fetch('/api/apk/upload',{method:'POST',headers:{'content-type':'application/json','x-fabhub-uid':deviceUid()},body:JSON.stringify({name:apkZipFile.name})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok||d.error)throw new Error(d.error||'Upload setup failed');
  const put=await fetch(d.uploadUrl,{method:'PUT',headers:{'content-type':'application/zip'},body:apkZipFile});
  if(!put.ok)throw new Error('Upload failed');
  return d.path;
}
function apkDone(downloadUrl,expiresAt){
  const rel=downloadUrl||('/api/apk/download?jobId='+encodeURIComponent(apkJobId));
  const abs=new URL(rel,location.origin).href;
  const a=$('#apkDownload');a.href=abs;a.hidden=false;
  const n=$('#apkNote');n.textContent='Build complete. Download the signed APK, then open it on Android (enable "Install unknown apps" for your browser).';n.hidden=false;
  const b=$('#apkGenerate');b.disabled=false;b.textContent='Build another';
  const qr=$('#apkQr');if(qr&&typeof qrDataURL==='function'){const url=qrDataURL(abs,200);if(url){qr.src=url;qr.hidden=false}}
  if(expiresAt)apkStartCountdown(expiresAt);
  toast('APK ready');
}
let apkLinkTimer=null;
function apkStartCountdown(expiresAt){
  clearInterval(apkLinkTimer);
  const tick=()=>{
    const ms=new Date(expiresAt).getTime()-Date.now();
    const el=$('#apkLinkExpiry');
    if(ms<=0){if(el)el.textContent='Link expired';const r=$('#apkRefresh');if(r)r.hidden=false;clearInterval(apkLinkTimer);return}
    const s=Math.floor(ms/1000),m=Math.floor(s/60);
    if(el)el.textContent='Link valid for '+m+':'+String(s%60).padStart(2,'0');
    const r=$('#apkRefresh');if(r)r.hidden=false;
    if(ms<60000&&!apkLinkTimer._refreshing){apkLinkTimer._refreshing=true;apkRefreshLink()}
  };
  tick();apkLinkTimer=setInterval(tick,1000);
}
async function apkRefreshLink(){
  try{
    const r=await fetch('/api/apk/status?jobId='+encodeURIComponent(apkJobId),{headers:{'x-fabhub-uid':deviceUid()}});
    const d=await r.json().catch(()=>({}));
    if(r.ok&&d.downloadUrl){apkLinkTimer._refreshing=false;apkDone(d.downloadUrl,d.downloadExpiresAt)}
  }catch{}
}
function apkFail(msg){
  const n=$('#apkNote');n.textContent=msg;n.classList.add('err');n.hidden=false;
  const p=$('#apkProgress');if(p)p.hidden=true;
  const b=$('#apkGenerate');b.disabled=false;b.textContent='Retry';
  toast(msg,'error');
}
function pollApk(){
  clearInterval(apkPoll);let tries=0;
  apkPoll=setInterval(async()=>{
    tries++;
    try{
      const r=await fetch('/api/apk/status?jobId='+encodeURIComponent(apkJobId),{headers:{'x-fabhub-uid':deviceUid()}});
      if(r.status===404){clearInterval(apkPoll);apkFail('Build not found.');return}
      const d=await r.json().catch(()=>({}));
      if(!r.ok){apkFail(d.error||'Could not read build status.');clearInterval(apkPoll);return}
      apkProgress(d.progress||0,d.stage||d.status||'Building…');
      if(d.status==='completed'){clearInterval(apkPoll);apkDone(d.downloadUrl,d.downloadExpiresAt)}
      else if(d.status==='failed'){clearInterval(apkPoll);apkFail(d.error||'Build failed.')}
      else if(tries===60){apkProgress(d.progress||0,'Waiting for a build runner… (usually 3–8 min)')}
      else if(tries>120){clearInterval(apkPoll);apkFail('Timed out waiting for the build.')}
    }catch(e){/* keep polling */}
  },3000);
}
async function apkGenerate(){
  for(let n=1;n<=3;n++){const v=validateApkStep(n);if(!v.ok){goApkStep(n);apkShowErr(v);return}}
  const b=$('#apkGenerate');b.disabled=true;b.textContent='Starting…';
  $('#apkNote').hidden=true;$('#apkNote').classList.remove('err');$('#apkDownload').hidden=true;$('#apkQr').hidden=true;$('#apkLinkMeta').hidden=true;
  try{
    const cfg=collectApkConfig();
    try{localStorage.setItem(APK_LS,JSON.stringify(cfg))}catch{}
    let sourcePath,sourceName;
    if(cfg.method==='files'){apkProgress(2,'Uploading website files…');sourcePath=await uploadApkZip();sourceName=apkZipFile.name}
    apkProgress(5,'Queuing build…');
    const r=await fetch('/api/apk/build',{method:'POST',headers:{'content-type':'application/json','x-fabhub-uid':deviceUid()},body:JSON.stringify({config:cfg,sourcePath,sourceName})});
    const d=await r.json().catch(()=>({}));
    if(!r.ok||d.error){throw new Error(d.error||(r.status===503?'Build service is not configured on this deployment.':'Could not start the build.'))}
    apkJobId=d.jobId;
    b.textContent='Building…';
    pollApk();
  }catch(e){apkFail((e&&e.message)||String(e))}
}
$('#apkClose').onclick=()=>{closeApkScreen();resetRouteHome()};
$('#apkNext').onclick=apkNext;
$('#apkBack').onclick=apkBack;
$('#apkGenerate').onclick=apkGenerate;
$('#apkRefresh').onclick=apkRefreshLink;
$$('#apkMethodSeg button').forEach(b=>b.onclick=()=>setApkMethod(b.dataset.method));
$('#apkUrl').addEventListener('input',()=>{apkMetaReq=null;renderApkPreview();fetchApkMeta($('#apkUrl').value)});
$('#apkUrl').addEventListener('paste',()=>setTimeout(()=>fetchApkMeta($('#apkUrl').value),0));
$('#apkUrl').addEventListener('blur',()=>fetchApkMeta($('#apkUrl').value));
$('#apkUrl').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();fetchApkMeta($('#apkUrl').value)}});
$('#apkName').addEventListener('input',renderApkPreview);
$('#apkPackage').addEventListener('input',()=>{
  const v=$('#apkPackage').value.trim(),err=$('#apkPackageErr');
  if(!v){err.hidden=true;return}
  if(!v.startsWith('app.fabhub.')){err.textContent='Must start with "app.fabhub."';err.hidden=false;return}
  if(!APK_PKG_RE.test(v)){err.textContent='Lowercase letters, digits, dots only';err.hidden=false;return}
  err.hidden=true;
});
$('#apkSplash').onchange=()=>{$('#apkSplashWrap').hidden=!$('#apkSplash').checked};
$('#apkOffline').onchange=()=>{$('#apkOfflineWrap').hidden=!$('#apkOffline').checked};
$('#apkUploadIcon').onclick=()=>$('#apkIconFile').click();
$('#apkIconFile').onchange=async e=>{const f=e.target.files[0];if(f){try{apkIconData=await dataUrlFromFile(f,192);$('#apkIconFile').value='';renderApkPreview()}catch{}}};
$('#apkResetIcon').onclick=async()=>{apkIconData=null;if(apkMethod==='url'){const norm=isCompleteUrl($('#apkUrl').value);if(norm){const m=await api('/api/meta?url='+enc(norm));if(m&&m.ok!==false&&m.icon)apkIconData=m.icon}}renderApkPreview()};
$('#apkZip').onchange=e=>handleApkZip(e.target.files[0]);
$('#apkDrop').addEventListener('dragover',e=>{e.preventDefault();$('#apkDrop').classList.add('drag')});
$('#apkDrop').addEventListener('dragleave',()=>$('#apkDrop').classList.remove('drag'));
$('#apkDrop').addEventListener('drop',e=>{e.preventDefault();$('#apkDrop').classList.remove('drag');const f=e.dataTransfer.files[0];if(f)handleApkZip(f)});
$('#editApk').onclick=()=>{
  const a=mine.find(m=>m.url===editDialogUrl);
  closeEditDialog();
  if(a)openApkScreen(a);
};
$('#addApk').onclick=()=>{
  const a=currentAddApp();
  if(!a){toast('Enter a valid URL first','error');return}
  closeAddDialog();
  openApkScreen({url:a.url,name:a.name,icon:a.icon,color:a.color});
};
function openApkBuilderFromNav(){apkTarget=null;setRoute('apk')}
$('#homeApkCard').onclick=openApkBuilderFromNav;
$('#settingsApkBtn').onclick=()=>{closeSettingsDialog();resetRouteHome();openApkBuilderFromNav()};

/* ---- Toast ---- */
function toast(msg,type='info'){
  const container=$('#toastContainer');
  const t=document.createElement('div');
  t.className='toast';
  const icons={success:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>',error:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',info:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>'};
  t.innerHTML=`<div class="toast-icon ${type}">${icons[type]}</div><span class="toast-message">${esc(msg)}</span><button class="toast-close" aria-label="Dismiss"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>`;
  t.querySelector('.toast-close').onclick=()=>t.remove();
  container.append(t);
  setTimeout(()=>t.remove(),4000);
}

/* ---- Keyboard Shortcuts ---- */
function initShortcuts(){
  document.addEventListener('keydown',e=>{
    if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.target.isContentEditable)return;
    if(e.key==='/'){e.preventDefault();$('#homeSearch')?.focus();$('#pullSearch')?.classList.add('active');pullActive=true}
    else if(e.key==='Escape'){closeAddDialog();closeEditDialog();closeAppSettingsDialog();closeSettingsDialog();closeTabSwitcher();closeViewer();closePullSearch();closeAppLibrary();edit(false)}
    else if(e.key==='?'){$('#shortcutsOverlay').hidden=false}
    else if(e.key==='n'||e.key==='N'){openAddDialog()}
    else if(e.key==='s'||e.key==='S'){$('#pullSearch')?.classList.add('active');pullActive=true;$('#homeSearch')?.focus()}
    else if(e.key===','){openSettings()}
    else if((e.key==='w'||e.key==='W')&&(e.ctrlKey||e.metaKey)){e.preventDefault();if(tabs.length)closeTab(ai)}
    else if(e.key==='Tab'&&(e.ctrlKey||e.metaKey)){e.preventDefault();if(tabs.length>1){const next=e.shiftKey?ai-1:ai+1;activate((next+tabs.length)%tabs.length)}}
    else if(e.key==='f'||e.key==='F'){e.preventDefault();toggleFullscreen()}
    else if(e.key==='ArrowLeft'&&!$('#viewer').hidden){e.preventDefault();$('#vBack').click()}
    else if(e.key==='ArrowRight'&&!$('#viewer').hidden){e.preventDefault();$('#vForward').click()}
    else if(e.key==='r'||e.key==='R'){e.preventDefault();$('#vReload').click()}
    else if(e.key==='t'||e.key==='T'){e.preventDefault();openTabSwitcher()}
    else if(e.key==='w'||e.key==='W'){if(tabs.length)closeTab(ai)}
  });
  $('#shortcutsClose').onclick=()=>$('#shortcutsOverlay').hidden=true;
  $('#shortcutsOverlay').onclick=e=>{if(e.target===e.currentTarget)$('#shortcutsOverlay').hidden=true};
}

/* ---- Data URL from file ---- */
function dataUrlFromFile(file,max=192){
  return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas');let w=img.width,h=img.height;if(w>max||h>max){if(w>h){h=max*h/w;w=max}else{w=max*w/h;h=max}}c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);res(c.toDataURL('image/png'))};img.onerror=rej;img.src=r.result};r.onerror=rej;r.readAsDataURL(file)});
}

/* ---- Theme ---- */
const THEME_LS='fabhub-theme';
function applyTheme(t){
  const root=document.documentElement;
  const meta=document.getElementById('theme-color-meta');
  const activeTab=tabs[ai];
  const brandColor=activeTab?.app?.color;
  if(t==='system'){t=window.matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'}
  root.setAttribute('data-theme',t);
  if(meta){if(brandColor&&!$('#viewer').hidden){meta.content=brandColor}else{meta.content=t==='dark'?'#0b1020':'#f4f6fb'}}
}
function initTheme(){
  const saved=localStorage.getItem(THEME_LS)||'system';
  applyTheme(saved);
  const toggle=$('#themeToggle');
  if(toggle){toggle.onclick=()=>{const current=localStorage.getItem(THEME_LS)||'system';const next=current==='system'?'dark':current==='dark'?'light':'system';localStorage.setItem(THEME_LS,next);applyTheme(next)}}
  window.matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>{if((localStorage.getItem(THEME_LS)||'system')==='system')applyTheme('system')});
}
initTheme();

/* ---- Share target ---- */
(function(){
  const u=new URL(location.href);
  const shared=u.searchParams.get('url')||u.searchParams.get('text');
  if(shared&&urlLike(shared)){
    history.replaceState(null,'','/app');
    setTimeout(()=>addSite(shared),500);
    return;
  }
  const tabParam=u.searchParams.get('tab');
  if(tabParam==='mine'){history.replaceState(null,'','/app');setTimeout(()=>openAppLibrary(),0)}
  else if(tabParam==='search'){history.replaceState(null,'','/app');$('#homeSearch')?.focus();$('#pullSearch').classList.add('active');pullActive=true}
  else if(tabParam==='library'){history.replaceState(null,'','/app');openAppLibrary()}
})();

/* ---- Init ---- */
renderPages();
loadCatalog();
renderPinned();
renderRecents();
restoreSession();
initDock();
initPullSearch();
initViewer();
initShortcuts();
initQuickAddPaste();
initBridge();
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js');
window.addEventListener('resize',()=>{renderPages()});