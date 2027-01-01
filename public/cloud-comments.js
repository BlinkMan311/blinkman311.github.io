'use strict'
window.BlinkCommentAPI=(()=>{
 const {ref,publishableKey}=window.BlinkStorageConfig
 const host='https://'+ref+'.supabase.co'
 const base=host+'/rest/v1/blinkman_comments'
 const review=document.getElementById('queue')
 const titles=new Map(window.BLOG.map(x=>[x.id,x.title]))
 const owner=window.BlinkOwner
 async function request(query,method='GET',data){
  const headers={apikey:publishableKey}
  if(review)headers.Authorization='Bearer '+await owner.token()
  if(method==='HEAD')headers.Prefer='count=exact'
  if(data){
   headers['Content-Type']='application/json'
   headers.Prefer=review?'return=representation':'return=minimal'
  }
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),18000)
  try{
   const res=await fetch(base+'?'+query,{method,headers,body:data?JSON.stringify(data):undefined,redirect:'error',cache:'no-store',credentials:'omit',signal:abort.signal})
   if(review&&!owner.ready())throw Error()
   if(!res.ok){
    if(review&&[401,403].includes(res.status))await owner.signOut()
    if(res.status===429)throw Error('提交次数过多，请稍后再试。')
    if(res.status===409)throw Error('这条评论已收到，不用重复提交。')
    if(res.status===400)throw Error('请检查昵称和评论内容。')
    throw Error('请求失败，请检查权限及网络。')
   }
   if(method==='HEAD')return Number(res.headers.get('content-range')?.split('/').pop())||0
   return method==='POST'?{state:'pending'}:await res.json()
  }catch(e){
   if(e instanceof TypeError||e.name==='AbortError')throw Error('未收到确认，请稍后再试。')
   throw e
  }finally{clearTimeout(timeout)}
 }
 return async(path,data)=>{
  const args=new URLSearchParams(path)
  if(review&&!owner?.ready())throw Error('请先登录站主账号。')
  if(review&&args.has('count'))return request('select=id&state=eq.pending&limit=1','HEAD')
  if(data){
   if(!review){
    const nick=data.nick.trim()||'访客'
    if(/^(blinkman|站主|管理员)$/i.test(nick))throw Error('这是站主保留昵称，请更换。')
    const accepted=await request('','POST',{item:data.item,body:data.body.trim(),nick})
    if(location.hostname==='blinkman311.github.io'){
     fetch(host+'/functions/v1/studio-data',{method:'POST',keepalive:true,credentials:'omit',
      referrerPolicy:'no-referrer',redirect:'error',headers:{apikey:publishableKey,'Content-Type':'application/json'},
      body:JSON.stringify({action:'notice',item:data.item})}).catch(()=>{})
    }
    return accepted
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
