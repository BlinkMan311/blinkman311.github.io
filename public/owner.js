'use strict'
window.BlinkOwner=(()=>{
 const {ref,publishableKey}=window.BlinkStorageConfig
 const host='https://'+ref+'.supabase.co'
 async function request(url,opts){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),18000)
  try{
   const res=await fetch(url,{...opts,signal:abort.signal,redirect:'error',credentials:'omit',cache:'no-store'})
   if(!res.ok)throw Error('无法验证站主身份。')
   return await res.json()
  }finally{clearTimeout(timer)}
 }
 async function signIn(email,password){
  const session=await request(host+'/auth/v1/token?grant_type=password',{
    method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),password})})
  if(!session.access_token||!session.user?.id)throw Error()
  const owners=await request(host+'/rest/v1/blinkman_owners?select=id&limit=1',{
   headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token}})
  if(owners.length!==1||owners[0].id!==session.user.id)throw Error()
  return {token:session.access_token,expires:Date.now()+Math.max(0,(session.expires_in||3600)-45)*1000}
 }
 function signOut(token){
  if(token)fetch(host+'/auth/v1/logout?scope=local',{method:'POST',credentials:'omit',redirect:'error',keepalive:true,headers:{apikey:publishableKey,Authorization:'Bearer '+token}}).catch(()=>{})
 }
 return {signIn,signOut}
})()
