'use strict'
const $=s=>document.querySelector(s),page=$('#page'),blog=window.BLOG.slice().sort((a,b)=>b.date.localeCompare(a.date)||String(b.created||b.id.match(/^m(\d+)$/)?.[1]||'').localeCompare(String(a.created||a.id.match(/^m(\d+)$/)?.[1]||'')))
const posts=blog.filter(x=>x.type==='post'),works=blog.filter(x=>x.type==='work')
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const backgrounds=['/coast.png','/dusk.png','/night.png']
const palettes=[['#2376DF','#55BAFA','#D4F7FF','#18BEDD','#192C51','#E33A38'],['#373479','#EC7E9E','#FFDB8A','#FA9C81','#693572','#AB3348'],['#10153E','#26418C','#927CC9','#455DB2','#111940','#FFB235']]
const names=['白天','黄昏','夜晚','自动']
const symbols=['<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>','<path d="M2 16h20M5 20h14M6 16a6 6 0 1 1 12 0M12 3v3M3 7l2 2m16-2-2 2"/>','<path d="M20.7 14.7a9 9 0 0 1-11.4-11.4 9 9 0 1 0 11.4 11.4Z"/>']
const desk=`<svg viewBox="0 0 60 48" shape-rendering="crispEdges"><path fill="#5e659c" d="M2 40h56v4H2z"/><path fill="#26325a" d="M13 3h31v2h2v28h-2v3h5v6H8v-6h5v-3h-2V5h2z"/><path fill="#fff1c9" d="M13 5h31v26H13zm-3 32h36v3H10z"/><path fill="#c99173" d="M40 6h4v25h-4zM15 32h27v3H15zM10 40h37v1H10z"/><path fill="#272752" d="M16 8h22v17H16zM31 27h7v2h-7z"/><path fill="#466ab8" d="M18 10h18v13H18z"/><path fill="#a0fff9" d="M21 13h3v5h-3zm9 0h3v5h-3zm-5 6h4v2h-4z"/><path fill="#62698a" d="M13 38h26v1H13z"/><path fill="#f16747" d="M16 27h3v2h-3z"/><path fill="#fff" d="M50 12h2v6h-2zm-2 2h6v2h-6zM5 22h1v5H5zm-2 2h5v1H3z"/></svg>`
const tag=x=>`<span class="tag">${esc(x.tag)}</span>`
const stamp=x=>`<div class="stamp">${tag(x)} <time>${esc(x.date.replaceAll('-','.'))}</time></div>`
function thumb(x){
const image=BlinkStory.coverFor(x)
if(!image)return ''
if(x.id==='clock'&&backgrounds.includes(image))return '<div class="thumb" style="background-image:url('+image+')"><span class="time"></span></div>'
if(image==='desk')return '<div class="thumb desk">'+desk+'</div>'
if(image==='palette')return '<div class="thumb"><div class="stripes">'+palettes[0].map(c=>'<i style="background:'+c+'"></i>').join('')+'</div></div>'
const src=BlinkStory.pic(image)||(valid(image)?(image.startsWith('data:')?image:'/'+image):'')
const attr=x.type==='share'?' data-share="'+esc(x.id)+'"':''
return src?'<div class="thumb bm-photo"><img'+attr+' loading="lazy" decoding="async" src="'+esc(src)+'" alt="" referrerpolicy="no-referrer"></div>':''}
function modes(hero=false,clock=false){return '<div class="modes">'+names.slice(0,clock?4:3).map((n,i)=>`<button data-scene="${i}" title="${n}" aria-label="${n}">${hero?'<svg viewBox="0 0 24 24">'+symbols[i]+'</svg>':n}</button>`).join('')+'</div>'}
function paint(n){const p=$('.poster');if(!p)return
let h=new Date().getHours(),k=n===3?(h<6||h>=19?2:h>=17?1:0):n
p.style.backgroundImage='url('+backgrounds[k]+')'
document.querySelectorAll('[data-scene]').forEach(b=>{const on=Number(b.dataset.scene)===n;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)})
if($('#colors'))$('#colors').innerHTML=palettes[k].map(c=>`<button data-copy="${c}"><i style="background:${c}"></i>${c}</button>`).join('')}
const shares=blog.filter(x=>x.type==='share')
const icon=p=>'<svg viewBox="0 0 24 24" stroke-width="1.8" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true">'+p+'</svg>'
const flag=icon('<path d="M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z"/>')
const logos={
'X':'<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 2h6.3l5.1 7.1L19.5 2H22l-7.4 8.7L22 22h-6.4l-5.5-8L3 22H.7l8.3-9.6zm3.3 1.8L16.6 20.2h2L7.4 3.8Z"/></svg>',
'哔哩哔哩':icon('<g stroke="#ef6192" stroke-width="2.3"><rect x="2" y="7" width="20" height="14" rx="4"/><path d="M6 3l4 4m8-4-4 4m-6 6v2m8-2v2"/></g>'),
'微信公众号':'<svg viewBox="0 0 26 24" fill="#09b668"><path d="M5 16Q-5 6 8 2Q19 0 20 8Q10 7 9 18L6 17 2 19Z"/><path d="M22 21Q30 12 20 10Q9 8 10 17Q11 23 20 22l4 2Z"/><path stroke="#fff" stroke-width="2.6" stroke-linecap="round" d="M6 8h.1m6 0h.1m2.4 7h.1m5.4 0h.1"/></svg>',
'收藏':flag,'网页':icon('<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/>')}
const tiles=icon('<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>')
const lines=icon('<path d="M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5"/>')
function platform(s){return (Object.hasOwn(logos,s)?logos[s]:logos['网页'])+'<span>'+esc(s==='X'?'X (Twitter)':s)+'</span>'}
function star(x){return `<button class="star" data-star="${esc(x.id)}" aria-label="收藏 · ${esc(x.title)}" aria-pressed="${saved.has(x.id)}" title="${saved.has(x.id)?'取消收藏':'收藏到此设备'}">${flag}<svg class="ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" pathLength="100"/></svg></button>`}
const valid=s=>/^([a-z0-9_-]+\.(png|webp|jpeg|jpg|svg)|data:image\/(webp|jpeg|png);base64,[a-z0-9+/=]+)$/i.test(s)
const safe=s=>/^https?:\/\/[^\s<>"']+$/i.test(s||'')
function links(s){let h='',last=0
for(let m of s.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s<>，。！？、；）]+/g)){
const [raw,name,href]=m,url=href||raw;h+=esc(s.slice(last,m.index))+(safe(url)?`<a rel="noopener noreferrer" target="_blank" href="${esc(url)}">${esc(name||url)}</a>`:esc(raw));last=m.index+raw.length}
return h+esc(s.slice(last))}
const prose=x=>'<div class="prose">'+x.body.trim().split(/\n\s*\n/).map(p=>{const [f,...a]=p.split('\n');return f.startsWith('## ')?'<h2>'+esc(f.slice(3))+'</h2>'+(a.length?'<p>'+links(a.join('\n'))+'</p>':''):'<p>'+links(p)+'</p>'}).join('')+'</div>'
const cover=x=>thumb(x)
function checkCover(event){
 const img=event.target
 if(!img.matches?.('.thumb.bm-photo img'))return
 const item=img.dataset.share&&shares.find(x=>x.id===img.dataset.share)
 if(event.type==='load'&&(!item||BlinkStory.usableCover(img)||
   (item.coverMode==='custom'&&BlinkStory.pic(item.cover)===img.getAttribute('src'))))return
 if(item){
  const sources=[...new Set([BlinkStory.coverFor(item),...BlinkStory.shareCovers(item)].map(v=>BlinkStory.pic(v)).filter(Boolean))]
  const i=sources.indexOf(img.getAttribute('src'))
  if(i>=0&&sources[i+1]){img.src=sources[i+1];return}
 }
 const container=img.closest('.card,.entry')
 container?.classList.add('text-only')
 ;(img.closest('.media')||img.closest('.thumb'))?.remove()
}
document.addEventListener('load',checkCover,true)
document.addEventListener('error',checkCover,true)

