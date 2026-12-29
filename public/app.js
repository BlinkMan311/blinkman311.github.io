const $=s=>document.querySelector(s),page=$('#page'),blog=window.BLOG.slice().sort((a,b)=>b.date.localeCompare(a.date))
const posts=blog.filter(x=>x.type==='post'),works=blog.filter(x=>x.type==='work')
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const backgrounds=['coast.png','dusk.png','night.png']
const palettes=[['#2376DF','#55BAFA','#D4F7FF','#18BEDD','#192C51','#E33A38'],['#373479','#EC7E9E','#FFDB8A','#FA9C81','#693572','#AB3348'],['#10153E','#26418C','#927CC9','#455DB2','#111940','#FFB235']]
const names=['白天','黄昏','夜晚','自动']
let mode=0,chosen=3
try{if(localStorage.blinkTheme==='dark'){document.body.classList.add('dark');mode=2}}catch{}
const book='<path fill="#2369db" d="M1 3h6v1h2V3h6v11H9v1H7v-1H1z"/><path fill="#9cd8ff" d="M2 2h5v1h1v10H7v-1H2z"/><path fill="#c9edff" d="M9 3h1V2h4v10h-4v1H9z"/><path fill="#2567c5" d="M3 5h3v1H3zm0 3h3v1H3zm7-3h3v1h-3zm0 3h3v1h-3z"/>'
const folder='<path fill="#a56317" d="M1 2h6v1h1v1h7v10H1z"/><path fill="#ffb32d" d="M2 3h4v1h1v1h7v8H2z"/><path fill="#ffe282" d="M2 7h12v6H2z"/><path fill="#f3a526" d="M2 7h12v1H2z"/>'
const symbols=['<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>','<path d="M2 16h20M5 20h14M6 16a6 6 0 1 1 12 0M12 3v3M3 7l2 2m16-2-2 2"/>','<path d="M20.7 14.7a9 9 0 0 1-11.4-11.4 9 9 0 1 0 11.4 11.4Z"/>']
const desk=`<svg viewBox="0 0 60 48" shape-rendering="crispEdges"><path fill="#5e659c" d="M2 40h56v4H2z"/><path fill="#26325a" d="M13 3h31v2h2v28h-2v3h5v6H8v-6h5v-3h-2V5h2z"/><path fill="#fff1c9" d="M13 5h31v26H13zm-3 32h36v3H10z"/><path fill="#c99173" d="M40 6h4v25h-4zM15 32h27v3H15zM10 40h37v1H10z"/><path fill="#272752" d="M16 8h22v17H16zM31 27h7v2h-7z"/><path fill="#466ab8" d="M18 10h18v13H18z"/><path fill="#a0fff9" d="M21 13h3v5h-3zm9 0h3v5h-3zm-5 6h4v2h-4z"/><path fill="#62698a" d="M13 38h26v1H13z"/><path fill="#f16747" d="M16 27h3v2h-3z"/><path fill="#fff" d="M50 12h2v6h-2zm-2 2h6v2h-6zM5 22h1v5H5zm-2 2h5v1H3z"/></svg>`
const title=(kind,home=false)=>`<div class="titleline"><h2><svg viewBox="0 0 16 16" aria-hidden="true">${kind==='posts'?book:folder}</svg>${kind==='posts'?(home?'最新文章':'全部文章'):(home?'精选作品':'全部作品')}</h2>${home?'<a href="#'+kind+'">查看全部</a>':''}</div>`
const tag=x=>`<span class="tag">${esc(x.tag)}</span>`
const stamp=x=>`<div class="stamp">${tag(x)} <time>${esc(x.date.replaceAll('-','.'))}</time></div>`
function thumb(x){
if(/^[a-zA-Z0-9_-]+\.(webp|jpg|jpeg|png)$/.test(x.cover)&&!backgrounds.includes(x.cover))return '<div class="thumb bm-photo" style="background-image:url('+x.cover+')"></div>' 
if(x.cover==='desk')return '<div class="thumb desk">'+desk+'</div>'
if(x.cover==='palette')return '<div class="thumb"><div class="stripes">'+palettes[0].map(c=>'<i style="background:'+c+'"></i>').join('')+'</div></div>'
const src=backgrounds.includes(x.cover)||/^data:image\/(webp|jpeg|png);base64,[a-z0-9+/=]+$/i.test(x.cover)?x.cover:backgrounds[0]
return `<div class="thumb" style="background-image:url(${src})">${x.id==='clock'?'<span class="time"></span>':''}</div>`}
const row=x=>`<a class="row" href="#item/${esc(x.id)}">${thumb(x)}<div>${stamp(x)}<h3>${esc(x.title)}</h3><p>${esc(x.summary)}</p></div></a>`
const project=x=>`<a class="project" href="#item/${esc(x.id)}">${thumb(x)}<h3>${esc(x.title)} ${tag(x)}</h3><p>${esc(x.summary)}</p></a>`
function modes(hero=false,clock=false){return '<div class="modes">'+names.slice(0,clock?4:3).map((n,i)=>`<button data-scene="${i}" title="${n}" aria-label="${n}">${hero?'<svg viewBox="0 0 24 24">'+symbols[i]+'</svg>':n}</button>`).join('')+'</div>'}
function paint(n){const p=$('.hero,.poster');if(!p)return
let h=new Date().getHours(),k=n===3?(h<6||h>=19?2:h>=17?1:0):n
p.style.backgroundImage='url('+backgrounds[k]+')'
document.querySelectorAll('[data-scene]').forEach(b=>{const on=Number(b.dataset.scene)===n;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)})
if($('#colors'))$('#colors').innerHTML=palettes[k].map(c=>`<button data-copy="${c}"><i style="background:${c}"></i>${c}</button>`).join('')}
function tick(){let now=new Date().toTimeString().slice(0,8);document.querySelectorAll('.time').forEach(a=>a.textContent=now);if(chosen===3&&$('.poster')&&now.endsWith('00:00'))paint(3)}
setInterval(tick,1000)

