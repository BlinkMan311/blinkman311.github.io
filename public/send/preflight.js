'use strict'
// Only a public URL goes to the owner-only reader. It cannot dispatch a post.
window.BlinkPreview=(()=>{
 const $=id=>document.getElementById(id), S=window.BlinkStory, F=window.BlinkFiles
 const {ref,publishableKey}=window.BlinkStorageConfig
 const owner=window.BlinkOwner
 const norm=s=>{
  const u=new URL(s)
  u.search=u.searchParams.toString()
  return u.href.replace(/\/$/,'')
 }
 const safe=s=>{
  const url=S.url(s)
  if(!url||url.length>4096)return ''
  const u=new URL(url)
  if(u.port||!u.hostname.includes('.')||u.hostname.endsWith('.')||/^\[|^\d+\.\d+\.\d+\.\d+$|\.(?:localhost|home|local|internal|lan|arpa)$/.test(u.hostname))return ''
  if([...u.searchParams.keys()].some(k=>/^(?:access_token|password|passwd|id_token|refresh_token|api_?key|key|signature|session|sessionid|token|authorization|auth|secret|ticket|pass_ticket|x-amz-credential|x-amz-signature|x-goog-signature)$/i.test(k)))return ''
  return url
 }
 const str=(v,n)=>typeof v==='string'?Array.from(v).slice(0,n).join(''):''
 function candidate(data,source,hint){
  const link=safe(data.link)
  if(!link||!safe(data.source)||norm(data.source)!==norm(source)||!Array.isArray(data.blocks)||data.blocks.length>1400)throw Error()
  const blocks=data.blocks.map(b=>{
   if(b.kind==='hr')return {kind:'hr'}
   if(['image','video','audio'].includes(b.kind)&&safe(b.url)){
    return {kind:b.kind,url:b.url,title:str(b.title,200),...(b.kind==='video'?S.wechatPreview(b):{})}
   }
   if(!['h2','h3','p','code','quote','li','caption'].includes(b.kind)||!Array.isArray(b.runs))throw Error()
   return {kind:b.kind,align:['center','right'].includes(b.align)?b.align:'',runs:b.runs.map(r=>{
    if(typeof r.t!=='string'||r.t.length>57000)throw Error()
    return {t:r.t,f:str(r.f,5).replace(/[^biuhc]/g,''),...(safe(r.href)?{href:r.href}:{})}
   })}
  })
  return {type:'share',reviewedShare:true,source,link,blocks,coverMode:'auto',
   sourceCovers:(data.sourceCovers||[]).filter(safe).slice(0,4),
   title:str(data.title||hint,100),author:str(data.author||new URL(link).hostname,100),
   platform:str(data.platform,32),summary:str(data.summary,150),tag:'分享'}
 }
 function paint(root,x){
  root.replaceChildren()
  const host=new URL(x.link).hostname
  const box=document.createElement('div')
  box.className='share-lead'
  const info=document.createElement('div')
  const small=document.createElement('small')
  small.textContent=[x.author||host,x.platform&&x.platform!=='网页'?x.platform:host,x.tag&&x.tag!=='分享'?x.tag:''].filter((s,i,a)=>s&&a.indexOf(s)===i).join(' · ')
  const heading=document.createElement('h2')
  heading.textContent=x.title||'请补充标题'
  info.append(small,heading)
  if(x.summary&&x.summary!==x.title){
   const excerpt=document.createElement('p')
   excerpt.textContent=x.summary
   info.append(excerpt)
  }
  box.append(info)
  const urls=[...new Set([S.coverFor(x),...S.shareCovers(x)].filter(Boolean))]
  if(urls.length){
   const img=document.createElement('img')
   img.alt='列表封面预览';img.referrerPolicy='no-referrer'
   img.hidden=true
   box.prepend(img)
   const load=async i=>{
    const current=urls[i]
    if(!current){img.remove();box.dataset.unavailable='true';return}
    let src=S.pic(current,'../')
    if(F.isLocal(current)){
     const file=await F.get(current).catch(()=>null)
     if(!file||!root.contains(img))return load(i+1)
     src=URL.createObjectURL(file)
    }
    if(!src)return load(i+1)
    const release=()=>{if(src.startsWith('blob:'))URL.revokeObjectURL(src)}
    img.onload=()=>{
     release()
     if(!root.contains(img))return
     if(x.coverMode!=='custom'&&!S.usableCover(img))load(i+1)
     else img.hidden=false
    }
    img.onerror=()=>{release();if(root.contains(img))load(i+1)}
    img.src=src
   }
   load(0)
  }else box.dataset.empty='true'
  const body=document.createElement('div')
  body.className='bm-article'
  body.innerHTML=S.render(x.blocks||S.legacy(x.body),'../')
  const origin=document.createElement('a')
  origin.href=x.link;origin.target='_blank';origin.rel='noopener noreferrer'
  origin.textContent='查看原文 · '+host+' ↗'
  origin.className='share-origin'
  const separator=document.createElement('div')
  separator.className='share-divider'
  separator.textContent='正文预览'
  root.append(box,separator,body,origin)
  F.hydrate(root)
 }
 async function identify(source,signal){
  const token=await owner.token()
  if(signal.aborted)throw Error()
  const res=await fetch('https://'+ref+'.supabase.co/functions/v1/link-preview',{
   method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
   signal,headers:{apikey:publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({url:source})})
  if(!res.ok)throw Object.assign(Error(),{status:res.status})
  return res.json()
 }
 function start({parse,studio}){
  let current='',serial=0,timer=0,request=null,status='',result=null,hint='',wasEditing=false
  const active=()=>$('composer').hidden===false
  const previous=()=>{try{return JSON.parse(localStorage.getItem('blinkman.draft.reviewShare'))}catch{return null}}
  function state(key,text){
   status=key
   const busy=key==='busy'
   $('clean').textContent=text
   $('recognition').dataset.status=key
   $('cancelRead').hidden=!busy
   $('linkHelp').hidden=!!current
   $('retryRead').hidden=!['auth','failed','partial','cancel'].includes(key)
   $('retryRead').textContent=key==='auth'?'登录站主并识别':'重新识别'
   $('manual').hidden=!current||['ready','existing','partial','draft'].includes(key)
   $('resumeShare').hidden=!!current||!previous()?.reviewedShare
  }
  function stop(){
   clearTimeout(timer);serial++
   request?.abort();request=null
  }
  function clear(){
   stop();current='';result=null;hint=''
   $('shareResult').hidden=true
   $('resultPage').replaceChildren();F.dispose()
   state('','')
  }
  function show(x,key,notice){
   result=x
   const existing=key==='existing'
   state(key,existing?'这条链接已分享过，可以直接修改原帖。':
    key==='draft'?'已找到这条链接的本机草稿。':key==='partial'?'只识别到部分内容，请核对原文。':'已识别 · 尚未发布')
   $('resultLabel').textContent=existing?'已发布分享':key==='draft'?'本机草稿':'分享预览'
   $('editShare').textContent=existing?'编辑原分享':key==='partial'?'补充内容':'修改内容'
   $('verifyShare').hidden=existing||key==='partial'||!x.title||!x.blocks?.length
   $('readNotice').textContent=notice||''
   $('shareResult').hidden=false
   paint($('resultPage'),studio.asPost(x))
  }
  function direct(){
   const kind=S.mediaKind(current),u=new URL(current),provider=S.player(current)
   let title=hint
   if(kind&&!provider&&!title){
    try{title=decodeURIComponent(u.pathname.split('/').pop())}catch{}
   }
   const blocks=kind?[{kind,url:current,title:''}]:[]
   const video=provider.match(/youtube-nocookie\.com\/embed\/([\w-]+)/)
   return candidate({link:current,source:current,blocks,title,sourceCovers:video?['https://i.ytimg.com/vi/'+video[1]+'/hqdefault.jpg']:[]},current,hint)
  }
  function open(check){
   if(!current||!active())return
   stop()
   studio.openShare(result||direct(),check)
  }
  async function read(){
   if(!current||!active())return
   stop()
   const no=serial,source=current
   const alive=()=>no===serial&&source===current&&active()
   const known=(window.BLOG||[]).find(x=>x.type==='share'&&x.link&&norm(x.link)===norm(source))
   if(known)return show(known,'existing','编辑原分享会保留已有评论和原帖地址。')
   const cached=previous()
   if(cached?.reviewedShare&&cached.source===source)return show(cached,'draft')
   if(S.mediaKind(source)&&!S.player(source))return show(direct(),'ready','已识别媒体直链。可修改标题，并自行选择封面。')
   if(!owner.ready())return state('auth','登录站主后会自动继续识别，也可以直接手动填写。')
   state('busy','正在识别封面、标题和正文…')
   const ctrl=request=new AbortController()
   const timeout=setTimeout(()=>ctrl.abort(),35000)
   try{
    const data=await identify(source,ctrl.signal)
    if(!alive())return
    if(['ready','partial'].includes(data.state)){
     const doc=candidate(data,source,hint)
     const old=(window.BLOG||[]).find(x=>x.type==='share'&&x.link&&norm(x.link)===norm(doc.link))
     if(old)return show(old,'existing','编辑原分享会保留已有评论和原帖地址。')
     const partial=data.state==='partial'||!doc.blocks.length||!doc.title
     const note=data.reason==='length'?'原文过长，请手动粘贴需要分享的内容。':
      partial?'原站没有提供完整的图文信息，请补充后再预览。':'请核对正文和图片，确认有权分享后再发布。'
     return show(doc,partial?'partial':'ready',note)
    }
    state('failed','未读到公开正文，原站可能需要登录或验证。可重新识别，或手动粘贴有权分享的图文。')
   }catch(e){
    if(!alive())return
    const msg=ctrl.signal.aborted?'识别超时，请重试或手动填写。':
     e.status===429?'识别次数较多，请稍后再试。':e.status===401||e.status===403?
      '请在「连接设置」检查站主登录，再重新识别。':'暂时无法完成识别，请重试或手动填写。'
    state('failed',msg)
   }finally{clearTimeout(timeout);if(no===serial)request=null}
  }
  function changed(force=false){
   const text=$('source').value.trim()
   if(!text){clear();return}
   let u
   try{u=parse(text);if(!safe(u.href))throw Error('请使用不含授权信息的公开网址。')}
   catch(e){clear();state('failed-input',e.message);return}
   if(!force&&current===u.href)return
   clear();current=u.href
   hint=text.match(/【([^】\n]{2,100})】/)?.[1]||''
   state('busy','准备读取 '+u.hostname+'…')
   timer=setTimeout(read,620)
  }
  const resume=()=>{
   if(!active()||!current)return
   if(status==='auth'&&owner.ready())read()
  }
  document.addEventListener('blink-owner',resume)
  document.addEventListener('blink-section',event=>{
   if(!active()){
    if(event.detail==='reviewShare')wasEditing=true
    stop()
    return
   }
   if(result&&!wasEditing)return
   wasEditing=false
   changed(true)
  })
  $('source').oninput=()=>changed()
  $('cancelRead').onclick=()=>{stop();state('cancel','已取消识别，尚未发布。')}
  $('retryRead').onclick=async()=>{
   if(status==='auth'){if(await owner.ensure())resume();return}
   changed(true)
  }
  $('manual').onclick=$('editShare').onclick=()=>open(false)
  $('verifyShare').onclick=()=>open(true)
  $('resumeShare').onclick=()=>{
   const doc=previous()
   if(doc?.reviewedShare){$('source').value=doc.source;studio.openShare(doc,false)}
  }
  clear()
  return {changed,resume,clear}
 }
 return {start,paint}
})()
