import {samples,landscape} from './books.js';
import {readEpub,readTxt} from './epub.js';
const app=document.querySelector('#app'), fileInput=document.querySelector('#file');
const paths={
 book:'<path d="M3 5.5c3-1 6-.5 9 1.5 3-2 6-2.5 9-1.5v13c-3-1-6-.5-9 1.5-3-2-6-2.5-9-1.5z"/><path d="M12 7v13"/>',
 shelf:'<rect x="3" y="4" width="5" height="15" rx="1"/><rect x="9" y="4" width="5" height="15" rx="1"/><path d="m16 6 4-1 3 13-4 1zM2 21h20"/>',
 bookmark:'<path d="M6 3h12v18l-6-4-6 4z"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 arrowLeft:'<path d="m14 6-6 6 6 6M8 12h12"/>',
 arrowRight:'<path d="m10 6 6 6-6 6M4 12h12"/>',
 sort:'<path d="M4 7h16M4 12h11M4 17h6"/>',
 device:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/>',
 settings:'<path d="M4 19 9 5l5 14M6 15h6M15 19l3-9 3 9M16 16h4"/>',
 list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h2M3 12h2M3 18h2"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 quote:'<path d="M4 13c0-5 2-8 7-9v3c-3 1-4 3-4 5h4v7H4zm10 0c0-5 2-8 7-9v3c-3 1-4 3-4 5h4v7h-7z"/>',
 check:'<path d="m5 12 4 4L19 6"/>'
};
function icon(name){return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+paths[name]+'</svg>'}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
const defaults={theme:'cream',size:20,leading:1.65,font:'serif',spacing:0,align:'left'};
let saved;
try{saved=JSON.parse(localStorage.getItem('list-state')||'null')}catch{}
let state=saved||{progress:{quiet:{chapter:1,offset:0}},marks:[],highlights:[],recent:'quiet',settings:defaults};
state.progress ||= {}; state.marks ||= []; state.highlights ||= []; state.settings={...defaults,...state.settings};
let books=[...samples], view='library', sort='default', current=null, pages=[], pageIndex=0, selectionRange=null, toastTimer, resizeTimer;
function persist(){try{localStorage.setItem('list-state',JSON.stringify(state))}catch{toast('Не удалось сохранить настройки')}}
function toast(message){const el=document.querySelector('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2600)}
function db(){return new Promise((resolve,reject)=>{const req=indexedDB.open('list-library',1);req.onupgradeneeded=()=>req.result.createObjectStore('books',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function storedBooks(){const d=await db();return await new Promise((resolve,reject)=>{const tx=d.transaction('books');const r=tx.objectStore('books').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);tx.oncomplete=()=>d.close()})}
async function saveBook(book){const d=await db();await new Promise((resolve,reject)=>{const tx=d.transaction('books','readwrite');tx.objectStore('books').put(book);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});d.close()}
function findBook(id){return books.find(b=>b.id===id)}
function fraction(book,loc=state.progress[book.id]){if(state.completed?.[book.id])return 100;if(!loc)return 0;const total=book.chapters.reduce((n,c)=>n+c.text.length,0);const before=book.chapters.slice(0,loc.chapter).reduce((n,c)=>n+c.text.length,0);return Math.min(99,Math.round((before+(loc.offset||0))/Math.max(1,total)*100))}
function header(){return `<header class="header"><div class="header-inner">
<button class="brand" data-view="library" aria-label="Лист, библиотека"><span class="brand-mark">${icon('book')}</span>Лист</button>
<nav class="nav" aria-label="Навигация">
<button data-view="library" class="${view==='library'?'active':''}" aria-label="Библиотека">${icon('shelf')}<span>Библиотека</span></button>
<button data-view="saved" class="${view==='saved'?'active':''}" aria-label="Закладки и выделения">${icon('bookmark')}<span>Закладки</span></button></nav>
<div class="header-actions"><button class="primary" data-action="import" aria-label="Добавить книгу">${icon('plus')}<span class="add-label">Добавить книгу</span></button></div>
</div></header>`}
function card(b){return `<button class="book-card" data-book="${esc(b.id)}" aria-label="Читать: ${esc(b.title)}">
<div class="cover ${b.cover?'has-cover':''}">${b.cover?'<img class="cover-image" src="'+esc(b.cover)+'" alt="">':landscape(b.palette)+'<div class="cover-copy"><span class="cover-title">'+esc(b.title)+'</span><span class="cover-author">'+esc(b.author)+'</span></div>'}<span class="cover-spine"></span></div>
<div class="book-meta"><h3>${esc(b.title)}</h3><p>${esc(b.author)}</p></div></button>`}
function library(){
 const recent=findBook(state.recent), pct=recent?fraction(recent):0;
 const ordered=[...books];if(sort==='title')ordered.sort((a,b)=>a.title.localeCompare(b.title,'ru'));if(sort==='author')ordered.sort((a,b)=>a.author.localeCompare(b.author,'ru'));if(sort==='recent')ordered.sort((a,b)=>(b.added||0)-(a.added||0));
 app.innerHTML=header()+`<main class="main">
 <div class="eyebrow">Личная библиотека</div><h1>Моя библиотека</h1><p class="intro">Ваши книги, заметки и любимые истории в одном месте.</p>
 ${recent?`<section class="hero" aria-label="Продолжить чтение"><div class="hero-art">${landscape(recent.palette,true)}</div>
 <div class="hero-content"><div class="hero-label">${icon('clock')} Продолжить чтение</div>
 <h2>${esc(recent.title)}</h2><p class="hero-author">${esc(recent.author)}</p>
 <div class="progress-row"><div class="progress-track"><span style="width:${pct}%"></span></div><span>${pct}% прочитано</span></div>
 <button class="primary" data-book="${esc(recent.id)}">Продолжить ${icon('arrowRight')}</button></div></section>`:''}
 <section><div class="shelf-heading"><h2>Все книги <span class="count">· ${books.length}</span></h2>
 <label class="sort">${icon('sort')}<select id="sort" aria-label="Сортировка"><option value="default">По умолчанию</option><option value="title">По названию</option><option value="author">По автору</option><option value="recent">По добавлению</option></select></label></div>
 <div class="books-grid">${ordered.map(card).join('')}</div></section>
 <div class="footer-note">${icon('device')} Книги и прогресс сохраняются на этом устройстве</div></main>`;
 document.querySelector('#sort').value=sort;
 document.querySelector('#sort').onchange=e=>{sort=e.target.value;library()};
}
function savedView(){
 const entries=[...state.marks.map(x=>({...x,type:'mark'})),...state.highlights.map(x=>({...x,type:'highlight'}))].filter(x=>findBook(x.book));
 app.innerHTML=header()+`<main class="main"><div class="eyebrow">Личные записи</div><h1>Закладки и выделения</h1><p class="intro">Возвращайтесь к сохранённым страницам и фрагментам.</p>
 <div class="bookmark-list">${entries.length?entries.map((x,i)=>`<div class="saved-item"><button class="saved-link" data-saved="${i}">${icon(x.type==='mark'?'bookmark':'quote')}<span><strong>${esc(findBook(x.book).title)}</strong><small>${esc(x.type==='mark'?'Закладка · '+(findBook(x.book).chapters[x.chapter]?.title||''):x.text)}</small></span></button><button class="icon-btn" data-remove="${i}" aria-label="Удалить">${icon('close')}</button></div>`).join(''):'<div class="empty">Пока здесь пусто. Во время чтения добавьте закладку или выделите фрагмент текста.</div>'}</div></main>`;
 app.querySelectorAll('[data-saved]').forEach(el=>el.onclick=()=>{const x=entries[+el.dataset.saved];openBook(x.book,{chapter:x.chapter,offset:x.start??x.offset})});
 app.querySelectorAll('[data-remove]').forEach(el=>el.onclick=()=>{const x=entries[+el.dataset.remove];const key=x.type==='mark'?'marks':'highlights';state[key]=state[key].filter(y=>!(y.book===x.book&&y.chapter===x.chapter&&(y.start??y.offset)===(x.start??x.offset)));persist();savedView()});
}
function switchView(v){view=v;current=null;if(v==='library')library();else savedView();window.scrollTo(0,0)}
function openBook(id,loc){current=findBook(id);if(!current)return;view='reader';state.recent=id;const target=loc||state.progress[id]||{chapter:0,offset:0};renderReader(target)}
function readerStyle(){const s=state.settings;return `--size:${s.size}px;--leading:${s.leading};--spacing:${s.spacing}px;--align:${s.align};--readfont:${s.font==='serif'?'Georgia,serif':s.font==='mono'?'monospace':'Arial,sans-serif'}`}
function renderReader(loc){
 const chapter=Math.max(0,Math.min(current.chapters.length-1,loc?.chapter||0));
 app.innerHTML=`<section class="reader" data-theme="${state.settings.theme}" style="${readerStyle()}">
 <header class="reader-header"><button class="icon-btn" data-action="back" aria-label="В библиотеку">${icon('arrowLeft')}</button>
 <div class="reader-title">${esc(current.title)}</div>
 <button class="icon-btn" data-action="chapters" aria-label="Оглавление">${icon('list')}</button>
 <button class="icon-btn" data-action="bookmark" aria-label="Закладка">${icon('bookmark')}</button>
 <button class="icon-btn" data-action="settings" aria-label="Настройки чтения">${icon('settings')}</button></header>
 <div class="reader-body"><div class="chapter-label"></div><div class="reading-area"><div class="prose page-text"></div><div class="prose measure" aria-hidden="true"></div></div></div>
 <div class="reader-progress"><span></span></div>
 <footer class="reader-footer"><button class="icon-btn" data-turn="-1" aria-label="Предыдущая страница">${icon('arrowLeft')}</button><div class="page-info"></div><button class="icon-btn" data-turn="1" aria-label="Следующая страница">${icon('arrowRight')}</button></footer></section>`;
 paginate(chapter);
 const offset=loc?.offset||0;
 pageIndex=Math.max(0,pages.findIndex(p=>p.start<=offset&&p.end>offset));
 if(offset>=current.chapters[chapter].text.length)pageIndex=pages.length-1;
 showPage();
 const area=document.querySelector('.reading-area');
 let touch=null;
 area.addEventListener('click',e=>{
  if(!window.getSelection()?.isCollapsed)return;
  const rect=area.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width;
  if(x<.1)turn(-1);else if(x>.9)turn(1);
 });
 area.addEventListener('touchstart',e=>{touch={x:e.touches[0].clientX,y:e.touches[0].clientY}},{passive:true});
 area.addEventListener('touchend',e=>{if(!touch)return;const dx=e.changedTouches[0].clientX-touch.x,dy=e.changedTouches[0].clientY-touch.y;touch=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5){window.getSelection()?.removeAllRanges();turn(dx<0?1:-1)}},{passive:true});
}
function paginate(chapter){
 const area=document.querySelector('.reading-area'), measure=document.querySelector('.measure'), text=current.chapters[chapter].text;
 document.querySelector('.chapter-label').textContent='Глава '+(chapter+1)+' · '+current.chapters[chapter].title;
 const max=area.clientHeight;pages=[];let start=0;
 if(max<20){pages=[{chapter,start:0,end:text.length}];return}
 while(start<text.length){
  let span=1000;
  while(start+span<text.length){measure.textContent=text.slice(start,start+span);if(measure.scrollHeight>max)break;span*=2}
  let lo=start+1,hi=Math.min(text.length,start+span),best=start+1;
  while(lo<=hi){const mid=Math.floor((lo+hi)/2);measure.textContent=text.slice(start,mid);if(measure.scrollHeight<=max){best=mid;lo=mid+1}else hi=mid-1}
  if(best<text.length){let cut=best;while(cut>start&& !/\s/.test(text[cut-1]))cut--;if(cut>start+Math.floor((best-start)*.6))best=cut}
  pages.push({chapter,start,end:best});start=best;
 }
 measure.textContent='';
 if(!pages.length)pages=[{chapter,start:0,end:0}];
}
function markedText(p){
 const text=current.chapters[p.chapter].text;
 const ranges=state.highlights.filter(h=>h.book===current.id&&h.chapter===p.chapter&&h.end>p.start&&h.start<p.end);
 const points=[p.start,p.end,...ranges.flatMap(h=>[Math.max(p.start,h.start),Math.min(p.end,h.end)])].sort((a,b)=>a-b);
 let html='';for(let i=0;i<points.length-1;i++){const a=points[i],b=points[i+1];if(a===b)continue;const fragment=esc(text.slice(a,b));html+=ranges.some(h=>h.start<=a&&h.end>=b)?'<mark>'+fragment+'</mark>':fragment}return html;
}
function showPage(){
 const p=pages[pageIndex], chapter=current.chapters[p.chapter];if(!p)return;
 document.querySelector('.chapter-label').textContent='Глава '+(p.chapter+1)+' · '+chapter.title;
 document.querySelector('.page-text').innerHTML=markedText(p);
 state.progress[current.id]={chapter:p.chapter,offset:p.start};persist();
 if(p.chapter===current.chapters.length-1&&pageIndex===pages.length-1){state.completed ||= {};state.completed[current.id]=true;persist()}
 const pct=fraction(current);
 document.querySelector('.reader-progress span').style.width=pct+'%';
 document.querySelector('.page-info').innerHTML='Страница '+(pageIndex+1)+' из '+pages.length+'<small>'+pct+'% прочитано</small>';
 const prev=document.querySelector('.reader-footer [data-turn="-1"]'),next=document.querySelector('.reader-footer [data-turn="1"]');
 prev.disabled=p.chapter===0&&pageIndex===0;next.disabled=p.chapter===current.chapters.length-1&&pageIndex===pages.length-1;
 const marked=state.marks.some(m=>m.book===current.id&&m.chapter===p.chapter&&m.offset===p.start);
 document.querySelector('[data-action="bookmark"]').classList.toggle('selected',marked);
 hideSelection();
}
function turn(dir){
 if(view!=='reader')return;
 const p=pages[pageIndex];
 if(dir>0){if(pageIndex<pages.length-1){pageIndex++;showPage()}else if(p.chapter<current.chapters.length-1){paginate(p.chapter+1);pageIndex=0;showPage()}}
 else{if(pageIndex>0){pageIndex--;showPage()}else if(p.chapter>0){paginate(p.chapter-1);pageIndex=pages.length-1;showPage()}}
}
function toggleBookmark(){const p=pages[pageIndex],i=state.marks.findIndex(m=>m.book===current.id&&m.chapter===p.chapter&&m.offset===p.start);
 if(i>=0){state.marks.splice(i,1);toast('Закладка удалена')}else{state.marks.push({book:current.id,chapter:p.chapter,offset:p.start});toast('Закладка добавлена')}persist();showPage()}
function dialog(title,body){
 const d=document.createElement('dialog');d.innerHTML=`<div class="dialog-head"><h2>${title}</h2><button class="icon-btn" data-close aria-label="Закрыть">${icon('close')}</button></div>${body}`;
 document.body.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());d.showModal();return d;
}
function chaptersDialog(){
 const p=pages[pageIndex];const d=dialog('Оглавление','<div class="chapter-list">'+current.chapters.map((c,i)=>`<button class="${i===p.chapter?'selected':''}" data-chapter="${i}">${i+1}. ${esc(c.title)}</button>`).join('')+'</div>');
 d.querySelectorAll('[data-chapter]').forEach(b=>b.onclick=()=>{d.close();renderReader({chapter:+b.dataset.chapter,offset:0})});
}
function settingsDialog(){
 let draft={...state.settings};
 const choices=(key,items)=>`<div class="choices">${items.map(([v,label])=>`<button class="choice ${draft[key]===v?'selected':''}" data-setting="${key}" data-value="${v}">${label}</button>`).join('')}</div>`;
 const d=dialog('Настройки чтения',`<div class="setting"><span>Тема</span>${choices('theme',[['cream','Мягкая'],['white','Светлая'],['dark','Тёмная'],['sepia','Сепия']])}</div>
 <div class="setting"><label for="size">Размер текста <b id="sizeval">${draft.size}</b></label><input id="size" type="range" min="14" max="32" value="${draft.size}"></div>
 <div class="setting"><label for="leading">Межстрочный интервал</label><input id="leading" type="range" min="1.2" max="2.2" step=".05" value="${draft.leading}"></div>
 <div class="setting"><span>Шрифт</span>${choices('font',[['serif','С засечками'],['sans','Без засечек'],['mono','Моно']])}</div>
 <div class="setting"><span>Выравнивание</span>${choices('align',[['left','По левому краю'],['justify','По ширине']])}</div>
 <div class="setting"><label for="spacing">Интервал букв</label><input id="spacing" type="range" min="0" max="3" step=".5" value="${draft.spacing}"></div>
 <button class="primary" data-apply>Применить</button>`);
 d.querySelectorAll('[data-setting]').forEach(b=>b.onclick=()=>{const key=b.dataset.setting;draft[key]=b.dataset.value;d.querySelectorAll('[data-setting="'+key+'"]').forEach(x=>x.classList.toggle('selected',x===b))});
 d.querySelector('#size').oninput=e=>{draft.size=+e.target.value;d.querySelector('#sizeval').textContent=draft.size};
 d.querySelector('#leading').oninput=e=>draft.leading=+e.target.value;
 d.querySelector('#spacing').oninput=e=>draft.spacing=+e.target.value;
 d.querySelector('[data-apply]').onclick=()=>{const loc={chapter:pages[pageIndex].chapter,offset:pages[pageIndex].start};state.settings=draft;persist();d.close();renderReader(loc)};
}
function hideSelection(){selectionRange=null;document.querySelector('#highlight-action')?.remove()}
document.addEventListener('selectionchange',()=>{
 if(view!=='reader')return;
 const sel=window.getSelection(),textEl=document.querySelector('.page-text');
 if(!sel||sel.isCollapsed||!textEl||!textEl.contains(sel.anchorNode)||!textEl.contains(sel.focusNode)){hideSelection();return}
 const range=sel.getRangeAt(0),prefix=document.createRange();prefix.selectNodeContents(textEl);prefix.setEnd(range.startContainer,range.startOffset);
 const p=pages[pageIndex],start=p.start+prefix.toString().length,end=start+range.toString().length;
 if(end<=start)return;
 selectionRange={chapter:p.chapter,start,end};let b=document.querySelector('#highlight-action');
 if(!b){b=document.createElement('button');b.id='highlight-action';b.className='primary';b.textContent='Выделить текст';b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{
  if(!selectionRange)return;const r=selectionRange;
  state.highlights.push({book:current.id,...r,text:current.chapters[r.chapter].text.slice(r.start,r.end)});persist();window.getSelection()?.removeAllRanges();showPage();toast('Выделение сохранено')
 };document.body.append(b)}
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button,[data-turn]');if(!b)return;
 if(b.dataset.view){switchView(b.dataset.view);return}
 if(b.dataset.book){openBook(b.dataset.book);return}
 if(b.dataset.turn){turn(+b.dataset.turn);return}
 switch(b.dataset.action){
  case 'import':fileInput.click();break;
  case 'back':switchView('library');break;
  case 'bookmark':toggleBookmark();break;
  case 'chapters':chaptersDialog();break;
  case 'settings':settingsDialog();break;
 }
});
document.addEventListener('keydown',e=>{if(view!=='reader'||document.querySelector('dialog[open]')||['INPUT','SELECT'].includes(e.target.tagName))return;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();turn(e.key==='ArrowRight'?1:-1)}});
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(view==='reader'&&current&&pages[pageIndex]){const p=pages[pageIndex];renderReader({chapter:p.chapter,offset:p.start})}},180)});
fileInput.onchange=async()=>{
 const file=fileInput.files[0];fileInput.value='';if(!file)return;
 try{
  const ext=file.name.split('.').pop().toLowerCase();if(!['txt','epub'].includes(ext))throw new Error('Выберите EPUB или TXT');
  if(file.size>50*1024*1024)throw new Error('Файл больше 50 МБ');
  const data=ext==='epub'?await readEpub(file):await readTxt(file);
  const book={...data,id:crypto.randomUUID(),palette:books.length%4,added:Date.now()};
  await saveBook(book);books.push(book);switchView('library');toast('Книга добавлена');
 }catch(err){toast(err.message||'Не удалось добавить книгу')}
};
library();
storedBooks().then(imported=>{books.push(...imported);if(view==='library')library()}).catch(()=>toast('Хранилище книг недоступно'));
if('serviceWorker' in navigator && location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});