const shares=blog.filter(x=>x.type==='share')
let saved=new Set(),filter='全部',layout='grid',limit=12
try{saved=new Set(JSON.parse(localStorage.blinkStars||'[]'));layout=localStorage.blinkLayout==='list'?'list':'grid'}catch{}
const icon=p=>'<svg viewBox="0 0 24 24" stroke-width="1.8" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true">'+p+'</svg>'
const flag=icon('<path d="M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z"/>')
const logos={
'X':'<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 2h6.3l5.1 7.1L19.5 2H22l-7.4 8.7L22 22h-6.4l-5.5-8L3 22H.7l8.3-9.6zm3.3 1.8L16.6 20.2h2L7.4 3.8Z"/></svg>',
'哔哩哔哩':icon('<g stroke="#ef6192" stroke-width="2.3"><rect x="2" y="7" width="20" height="14" rx="4"/><path d="M6 3l4 4m8-4-4 4m-6 6v2m8-2v2"/></g>'),
'微信公众号':'<svg viewBox="0 0 26 24" fill="#09b668"><path d="M5 16Q-5 6 8 2Q19 0 20 8Q10 7 9 18L6 17 2 19Z"/><path d="M22 21Q30 12 20 10Q9 8 10 17Q11 23 20 22l4 2Z"/><path stroke="#fff" stroke-width="2.6" stroke-linecap="round" d="M6 8h.1m6 0h.1m2.4 7h.1m5.4 0h.1"/></svg>',
'收藏':flag,'网页':icon('<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/>')}
const tiles=icon('<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>')
const lines=icon('<path d="M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5"/>')
function platform(s){return (Object.hasOwn(logos,s)?logos[s]:logos['网页'])+'<span>'+esc(s)+'</span>'}
function star(x){return `<button class="star" data-star="${esc(x.id)}" aria-label="收藏 · ${esc(x.title)}" aria-pressed="${saved.has(x.id)}" title="${saved.has(x.id)?'取消收藏':'收藏到此设备'}">${flag}<svg class="ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" pathLength="100"/></svg></button>`}
const valid=s=>/^([a-z0-9_-]+\.(png|webp|jpeg|jpg|svg)|data:image\/(webp|jpeg|png);base64,[a-z0-9+/=]+)$/i.test(s)
const safe=s=>/^https?:\/\/[^\s<>"']+$/i.test(s||'')
function links(s){let h='',last=0
for(let m of s.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s<>，。！？、；）]+/g)){
const [raw,name,href]=m,url=href||raw;h+=esc(s.slice(last,m.index))+(safe(url)?`<a rel="noopener noreferrer" target="_blank" href="${esc(url)}">${esc(name||url)}</a>`:esc(raw));last=m.index+raw.length}
return h+esc(s.slice(last))}
const prose=x=>'<div class="prose">'+x.body.trim().split(/\n\s*\n/).map(p=>{const [f,...a]=p.split('\n');return f.startsWith('## ')?'<h2>'+esc(f.slice(3))+'</h2>'+(a.length?'<p>'+links(a.join('\n'))+'</p>':''):'<p>'+links(p)+'</p>'}).join('')+'</div>'
const cover=x=>valid(x.cover)?`<img loading="lazy" src="${x.cover}" alt="${esc(x.title)}">`:thumb(x)
const byline=x=>`<div class="byline">${platform(x.platform)}<i></i><span class="author">${esc(x.author)}</span></div>`
function card(x){return `<article class="card"><div class="top">${byline(x)}${star(x)}</div><a class="read" href="#item/${esc(x.id)}"><div class="media">${cover(x)}${x.video||x.platform==='哔哩哔哩'?'<span class="play">'+icon('<path d="M8 5v14l11-7Z" fill="white" stroke="white"/>')+'</span>':''}</div><div class="copy"><h2>${esc(x.title)}</h2><p>${esc(x.summary)}</p></div></a><div class="meta"><span># ${esc(x.tag)}</span><time>${esc(x.date.replaceAll('-','.'))}</time></div></article>`}
const runner=()=>document.body.classList.contains('dark')?'runner.svg?v=2#night':'runner.svg?v=2'
const head=()=>`<section class="banner"><div><h1>灵感<span>收集簿</span></h1><p>在网上闲逛，把值得再看一眼的东西留在这里。</p></div><img alt="" src="${runner()}"></section>`
function populate(){
let a=shares.filter(x=>filter==='全部'||(filter==='收藏'?saved.has(x.id):x.platform===filter))
$('#count').innerHTML='<b>'+a.length+'</b> 条'
$('#cards').className='cards '+layout
$('#cards').innerHTML=a.slice(0,limit).map(card).join('')||'<p class="empty">'+(filter==='收藏'?'点卡片右上角的书签，就能在这台设备上找回它。':'这里还没有分享。')+'</p>'
$('#more').hidden=a.length<=limit
document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',filter===b.dataset.filter))
document.querySelectorAll('[data-layout]').forEach(b=>b.setAttribute('aria-pressed',layout===b.dataset.layout))}
function home(){
let tabs=['全部',...new Set(shares.map(x=>x.platform)),'收藏']
return `<div class="wrap">${head()}<div class="filters"><div class="sources">${tabs.map(s=>`<button data-filter="${esc(s)}" aria-pressed="false">${s==='全部'?s:platform(s)}</button>`).join('')}</div><span id="count"></span><div class="switch"><button data-layout="grid" aria-label="卡片视图">${tiles}</button><button data-layout="list" aria-label="列表视图">${lines}</button></div></div><section id="cards"></section><button id="more" hidden>加载更多</button></div>`}
function detail(x){
if(!x)return '<h1>没有找到这一页</h1><a class="back" href="#home">返回首页</a>'
let w=x.type==='work',clock=x.id==='clock',tool=clock||x.id==='palette',s=x.type==='share'
if(!tool&&!s&&(x.blocks||!w)){
 const back=w?'<a class="back" href="#works">返回作品列表</a>':'<a class="back" href="#posts">返回文章列表</a>'
 return back+BlinkStory.page(x)+'<button id="progress" title="回到顶部" aria-label="回到顶部"><span></span></button>'
}
let art=tool?`<div class="poster">${clock?'<div class="time"></div>':''}</div>${modes(false,clock)}${clock?'':'<div id="colors" class="swatches"></div><output id="notice"></output>'}`:thumb(x)
if(!s&&x.gallery)art+='<div class="full">'+x.gallery.filter(valid).map(u=>'<img alt="附图" src="'+u+'">').join('')+'</div>';if(s)art='<div class="full">'+(x.video&&/^[\w-]+\.mp4$/.test(x.video)?`<video src="${x.video}" muted poster="${valid(x.cover)?x.cover:''}" controls loop playsinline preload="none"></video>`:cover(x))+(x.gallery||[]).filter(valid).map(u=>`<img src="${u}" alt="帖子附图" loading="lazy">`).join('')+'</div>'
return `<a class="back" href="#${s?'home':w?'works':'posts'}">返回${s?'分享':w?'作品':'文章'}列表</a>${s?'<div class="top">'+byline(x)+star(x)+'</div>':''}<h1>${esc(x.title)}</h1>${stamp(x)}${art}${x.blocks?'<div class="bm-article">'+BlinkStory.render(x.blocks)+'</div>':prose(x)}${safe(x.link)?'<a class="action" target="_blank" rel="noopener noreferrer" href="'+esc(x.link)+'">'+(s?'在 '+esc(x.platform)+' 查看原文':'访问作品')+'</a>':''}<button id="progress" title="回到顶部" aria-label="回到顶部"><span></span></button>`}
function progress(){let b=$('#progress');if(!b)return;let d=document.documentElement.scrollHeight-innerHeight,n=Math.min(100,Math.max(0,Math.round(scrollY/Math.max(d,1)*100)));b.hidden=d<60;b.style.setProperty('--angle',n*3.6+'deg');b.firstChild.textContent=n+'%'}
window.addEventListener('scroll',progress,{passive:true});window.addEventListener('resize',progress);document.addEventListener('load',progress,true)
function render(){
let [route,id]=(location.hash.slice(1)||'home').split('/'),x=blog.find(v=>v.id===id)
let section=route==='item'?(x?.type==='share'?'home':x?.type==='work'?'works':'posts'):route
document.querySelectorAll('nav a').forEach(a=>{a.classList.toggle('active',a.hash==='#'+section);if(a.classList.contains('active'))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')})
let html=''
chosen=id==='clock'?3:0
if(route==='home')html=home()
else{
if(route==='posts')html=title(route)+'<div class="list">'+(posts.map(row).join('')||'还没有文章。')+'</div>'
else if(route==='works')html=title(route)+'<div class="grid">'+(works.map(project).join('')||'还没有作品。')+'</div>'
else if(route==='about')html='<div class="about"><img src="cat.svg" alt=""><h1>你好，我是 Blinkman。</h1><p>这本收集簿里夹着有趣的帖子、文章和视频。每张卡片都标着出处，点进去可以读到摘记，也可以顺着链接回到原作者那里。</p><p>书签保存在你正在使用的浏览器里。</p><a class="action" href="#posts">读文章</a><a class="action" href="#works">看作品</a></div>'
else html=detail(x)
html='<section class="wrap inner">'+html+'</section>'}
page.innerHTML=html;document.title=(x?.title||$('nav .active')?.textContent||'灵感收集簿')+' · Blinkman'
if(route==='home')populate();paint(chosen);tick();window.scrollTo(0,0);progress()}
page.onclick=async e=>{const b=e.target.closest('button');if(!b)return
const d=b.dataset
if(d.filter||d.layout||b.id==='more'){if(d.filter){filter=d.filter;limit=12}if(d.layout){layout=d.layout;try{localStorage.blinkLayout=layout}catch{}}if(b.id==='more')limit+=12;populate()}
if(d.star){let k=d.star;if(saved.has(k))saved.delete(k);else saved.add(k)
try{localStorage.blinkStars=JSON.stringify([...saved])}catch{}
b.setAttribute('aria-pressed',saved.has(k));b.classList.toggle('just-saved',saved.has(k));b.title=saved.has(k)?'取消收藏':'收藏到此设备'
if(filter==='收藏'&&$('#cards'))populate()}
if(b.id==='progress')window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
if(d.scene)paint(chosen=Number(d.scene))
if(d.copy){try{await navigator.clipboard.writeText(d.copy);$('#notice').textContent='已复制 '+d.copy}catch{$('#notice').textContent='请手动复制 '+d.copy}}}
function themeIcon(){
const art=$('.banner>img')
if(art)art.setAttribute('src',runner())
$('#theme svg').innerHTML=symbols[document.body.classList.contains('dark')?0:2]}
$('#theme').onclick=()=>{let dark=document.body.classList.toggle('dark');themeIcon();try{localStorage.blinkTheme=dark?'dark':'light'}catch{}}
function search(){const q=$('#term').value.toLowerCase().trim();$('#results').innerHTML=blog.filter(x=>[x.title,x.author,x.platform,x.tag,x.summary,x.body].join(' ').toLowerCase().includes(q)).map(x=>`<a href="#item/${esc(x.id)}">${tag(x)}${esc(x.title)}</a>`).join('')||'<p>没有匹配的内容，换个关键词试试。</p>'}
$('#term').oninput=search;$('#find').onclick=()=>{$('#term').value='';search();$('#search').showModal();$('#term').focus()}
$('#close').onclick=()=>$('#search').close();$('#search').onclick=e=>{if(e.target.closest('a')||e.target===$('#search'))$('#search').close()}
window.onhashchange=render;themeIcon();render()


