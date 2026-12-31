'use strict'
// Configured at deployment with a project reference and publishable key only.
// No service key, GitHub token or password is saved here.
window.BlinkUploads=(()=>{
 const owner=window.BlinkOwner
 const {ref}=window.BlinkStorageConfig
 const host='https://'+ref+'.supabase.co'
 const storage='https://'+ref+'.storage.supabase.co'
 const bucket='blinkman-media'
 const active=new Map()
 const chunk=6*1024*1024
 function endpoint(url){
  const target=new URL(url,storage)
  if(target.origin!==storage||!target.pathname.startsWith('/storage/v1/upload/resumable/'))throw Error('上传地址无效。')
  return target.href
 }
 async function call(url,method,extra={},body){
  const token=await owner.token()
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),180000)
  let res
  try{
   res=await fetch(url,{method,headers:{Authorization:'Bearer '+token,'Tus-Resumable':'1.0.0',...extra},body,credentials:'omit',redirect:'error',signal:abort.signal})
  }catch{throw Error('上传中断，请检查网络并重试。')}
  finally{clearTimeout(timer)}
  if(res.status===401){await owner.signOut();throw Error('站主登录已失效，请重新确认。')}
  return res
 }
 async function upload(file,id,report){
  const kind=await BlinkPrivacy.identify(file,BlinkFiles.typeOf(file))
  if(['image','video'].includes(kind)&&!BlinkPrivacy.isConverted(file,kind))throw Error('已阻止上传未经处理的照片或视频。')
  if(file.size>50000000)throw Error('单个文件不能超过 50 MB。')
  const suffix=(file.name.match(/\.([a-z0-9]{1,10})$/i)?.[1]||'bin').toLowerCase()
  if(/^(html?|xhtml|js|mjs|svgz?|exe|dll|msi|bat|cmd|ps1|scr|vbs|jar|heic|heif|mov|mkv|avi|m4v|dng|raw)$/.test(suffix))throw Error('此类型不适合直接公开发布，请转换媒体格式或使用安全的文档。')
  const name='attachments/v2/'+id+'.'+suffix
  const url=host+'/storage/v1/object/public/'+bucket+'/'+name
  let target=active.get(id),offset=0
  if(target==='done')return url
  if(target){
   const current=await call(target,'HEAD')
   if(current.status===410||current.status===404)target=null
   else if(!current.ok||!current.headers.has('Upload-Offset'))throw Error('无法检查续传位置。')
   else offset=Number(current.headers.get('Upload-Offset'))
  }
  if(!target){
   const contentType=/^(image\/(avif|webp|gif|jpeg|png)|video\/(mp4|webm)|audio\/(mpeg|mp4|wav|ogg|aac|flac)|application\/pdf)$/.test(file.type)?file.type:'application/octet-stream'
   const meta={bucketName:bucket,objectName:name,contentType,cacheControl:'3600'}
   const init=await call(storage+'/storage/v1/upload/resumable','POST',{
     'Upload-Length':String(file.size),'Upload-Metadata':Object.entries(meta).map(([k,v])=>k+' '+btoa(v)).join(',')})
   if(!init.ok||!init.headers.get('Location'))throw Error('未能开始上传，请检查权限或存储空间。')
   target=endpoint(init.headers.get('Location'))
   active.set(id,target)
  }
  if(!Number.isInteger(offset)||offset<0||offset>file.size)throw Error('文件上传位置不正确。')
  while(offset<file.size){
   const end=Math.min(offset+chunk,file.size)
   const res=await call(target,'PATCH',{'Upload-Offset':String(offset),'Content-Type':'application/offset+octet-stream'},file.slice(offset,end))
   if(!res.ok||Number(res.headers.get('Upload-Offset'))!==end)throw Error('上传中断，请检查网络并重试。')
   offset=end
   report(Math.round(offset/file.size*100)+'%')
  }
  active.set(id,'done')
  return url
 }
 return {ensure:()=>owner.ensure(),upload}
})()
