'use strict'
// One owner session for moderation and uploads. GitHub credentials use a separate vault.
window.BlinkOwner=(()=>{
 if(window.self!==window.top||!window.isSecureContext)return {ready:()=>false}
 const $=id=>document.getElementById(id)
 const {ref,publishableKey}=window.BlinkStorageConfig
 const host='https://'+ref+'.supabase.co'
 const storageKey='blinkman.owner.'+ref
 const local=new Map()
 let remember=true,canSave=true
 async function record(op,name,value){
  const db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('blinkman-owner',1)
   req.onupgradeneeded=()=>req.result.createObjectStore('session')
   req.onsuccess=()=>resolve(req.result)
   req.onerror=req.onblocked=()=>reject(Error())
  })
  try{
   return await new Promise((resolve,reject)=>{
    const tx=db.transaction('session',op==='get'?'readonly':'readwrite')
    const store=tx.objectStore('session')
    const r=op==='get'?store.get(name):op==='put'?store.put(value,name):store.delete(name)
    tx.oncomplete=()=>resolve(r.result)
    tx.onabort=()=>reject(tx.error)
   })
  }finally{db.close()}
 }
 const storage={
  async getItem(name){
   if(!remember||!canSave)return local.get(name)||null
   try{
    const entry=await record('get',name)
    if(!entry)return null
    const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:entry.iv},entry.key,entry.body)
    const value=new TextDecoder().decode(bytes)
    local.set(name,value)
    return value
   }catch{canSave=false;return local.get(name)||null}
  },
  async setItem(name,value){
   local.set(name,value)
   if(!remember||!canSave)return
   try{
    const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value))
    await record('put',name,{key,iv,body})
   }catch{
    canSave=false
    await record('delete',name).catch(()=>{})
   }
  },
  async removeItem(name){
   local.delete(name)
   try{await record('delete',name)}catch{canSave=false}
  }
 }
 async function cloud(url,options={}){
  if(new URL(url).origin!==host)throw Error('无效的站主服务地址。')
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000)
  try{return await fetch(url,{...options,signal:ctrl.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'})}
  finally{clearTimeout(timer)}
 }
 const auth=new BlinkAuth.AuthClient({url:host+'/auth/v1',headers:{apikey:publishableKey},
  detectSessionInUrl:false,persistSession:true,autoRefreshToken:true,storageKey,storage,fetch:cloud})
 let verified='',epoch=0,checking=null
 const dialog=$('storageLogin'),form=$('storageForm')
 const ready=()=>!!verified
 function render(status,msg){
  const active=status==='active'
  $('reviewGate').hidden=active
  $('reviewPanel').hidden=!active
  $('ownerInfo').textContent=msg
  $('ownerAction').hidden=status==='checking'
  $('ownerAction').textContent=status==='retry'?'重新连接':'登录站主账号'
  $('ownerAction').dataset.retry=String(status==='retry')
  $('loginOwner').hidden=active||status==='checking'
  $('endSession').hidden=$('logout').hidden=!(active||status==='retry')
  $('ownerStatus').textContent=active?(remember&&canSave?'已在这台设备保持登录':'已登录，仅当前页面有效'):msg
  $('reviewSession').textContent=$('ownerStatus').textContent
  document.dispatchEvent(new Event('blink-owner'))
 }
 function clear(msg='登录后即可审核评论和上传附件。'){
  verified=''
  epoch++
  checking=null
  render('out',msg)
 }
 async function signOut(){
  clear('正在退出…')
  render('checking','正在退出…')
  try{await auth.signOut({scope:'local'})}
  finally{
   await storage.removeItem(storageKey)
   clear(canSave?'已退出站主账号。':'已退出本页。若存储受限，请清除本站数据。')
  }
 }
 async function verify(){
  if(checking)return checking
  const serial=++epoch
  render('checking','正在确认站主身份…')
  checking=(async()=>{
   try{
    const {data,error}=await auth.getSession()
    if(serial!==epoch)return false
    if(error)throw error
    if(!data.session){clear();return false}
    const session=data.session
    const res=await cloud(host+'/rest/v1/blinkman_owners?select=id&limit=1',{
     headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token}})
    if(serial!==epoch)return false
    if(res.status===401||res.status===403){await signOut();return false}
    if(!res.ok)throw Error()
    const owners=await res.json()
    if(serial!==epoch)return false
    if(owners.length!==1||owners[0].id!==session.user.id){
     await signOut()
     return false
    }
    verified=session.user.id
    render('active','')
    return true
   }catch{
    if(serial===epoch){
     verified=''
     render('retry','暂时无法验证站主身份，请检查网络后重试。')
    }
    return false
   }finally{if(serial===epoch)checking=null}
  })()
  return checking
 }
 async function token(){
  if(checking)await checking
  if(!verified)throw Error('请先登录站主账号。')
  const {data,error}=await auth.getSession()
  if(error)throw Error('无法续期，请检查网络后重试。')
  if(!verified||!data.session||data.session.user.id!==verified){
   clear('登录已失效，请重新登录。')
   throw Error('请重新登录站主账号。')
  }
  return data.session.access_token
 }
 function login(){
  if(dialog.open)return
  $('storeStatus').textContent=''
  dialog.showModal()
  $('storeMail').focus()
 }
 $('ownerAction').onclick=()=>{if($('ownerAction').dataset.retry==='true')verify();else login()}
 $('loginOwner').onclick=login
 $('logout').onclick=$('endSession').onclick=signOut
 $('closeLogin').onclick=()=>dialog.close()
 dialog.onclose=()=>{$('storePass').value=''}
 form.onsubmit=async e=>{
  e.preventDefault()
  const btn=form.querySelector('[type=submit]')
  if(btn.disabled)return
  btn.disabled=$('closeLogin').disabled=true
  dialog.oncancel=e=>e.preventDefault()
  $('storeStatus').textContent='正在登录…'
  remember=$('keepOwner').checked
  try{
   const {error}=await auth.signInWithPassword({email:$('storeMail').value.trim(),password:$('storePass').value})
   if(error)throw error
   if(!await verify()){
    $('storeStatus').textContent='未能确认站主身份，请检查权限及网络。'
    return
   }
   dialog.close()
   if($('proof').open)$('uploadStatus').textContent='站主已登录，请确认发布。'
  }catch{$('storeStatus').textContent='登录失败，请检查站主邮箱、密码和网络。'}
  finally{
   $('storePass').value=''
   btn.disabled=$('closeLogin').disabled=false
   dialog.oncancel=null
  }
 }
 auth.onAuthStateChange((event,session)=>{
  if(event==='SIGNED_OUT'){local.clear();clear('已退出站主账号。')}
  if(event==='SIGNED_IN'&&session?.user?.id!==verified&&!dialog.open&&!checking){
   setTimeout(()=>{if(!verified&&!checking)verify()},0)
  }
 })
 window.addEventListener('pageshow',e=>{if(e.persisted)verify()})
 const initial=verify()
 return {ready,token,login,signOut,async ensure(){
  await initial
  if(checking)await checking
  if(ready())return true
  if($('ownerAction').dataset.retry==='true')return verify()
  login()
  return false
 }}
})()
