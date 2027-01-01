'use strict'
window.BlinkExtras=(()=>{
 const storage=window.BlinkStorageConfig
 const endpoint='https://'+storage.ref+'.supabase.co/functions/v1/studio-data'
 const site='https://blinkman311.github.io'
 const permalink=id=>'/p/'+encodeURIComponent(id)+'/'
 const choice='blink.privacy.off',key='blink.counter.v1'
 const disabled=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'
 function optedOut(){try{return disabled()||localStorage.getItem(choice)==='1'}catch{return true}}
 function source(){
  try{
   const url=new URL(document.referrer),host=url.hostname
   if(url.origin===location.origin)return 'direct'
   if(/(^|\.)(bing|baidu|google|sogou|duckduckgo|yahoo)\./i.test(host))return 'search'
   if(/(^|\.)(qq\.com|weixin\.qq\.com|wechat\.com)$/.test(host))return 'wechat'
   if(/(^|\.)(x\.com|t\.co|twitter\.com|weibo\.com|xiaohongshu\.com|bilibili\.com|zhihu\.com|youtube\.com|reddit\.com|douyin\.com)$/.test(host))return 'social'
   if(/(^|\.)github\.com$/.test(host))return 'github'
   return 'other'
  }catch{return /MicroMessenger/.test(navigator.userAgent)?'wechat':'direct'}
 }
 function device(){
  const ua=navigator.userAgent
  if(/HarmonyOS|OpenHarmony/i.test(ua))return 'harmony'
  if(/Android/i.test(ua))return 'android'
  if(/iPhone|iPod|iPad/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1))return 'ios'
  if(/Windows/.test(ua))return 'windows'
  if(/Macintosh/.test(ua))return 'mac'
  return 'other'
 }
 let lastPage=''
 const ref=source(),os=device()
 function event(name,item){
  if(optedOut()||location.hostname!=='blinkman311.github.io'||!item)return
  try{
   const [prev,t]=String(localStorage.getItem(key)||'').split(':')
   let id=prev
   if(!/^[a-f0-9-]{36}$/i.test(id)||!(Date.now()-Number(t)<2592000000)){
    id=crypto.randomUUID()
    localStorage.setItem(key,id+':'+Date.now())
   }
   fetch(endpoint,{method:'POST',headers:{apikey:storage.publishableKey,'Content-Type':'application/json'},
    body:JSON.stringify({action:'event',event:name,item,visitor:id,device:os,source:ref}),
    credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',keepalive:true}).catch(()=>{})
  }catch{}
 }
 function visit(route,post){
  const item=post?post.id:'@'+route
  if(route!=='item'||post){
   if(item!==lastPage)event('view',item)
   lastPage=item
  }
  const choiceBtn=document.getElementById('privacy-choice')
  if(choiceBtn){
   const reset=()=>{choiceBtn.textContent=disabled()?'已按浏览器偏好关闭统计':optedOut()?'允许本站统计':'在这台设备上关闭统计';choiceBtn.disabled=disabled()}
   choiceBtn.onclick=()=>{
    try{
     if(optedOut())localStorage.removeItem(choice)
     else{localStorage.setItem(choice,'1');localStorage.removeItem(key)}
     reset()
    }catch{choiceBtn.textContent='浏览器已限制存储，统计已关闭'}
   }
   reset()
  }
  const canonical=location.origin+(post?permalink(post.id):'/')
  document.querySelector('link[rel="canonical"]')?.setAttribute('href',canonical)
  const cover=post&&BlinkStory.pic(BlinkStory.coverFor(post))
  const summary=post?.summary||'Blinkman 的灵感收集簿，分享值得再看一眼的东西，也写文章，做些小作品。'
  document.querySelector('meta[name="description"]')?.setAttribute('content',summary)
  const meta={'og:url':canonical,'og:title':post?post.title+' · Blinkman':'Blinkman · 灵感收集簿','og:description':summary,
   'og:type':post?'article':'website','og:image':cover?new URL(cover,location.origin).href:null,'og:image:alt':cover?post.title:null,
   'article:published_time':post?post.date+'T00:00:00+08:00':null}
  for(const [k,v] of Object.entries(meta)){
   let node=document.querySelector('meta[property="'+k+'"]')
   if(!v){node?.remove();continue}
   if(!node){node=document.createElement('meta');node.setAttribute('property',k);document.head.append(node)}
   node.content=v
  }
  const twitter=document.querySelector('meta[name="twitter:card"]')
  if(twitter)twitter.content=cover?'summary_large_image':'summary'
  if(post?.translation)translation(document.querySelector('.inner'),post)
 }
 function translation(root,post){
  const article=root?.querySelector('.bm-article')
  if(!article)return
  const line=document.createElement('div'),translated=document.createElement('div')
  line.className='bm-languages'
  line.setAttribute('role','group');line.setAttribute('aria-label','正文语言')
  line.innerHTML='<button type="button">原文</button><button type="button">中文译文</button>'
  translated.className='bm-translated'
  translated.lang='zh-Hans'
  translated.textContent=post.translation
  const blocks=Array.from(article.children).filter(el=>!el.matches('h1,.bm-author,.bm-origin'))
  const first=blocks[0]
  if(!first)return
  first.before(line,translated)
  // Keep the original rich text intact, including links and embedded media.
  const originals=blocks.filter(el=>el.matches('p,h2,h3,blockquote'))
  function swap(on){
   translated.hidden=!on
   originals.forEach(el=>el.hidden=on)
   ;[...line.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(Boolean(i)===on)))
  }
  line.children[0].onclick=()=>swap(false)
  line.children[1].onclick=()=>swap(true)
  swap(false)
 }
 const loadImage=src=>new Promise(resolve=>{
  if(!src)return resolve(null)
  const img=new Image(),timer=setTimeout(()=>{img.onload=img.onerror=null;resolve(null)},6500)
  img.crossOrigin='anonymous';img.referrerPolicy='no-referrer'
  img.onload=()=>{clearTimeout(timer);resolve(img)}
  img.onerror=()=>{clearTimeout(timer);resolve(null)}
  img.src=src
 })
 function wrap(ctx,text,x,y,width,height,limit){
  let line='',rows=[]
  const chars=Array.from(String(text).replace(/\s+/g,' ').trim())
  for(const c of chars){
   if(line&&ctx.measureText(line+c).width>width){
    const tail=line.match(/[a-zA-Z0-9'-]+$/)?.[0]||''
    const carry=/^[，。！？：；、）》」”’…,.!?;:]/.test(c)?Array.from(line).at(-1)||'':
     /[a-zA-Z0-9]/.test(c)&&tail.length<line.length?tail:''
    if(carry&&ctx.measureText(line+c).width<width*1.052&&/^[。！？…!?.]$/.test(c)){
     line+=c;continue
    }
    rows.push((carry?line.slice(0,-carry.length):line).trim());line=carry
    if(rows.length===limit)break
   }
   line+=c
  }
  if(rows.length===limit){
   let end=Array.from(rows[limit-1])
   while(end.length&&ctx.measureText(end.join('')+'…').width>width)end.pop()
   rows[limit-1]=end.join('')+'…'
  }else if(line)rows.push(line.trim())
  rows.forEach((s,i)=>ctx.fillText(s,x,y+i*height,width))
  return y+rows.length*height
 }
 function paint(canvas,post,hot,photo,cat,code){
  const ctx=canvas.getContext('2d',{alpha:false})
  const tone=hot?'#FF3B3B':'#1D4ED8',paper=hot?'#FFF4E6':'#FFFFFF',ink=hot?'#361D1B':'#111D36',muted=hot?'#795048':'#43526C'
  const font=(weight,size)=>{ctx.font=weight+' '+size+'px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif'}
  const block=(x,y,w,h,r=0)=>{ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h)}
  ctx.fillStyle=paper;ctx.fillRect(0,0,1080,1440)
  if(cat)ctx.drawImage(cat,68,55,75,70)
  ctx.fillStyle=tone;ctx.font='bold 55px Georgia, serif';ctx.fillText('Blinkman',cat?158:70,111)
  font(500,30);ctx.textAlign='right';ctx.fillStyle=muted;ctx.fillText(post.date.replaceAll('-','.'),1008,100);ctx.textAlign='left'
  const label=post.type==='share'?'分享 · '+(post.platform||'网页'):post.type==='work'?'作品':'文章'
  if(photo){
   const w=944,h=518,s=Math.max(w/photo.width,h/photo.height)
   ctx.save();block(68,175,w,h,34);ctx.clip()
   ctx.drawImage(photo,68+(w-s*photo.width)/2,175+(h-s*photo.height)/2,s*photo.width,s*photo.height)
   ctx.restore()
  }else{
   ctx.fillStyle=hot?'#ffe2d5':'#edf3ff';block(68,175,944,924,34);ctx.fill()
   ctx.save()
   ctx.strokeStyle=tone;ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=5
   ctx.setLineDash([6,17]);ctx.beginPath();ctx.moveTo(122,983)
   ctx.bezierCurveTo(346,867,571,1120,616,982)
   ctx.bezierCurveTo(638,878,433,973,573,1012)
   ctx.bezierCurveTo(660,1036,737,971,788,932)
   ctx.stroke();ctx.setLineDash([])
   ctx.beginPath();ctx.moveTo(756,906);ctx.lineTo(946,863);ctx.lineTo(864,1010);ctx.lineTo(830,941);ctx.closePath();ctx.stroke()
   ctx.beginPath();ctx.moveTo(830,941);ctx.lineTo(946,863);ctx.stroke();ctx.restore()
  }
  const first=photo?769:288,left=photo?70:125,column=photo?938:827
  font(650,32);ctx.fillStyle=hot?'#ba2525':tone;ctx.fillText(label+(post.tag&&!label.includes(post.tag)?'   /   '+post.tag:''),left,first,column)
  font(800,photo?63:81);ctx.fillStyle=ink
  const end=wrap(ctx,post.title,left-2,first+(photo?99:135),column,photo?86:102,photo?3:4)
  const summary=post.summary===post.title?'':post.summary
  font(450,36);ctx.fillStyle=muted
  wrap(ctx,summary,left,end+4,column,56,Math.max(1,Math.min(5,Math.floor(((photo?1130:856)-end)/56)+1)))
  ctx.fillStyle=tone;ctx.fillRect(68,1163,944,3)
  font(700,46);ctx.fillStyle=ink;ctx.fillText('扫码阅读全文',70,1273)
  font(500,31);ctx.fillStyle=muted;ctx.fillText('blinkman311.github.io',70,1342)
  const n=code.getModuleCount(),size=Math.floor(238/(n+8)),side=(n+8)*size,x=1012-side,y=1299-Math.floor(side/2)
  ctx.fillStyle='#fff';block(x,y,side,side,12);ctx.fill();ctx.fillStyle='#0A1226'
  for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(code.isDark(r,c))ctx.fillRect(x+(c+4)*size,y+(r+4)*size,size,size)
 }
 async function poster(post){
  const dlg=document.createElement('dialog')
  dlg.className='bm-maker';dlg.setAttribute('aria-label','生成分享海报')
  dlg.innerHTML='<div class="bm-maker-head"><strong>分享海报</strong><button type="button" aria-label="关闭海报">×</button></div><img alt="帖子分享海报预览" hidden><p role="status">正在排版…</p><div class="bm-maker-bar"><button data-tone="royal">皇家蓝</button><button data-tone="hot">热红</button><a download hidden>保存 PNG</a><button class="bm-forward" hidden>分享图片</button></div>'
  const img=dlg.querySelector('img'),save=dlg.querySelector('a'),forward=dlg.querySelector('.bm-forward'),tip=dlg.querySelector('p')
  document.body.append(dlg)
  let seq=0,active='',asset=null
  const colors=dlg.querySelectorAll('[data-tone]')
  dlg.onclose=()=>{seq++;URL.revokeObjectURL(active);dlg.remove()}
  dlg.querySelector('button').onclick=()=>dlg.close()
  dlg.onclick=e=>{if(e.target===dlg&&e.clientX<dlg.getBoundingClientRect().left)dlg.close()}
  dlg.showModal()
  const path=site+permalink(post.id),canvas=document.createElement('canvas')
  canvas.width=1080;canvas.height=1440
  let src=BlinkStory.pic(BlinkStory.coverFor(post))
  const card=[...document.querySelectorAll('[data-share]')].find(i=>i.dataset.share===post.id&&i.naturalWidth)
  src=card?.currentSrc||src
  const ready=Promise.all([import('/qr.min.js?v=six1'),loadImage(src)])
  async function draw(tone){
   const token=++seq,hot=tone==='hot'
   colors.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tone===tone)))
   forward.hidden=save.hidden=true
   tip.textContent='正在排版…'
   try{
    const [[{default:qrcode},photo],cat]=await Promise.all([ready,loadImage(hot?'/cat-hot.svg':'/cat.svg')])
    if(token!==seq)return
    const code=qrcode(0,'M');code.addData(path);code.make()
    paint(canvas,post,hot,photo,cat,code)
    const blob=await new Promise(ok=>canvas.toBlob(ok,'image/png'))
    if(token!==seq)return
    if(!blob)throw Error()
    URL.revokeObjectURL(active);active=URL.createObjectURL(blob);img.src=save.href=active
    img.hidden=save.hidden=false;save.download='Blinkman-'+post.id+'.png'
    asset=new File([blob],save.download,{type:'image/png'})
    forward.hidden=!navigator.canShare?.({files:[asset]})
    tip.textContent=(src&&!photo?'封面暂时无法用于海报，已用文字排版。':'')+'可长按图片保存，二维码直达本帖。'
   }catch{if(token===seq)tip.textContent='海报生成失败，请检查网络后重试。'}
  }
  colors.forEach(b=>b.onclick=()=>draw(b.dataset.tone))
  save.onclick=()=>event('poster',post.id)
  forward.onclick=async()=>{
   try{await navigator.share({files:[asset],title:post.title});event('poster',post.id)}
   catch(e){if(e.name!=='AbortError')tip.textContent='未能直接分享，请保存 PNG 后发送。'}
  }
  draw(document.documentElement.dataset.palette)
 }
 return {visit,event,permalink,poster,translation}
})()

