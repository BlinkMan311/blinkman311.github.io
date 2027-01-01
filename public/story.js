'use strict';
window.BlinkStory=(()=>{
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
function url(s){
  if(!s||!/^(https?):\/\/[^\s<>"'\\]+$/i.test(s))return ''
  try{const u=new URL(s);return u.username||u.password?'':u.href}catch{return ''}
}
const pic=(s,prefix='/')=>/^[a-z0-9_-]+\.(png|jpe?g|webp|avif|gif)$/i.test(s)?prefix+s:url(s)
const a=(u,t)=>'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+t+'</a>'
const names={image:'图片',file:'文件',video:'视频',audio:'音频',link:'链接',import:'导入正文'}
function runs(rs){
 return rs.map(r=>{
  let t=esc(r.t)
  for(const [flag,tag] of [['b','strong'],['i','em'],['u','u'],['h','mark'],['c','b']])if(r.f?.includes(flag))t='<'+tag+'>'+t+'</'+tag+'>'
  return url(r.href)?a(url(r.href),t):t
 }).join('')
}
function player(raw){
 const safe=url(raw)
 if(!safe)return ''
 const u=new URL(safe),host=u.hostname.toLowerCase(),path=u.pathname
 const on=d=>host===d||host.endsWith('.'+d)
 if(host==='mp.weixin.qq.com'&&path==='/mp/readtemplate'&&u.searchParams.get('t')==='pages/video_player_tmpl'&&u.searchParams.get('action')==='mpvideo'){
  const vid=u.searchParams.get('vid')
  if(/^[\w-]{8,100}$/.test(vid||''))return 'https://mp.weixin.qq.com/mp/readtemplate?t=pages/video_player_tmpl&action=mpvideo&auto=0&vid='+vid
 }
 if(host==='v.qq.com'&&path==='/txp/iframe/player.html'){
  const vid=u.searchParams.get('vid')
  if(/^[\w-]{8,40}$/.test(vid||''))return 'https://v.qq.com/txp/iframe/player.html?vid='+vid+'&auto=0'
 }
 if(on('bilibili.com')){
  const b=path.match(/\/video\/(BV[\w]{10}|av\d+)(?:\/|$)/i)?.[1]||u.searchParams.get('bvid')
  if(b&&/^(?:BV\w{10}|av\d+)$/i.test(b)){
   const page=Math.max(1,Math.min(9999,parseInt(u.searchParams.get('p'),10)||1))
   return 'https://player.bilibili.com/player.html?'+(b.startsWith('av')?'aid='+b.slice(2):'bvid='+b)+'&page='+page+'&autoplay=0&danmaku=0'
  }
 }
 if(on('youtube.com')||on('youtube-nocookie.com')||host==='youtu.be'){
  const id=host==='youtu.be'?path.split('/')[1]:u.searchParams.get('v')||path.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]
  if(/^[\w-]{11}$/.test(id||''))return 'https://www.youtube-nocookie.com/embed/'+id
 }
 if(on('x.com')||on('twitter.com')){
  const id=path.match(/\/status(?:es)?\/(\d{5,25})(?:\/|$)/)?.[1]
  if(id)return 'https://platform.twitter.com/embed/Tweet.html?dnt=true&lang=zh-cn&id='+id
 }
 if(on('vimeo.com')){
  const id=path.match(/^\/(?:video\/)?(\d+)\/?$/)?.[1]
  if(id)return 'https://player.vimeo.com/video/'+id+'?dnt=1'
 }
 return ''
}
function mediaKind(raw){
 const safe=url(raw)
 if(!safe)return ''
 const u=new URL(safe)
 if(player(safe))return 'video'
 if(/\.(?:png|jpe?g|avif|webp|gif|bmp)$/i.test(u.pathname)||/^(?:png|jpe?g|avif|webp|gif)$/i.test(u.searchParams.get('format')||''))return 'image'
 if(/\.(?:mp4|webm|m4v|mov|ogv)$/i.test(u.pathname))return 'video'
 if(/\.(?:wav|ogg|opus|flac|mp3|m4a|aac)$/i.test(u.pathname))return 'audio'
 return ''
}
function firstImage(x){
 return x.blocks?.find(b=>b.kind==='image'&&b.url)?.url||x.gallery?.[0]||''
}
function shareCovers(x){
 const blocks=x.blocks||[]
 const legacy=!x.coverMode&&!/^(coast|night|dusk)\.png$/.test(x.cover||'')?x.cover:''
 return [...new Set([...(x.sourceCovers||[]),legacy,
  ...blocks.filter(b=>b.kind==='video').map(b=>b.poster),
  ...blocks.filter(b=>b.kind==='image').map(b=>b.url),
  ...(x.media||[]),...(x.gallery||[])].filter(Boolean))].slice(0,10)
}
// Some publishers place an account icon or a very wide divider before the real photo.
function usableCover(img){
 const w=img.naturalWidth,h=img.naturalHeight
 return w>=160&&h>=120&&w<=4*h&&h<=4*w
}
function coverFor(x){
 if(x.coverMode==='custom'&&x.cover)return x.cover
 if(x.type==='share')return shareCovers(x)[0]||''
 if(x.coverMode==='auto'||x.blocks||x.type==='post'&&/^(coast|night|dusk)\.png$/.test(x.cover||'')){
  if(!x.coverMode&&x.cover&&!/^(coast|night|dusk)\.png$/.test(x.cover))return x.cover
  return firstImage(x)
 }
 return x.cover||firstImage(x)
}
function wechatPreview(b){
 if(!player(b.url)?.startsWith('https://mp.weixin.qq.com/'))return {}
 const article=url(b.article),poster=url(b.poster)
 if(!/^https:\/\/mp\.weixin\.qq\.com\/s(?:\/[\w-]+)?\/?(?:\?|$)/.test(article))return {}
 return {article,...(/^https:\/\/mmbiz\.qpic\.cn\//.test(poster)?{poster}:{})}
}
function media(b,u,k,title){
 const caption=b.title?'<figcaption>'+title+'</figcaption>':''
 const embed=k==='video'?player(u):''
 if(embed){
  // The WeChat document has no independent player outside the original article.
  if(embed.startsWith('https://mp.weixin.qq.com/')){
   const {article,poster}=wechatPreview(b)
   if(article){
    const still=poster?'<img src="'+esc(poster)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">':''
    const label='<span><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.8q0-1.1 1-.6l8.1 5q1 .8 0 1.6l-8.1 5q-1 .5-1-.6z"/></svg>在微信原文播放 <i aria-hidden="true">↗</i></span>'
    return '<figure class="bm-wx-video">'+a(article,still+label)+caption+'</figure>'
   }
  }
  const tweet=embed.startsWith('https://platform.twitter.com/')
  return '<figure class="bm-frame'+(tweet?' bm-tweet':'')+'"><iframe sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" src="'+esc(embed)+'" title="'+title+'" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="fullscreen; picture-in-picture; encrypted-media" allowfullscreen></iframe>'+caption+'</figure>'
 }
 const src=esc(u),note='<span class="bm-unavailable" hidden>暂时无法显示'+names[k]+'，请稍后重试。</span>'
 if(k==='image')return '<figure class="bm-inline"><img src="'+src+'" alt="'+title+'" decoding="async" loading="lazy" referrerpolicy="no-referrer">'+note+caption+'</figure>'
 return '<figure class="bm-inline"><'+k+' controls playsinline preload="metadata" src="'+src+'"></'+k+'>'+note+caption+'</figure>'
}
document.addEventListener('error',event=>{
 const node=event.target
 if(node.matches?.('.bm-wx-video img')){node.remove();return}
 if(!node.matches?.('.bm-inline img,.bm-inline video,.bm-inline audio'))return
 node.hidden=true
 const info=node.parentNode.querySelector('.bm-unavailable')
 if(info)info.hidden=false
},true)
function render(blocks,prefix='/',edit=false){
 return blocks.map(b=>{
  const k=!edit&&b.kind==='link'?mediaKind(b.url)||'link':b.kind
  if(k==='hr')return '<hr>'
  if(Object.hasOwn(names,k)){
   if(window.BlinkFiles?.isLocal(b.url))return window.BlinkFiles.element(b)
   const u=k==='image'?pic(b.url,prefix):url(b.url)
   if(!u)return ''
   const title=esc(b.title||names[k])
   if(!edit&&k==='import')return '<div class="bm-resource"><small>网页正文</small><strong>'+esc(b.title||new URL(u).hostname)+'</strong><i>发布时导入</i></div>'
   const mini=k==='image'&&edit?'<img alt="" loading="lazy" src="'+esc(u)+'" referrerpolicy="no-referrer">':'<small>'+names[k]+'</small>'
   const item='<span class="bm-resource">'+mini+'<strong>'+title+'</strong><i>↗</i></span>'
   if(edit){
    const meta=k==='video'?wechatPreview(b):{}
    const attrs=meta.article?' data-article="'+esc(meta.article)+'" data-poster="'+esc(meta.poster)+'"':''
    return '<figure contenteditable="false" data-kind="'+k+'" data-url="'+esc(b.url)+'" data-title="'+esc(b.title)+'"'+attrs+'>'+item+'</figure>'
   }
   if(['image','video','audio'].includes(k))return media(b,u,k,title)
   const model=window.BlinkModels?.render(b,u)
   return model||'<div class="bm-attach">'+a(u,item)+'</div>'
  }
  const tag=({p:'p',h2:'h2',h3:'h3',quote:'blockquote',li:'p',caption:'p',code:'pre'})[k]
  if(!tag||!Array.isArray(b.runs))return ''
  return '<'+tag+' class="bm-'+k+(['center','right'].includes(b.align)?' bm-'+b.align:'')+'">'+runs(b.runs)+'</'+tag+'>'
 }).join('')
}
function legacy(s){
 return (s||'').split(/\n\s*\n/).filter(Boolean).map(line=>{
  const text=line.replace(/^## /,''),rs=[]
  let off=0
  for(const m of text.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s<>，。！？、；）]+/g)){
   if(m.index>off)rs.push({t:text.slice(off,m.index)})
   rs.push({t:m[1]||m[0],href:m[2]||m[0]});off=m.index+m[0].length
  }
  if(off<text.length)rs.push({t:text.slice(off)})
  return {kind:line.startsWith('## ')?'h2':'p',runs:rs}
 })
}
function page(x,prefix='/'){
 const work=x.type==='work'
 return '<article class="bm-article"><h1>'+esc(x.title)+'</h1><div class="bm-author"><img src="'+prefix+'cat.svg" alt="">Blinkman <time>'+esc(x.date.replaceAll('-','.'))+'</time><span>'+esc(x.tag)+'</span></div>'+render(x.blocks?.length?x.blocks:legacy(x.body),prefix)+(url(x.link)?'<div class="bm-origin">'+a(url(x.link),work?'打开作品 ↗':'阅读原文 ↗')+'</div>':'')+'</article>'
}
return {names,render,legacy,page,url,pic,esc,player,mediaKind,firstImage,coverFor,shareCovers,usableCover,wechatPreview}
})()
