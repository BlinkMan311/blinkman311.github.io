'use strict'
window.BlinkFiles=(()=>{
 const isLocal=u=>/^draft:[a-f0-9-]{36}$/.test(u||'')
 const handles=new Map(),P=window.BlinkPrivacy
 const cleanVersion=3
 const refs=doc=>[...(doc?.blocks||[]),...(doc?.cover?[{kind:'image',url:doc.cover}]:[])]
 const count=doc=>new Set(refs(doc).filter(b=>isLocal(b.url)).map(b=>b.url)).size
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
 async function persist(key,file,kind){
  try{await store('put',key,{file,kind,cleanVersion})}
  catch{throw Error('设备空间不足或浏览器禁止存储，请改用外链或换用系统浏览器。')}
 }
 async function save(files,kind,report=()=>{}){
  const blocks=[]
  try{
   for(const [index,f] of Array.from(files).entries()){
    if(f.size>50000000)throw Error('单个文件不能超过 50 MB。')
    if(!f.size)throw Error('无法读取空文件，请重新选择。')
    const type=await P.identify(f,typeOf(f))
    if(kind&&kind!=='file'&&type!==kind)throw Error('文件类型不符。请从「文件」选择其他格式。')
    if(!crypto.randomUUID)throw Error('请在安全浏览器中打开创作台。')
    const step='第 '+(index+1)+' / '+files.length+' 个 · '
    report(step+(['image','video'].includes(type)?'正在本机转换并清除元数据…':'正在存入本机草稿…'))
    const cleaned=await P.clean(f,type,percent=>report(step+'本机转换视频 '+percent+'%'))
    const b={kind:type,url:'draft:'+crypto.randomUUID(),title:['video','image'].includes(type)?'':f.name.slice(0,160)}
    await persist(b.url,cleaned,type)
    blocks.push(b)
   }
   return blocks
  }catch(err){
   await discard(blocks)
   throw err
  }
 }
 const preparing=new Map()
 async function get(key){
  if(!isLocal(key))return null
  if(preparing.has(key))return preparing.get(key)
  const promise=(async()=>{
   const data=await store('get',key)
   if(!data)return null
   if(data.cleanVersion===cleanVersion)return data.file
   // Old drafts may contain the selected original. Migrate before preview or upload.
   const src=data.file||data,kind=await P.identify(src,typeOf(src))
   const cleaned=await P.clean(src,kind)
   await persist(key,cleaned,kind)
   return cleaned
  })()
  preparing.set(key,promise)
  try{return await promise}finally{preparing.delete(key)}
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
   const f=await get(node.dataset.url).catch(()=>null)
   if(!node.isConnected||!root.contains(node))continue
   if(!f){badge.textContent='请重新选择';delete node.dataset.loading;continue}
   badge.textContent=(edit?'本机 · ':'')+size(f.size)
   const kind=node.dataset.kind
   if(edit&&kind!=='image'&&kind!=='video')continue
   if(kind==='file'){window.BlinkModels?.attach(node,f,node.dataset.title);continue}
   const media=document.createElement(kind==='image'?'img':kind),url=URL.createObjectURL(f)
   handles.set(node,url)
   if(kind==='image')media.alt=node.dataset.title
   else {media.controls=true;media.preload='metadata';media.setAttribute('playsinline','')}
   media.onerror=()=>{media.remove();node.classList.remove('bm-inline');badge.textContent='当前设备无法预览此格式'}
   media.src=url
   if(edit){if(kind==='video'){media.controls=false;media.muted=true}el.querySelector('small').replaceWith(media)}
   else{
    node.classList.add('bm-inline')
    el.before(media)
    if(node.dataset.title){
     const cap=document.createElement('figcaption')
     cap.textContent=node.dataset.title;el.after(cap)
    }
   }
  }
 }
 async function discard(blocks){
  for(const b of blocks||[])if(isLocal(b.url))await store('delete',b.url).catch(()=>{})
 }
 async function prepare(doc,upload,report=()=>{}){
  const result={...doc,blocks:(doc.blocks||[]).map(b=>({...b}))}
  const local=new Map()
  for(const b of refs(result)){
   if(!isLocal(b.url)||local.has(b.url))continue
   const f=await get(b.url)
   if(!f)throw Error('附件不可用，请重新选择 '+(b.title||'对应的文件'))
   const kind=await P.identify(f,typeOf(f))
   if(['video','image'].includes(kind)&&!P.isConverted(f,kind))throw Error('媒体尚未完成隐私处理，已停止上传。')
   if(['image','video'].includes(b.kind)&&b.kind!==kind)throw Error('媒体类型不匹配，请重新选择。')
   const cached=await store('get',b.url)
   const prefix='https://'+window.BlinkStorageConfig?.ref+'.supabase.co/storage/v1/object/public/blinkman-media/attachments/v2/'+b.url.slice(6)+'.'
   const saved=cached?.remote?.startsWith(prefix)?cached.remote:''
   local.set(b.url,{file:f,kind,saved})
  }
  let i=0
  for(const [key,entry] of local){
   const progress=msg=>report('附件 '+i+' / '+local.size+' · '+msg)
   i++
   progress('准备上传')
   const url=entry.saved||await upload(entry.file,key.slice(6),progress)
   if(!url||!url.startsWith('https://')||!window.BlinkStory.url(url))throw Error('未收到有效的文件网址，已暂停发布。')
   if(!entry.saved)await store('put',key,{cleanVersion,file:entry.file,kind:entry.kind,remote:url}).catch(()=>{})
   for(const b of result.blocks){
    if(b.url!==key)continue
    b.url=url
    if(entry.kind==='video'||entry.kind==='image'){
     b.kind=entry.kind
     if(/\.(hei[cf]|jpe?g|png|webp|gif|mov|m4v|mp4|webm|mkv|avif)$/i.test(b.title||''))b.title=''
    }
   }
   if(result.cover===key)result.cover=url
  }
  return result
 }
 return {isLocal,element,save,get,refs,count,prepare,dispose,hydrate,discard,typeOf}
})()
