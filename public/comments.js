'use strict'
;(()=>{
 const speech='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M20.5 11.5A8.5 8.5 0 0 1 8 19l-5 1.5 1.6-4.8a8.6 8.6 0 1 1 15.9-4.2Z"/><path d="M8 11.5h8" stroke-linecap="round"/></svg>'
 const el=(tag,cls,text)=>{
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(text!=null)node.textContent=text
  return node
 }
 const api=window.BlinkCommentAPI
 function comment(r){
  const node=el('article','reply'),head=el('div','who'),avatar=el('span','avatar',[...r.nick][0])
  avatar.setAttribute('aria-hidden','true')
  head.append(avatar,el('strong','',r.nick))
  if(r.sample)head.append(el('small','demo','示例'))
  head.append(el('time','',new Date(r.created*1000).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})))
  node.append(head,el('p','message',r.body))
  return node
 }
 const nickKey='blinkman.comment.nickname'
 let temporaryNick=''
 function savedNick(){
  try{return (localStorage.getItem(nickKey)||'').slice(0,20)}catch{return temporaryNick}
 }
 function rememberNickname(name){
  temporaryNick=name
  try{
   if(name)localStorage.setItem(nickKey,name)
   else localStorage.removeItem(nickKey)
   return true
  }catch{return false}
 }
 let observer
 let reload
 window.addEventListener('focus',()=>reload?.())
 window.mountComments=(parent,id)=>{
  const box=el('section','comments')
  box.id='discussion'
  box.setAttribute('aria-label','评论区')
  box.innerHTML='<div class="cm-title">'+speech+'<h2>评论</h2><span class="total"></span></div>'+
   '<form><textarea aria-label="评论内容" required maxlength="500" placeholder="说说你的想法…" rows="3"></textarea><div class="cm-foot"><div class="nick-field"><input aria-label="昵称" maxlength="20" autocomplete="off" placeholder="昵称（选填）"><button class="forget-nick" type="button" hidden title="清除本机昵称" aria-label="清除本机昵称">×</button></div><output>0 / 500</output><button type="submit">提交评论</button></div></form>'+
   '<div class="feedback" role="status">通过站主审核后公开，请勿填写联系方式。</div><div class="cm-list"></div>'
  parent.append(box)
  observer?.disconnect()
  const progress=parent.querySelector('#progress')
  if(progress&&window.IntersectionObserver){
   observer=new IntersectionObserver(([entry])=>{
    progress.style.visibility=entry.isIntersecting?'hidden':''
   })
   observer.observe(box)
  }
  const find=s=>box.querySelector(s),input=find('textarea'),nick=find('input'),btn=find('button[type=submit]'),status=find('.feedback'),list=find('.cm-list')
  const forget=find('.forget-nick')
  nick.value=savedNick()
  nick.oninput=()=>{forget.hidden=!nick.value&&!savedNick()}
  nick.oninput()
  forget.onclick=()=>{
   rememberNickname('')
   nick.value=''
   nick.oninput()
   nick.focus()
   status.textContent='已清除本机昵称。留空将以“访客”评论。'
  }
  input.oninput=()=>find('output').textContent=input.value.length+' / 500'
  const load=async()=>{
   if(!box.isConnected)return
   try{
    const {rows}=await api('?item='+encodeURIComponent(id))
    list.replaceChildren(...rows.map(comment))
    find('.total').textContent=rows.length
    if(!rows.length)list.append(el('p','cm-empty','还没有公开评论。'))
   }catch{list.replaceChildren(el('p','cm-empty','暂时无法加载评论，请稍后刷新。'))}
  }
  reload=load
  load()
  find('form').onsubmit=async e=>{
   e.preventDefault()
   if(!input.value.trim()){input.focus();return}
   btn.disabled=forget.disabled=input.disabled=nick.disabled=true
   status.textContent='正在提交…'
   try{
    await api('',{item:id,nick:nick.value,body:input.value})
    nick.value=nick.value.trim()
    const kept=rememberNickname(nick.value)
    nick.oninput()
    input.value='';input.oninput()
    status.textContent='已提交，审核通过后公开。'+(nick.value?(kept?'已在此浏览器记住昵称。':'仅在本页记住昵称。'):'')
   }catch(err){status.textContent=err.message}
   finally{btn.disabled=forget.disabled=input.disabled=nick.disabled=false}
  }
  if(new URLSearchParams(location.search).has('comments')){
   parent.querySelectorAll('img').forEach(img=>img.loading='eager')
   const jump=()=>{if(box.isConnected)requestAnimationFrame(()=>box.scrollIntoView({block:'start',behavior:'instant'}))}
   if(document.readyState==='complete')requestAnimationFrame(jump)
   else window.addEventListener('load',jump,{once:true})
   history.replaceState(history.state,'',location.pathname+location.hash)
  }
 }
 const queue=document.querySelector('#queue')
 if(!queue)return
 let state='pending',seq=0
 const info=document.querySelector('#notice')
 const badge=document.querySelector('#pendingBadge')
 const panel=document.querySelector('#moderation')
 const owner=window.BlinkOwner
 function setBadge(n){
  badge.hidden=!n
  badge.textContent=n>99?'99+':String(n||'')
  badge.setAttribute('aria-label',n+' 条待审评论')
 }
 function resetQueue(){
  ++seq
  state='pending'
  info.textContent=''
  queue.replaceChildren()
  setBadge(0)
  document.querySelectorAll('[data-state]').forEach(btn=>{
   btn.setAttribute('aria-pressed',btn.dataset.state===state)
   btn.querySelector('span').textContent='0'
  })
 }
 function control(label,fn,style){
  const b=el('button',style,label);b.onclick=fn;return b
 }
 async function refresh(){
  if(!owner?.ready()){resetQueue();return}
  const token=++seq
  if(panel.hidden){
   queue.replaceChildren()
   try{
    const n=await api('?count')
    if(token===seq)setBadge(n)
   }catch{if(token===seq)setBadge(0)}
   return
  }
  if(!queue.childElementCount)queue.append(el('p','cm-empty','正在读取评论…'))
  try{
   const {rows,counts}=await api('?state='+state)
   if(seq!==token)return
   setBadge(counts.pending)
   document.querySelectorAll('[data-state]').forEach(b=>{
    b.setAttribute('aria-pressed',b.dataset.state===state)
    b.querySelector('span').textContent=counts[b.dataset.state]||0
   })
   const nodes=rows.map(r=>{
    const node=comment(r),link=el('a','from',r.title+' ↗')
    link.href='../?comments=1#item/'+encodeURIComponent(r.item)
    link.target='_blank';link.rel='noopener'
    node.prepend(link)
    const tools=el('div','cm-tools')
    function action(to,label,cls=''){
     tools.append(control(label,async()=>{
      tools.inert=true
      try{
       await api('',{id:r.id,from:r.state,to})
       info.textContent=to==='public'?'已通过，访客现在可以看到这条评论。':to==='rejected'?'已拒绝，这条评论不会公开。':'已移回待审核，访客暂时不可见。'
       await refresh()
      }catch(err){info.textContent=err.message;tools.inert=false}
     },cls))
    }
    if(r.state==='pending'){action('rejected','拒绝');action('public','通过并公开','approve')}
    else action('pending',r.state==='public'?'撤回公开':'重新审核')
    node.append(tools);return node
   })
   queue.replaceChildren(...nodes)
   if(!rows.length)queue.append(el('p','cm-empty',state==='pending'?'暂时没有需要审核的评论。':'这里还没有评论。'))
  }catch{
   if(token===seq)queue.replaceChildren(el('p','cm-empty','加载失败，请刷新重试。'))
  }
 }
 document.querySelectorAll('[data-state]').forEach(b=>b.onclick=()=>{
  state=b.dataset.state;info.textContent='';queue.replaceChildren();refresh()
 })
 document.querySelector('#refresh').onclick=refresh
 document.addEventListener('blink-owner',()=>{resetQueue();refresh()})
 document.addEventListener('blink-section',()=>{if(!panel.hidden||queue.childElementCount)refresh()})
 window.addEventListener('pagehide',resetQueue)
 reload=refresh
 refresh()
})()
