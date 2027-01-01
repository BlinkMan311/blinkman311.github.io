'use strict'
// Only a public URL goes to the owner-only reader. It cannot dispatch a post.
window.BlinkPreview=(()=>{
 const $=id=>document.getElementById(id), S=window.BlinkStory, F=window.BlinkFiles
 const {ref,publishableKey}=window.BlinkStorageConfig
 const owner=window.BlinkOwner
 const problems={
  dns:'暂时无法解析这个网站的域名。',
  address:'无法确认这是可公开访问的网址。',
  connection:'预览服务暂时连不上原站。',
  response:'原站未返回有效网页，请核对链接。',
  access:'原站限制了访问，或内容需要登录、验证。',
  format:'这个页面的格式暂不支持自动读取。',
  length:'原网页过大，未能完整读取。',
  timeout:'读取原站超时。'
 }
 const norm=s=>{
  const u=new URL(s)
  u.search=u.searchParams.toString()
  return u.href.replace(/\/$/,'')
 }
 // X permalinks can change with the account name. Bilibili links may add
 // tracking parameters, but the selected part of a multi-part video matters.
 function identity(s){
  const player=S.player(s)
  if(/^https:\/\/(?:platform\.twitter\.com|player\.bilibili\.com)\//.test(player))return player
  return norm(s)
 }
 function published(source){
  const key=identity(source)
  return (window.BLOG||[]).find(x=>x.type==='share'&&x.link&&identity(x.link)===key)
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
  const placeholder=!data.title||['哔哩哔哩 视频','YouTube 视频','Vimeo 视频'].includes(data.title)||/^@\w+ 的帖子$/.test(data.title)
  return {type:'share',reviewedShare:true,source,link,blocks,coverMode:'auto',
   sourceCovers:(data.sourceCovers||[]).filter(safe).slice(0,4),
   title:str(placeholder&&hint?hint:data.title,100),author:str(data.author||new URL(link).hostname,100),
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
    if(!current){
     img.remove();box.dataset.unavailable='true'
     if(x.reviewedShare&&x.coverMode!=='custom'&&statusId(x.link)){
      const note=document.createElement('small')
      note.textContent='当前网络无法预览 X 封面，发布时网站会尝试保存小封面。'
      info.append(note)
     }
     return
    }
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
  window.BlinkStudio?.showTranslation(root,x)
  F.hydrate(root)
 }
 // When the server got only an X player, try the same public oEmbed endpoint
 // from the owner's device. Nothing from the dashboard is sent with this GET.
 async function browserPost(data,source,signal){
  const link=safe(data.link||source)
  if(!link||!/^https:\/\/(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com\//.test(link))return data
  const match=new URL(link).pathname.match(/^\/([\w]{1,30})\/status(?:es)?\/(\d{5,25})(?:\/|$)/)
  if(!match||signal.aborted)return data
  const original='https://twitter.com/'+match[1]+'/status/'+match[2]
  const endpoint='https://publish.x.com/oembed?url='+encodeURIComponent(original)+'&hide_thread=true&omit_script=true'
  const ctrl=new AbortController(),cancel=()=>ctrl.abort()
  const timer=setTimeout(cancel,6500)
  signal.addEventListener('abort',cancel,{once:true})
  try{
   const res=await fetch(endpoint,{signal:ctrl.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'})
   if(!res.ok||!/^application\/json\b/i.test(res.headers.get('Content-Type'))||Number(res.headers.get('Content-Length'))>150000)return data
   const item=await res.json()
   if(!safe(item.url)||identity(item.url)!==identity(link)||typeof item.html!=='string'||item.html.length>90000)return data
   // Keep response markup inert. Only text and validated hyperlinks leave the template.
   const template=document.createElement('template')
   template.innerHTML=item.html
   const body=template.content.querySelector('blockquote p')
   if(!body)return data
   const blocks=[]
   let attached=false,runs=[]
   function flush(){
    if(runs.length){
     runs[0].t=runs[0].t.trimStart()
     runs[runs.length-1].t=runs[runs.length-1].t.trimEnd()
     runs=runs.filter(r=>r.t)
     if(runs.length)blocks.push({kind:'p',runs})
    }
    runs=[]
   }
   for(const n of body.childNodes){
    if(n.nodeType===3)runs.push({t:n.data})
    if(n.nodeName==='BR')flush()
    if(n.nodeName==='A'){
     const href=safe(n.getAttribute('href')),t=n.textContent
     if(/^pic\.twitter\.com\//i.test(t)||/\/(?:photo|video)\//.test(href)){attached=true;continue}
     runs.push({t,...(href?{href}:{})})
    }
   }
   flush()
   const text=blocks.map(b=>b.runs.map(r=>r.t).join('')).join('\n\n')
   if(!text||text.length>57000)return data
   if(attached)blocks.push({kind:'video',url:link,title:''})
   const cover=safe(item.thumbnail_url)
   const covers=[...(data.sourceCovers||[])]
   if(/^https:\/\/pbs\.twimg\.com\/(?:media|amplify_video_thumb|ext_tw_video_thumb|tweet_video_thumb|card_img)\//.test(cover))covers.unshift(cover)
   return {source,link,blocks,sourceCovers:covers,platform:'X',state:'ready',title:str(text.split('\n')[0],65),
    summary:str(text,150),author:str(item.author_name,100)||match[1]}
  }catch{return data}finally{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
 }
 // X oEmbed usually has the full caption but no thumbnail. Send only the public
 // status ID to the metadata service. Never use a response as HTML or a player.
 function statusId(link){
  const match=safe(link).match(/^https?:\/\/(?:(?:www|m|mobile)\.)?(?:x|twitter)\.com\/(?:\w{1,30}|i\/web)\/status(?:es)?\/(\d{5,25})(?:[/?#]|$)/)
  return match?.[1]||''
 }
 const xImage=src=>{
  const value=safe(src)
  if(!value)return false
  const u=new URL(value)
  return u.origin==='https://pbs.twimg.com'&&!u.hash&&[...u.searchParams.keys()].every(k=>k==='name'||k==='format')&&
   /^\/(?:amplify_video_thumb|ext_tw_video_thumb|tweet_video_thumb|media|card_img)\/(?:[\w-]+\/){0,5}[\w-]+(?:\.(?:jpe?g|webp|png)(?::\w+)?)?$/i.test(u.pathname)
 }
 const videoThumb=src=>/^https:\/\/pbs\.twimg\.com\/(?:amplify_video_thumb|ext_tw_video_thumb|tweet_video_thumb)\//.test(src)
 async function posterMetadata(id,signal){
  // One bounded retry for a transient failure of this public GET only. Never
  // retry a publish, a rate limit, malformed metadata, or a cancelled preview.
  for(let attempt=0;attempt<2&&!signal.aborted;attempt++){
   if(attempt)await new Promise(done=>setTimeout(done,300))
   if(signal.aborted)break
   const ctrl=new AbortController(),cancel=()=>ctrl.abort()
   const timer=setTimeout(cancel,attempt?3000:4000)
   signal.addEventListener('abort',cancel,{once:true})
   try{
    const res=await fetch('https://api.fxtwitter.com/status/'+id,{
     credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:ctrl.signal})
    if([408,500,502,503,504].includes(res.status)&&!res.headers.has('Retry-After'))continue
    if(!res.ok||!/^application\/json\b/i.test(res.headers.get('Content-Type'))||Number(res.headers.get('Content-Length'))>600000)return ''
    const text=await res.text()
    return text.length<=600000?text:''
   }catch{ /* Transient network failure or timeout. */ }
   finally{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
  }
  return ''
 }
 async function withPoster(data,source,signal){
  const id=statusId(data.link||source),inputId=statusId(source)
  if(!id||signal.aborted||!['ready','partial'].includes(data.state)||(inputId&&inputId!==id))return data
  const existing=(data.sourceCovers||[]).filter(xImage)
  const merge=extra=>({...data,sourceCovers:[...new Set([...extra,...existing])]
   .sort((a,b)=>Number(videoThumb(b))-Number(videoThumb(a))).slice(0,4)})
  if(existing.some(videoThumb))return merge([])
  const text=await posterMetadata(id,signal)
  if(!text||signal.aborted)return merge([])
  try{
   const {code,tweet}=JSON.parse(text)
   if(code!==200||tweet?.id!==id)return merge([])
   const media=tweet.media||{}
   const items=[media.videos,media.all,media.photos].flatMap(v=>Array.isArray(v)?v.slice(0,16):[])
   return merge([...items.map(v=>v?.thumbnail_url),...items.map(v=>v?.url)].filter(xImage))
  }catch{return merge([])}
 }
 async function identify(source,signal){
  const token=await owner.token()
  if(signal.aborted)throw Error()
  const res=await fetch('https://'+ref+'.supabase.co/functions/v1/link-preview',{
   method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
   signal,headers:{apikey:publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({url:source})})
  if(!res.ok)throw Object.assign(Error(),{status:res.status})
  const data=await res.json()
  const doc=['partial','unavailable'].includes(data.state)&&!data.reason?await browserPost(data,source,signal):data
  return withPoster(doc,source,signal)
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
   const known=published(source)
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
     const old=published(doc.link)
     if(old)return show(old,'existing','编辑原分享会保留已有评论和原帖地址。')
     const partial=data.state==='partial'||!doc.blocks.length||!doc.title
     const problem=Object.hasOwn(problems,data.reason)?problems[data.reason]:''
     const missingPoster=statusId(doc.link)&&!S.coverFor(doc)&&doc.blocks.some(b=>b.kind==='video')
     const note=data.reason==='length'?'原文过长，请手动粘贴需要分享的内容。':
      missingPoster?'暂时没读到 X 视频封面。发布时会重试，也可在「修改内容」中自选封面。':
      partial&&doc.blocks.some(b=>b.kind==='video'&&S.player(b.url))?
       (problem||'原站未提供完整信息。')+'已保留嵌入卡片，可补充标题、封面和正文。':
      partial?'原站没有提供完整的图文信息，请补充后再预览。':
      !S.coverFor(doc)?'原站没有提供封面，可在「修改内容」中添加，留空则显示文字标题。':'请核对正文和图片，确认有权分享后再发布。'
     return show(doc,partial?'partial':'ready',note)
    }
    const problem=Object.hasOwn(problems,data.reason)?problems[data.reason]:'未读到公开正文。'
    state('failed',problem+'可重新识别，或手动粘贴有权分享的图文。')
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
   const title=text.match(/【([^】\n]{2,100})】/)?.[1]?.trim()||''
   if(!force&&current===u.href&&title===hint)return
   clear();current=u.href
   hint=title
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
