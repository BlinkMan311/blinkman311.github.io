'use strict';
window.BlinkStory=(()=>{
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
function url(s){
  if(!s||!/^(https?):\/\/[^\s<>"'\\]+$/i.test(s))return ''
  try{const u=new URL(s);return u.username||u.password?'':u.href}catch{return ''}
}
const pic=(s,prefix='')=>/^[a-z0-9_-]+\.(png|jpe?g|webp)$/i.test(s)?prefix+s:url(s)
const a=(u,t)=>'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+t+'</a>'
const names={image:'图片',file:'文件',video:'视频',audio:'音频',link:'链接'}
function runs(rs){
 return rs.map(r=>{
  let t=esc(r.t)
  for(const [flag,tag] of [['b','strong'],['i','em'],['u','u'],['h','mark'],['c','b']])if(r.f?.includes(flag))t='<'+tag+'>'+t+'</'+tag+'>'
  return url(r.href)?a(url(r.href),t):t
 }).join('')
}
function render(blocks,prefix='',edit=false){
 return blocks.map(b=>{
  const k=b.kind
  if(k==='hr')return '<hr>'
  if(Object.hasOwn(names,k)){
   if(window.BlinkFiles?.isLocal(b.url))return window.BlinkFiles.element(b)
   const u=k==='image'?pic(b.url,prefix):url(b.url)
   if(!u)return ''
   const title=esc(b.title||names[k])
   const item='<span class="bm-resource"><small>'+names[k]+'</small><strong>'+title+'</strong><i>↗</i></span>'
   if(edit)return '<figure contenteditable="false" data-kind="'+k+'" data-url="'+esc(b.url)+'" data-title="'+esc(b.title)+'">'+item+'</figure>'
   const caption=b.title?'<figcaption>'+title+'</figcaption>':''
   if(k==='image')return '<figure>'+a(u,'<img loading="lazy" referrerpolicy="no-referrer" alt="'+title+'" src="'+esc(u)+'">')+caption+'</figure>'
   if((k==='video'||k==='audio')&&/^https:/.test(u)&&/\.(mp4|webm|mov|m4v|mp3|m4a|aac|wav|ogg|opus|flac)(?:[?#]|$)/i.test(u)){
    return '<figure><'+k+' controls playsinline preload="none" src="'+esc(u)+'"></'+k+'><figcaption>'+a(u,title+' ↗')+'</figcaption></figure>'
   }
   return '<div class="bm-attach">'+a(u,item)+'</div>'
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
function page(x,prefix=''){
 const work=x.type==='work',image=pic(x.cover,prefix)
 const hero=work&&image&&!x.blocks?.some(b=>b.kind==='image'&&b.url===x.cover)?'<figure><img src="'+esc(image)+'" alt=""></figure>':''
 return '<article class="bm-article"><h1>'+esc(x.title)+'</h1><div class="bm-author"><img src="'+prefix+'cat.svg" alt="">Blinkman <time>'+esc(x.date.replaceAll('-','.'))+'</time><span>'+esc(x.tag)+'</span></div>'+hero+render(x.blocks||legacy(x.body),prefix)+(url(x.link)?'<div class="bm-origin">'+a(url(x.link),work?'打开作品 ↗':'阅读原文 ↗')+'</div>':'')+'</article>'
}
return {names,render,legacy,page,url,pic,esc}
})()
