'use strict'
window.mountReactions=(()=>{
 const icons={
  like:'<path d="M12 21 3.9 13.1A5.5 5.5 0 0 1 12 5.5a5.5 5.5 0 0 1 8.1 7.6Z"/>',
  poster:'<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="9" cy="8" r="1.2"/><path d="m4 16 5-4 3 2 4-4 4 3M8 18h8"/>',
  share:'<path d="M12 15V3m-5 5 5-5 5 5M5 11H3v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8h-2"/>'
 }
 const svg=name=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>'
 const visitors=new Map()
 function actor(id){
  const key='blink.reaction.'+id
  if(visitors.has(key))return visitors.get(key)
  let v
  try{v=localStorage.getItem(key)}catch{}
  if(!/^[a-f0-9-]{36}$/i.test(v||'')){
   v=crypto.randomUUID()
   try{localStorage.setItem(key,v)}catch{}
  }
  visitors.set(key,v)
  return v
 }
 async function reaction(id,like){
  const cfg=window.BlinkStorageConfig
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000)
  try{
   const response=await fetch('https://'+cfg.ref+'.supabase.co/rest/v1/rpc/blink_reaction',{
    method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},
    body:JSON.stringify({p_item:id,p_actor:actor(id),p_like:like}),signal:controller.signal,
    referrerPolicy:'no-referrer',credentials:'omit'
   })
   if(!response.ok)throw Error(String(response.status))
   const data=await response.json()
   if(!Number.isSafeInteger(data?.total)||typeof data.liked!=='boolean')throw Error()
   return data
  }finally{clearTimeout(timer)}
 }
 return (root,post)=>{
  const box=document.createElement('div')
  box.className='bm-actions'
  box.innerHTML='<div role="group" aria-label="帖子互动"><button type="button" class="bm-like" aria-pressed="false">'+svg('like')+'<span>点赞</span><b></b></button><button type="button" class="bm-share">'+svg('share')+'分享</button><button type="button" class="bm-poster">'+svg('poster')+'海报</button></div><output role="status"></output><input hidden readonly aria-label="分享链接">'
  root.append(box)
  const like=box.querySelector('.bm-like'),share=box.querySelector('.bm-share'),status=box.querySelector('output'),manual=box.querySelector('input')
  let timer,busy=false,liked=false,known=false
  function hint(msg){status.textContent=msg;clearTimeout(timer);timer=setTimeout(()=>status.textContent='',3800)}
  async function refresh(toggle=false){
   if(busy)return
   busy=true;like.setAttribute('aria-busy','true')
   try{
    let d
    if(toggle&&!known)d=await reaction(post.id,null)
    d=await reaction(post.id,toggle?!(d?.liked??liked):null)
    known=true;liked=d.liked
    like.setAttribute('aria-pressed',String(liked))
    like.querySelector('span').textContent=liked?'已赞':'点赞'
    like.title=liked?'取消点赞':'为这篇帖子点赞'
    like.querySelector('b').textContent=d.total.toLocaleString('zh-CN')
    if(toggle&&liked&&!matchMedia('(prefers-reduced-motion: reduce)').matches)like.querySelector('svg').animate?.([{transform:'scale(1)'},{transform:'scale(1.36)'},{transform:'scale(1)'}],{duration:320})
   }catch(e){
    known=false
    if(toggle)hint(e.message==='429'?'操作频繁，请稍后再试。':'未能确认点赞状态，请检查网络后重试。')
   }finally{busy=false;like.removeAttribute('aria-busy')}
  }
  like.onclick=()=>refresh(true)
  box.querySelector('.bm-poster').onclick=()=>window.BlinkExtras?.poster(post)
  const count=()=>window.BlinkExtras?.event('share',post.id)
  share.onclick=async()=>{
   const url=new URL('/p/'+encodeURIComponent(post.id)+'/',location.origin)
   const data={title:post.title,url:url.href}
   manual.hidden=true
   try{
    if(navigator.share&&(!navigator.canShare||navigator.canShare(data))){await navigator.share(data);count();return}
   }catch(e){if(e.name==='AbortError')return}
   try{await navigator.clipboard.writeText(data.url);count();hint('已复制帖子链接')}
   catch{manual.value=data.url;manual.hidden=false;manual.focus();manual.select();hint('请复制下方链接')}
  }
  refresh()
 }
})()
