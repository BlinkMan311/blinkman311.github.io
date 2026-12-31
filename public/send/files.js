'use strict'
window.BlinkFiles=(()=>{
 const isLocal=u=>/^draft:[a-f0-9-]{36}$/.test(u||'')
 const handles=new Map()
 function store(op,id,data){
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open('blinkman.attachments',1)
   req.onupgradeneeded=()=>req.result.createObjectStore('files')
   req.onerror=()=>reject(req.error)
   req.onsuccess=()=>{
    const db=req.result,tx=db.transaction('files',op==='get'?'readonly':'readwrite'),table=tx.objectStore('files')
    const job=op==='put'?table.put(data,id):table[op](id)
    tx.oncomplete=()=>{db.close();resolve(job.result)}
    tx.onabort=()=>{db.close();reject(tx.error)}
   }
  })
 }
 function typeOf(file){
  for(const [kind,ext] of [['image',/\.(avif|gif|webp|png|jpe?g|heic|heif|bmp)$/i],['video',/\.(mp4|mov|webm|m4v|mkv|3gp)$/i],['audio',/\.(mp3|aac|aiff|wav|flac|ogg|m4a|opus)$/i]]){
   if(file.type.startsWith(kind+'/')||ext.test(file.name))return kind
  }
  return 'file'
 }
 function size(n){return n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB'}
 function element(b){
  const {esc,names}=window.BlinkStory
  return '<figure data-kind="'+b.kind+'" data-url="'+b.url+'" data-title="'+esc(b.title||'')+'" contenteditable="false"><span class="bm-resource"><small>'+names[b.kind]+'</small><strong>'+esc(b.title||names[b.kind])+'</strong><i>本机</i></span></figure>'
 }
 async function save(files,kind){
  const blocks=[]
  for(const f of files){
   if(f.size>50000000)throw Error('单个文件不能超过 50 MB。')
   if(!f.size)throw Error('无法读取空文件，请重新选择。')
   if(kind&&kind!=='file'&&typeOf(f)!==kind)throw Error('文件类型不符。请从「文件」选择其他格式。')
   if(!crypto.randomUUID)throw Error('请在安全浏览器中打开创作台。')
   blocks.push({kind:kind||typeOf(f),url:'draft:'+crypto.randomUUID(),title:f.name.slice(0,160)})
  }
  try{
   for(const [i,b] of blocks.entries())await store('put',b.url,files[i])
  }catch{
   await Promise.allSettled(blocks.map(b=>store('delete',b.url)))
   throw Error('设备空间不足或浏览器禁止存储，请改用外链或换用系统浏览器。')
  }
  return blocks
 }
 function dispose(){
  for(const [node,url] of handles){
   if(!node.isConnected){URL.revokeObjectURL(url);handles.delete(node)}
  }
 }
 async function hydrate(root,edit=false){
  dispose()
  for(const node of root.querySelectorAll('figure[data-url^="draft:"]')){
   if(handles.has(node)||node.dataset.loading)continue
   node.dataset.loading='1'
   const el=node.querySelector('.bm-resource'),badge=el.querySelector('i')
   const f=await store('get',node.dataset.url).catch(()=>null)
   if(!node.isConnected||!root.contains(node))continue
   if(!f){badge.textContent='请重新选择';continue}
   badge.textContent=(edit?'本机 · ':'')+size(f.size)
   const kind=node.dataset.kind
   if(edit&&kind!=='image')continue
   if(kind==='file')continue
   const media=document.createElement(kind==='image'?'img':kind),url=URL.createObjectURL(f)
   handles.set(node,url)
   if(kind==='image')media.alt=node.dataset.title
   else {media.controls=true;media.preload='metadata';media.setAttribute('playsinline','')}
   media.onerror=()=>{media.remove();badge.textContent='当前设备无法预览此格式'}
   media.src=url
   if(edit)el.querySelector('small').replaceWith(media)
   else el.before(media)
  }
 }
 async function discard(blocks){
  for(const b of blocks||[])if(isLocal(b.url))await store('delete',b.url).catch(()=>{})
 }
 async function prepare(doc,upload,report){
  const blocks=doc.blocks.map(b=>({...b})),local=blocks.filter(b=>isLocal(b.url))
  if(!local.length)return doc
  const list=[]
  for(const b of local){
   const f=await store('get',b.url)
   if(!f)throw Error('附件不可用，请重新选择 '+b.title)
   list.push(f)
  }
  for(const [i,b] of local.entries()){
   const progress=msg=>report('附件 '+(i+1)+' / '+local.length+' · '+msg)
   progress('准备上传')
   const url=await upload(list[i],b.url.slice(6),progress)
   if(!url||!url.startsWith('https://')||!window.BlinkStory.url(url))throw Error('未收到有效的文件网址，已暂停发布。')
   b.url=url
  }
  return {...doc,blocks}
 }
 return {isLocal,element,save,prepare,dispose,hydrate,discard}
})()
