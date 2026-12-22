function resolvePath(base, href) {
 const parts=(base.slice(0,base.lastIndexOf('/')+1)+decodeURIComponent(href.split('#')[0])).split('/');
 const out=[];
 for(const part of parts) { if(part==='..') out.pop(); else if(part && part!=='.') out.push(part); }
 return out.join('/');
}
function parseXML(text) {
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.getElementsByTagName('parsererror').length) throw new Error('Повреждённая структура EPUB');
 return doc;
}
function elements(root,name) { return Array.from(root.getElementsByTagNameNS('*',name)); }
function archive(buffer) {
 const view=new DataView(buffer), bytes=new Uint8Array(buffer);
 let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--) {
  if(view.getUint32(i,true)===0x06054b50){end=i;break;}
 }
 if(end<0) throw new Error('Файл не является EPUB');
 const count=view.getUint16(end+10,true), entries=new Map();
 let pos=view.getUint32(end+16,true);
 const decoder=new TextDecoder();
 for(let i=0;i<count;i++){
  if(pos+46>bytes.length || view.getUint32(pos,true)!==0x02014b50) throw new Error('Повреждённый архив');
  const method=view.getUint16(pos+10,true), size=view.getUint32(pos+20,true), expanded=view.getUint32(pos+24,true);
  const n=view.getUint16(pos+28,true), extra=view.getUint16(pos+30,true), comment=view.getUint16(pos+32,true), offset=view.getUint32(pos+42,true);
  const name=decoder.decode(bytes.slice(pos+46,pos+46+n));
  entries.set(name,{method,size,expanded,offset}); pos+=46+n+extra+comment;
 }
 return async function read(name,binary=false) {
  const entry=entries.get(name);
  if(!entry) throw new Error('Не найден раздел EPUB');
  if(entry.expanded>30_000_000) throw new Error('Слишком большой раздел');
  const p=entry.offset;
  if(p+30>bytes.length || view.getUint32(p,true)!==0x04034b50) throw new Error('Повреждённый архив');
  const start=p+30+view.getUint16(p+26,true)+view.getUint16(p+28,true);
  const data=bytes.slice(start,start+entry.size);
  let result=data;
  if(entry.method!==0){
   if(entry.method!==8 || typeof DecompressionStream==='undefined') throw new Error('Браузер не поддерживает распаковку EPUB');
   const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
   result=new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return binary?result:decoder.decode(result);
 };
}
export async function readEpub(file) {
 const read=archive(await file.arrayBuffer());
 const container=parseXML(await read('META-INF/container.xml'));
 const path=elements(container,'rootfile')[0]?.getAttribute('full-path');
 if(!path) throw new Error('Не найдено описание книги');
 const opf=parseXML(await read(path));
 const title=elements(opf,'title')[0]?.textContent.trim() || file.name.replace(/\.epub$/i,'');
 const author=elements(opf,'creator')[0]?.textContent.trim() || 'Неизвестный автор';
 const items=elements(opf,'item');
 const manifest=new Map(items.map(el=>[el.getAttribute('id'),el.getAttribute('href')]));
 const coverId=elements(opf,'meta').find(el=>el.getAttribute('name')==='cover')?.getAttribute('content');
 const coverItem=items.find(el=>(el.getAttribute('properties')||'').split(/\s+/).includes('cover-image')) || items.find(el=>el.getAttribute('id')===coverId);
 let cover;
 if(coverItem){
  const mime=coverItem.getAttribute('media-type');
  if(['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(mime)){
   try{
    const bytes=await read(resolvePath(path,coverItem.getAttribute('href')),true);
    if(bytes.length<5_000_000) cover=await new Promise((resolve,reject)=>{
     const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(new Blob([bytes],{type:mime}));
    });
   }catch{}
  }
 }
 const chapters=[];
 for(const item of elements(opf,'itemref')){
  if(item.getAttribute('linear')==='no') continue;
  const href=manifest.get(item.getAttribute('idref'));
  if(!href) continue;
  const html=await read(resolvePath(path,href));
  const doc=new DOMParser().parseFromString(html,'text/html');
  doc.querySelectorAll('script,style,nav,svg,rt').forEach(el=>el.remove());
  const heading=doc.querySelector('h1,h2,h3,header');
  const title=heading?.textContent.trim() || 'Глава '+(chapters.length+1);
  const blocks=Array.from(doc.body.querySelectorAll('p,li,blockquote,h1,h2,h3,h4,pre'));
  const text=blocks.length ? blocks.filter(el=>!el.querySelector('p,li,blockquote') && el!==heading).map(el=>el.textContent.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n\n') : doc.body.textContent.trim();
  if(text) chapters.push({title,text});
 }
 if(!chapters.length) throw new Error('В книге не найден текст');
 return {title,author,chapters,cover};
}
export async function readTxt(file) {
 const text=(await file.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 if(!text) throw new Error('Файл пуст');
 const lines=text.split('\n');
 const chapters=[]; let title='Начало', body=[];
 for(const line of lines){
  if(/^\s*(глава|chapter)\s+([\dIVXLCDMА-Я]+)(?:\b|[. :—])/i.test(line) && line.length<120){
   if(body.join('\n').trim()) chapters.push({title,text:body.join('\n').trim()});
   title=line.trim(); body=[];
  } else body.push(line);
 }
 if(body.join('\n').trim()) chapters.push({title,text:body.join('\n').trim()});
 return {title:file.name.replace(/\.txt$/i,''),author:'Неизвестный автор',chapters};
}