const shapes={
  palette:'<path d="M12 3a9 9 0 1 0 0 18c3 0-1-5 3-5h2c6 0 5-13-5-13Z"/><path stroke-width="3" d="M7 12h.1M10 8h.1M15 8h.1M17 12h.1"/>',
  compose:'<path d="M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M17 4l3 3M10 14l1-4 8-8 3 3-8 8-4 1Z"/>',
  home:'<path d="M5 4h14a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a2 2 0 0 1 2-2Z"/><path d="M3 14h5l2 3h4l2-3h5M8 8h8"/>',
  shares:'<path d="M10 13.8a4.6 4.6 0 0 0 6.7-.2l3.1-3.1a4.6 4.6 0 0 0-6.5-6.5l-1.9 1.9M14 10.2a4.6 4.6 0 0 0-6.7.2l-3.1 3.1a4.6 4.6 0 0 0 6.5 6.5l1.9-1.9"/>',
  posts:'<path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14"/>',
  works:'<path d="M3 7V5q0-1 1-1h6l2 3h8q1 0 1 1v10q0 2-2 2H5q-2 0-2-2Z"/><path d="M3 10h18"/>',
  about:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-9 16-9 16 0"/>',
  sun:symbols[0],moon:symbols[2],
  auto:'<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M12 18v3m-4 0h8"/>',
  panel:'<rect x="2.5" y="4" width="19" height="16" rx="3"/><path d="M9 4v16"/>',
  search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  up:'<path d="M12 21V3m-7 7 7-7 7 7"/>',arrow:'<path d="M5 19 19 5H6m13 0v13"/>',
  sort:'<path d="M4 6h16M4 12h11M4 18h6"/>',check:'<path d="m4 12 5 5L20 6"/>',
  back:'<path d="M21 12H3m7 7-7-7 7-7"/>',
  down:'<path d="m6 10 6 6 6-6"/>'
}
const glyph=k=>k==='stars'?flag:icon(shapes[k])
const all=s=>[...document.querySelectorAll(s)]
const fmt=x=>esc(x.date.replaceAll('-','.'))
const ref=x=>'/p/'+encodeURIComponent(x.id)+'/'
const pageId=path=>path.match(/^\/p\/([\w-]+)\/?$/)?.[1]
const routeKey=()=>location.hash||(pageId(location.pathname)?'#item/'+pageId(location.pathname):'#home')
let currentKey
function normalizeRoute(){
 const key=routeKey(),legacy=key.match(/^#item\/([\w-]+)$/)?.[1]
 if(legacy&&blog.some(x=>x.id===legacy)&&location.hash)history.replaceState(null,'',ref({id:legacy}))
 else if(location.hash&&pageId(location.pathname)&&!legacy)history.replaceState(null,'','/'+location.hash)
 currentKey=routeKey()
}
const mobile=matchMedia('(max-width: 840px)'),night=matchMedia('(prefers-color-scheme: dark)')
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const read=(key,fallback)=>{try{return localStorage.getItem(key)||fallback}catch{return fallback}}
const write=(key,v)=>{try{localStorage.setItem(key,v);return true}catch{return false}}
let chosen=3, saved=new Set(),limit=12,layout=read('blinkLayout','grid')==='list'?'list':'grid'
let theme=read('blinkTheme','auto'),order=read('blinkOrder','new'),filter='',route='',item,toastTimer
try{saved=new Set(JSON.parse(read('blinkStars','[]')))}catch{}
const sources=[...new Set(shares.map(x=>x.platform))].sort((a,b)=>['X','哔哩哔哩','微信公众号'].indexOf(a)-['X','哔哩哔哩','微信公众号'].indexOf(b))
const navs={home:'首页',shares:'分享',posts:'文章',works:'作品',stars:'收藏',about:'关于'}
const countSaved=()=>blog.filter(x=>saved.has(x.id)).length
const dateScene=()=>{const h=new Date().getHours();return h<6||h>=19?2:h>=17?1:0}
const clockEpoch=Math.floor(Date.now()/60000)*60
function tick(){
 const now=new Date(),tm=now.toTimeString().slice(0,8)
 all('.time').forEach(el=>el.textContent=tm)
 const k=dateScene(),l=$('#live')
 if(!l.hidden){
  const sec=now.getSeconds(),mins=now.getMinutes()+sec/60
  l.style.setProperty('--sec',((sec+1)/60*100)+'%')
  l.style.setProperty('--hour',((now.getHours()%12+mins/60)*30)+'deg')
  l.style.setProperty('--minute',mins*6+'deg')
  l.style.setProperty('--second',(Math.floor(now.getTime()/1000)-clockEpoch)*6+'deg')
 }
 if(!l.hidden&&(l.dataset.time!==String(k)||tm==='00:00:00')){
  l.style.backgroundImage='url('+backgrounds[k]+')';l.dataset.time=k
  $('#today').textContent=now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})
  if(chosen===3&&$('.poster'))paint(3)
 }
}
function applyTheme(){
 const dark=theme==='dark'||(theme==='auto'&&night.matches)
 document.body.classList.toggle('dark',dark)
 all('[data-theme]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.theme===theme))
 $('[data-night]').setAttribute('aria-label',dark?'切换至浅色模式':'切换至深色模式')
}
function showNote(msg){
 clearTimeout(toastTimer);const o=$('#toast')
 o.textContent=msg;o.classList.add('visible')
 toastTimer=setTimeout(()=>o.classList.remove('visible'),1750)
}
function setDrawer(open){
 document.body.classList.toggle('drawer',open)
 $('#openNav').setAttribute('aria-expanded',open)
 $('#shade').hidden=!open;$('#body').inert=open;$('.mobile').inert=open
 $('#rail').inert=mobile.matches&&!open
 if(open)$('#collapse').focus()
}
function railSize(){
 setDrawer(false)
 const slim=!mobile.matches && read('blinkRail','')==='slim'
 document.body.classList.toggle('slim',slim)
 const b=$('#collapse')
 b.innerHTML=glyph(mobile.matches?'close':'panel')
 b.title=mobile.matches?'关闭导航':slim?'展开侧栏':'收起侧栏';b.setAttribute('aria-label',b.title)
}
function init(){
 all('.brand img').forEach(img=>img.replaceWith($('#mascot').content.cloneNode(true)))
 if(/Mac|iPhone|iPad/.test(navigator.platform))$('#find kbd').textContent='⌘ K'
 all('[data-glyph]').forEach(b=>b.innerHTML=glyph(b.dataset.glyph))
 $('#mainNav').innerHTML=Object.entries(navs).map(([k,n])=>`<a href="#${k}" title="${n}" aria-label="${n}">${glyph(k)}<span>${n}</span>${k==='stars'?'<small id="nStars"></small>':''}</a>`).join('')
 $('#sources').innerHTML=sources.map(s=>`<a href="#source/${encodeURIComponent(s)}" title="${esc(s)}" aria-label="${esc(s)}">${platform(s)}<small>${shares.filter(x=>x.platform===s).length}</small></a>`).join('')
 $('.group-label').hidden=!sources.length
 $('#live').hidden=!works.some(x=>x.id==='clock')
 $('#shade').onclick=()=>setDrawer(false)
 $('#openNav').onclick=()=>setDrawer(true)
 $('#collapse').onclick=()=>{if(!mobile.matches)write('blinkRail',document.body.classList.contains('slim')?'wide':'slim');railSize();if(mobile.matches)$('#openNav').focus()}
 mobile.onchange=railSize;night.onchange=applyTheme
 railSize();applyTheme();tick();setInterval(tick,1000)
}
const flight=`<svg class="flight" aria-hidden="true" viewBox="0 0 90 30" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
 <path class="trail" d="M2 20C20 30 41 12 30 10S24 35 59 15" stroke-dasharray="2 4"/>
 <path d="M62 12 86 3 76 25 72 16Z M72 16 86 3"/>
</svg>`
const byline=x=>x.type!=='share'?`<div class="byline"><i>${glyph(x.type==='work'?'works':'posts')}</i><span>Blinkman · ${x.type==='work'?'作品':'文章'}</span><em>·</em><time>${fmt(x)}</time></div>`:`<div class="byline"><i title="${esc(x.platform)}" aria-label="${esc(x.platform)}">${Object.hasOwn(logos,x.platform)?logos[x.platform]:logos['网页']}</i><span>${esc(x.author||x.platform)}</span><em>·</em><time>${fmt(x)}</time></div>`
function card(x){
 const image=cover(x),play=x.video||x.platform==='哔哩哔哩'||x.blocks?.some(b=>b.kind==='video')
 if(!image)return '<article class="card text-only" data-key="'+esc(x.id)+'"><div class="copy"><h2><a href="'+ref(x)+'">'+esc(x.title)+'</a></h2>'+star(x)+'</div></article>'
 return `<article class="card" data-key="${esc(x.id)}">
  <a class="media" tabindex="-1" aria-hidden="true" href="${ref(x)}">${image}${play?'<span class="play">'+icon('<path d="M8 5v14l11-7Z" fill="currentColor"/>')+'</span>':''}</a>
  <div class="copy">
   <div class="top">${byline(x)}${star(x)}</div>
   <h2><a href="${ref(x)}">${esc(x.title)}</a></h2>
   ${x.summary&&x.summary!==x.title?' <p>'+esc(x.summary)+'</p>':''}
   ${x.tag&&x.tag!=='分享'?'<span class="topic"># '+esc(x.tag)+'</span>':''}
  </div>
 </article>`
}
const groupTitle=()=>route==='stars'?'我的收藏':route==='shares'?'全部分享':filter||'全部动态'
function feed(){
 const empty=route==='stars'?'收藏过的内容会出现在这里，保存在当前浏览器。':'这里还没有内容。'
 return `<section class="feed${route==='home'?' landing':''}">
 <div class="bar">
 <h2>${esc(groupTitle())}<span id="count" aria-live="polite"></span>${route==='home'?flight:''}</h2>
 <div class="sorter">
 <button id="sort" aria-expanded="false" aria-controls="order">${glyph('sort')}<span></span>${glyph('down')}</button>
 <div id="order" hidden><button data-order="new">最新发布${glyph('check')}</button><button data-order="old">最早发布${glyph('check')}</button></div></div>
 <div class="switch"><button data-layout="grid" aria-label="卡片视图" title="卡片视图">${tiles}</button><button data-layout="list" aria-label="列表视图" title="列表视图">${lines}</button></div></div>
 <section id="cards"></section><div class="empty" hidden>${flag}<p>${empty}</p><a href="#home">浏览全部动态</a></div>
 <button id="more" hidden>加载更多</button></section>`
}
function populate(animate=false){
 const a=route==='stars'?blog.filter(x=>saved.has(x.id)):route==='shares'||filter?
  shares.filter(x=>!filter||x.platform===filter):blog.slice()
 if(order==='old')a.reverse()
 const cards=$('#cards')
 $('#count').textContent=a.length
 const old=animate?cardPositions():null
 cards.className='cards '+layout
 cards.innerHTML=a.slice(0,limit).map(card).join('')
 $('.empty').hidden=a.length>0;$('#more').hidden=a.length<=limit
 $('#sort span').textContent=order==='old'?'最早发布':'最新发布'
 all('[data-order]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.order===order))
 all('[data-layout]').forEach(b=>b.setAttribute('aria-pressed',layout===b.dataset.layout))
 if(old)rearrange(old)
}
function collection(name,items){
 const entries=items.map(x=>{
  const image=thumb(x)
  return '<a class="entry'+(image?'':' text-only')+'" href="'+ref(x)+'">'+image+'<div>'+(image?stamp(x):'')+'<h2>'+esc(x.title)+'</h2>'+(image&&x.summary&&x.summary!==x.title?'<p>'+esc(x.summary)+'</p>':'')+'</div>'+glyph('arrow')+'</a>'
 }).join('')
 return '<section class="collection"><h1>'+name+'<sup>'+items.length+'</sup></h1>'+(entries||'<p>还没有发布内容。</p>')+(route==='works'?window.BlinkModels?.demo()||'':'')+'</section>'
}
function detail(x){
if(!x)return '<h1>没有找到这一页</h1><a class="back" href="#home">返回首页</a>'
let w=x.type==='work',clock=x.id==='clock',tool=clock||x.id==='palette',s=x.type==='share'
const back='<a class="back" href="'+esc(returnTo)+'">返回'+(returnTo==='#works'?'作品列表':returnTo==='#posts'?'文章列表':returnTo==='#shares'?'分享列表':returnTo==='#stars'?'我的收藏':'首页')+'</a>'
if(!tool&&!s){

 return '<div class="bm-reading-top">'+back+star(x)+'</div>'+BlinkStory.page(x)+'<button id="progress" title="回到顶部" aria-label="回到顶部"><span></span></button>'
}
let art=tool?`<div class="poster">${clock?'<div class="time"></div>':''}</div>${modes(false,clock)}${clock?'':'<div id="colors" class="swatches"></div><output id="notice"></output>'}`:''
if(s&&!x.blocks?.length){
 const movie=x.video&&/^[\w-]+\.mp4$/.test(x.video)
 const clip=BlinkStory.player(x.link)
 if(movie)art='<div class="full"><video src="/'+esc(x.video)+'" controls playsinline preload="metadata"></video></div>'
 else if(clip)art='<div class="bm-article">'+BlinkStory.render([{kind:'video',url:x.link}])+'</div>'
 const photos=x.media||(clip||movie?x.gallery:[x.cover,...(x.gallery||[])])
 if(photos?.length)art+='<div class="bm-article">'+BlinkStory.render(photos.filter(Boolean).map(url=>({kind:'image',url})))+'</div>'
}
return `${back}${s?'<div class="top">'+byline(x)+star(x)+'</div>':''}<h1>${esc(x.title)}</h1>${stamp(x)}${art}${x.blocks?.length?'<div class="bm-article">'+BlinkStory.render(x.blocks)+'</div>':prose(x)}${safe(x.link)?'<a class="action" target="_blank" rel="noopener noreferrer" href="'+esc(x.link)+'">'+(s?'来源 · '+esc(x.platform):'访问作品')+'</a>':''}<button id="progress" title="回到顶部" aria-label="回到顶部"><span></span></button>`}
function progress(){let b=$('#progress');if(!b)return;let d=document.documentElement.scrollHeight-innerHeight,n=Math.min(100,Math.max(0,Math.round(scrollY/Math.max(d,1)*100)));b.hidden=d<60;b.style.setProperty('--angle',n*3.6+'deg');b.firstChild.textContent=n+'%'}
window.addEventListener('scroll',progress,{passive:true});window.addEventListener('resize',progress);document.addEventListener('load',progress,true)

let returnTo='#home',position=0,restore=false,inkDrawn=false
function render(){
 const old=cardPositions()
 let key,id
 try{[key,id]=routeKey().slice(1).split('/').map(decodeURIComponent)}catch{}
 if(key==='page')key='home'
 if(['home','shares','source','stars','posts','works'].includes(route)&&key==='item'){
  position=scrollY
  returnTo=route==='source'?'#source/'+encodeURIComponent(filter):'#'+route
 }
 if(key==='item'&&!['home','shares','source','stars','posts','works','item'].includes(route)){position=0;returnTo='#home'}
 if(!restore&&key!=='item')limit=12
 if(document.body.classList.contains('drawer'))setDrawer(false)
 route=key==='source'&&sources.includes(id)?'source':Object.hasOwn(navs,key)||key==='item'?key:'home'
 filter=route==='source'?id:''
 item=route==='item'?blog.find(x=>x.id===id):null
 const section=item?(item.type==='post'?'posts':item.type==='work'?'works':returnTo==='#stars'?'stars':'home'):route
 const src=item?returnTo:route==='source'?'#source/'+encodeURIComponent(filter):'#'+section
 all('#rail nav a').forEach(a=>{
  if(a.hash===src)a.setAttribute('aria-current','page')
  else a.removeAttribute('aria-current')
 })
 $('#nStars').textContent=countSaved()||''
 const isFeed=['home','shares','source','stars'].includes(route)
 chosen=item?.id==='clock'?3:0
 page.innerHTML=isFeed?feed():route==='posts'?collection('文章',posts):route==='works'?collection('作品',works):route==='about'?
 `<article class="about"><img src="/cat.svg" alt=""><h1>你好，我是 Blinkman。</h1><p>我喜欢在网上闲逛，把值得再看一眼的东西收进这里。点开分享，可以读到我的摘记，也可以沿着原文链接找到作者。</p><p>有时我也写文章，做一些小作品。侧栏里的海岸时钟就来自这里，它会跟着你当地的时间，从白天走到夜里。</p><a class="action" href="#posts">读文章 ${glyph('arrow')}</a> <a class="action" href="#works">看作品 ${glyph('arrow')}</a><p><a class="feed-link" href="/rss.xml">订阅 RSS</a>，在阅读器里接收全部更新。</p><p class="privacy-note">为了了解哪些内容更受欢迎，本站按天统计浏览、分享、来源类别和设备类型。使用定期更新的随机编号估算访客数，尊重浏览器的“请勿跟踪”设置。</p><button id="privacy-choice" type="button"></button></article>`:
 `<section class="inner">${detail(item)}</section>`
 if(isFeed)populate()
 if(item){remember(item.id);window.mountMedia?.($('.inner'));window.mountReactions?.($('.inner'),item);window.mountComments?.($('.inner'),item.id)}
 window.BlinkExtras?.visit(route,item)
 if(route==='home'&&!inkDrawn){
  $('.flight').classList.add('draw')
  inkDrawn=true
 }
 document.title=(item?.title||filter||navs[route]||'灵感收集簿')+' · Blinkman'
 paint(chosen);tick()
 if(!reduced.matches&&!root.dataset.effect&&!(old.size&&isFeed))page.firstElementChild?.animate([{opacity:.62,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:220,easing:'cubic-bezier(.2,.75,.3,1)'})
 const back=$('.back')
 if(back){
  if(item?.type==='share'&&returnTo==='#stars')back.textContent='返回我的收藏'
  if(item?.type==='share'&&returnTo.startsWith('#source/'))back.textContent='返回'+decodeURIComponent(returnTo.slice(8))
  back.insertAdjacentHTML('afterbegin',glyph('back'))
 }
 if(item?.type==='share'){
  const link=$('.inner .action')
  if(link)link.insertAdjacentHTML('beforeend',glyph('arrow'))
 }
 window.scrollTo(0,restore?position:0);restore=false;progress()
 if(isFeed&&old.size)rearrange(old)
}
function sortOpen(on){
 if(!$('#sort'))return
 $('#sort').setAttribute('aria-expanded',on)
 $('#order').hidden=!on
}
function bookmark(b){
 const k=b.dataset.star,on=!saved.has(k)
 if(on)saved.add(k);else saved.delete(k)
 if(on&&!reduced.matches){
  for(let i=0;i<7;i++){
   const spark=document.createElement('i'),angle=2*Math.PI*i/7
   spark.className='spark';spark.setAttribute('aria-hidden','true');b.append(spark)
   const fly=spark.animate([{opacity:0,transform:'scale(.35)'},{opacity:1,offset:.35},{opacity:0,transform:'translate('+23*Math.cos(angle)+'px,'+23*Math.sin(angle)+'px) scale(.6)'}],{duration:450,easing:'ease-out'})
   fly.onfinish=()=>spark.remove()
  }
 }
 const ok=write('blinkStars',JSON.stringify([...saved]))
 b.setAttribute('aria-pressed',on);b.title=on?'取消收藏':'收藏到此设备'
 b.classList.toggle('just-saved',on)
 $('#nStars').textContent=countSaved()||''
 if(route==='stars')populate(true)
 showNote(!ok?'仅在本次浏览中保留':on?'已收藏到此设备':'已取消收藏')
}
// Snapshot transitions are optional. The same update works without animation.
const root=document.documentElement
let transition
function transitionTo(kind,update){
 if(!document.startViewTransition||reduced.matches||document.hidden||transition){
  transition?.skipTransition()
  update()
  return
 }
 root.dataset.effect=kind
 let applied=false
 const change=()=>{applied=true;return update()}
 try{
  transition=document.startViewTransition(change)
  transition.finished.finally(()=>{
   delete root.dataset.effect
   transition=null
  })
 }catch{
  delete root.dataset.effect
  if(!applied)update()
 }
}
function readyImage(img){
 if(!img?.decode)return
 return Promise.race([img.decode().catch(()=>{}),new Promise(done=>setTimeout(done,160))])
}
function switchTheme(next,point){
 const dark=next==='dark'||(next==='auto'&&night.matches)
 theme=next
 write('blinkTheme',next)
 if(dark===document.body.classList.contains('dark'))return applyTheme()
 const {x,y}=point
 const radius=Math.ceil(Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y)))
 root.style.setProperty('--origin',x+'px '+y+'px')
 root.style.setProperty('--radius',radius+'px')
 transitionTo('theme',applyTheme)
}
function centerOf(button,e){
 if(e.detail)return {x:e.clientX,y:e.clientY}
 const r=button.getBoundingClientRect()
 return {x:r.left+r.width/2,y:r.top+r.height/2}
}
function cardPositions(){
 return new Map(reduced.matches?[]:all('#cards .card').map(c=>[c.dataset.key,c.getBoundingClientRect()]))
}
function rearrange(old){
 if(!old.size||reduced.matches)return
 const cards=all('#cards .card').map(c=>[c,old.get(c.dataset.key),c.getBoundingClientRect()])
 for(const [c,from,to] of cards){
  if(to.bottom<0||to.top>innerHeight)continue
  if(!from||from.bottom<0||from.top>innerHeight){
   c.animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],{duration:280,easing:'ease-out'})
   continue
  }
  const x=from.left-to.left,y=from.top-to.top
  if(x||y)c.animate([{transform:'translate('+x+'px,'+y+'px)'},{transform:'none'}],{duration:360,easing:'cubic-bezier(.2,.8,.25,1)'})
 }
}
function cardCover(id){
 return all('#cards .card').find(c=>c.dataset.key===id)?.querySelector('.media')
}
function navigate(){
 if($('#search').open)$('#search').close()
 const target=routeKey()
 if(currentKey===target)return
 normalizeRoute()
 restore=route==='item'&&target===returnTo
 const opening=target.startsWith('#item/')&&$('#cards')
 const old=opening?all('.media').find(a=>'#item/'+pageId(a.pathname)===target):restore?$('.inner .full > :first-child'):null
 const box=old?.getBoundingClientRect()
 if(!box||box.bottom<=0||box.top>=innerHeight||transition||!document.startViewTransition||reduced.matches){
  transition?.skipTransition()
  return render()
 }
 const id=item?.id
 old.style.viewTransitionName='cover'
 transitionTo('detail',async()=>{
  if(routeKey()!==target)return
  render()
  const dest=opening?$('.inner .full > :first-child'):cardCover(id)
  if(!dest)return
  dest.style.viewTransitionName='cover'
  await readyImage(dest.matches('img')?dest:dest.querySelector('img'))
  transition?.finished.then(()=>dest.style.removeProperty('view-transition-name'))
 })
}
function followGlow(e){
 if(e.pointerType==='touch'||reduced.matches)return
 const c=e.target.closest('.card')
 if(!c)return
 const r=c.getBoundingClientRect()
 c.style.setProperty('--glow-x',(e.clientX-r.left)+'px')
 c.style.setProperty('--glow-y',(e.clientY-r.top)+'px')
}
page.addEventListener('pointermove',followGlow,{passive:true})
// Keep only known item IDs for this tab. Never persist search terms.
const palette=$('#search'),term=$('#term'),results=$('#results')
let recent=[]
try{
 const ids=JSON.parse(sessionStorage.getItem('blinkRecent')||'[]')
 if(Array.isArray(ids))recent=ids.filter(id=>blog.some(x=>x.id===id)).slice(0,3)
}catch{}
function remember(id){
 recent=id?[id,...recent.filter(k=>k!==id)].slice(0,3):[]
 try{sessionStorage.setItem('blinkRecent',JSON.stringify(recent))}catch{}
}
const searchText=blog.map(x=>[x.title,x.author,x.platform,x.tag,x.summary,x.body,x.translation,...(x.blocks||[]).map(b=>[b.title,b.runs?.map(r=>r.t).join('')].join(' '))].join(' ').toLowerCase())
function search(){
 const q=term.value.toLowerCase().trim()
 const match=s=>s.toLowerCase().includes(q)
 const dark=document.body.classList.contains('dark')
 const group=(title,html,extra='')=>html?'<section><h3>'+title+extra+'</h3>'+html+'</section>':''
 const row=x=>'<a class="result" href="'+ref(x)+'">'+(x.type==='share'?cover(x):thumb(x))+'<span><small>'+esc(x.platform||(x.type==='post'?'文章':'作品'))+' · '+fmt(x)+'</small>'+esc(x.title)+'</span>'+glyph('arrow')+'</a>'
 const hot=root.dataset.palette==='hot'
 const actions=[
  ['stars','我的收藏','#stars','书签 收藏夹'],
  [dark?'sun':'moon',dark?'切换至浅色模式':'切换至深色模式','','主题 夜间 白天 黑暗 外观 明暗'],
  ['compose','打开创作台','/send/','管理 新建 手机发布 写作'],
  ['palette',hot?'切换至皇家蓝与白色':'切换至热红与柔米色','','主题 配色 颜色 换肤']
 ].filter(([k,label,href,keys])=>match(label+' '+keys)).map(([k,label,href])=>{
  const el=href?'a':'button'
  return '<'+el+' class="command" '+(href?'href="'+href+'"':'data-switch="'+k+'"')+'><i>'+glyph(k)+'</i>'+label+glyph('arrow')+'</'+el+'>'
 }).join('')
 const jumps=['home','shares','posts','works','about'].filter(k=>match(navs[k])).map(k=>'<a class="jump" href="#'+k+'">'+glyph(k)+navs[k]+'</a>').join('')
 const rank=x=>x.title.toLowerCase()===q?0:match(x.title)?1:2
 const hits=q?blog.filter((x,i)=>match(searchText[i])).sort((a,b)=>rank(a)-rank(b)):[]
 const historyRows=q?'':recent.map(id=>row(blog.find(x=>x.id===id))).join('')
 results.innerHTML=group('搜索结果 · '+hits.length,hits.map(row).join(''))+
  group('快捷操作',actions)+group('最近浏览',historyRows,'<button id="clearRecent">清空</button>')+
  group('快速跳转',jumps?'<div class="jumps">'+jumps+'</div>':'')||'<p>没有匹配的内容，换个关键词试试。</p>'
 results.scrollTop=0
}
function fitPalette(){
 const h=window.visualViewport?.height||innerHeight
 palette.style.setProperty('--available',Math.max(120,h-innerHeight*.07)+'px')
}
window.visualViewport?.addEventListener('resize',()=>{if(palette.open)fitPalette()})
function openSearch(){
 if(palette.open)return
 if(document.body.classList.contains('drawer')){
  setDrawer(false)
  $('#openNav').focus({preventScroll:true})
 }
 sortOpen(false)
 term.value=''
 search()
 fitPalette()
 palette.showModal()
 term.focus()
}
term.oninput=search
palette.onkeydown=e=>{
 if(e.isComposing||e.keyCode===229)return
 if(e.key==='Escape'){e.preventDefault();palette.close();return}
 const rows=all('#results a,#results button[data-switch]')
 const i=rows.indexOf(e.target)
 if(e.target!==term&&i===-1)return
 if(e.key==='Enter'&&e.target===term){
  e.preventDefault()
  rows[0]?.click()
 }else if(rows.length&&['ArrowDown','ArrowUp'].includes(e.key)){
  e.preventDefault()
  const next=i<0?(e.key==='ArrowDown'?0:rows.length-1):i+(e.key==='ArrowDown'?1:-1)
  const target=rows[next]||term
  target.focus()
 }
}
palette.onclick=e=>{
 const toggle=e.target.closest('[data-switch]')
 if(toggle){
  const point=centerOf(toggle,e)
  palette.close()
  if(toggle.dataset.switch==='palette'){
   const next=root.dataset.palette==='hot'?'royal':'hot'
   document.querySelector('[data-color="'+next+'"]').click()
   return
  }
  switchTheme(document.body.classList.contains('dark')?'light':'dark',point)
 }else if(e.target.closest('#clearRecent')){
  remember(null);search();term.focus()
 }else if(e.target.closest('a')||e.target===palette)palette.close()
}
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.altKey)return
 if(e.key==='Escape'){sortOpen(false);if(document.body.classList.contains('drawer')){setDrawer(false);$('#openNav').focus()}}
 const shortcut=(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'
 const slash=e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.target.matches('input,textarea')&&!e.target.isContentEditable
 if(shortcut||slash){
  e.preventDefault()
  if(palette.open)term.focus()
  else openSearch()
 }
})
document.addEventListener('click',async e=>{
 if(!e.target.closest('.sorter'))sortOpen(false)
 const link=e.target.closest('a')
 if(link?.classList.contains('skip')){e.preventDefault();page.focus();return}
 if(link&&link.origin===location.origin&&!link.target&&!e.defaultPrevented&&!e.ctrlKey&&!e.altKey&&!e.shiftKey&&!e.metaKey&&!e.button&&
   (link.getAttribute('href')?.startsWith('#')||pageId(link.pathname))){
  e.preventDefault()
  const dest=link.hash?'/'+link.hash:link.pathname
  if(link.closest('#rail')){setDrawer(false);if(mobile.matches)$('#openNav').focus({preventScroll:true})}
  if(dest===location.pathname+location.hash||dest==='/#home'&&routeKey()==='#home')window.scrollTo(0,0)
  else{history.pushState(null,'',dest);navigate()}
  return
 }
 if(link?.hash){
  if(link.closest('#rail')){setDrawer(false);if(mobile.matches)$('#openNav').focus({preventScroll:true})}
  if(link.hash===location.hash&&!link.classList.contains('skip'))window.scrollTo(0,0)
 }
 const b=e.target.closest('button')
 if(!b)return
 const d=b.dataset
 if(d.find!==undefined)openSearch()
 if(d.theme||d.night!==undefined){
  switchTheme(d.theme||(document.body.classList.contains('dark')?'light':'dark'),centerOf(b,e))
 }
 if(b.id==='sort')sortOpen($('#order').hidden)
 if(d.order){order=d.order;write('blinkOrder',order);populate(true);sortOpen(false);$('#sort').focus()}
 if(d.layout&&d.layout!==layout){layout=d.layout;write('blinkLayout',layout);populate(true)}
 if(b.id==='more'){limit+=12;populate()}
 if(d.star)bookmark(b)
 if(b.id==='progress'||d.top!==undefined)window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'})
 if(d.scene)paint(chosen=Number(d.scene))
 if(d.copy){try{await navigator.clipboard.writeText(d.copy);$('#notice').textContent='已复制 '+d.copy}catch{$('#notice').textContent='请手动复制 '+d.copy}}
})
if('scrollRestoration' in history)history.scrollRestoration='manual'
window.onhashchange=navigate
window.onpopstate=navigate
normalizeRoute();init();render()

