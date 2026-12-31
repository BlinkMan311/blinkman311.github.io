'use strict'
window.BlinkCommentAPI=(()=>{
 const {ref,publishableKey}=window.BlinkStorageConfig
 const host='https://'+ref+'.supabase.co'
 const base=host+'/rest/v1/blinkman_comments'
 const review=document.getElementById('queue')
 const titles=new Map(window.BLOG.map(x=>[x.id,x.title]))
 let bearer=null,timer
 const login=document.getElementById('moderator')
 function reset(message){
  clearTimeout(timer)
  bearer=null
  login.hidden=false
  review.replaceChildren()
  document.getElementById('notice').textContent=''
  login.querySelector('output').textContent=message
  document.getElementById('refresh').click()
 }
 if(review){
  document.getElementById('logout').onclick=()=>{
   window.BlinkOwner.signOut(bearer)
   reset('已退出审核。')
  }
  window.addEventListener('pagehide',()=>reset('请重新登录。'))
  login.onsubmit=async e=>{
   e.preventDefault()
   const data=new FormData(login),btn=login.querySelector('button')
   const info=login.querySelector('output')
   info.textContent='登录中…'
   btn.disabled=true
   try{
    const session=await window.BlinkOwner.signIn(data.get('email'),data.get('password'))
    bearer=session.token
    timer=setTimeout(()=>reset('登录已过期，请重新登录。'),session.expires-Date.now())
    login.hidden=true
    document.getElementById('refresh').click()
   }catch{info.textContent='请检查站主账号和网络。'}
   finally{login.reset();btn.disabled=false}
  }
 }
 async function request(query,method='GET',data){
  const headers={apikey:publishableKey},session=bearer
  if(review)headers.Authorization='Bearer '+bearer
  if(data){
   headers['Content-Type']='application/json'
   headers.Prefer=review?'return=representation':'return=minimal'
  }
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),18000)
  try{
   const res=await fetch(base+'?'+query,{method,headers,body:data?JSON.stringify(data):undefined,redirect:'error',cache:'no-store',credentials:'omit',signal:abort.signal})
   if(review&&session!==bearer)throw Error()
   if(!res.ok){
    if(review&&[401,403].includes(res.status))reset('登录已过期，请重新登录。')
    if(res.status===400)throw Error('请检查昵称和评论内容。')
    throw Error('请求失败，请检查权限及网络。')
   }
   return method==='POST'?{state:'pending'}:await res.json()
  }catch(e){
   if(e instanceof TypeError||e.name==='AbortError')throw Error('未收到确认，请稍后再试。')
   throw e
  }finally{clearTimeout(timeout)}
 }
 return async(path,data)=>{
  const args=new URLSearchParams(path)
  if(review&&!bearer)return {rows:[],counts:{}}
  if(data){
   if(!review){
    const nick=data.nick.trim()||'访客'
    if(/^(blinkman|站主|管理员)$/i.test(nick))throw Error('这是站主保留昵称，请更换。')
    return request('','POST',{item:data.item,body:data.body.trim(),nick})
   }
   const rows=await request('id=eq.'+encodeURIComponent(data.id)+'&state=eq.'+encodeURIComponent(data.from),'PATCH',{state:data.to})
   if(!rows.length)throw Error('状态已改变，请刷新查看。')
   return {ok:true}
  }
  const item=args.get('item'),state=args.get('state')
  const query=review?'select=id,item,state,nick,body,created':'select=nick,body,created&state=eq.public&item=eq.'+encodeURIComponent(item)
  const rows=[],counts={}
  for(let offset=0;offset<10000;offset+=100){
   const page=await request(query+'&order=created.desc,id.desc&limit=100&offset='+offset)
   for(const row of page){
    if(review)counts[row.state]=(counts[row.state]||0)+1
    if(!review||row.state===state)rows.push({...row,title:titles.get(row.item)||'已下线的内容',created:Date.parse(row.created)/1000})
   }
   if(page.length<100)break
  }
  return {rows,counts}
 }
})()
