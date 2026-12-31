'use strict'
// Configured at deployment with a project reference and publishable key only.
// No service key, GitHub token or password is saved here.
window.BlinkUploads=(()=>{
 const $=id=>document.getElementById(id)
 const config=window.BlinkStorageConfig||{}
 const {ref,publishableKey}=config
 const host='https://'+ref+'.supabase.co'
 const storage='https://'+ref+'.storage.supabase.co'
 const bucket='blinkman-media'
 const active=new Map()
 let token='',expires=0
 function ready(){return token&&Date.now()<expires}
 function login(){
  if(!/^[a-z0-9]{20}$/.test(ref||'')||!/^sb_publishable_/.test(publishableKey||'')){
   $('uploadStatus').textContent='尚未连接附件存储，文件只保存在草稿中。'
   return
  }
  $('storageLogin').showModal()
 }
 $('closeLogin').onclick=()=>$('storageLogin').close()
 $('storageLogin').onclose=()=>{$('storePass').value=''}
 $('storageForm').onsubmit=async e=>{
  e.preventDefault()
  const btn=e.currentTarget.querySelector('[type=submit]')
  btn.disabled=true
  $('storeStatus').textContent='正在连接…'
  try{
   const session=await window.BlinkOwner.signIn($('storeMail').value,$('storePass').value)
   if(!$('storageLogin').open){window.BlinkOwner.signOut(session.token);return}
   token=session.token
   expires=session.expires
   $('endSession').hidden=false
   $('storageLogin').close()
   $('uploadStatus').textContent='已连接附件存储，请再次确认发布。'
  }catch{$('storeStatus').textContent='连接失败，请检查站主账号和网络。'}
  finally{btn.disabled=false;$('storePass').value=''}
 }
 $('endSession').onclick=()=>{
  window.BlinkOwner.signOut(token)
  token=''
  expires=0
  $('endSession').hidden=true
 }
 const chunk=6*1024*1024
 function endpoint(url){
  const target=new URL(url,storage)
  if(target.origin!==storage||!target.pathname.startsWith('/storage/v1/upload/resumable/'))throw Error('上传地址无效。')
  return target.href
 }
 async function call(url,method,extra={},body){
  if(!ready())throw Error('附件存储登录已过期，请重新确认。')
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),180000)
  let res
  try{
   res=await fetch(url,{method,headers:{Authorization:'Bearer '+token,'Tus-Resumable':'1.0.0',...extra},body,credentials:'omit',redirect:'error',signal:abort.signal})
  }catch{throw Error('上传中断，请检查网络并重试。')}
  finally{clearTimeout(timer)}
  if(res.status===401){token='';throw Error('请重新登录附件存储。')}
  return res
 }
 async function upload(file,id,report){
  if(file.size>50000000)throw Error('单个文件不能超过 50 MB。')
  const suffix=(file.name.match(/\.([a-z0-9]{1,10})$/i)?.[1]||'bin').toLowerCase()
  const name='attachments/'+id+'.'+suffix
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
   const contentType=/^(image\/(avif|webp|gif|jpeg|png|heic|heif)|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|wav|ogg|aac|flac)|application\/pdf)$/.test(file.type)?file.type:'application/octet-stream'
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
 return {ready,login,upload}
})()
