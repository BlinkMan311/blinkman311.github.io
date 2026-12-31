'use strict';
window.startStudio=({dispatch,tell,panel,connected,busy})=>{
 const $=id=>document.getElementById(id), S=window.BlinkStory, editor=$('editor')
 const F=window.BlinkFiles,U=window.BlinkUploads
 const types={post:'文章',work:'作品',share:'分享'},titles={post:'写文章',work:'发布作品',share:'分享新发现',manage:'内容管理',review:'评论审核',edit:'编辑分享'}
 const fields=['subject','intro','tag','cover','external']
 let mode='share',model=null,items=[],by='all',savedRange,resourceNode,resourceKind,preview=null,queued=null,dirty=false
 const isWriter=()=>['post','work','edit'].includes(mode)
 const date=()=>new Date(Date.now()+28800000).toISOString().slice(0,10)
 const draftKey=()=> 'blinkman.draft.'+mode
 function normalUrl(s){
  const raw=s.trim().replace(/^\/\//,'https://')
  const v=S.url(raw)
  if(!v||v.length>4096||/^(?:localhost|127\.|10\.|192\.168\.|0\.|\[)/i.test(new URL(v).hostname))return ''
  return v
 }
 function parse(root,pasting=false){
  const blocks=[]
  let row=null,lost=0,srcImages=0
  function flush(){
   if(row&&row.runs.some(r=>r.t.trim()))blocks.push(row)
   row=null
  }
  function add(t,style){
   if(!t||(!row&&!t.trim()))return
   if(!row)row={kind:style.kind||'p',runs:[],align:style.align||''}
   const last=row.runs.at(-1)
   if(last&&(last.f||'')===style.f&&(last.href||'')===style.href)last.t+=t
   else row.runs.push({t,...(style.f?{f:style.f}:{}),...(style.href?{href:style.href}:{})})
  }
  function walk(n,parent){
   if(n.nodeType===3){add(n.nodeValue,parent);return}
   if(n.nodeType!==1)return
   const tag=n.localName
   if(['style','script','iframe','svg','canvas','form','input','button','object','meta','link','noscript','template','audio','video'].includes(tag)||n.hidden||n.style?.display==='none')return
   if(!pasting&&tag==='figure'&&Object.hasOwn(S.names,n.dataset.kind)){
    flush();blocks.push({kind:n.dataset.kind,url:n.dataset.url,title:n.dataset.title||''});return
   }
   if(tag==='img'){
    flush()
    const src=n.getAttribute('data-src')||n.getAttribute('data-original')||n.getAttribute('src')||''
    const link=normalUrl(src)
    if(link){blocks.push({kind:'image',url:link,title:(n.getAttribute('alt')||'').slice(0,200)});srcImages++}
    else lost++
    return
   }
   if(tag==='br'){flush();return}
   if(tag==='hr'){flush();blocks.push({kind:'hr'});return}
   const block=/^(section|article|div|p|blockquote|li|ul|ol|h[1-6]|pre|figure|figcaption|tr|td)$/.test(tag)
   if(block)flush()
   const st=document.createElement('span').style
   st.cssText=n.getAttribute('style')||''
   if(st.display==='none'||st.visibility==='hidden')return
   const weight=parseInt(st.fontWeight),size=/px$/.test(st.fontSize)?parseFloat(st.fontSize):0
   const m={...parent}
   if(/^h[1-2]$/.test(tag))m.kind='h2'
   else if(/^h[3-6]$/.test(tag))m.kind='h3'
   else if(tag==='blockquote'||(pasting&&st.borderLeftWidth&&st.borderLeftWidth!=='0px'))m.kind='quote'
   else if(tag==='li'||n.classList.contains('bm-li'))m.kind='li'
   else if(tag==='pre')m.kind='code'
   else if(tag==='figcaption'||n.classList.contains('bm-caption')||(size>0&&size<=13&&pasting))m.kind='caption'
   else if(pasting&&size>=19&&n.textContent.length<90)m.kind='h3'
   const align=st.textAlign||n.getAttribute('align')||(n.classList.contains('bm-center')?'center':n.classList.contains('bm-right')?'right':'')
   if(['center','right'].includes(align))m.align=align
   const flags=new Set(parent.f)
   if(['b','strong'].includes(tag)||weight>=600||st.fontWeight==='bold')flags.add('b')
   if(tag==='i'||tag==='em'||st.fontStyle==='italic')flags.add('i')
   if(tag==='u'||st.textDecoration?.includes('underline'))flags.add('u')
   if(tag==='mark'||(st.backgroundColor&&!['transparent','rgb(255, 255, 255)','rgba(0, 0, 0, 0)'].includes(st.backgroundColor)))flags.add('h')
   if((!pasting&&tag==='b')||(pasting&&st.color&&new Set(st.color.match(/\d+/g)?.slice(0,3)).size>1))flags.add('c')
   m.f=[...flags].join('')
   if(tag==='a')m.href=normalUrl(n.getAttribute('href')||'')
   for(const child of n.childNodes)walk(child,m)
   if(block)flush()
  }
  for(const node of root.childNodes)walk(node,{kind:'p',align:'',f:'',href:''})
  flush()
  return {blocks,lost,srcImages}
 }
 function read(){
  return {...model,title:$('subject').value.trim(),summary:$('intro').value.trim(),tag:$('tag').value.trim(),cover:$('cover').value.trim(),link:$('external').value.trim(),blocks:parse(editor).blocks}
 }
 function save(){
  if(!isWriter())return
  dirty=true
  try{
   const old=currentDraft(),draft=read()
   localStorage.setItem(draftKey(),JSON.stringify(draft))
   const kept=new Set(draft.blocks.map(b=>b.url))
   if(old?.blocks)F.discard(old.blocks.filter(b=>!kept.has(b.url)))
   $('draft').textContent='草稿已存到本机'
  }
  catch{$('draft').textContent='无法保存草稿，请勿关闭'}
 }
 const currentDraft=()=>{try{return JSON.parse(localStorage.getItem(draftKey()))}catch{return null}}
 function load(x){
  model={type:x.type,id:x.id||'',edition:x.edition||'',date:x.date||date()}
  ;[x.title,x.summary,x.tag,x.cover,x.link].forEach((v,i)=>$(fields[i]).value=v||'')
  $('tag').placeholder=types[x.type]
  $('externalLabel').firstChild.nodeValue=x.type==='work'?'作品网址':'来源网址'
  $('meta').open=false
  editor.innerHTML=S.render(x.blocks||S.legacy(x.body),'../',true)
  F.hydrate(editor,true)
  $('draft').textContent=x.id?'编辑已发布的'+types[x.type]:'仅保存在当前浏览器'
  $('writerInfo').textContent=''
  $('reset').textContent=mode==='edit'?'放弃修改':'新建'
  savedRange=null;dirty=false
 }
 function change(next,existing){
  if(busy())return
  if(isWriter()&&dirty)save()
  let draft=null
  try{draft=JSON.parse(localStorage.getItem('blinkman.draft.'+next))}catch{}
  if(existing&&draft&&draft.id!==existing.id&&!confirm('将替换这个分类在本机保存的草稿，继续吗？'))return
  mode=next
  $('done').hidden=true
  $('composer').hidden=mode!=='share'
  $('writer').hidden=!isWriter()
  $('manager').hidden=mode!=='manage'
  $('moderation').hidden=mode!=='review'
  if(mode==='review'||location.hash==='#review'){
   history.replaceState(history.state,'',location.pathname+location.search+(mode==='review'?'#review':''))
  }
  document.dispatchEvent(new Event('blink-section'))
  $('sections').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===(mode==='edit'?'manage':mode)))
  $('heading').textContent=titles[mode]
  tell(({post:'直接写作，或粘贴自己的公众号图文。',work:'用一页展示文字、图片、视频和附件。',manage:'编辑或撤下已发布的内容。',review:'审核通过后，评论才会显示在对应帖子下。',share:'粘贴公开链接，配上一句推荐。',edit:'修改卡片文字和配图。'})[mode])
  if(isWriter()){
    const d=currentDraft()
    const restore=d&&(!existing||d.id===existing.id&&confirm('有这条内容的本机草稿，要继续编辑草稿吗？'))
    if(restore){load(d);$('draft').textContent='已恢复本机草稿'}
    else {load(existing||{type:mode});if(existing)save()}
  }
  if(mode==='manage')refresh()
  window.scrollTo(0,0)
 }
 $('sections').onclick=e=>{const next=e.target.closest('[data-mode]')?.dataset.mode;if(next)change(next)}
 $('reset').onclick=()=>{
  if(!confirm('清除当前本机草稿？不影响线上内容。'))return
  F.discard(currentDraft()?.blocks)
  try{localStorage.removeItem(draftKey())}catch{}
  dirty=false
  if(mode==='edit')change('manage');else load({type:mode})
 }
 $('writer').oninput=save
 function keep(){
  const sel=getSelection()
  if(sel.rangeCount&&editor.contains(sel.getRangeAt(0).commonAncestorContainer))savedRange=sel.getRangeAt(0).cloneRange()
 }
 document.addEventListener('selectionchange',keep)
 function restore(){
  editor.focus()
  const sel=getSelection()
  if(!savedRange||!editor.contains(savedRange.commonAncestorContainer)){savedRange=document.createRange();savedRange.selectNodeContents(editor);savedRange.collapse(false)}
  sel.removeAllRanges();sel.addRange(savedRange)
 }
 function insert(html){
  restore()
  if(!document.execCommand('insertHTML',false,html)){
    const range=getSelection().getRangeAt(0);range.deleteContents();range.insertNode(range.createContextualFragment(html))
  }
  keep();save()
 }
 editor.onpaste=e=>{
  e.preventDefault()
  const clip=e.clipboardData
  if(clip.files.length&&!clip.getData('text/html')){addFiles([...clip.files]);return}
  const html=clip.getData('text/html'),plain=clip.getData('text/plain')
  let result={blocks:[],lost:0,srcImages:0}
  if(html){
   const t=document.createElement('template');t.innerHTML=html
   result=parse(t.content,true)
  }
  if(!result.blocks.length&&plain)result.blocks=plain.split(/\r?\n/).filter(s=>s.trim()).map(t=>({kind:'p',runs:[{t}]}))
  if(result.blocks.length)insert(S.render(result.blocks,'../',true))
  $('writerInfo').textContent=(html?'已整理粘贴的图文，请预览核对排版。':'剪贴板仅提供文字，可用工具栏排版。')+(result.srcImages?'识别到 '+result.srcImages+' 张网络图片。':'')+(result.lost||clip.files.length?'部分图片没有公开地址，请另行插入。':'')
 }
 const insertRow=$('insert')
 const drawings={
  image:'M4 3h16v18H4z M4 16l5-5 4 4 3-3 4 4 M15 8h1',
  video:'M3 5h12v14H3z M15 10l6-4v12l-6-4',
  audio:'M9 17V5l11-2v13M9 17a3 3 0 1 1-3-3h3M20 16a3 3 0 1 1-3-3h3',
  file:'M5 2h9l5 5v15H5z M14 2v6h5M9 13h6M9 17h4',
  link:'M10 14l4-4M8 11l-2 2a4 4 0 1 0 5 5l2-2M16 13l2-2a4 4 0 1 0-5-5l-2 2'
 }
 for(const k of Object.keys(drawings)){
  const b=document.createElement(k==='link'?'button':'label')
  b.className='pick'
  b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+drawings[k]+'"/></svg>'+S.names[k]
  if(k==='link')b.onclick=()=>openAsset('link',null)
  else{
   const input=document.createElement('input')
   input.type='file';input.multiple=true;input.setAttribute('aria-label','选择'+S.names[k])
   if(k!=='file')input.accept=k+'/*'
   input.onchange=()=>{const files=[...input.files];input.value='';addFiles(files,k)}
   b.append(input)
  }
  insertRow.append(b)
 }
 async function addFiles(files,kind){
  if(!files.length||!isWriter()||insertRow.inert)return
  keep()
  if(files.some(f=>f.size>50000000)){$('writerInfo').textContent='单个文件不能超过 50 MB，较大的视频请使用链接。';return}
  const info=$('writerInfo')
  info.textContent='正在将文件保存到本机草稿…'
  insertRow.inert=$('sections').inert=$('actions').inert=$('reset').inert=true
  try{
   const blocks=await F.save(files,kind)
   insert(blocks.map(b=>F.element(b)).join('')+'<p><br></p>')
   await F.hydrate(editor,true)
   info.textContent='已插入 '+blocks.length+' 个本机文件。点卡片可编辑或移除。'
  }catch(err){info.textContent=err.message}
  finally{insertRow.inert=$('sections').inert=$('actions').inert=$('reset').inert=false}
 }
 editor.ondragover=e=>e.preventDefault()
 editor.ondrop=e=>{e.preventDefault();addFiles([...e.dataTransfer.files])}
 editor.onclick=e=>{
  if(e.target.closest('a'))e.preventDefault()
  const figure=e.target.closest('figure[data-kind]')
  if(figure)openAsset(figure.dataset.kind,figure)
 }
 $('toolbar').onmousedown=e=>e.preventDefault()
 $('toolbar').onclick=e=>{
  const f=e.target.closest('[data-format]')?.dataset.format
  if(!f)return
  restore()
  const command=(c,v)=>document.execCommand(c,false,v)
  if(f==='line')command('insertHorizontalRule')
  else if(f==='list')command('insertUnorderedList')
  else if(f==='center')command(document.queryCommandState('justifyCenter')?'justifyLeft':'justifyCenter')
  else if(f==='mark')command('hiliteColor','#ffe58a')
  else if(f==='bold'||f==='undo')command(f)
  else command('formatBlock',f)
  keep();save()
 }
 function openAsset(kind,node){
  resourceKind=kind;resourceNode=node
  $('assetTitle').textContent=(node?'编辑':'插入')+S.names[kind]
  const local=F.isLocal(node?.dataset.url)
  $('kindLabel').hidden=!!node
  $('assetKind').value=kind
  $('addressLabel').hidden=local
  $('assetUrl').value=local?'':node?.dataset.url||''
  $('assetText').value=node?.dataset.title||''
  $('assetOk').textContent=node?'更新':'插入'
  $('assetRemove').hidden=!node
  $('assetHelp').textContent=kind==='image'?'使用公开图片直链。发布时会尝试缓存到本站。':'音视频直链可播放，网盘、B 站等页面链接显示为可点击的卡片。'
  if(local)$('assetHelp').textContent='此文件保存在本机。更换时请移除后重新选择。'
  $('asset').showModal()
 }
 $('assetKind').onchange=()=>{resourceKind=$('assetKind').value;$('assetTitle').textContent='插入'+S.names[resourceKind]}
 $('assetCancel').onclick=()=>$('asset').close()
 $('assetRemove').onclick=()=>{resourceNode.remove();F.dispose();$('asset').close();save()}
 $('assetOk').onclick=()=>{
   if(F.isLocal(resourceNode?.dataset.url)){
    const title=$('assetText').value.trim()||S.names[resourceKind]
    resourceNode.dataset.title=title
    resourceNode.querySelector('strong').textContent=title
    $('asset').close();save();return
   }
   const raw=$('assetUrl').value.trim()
   const u=resourceKind==='image'&&raw===resourceNode?.dataset.url?raw:normalUrl(raw)
   if(!u){$('assetHelp').textContent='请检查网址，填写可公开访问的完整链接。';return}
   const code=S.render([{kind:resourceKind,url:u,title:$('assetText').value.trim()}],'../',true)
   $('asset').close()
   if(resourceNode){resourceNode.outerHTML=code;save()}
   else insert(code+'<p><br></p>')
 }

 function input(mode,x){
  return {mode,entry:JSON.stringify(x)}
 }
 function validate(x){
  if(!x.title||!x.blocks.some(b=>b.kind!=='hr'))return '请填写标题并添加正文或资源。'
  if(x.blocks.length>600)return '最多 600 个段落，请分篇发布。'
  if(x.link&&!normalUrl(x.link))return '请检查来源或作品网址。'
  if(x.cover&&!S.pic(x.cover)&&!['desk','palette'].includes(x.cover))return '请检查封面网址。'
  const images=new Set([x.cover,...x.blocks.filter(b=>b.kind==='image').map(b=>b.url)].filter(u=>S.url(u)||F.isLocal(u)))
  if(images.size>18)return '每篇最多 18 张网络图片，请分篇发布。'
  if(new TextEncoder().encode(JSON.stringify(input('保存创作',x))).length+160*x.blocks.filter(b=>F.isLocal(b.url)).length>62000)return '内容较长，请拆分后发布。本机已保留草稿。'
  return ''
 }
 function proof(){
  const x=read(),err=validate(x)
  if(err){$('writerInfo').textContent=err;return}
  save()
  preview=x
  $('sample').innerHTML=S.page({...x,tag:x.tag||types[x.type]},'../')
  $('checkInfo').textContent=(x.id?'将更新已有内容。':'将公开发布到「'+types[x.type]+'」。')+'请检查图片和外链权限，仓库历史可能保留旧版本。'
  $('publishNow').textContent=connected()?'确认发布':'连接后发布'
  const n=x.blocks.filter(b=>F.isLocal(b.url)).length
  if(n)$('checkInfo').textContent='确认后会上传 '+n+' 个文件，获得网址的人都能访问。请先检查隐私和定位信息。'
  $('uploadStatus').textContent=''
  $('proof').showModal()
  F.hydrate($('sample'))
  $('proof').scrollTop=0
 }
 $('preview').onclick=proof
 $('submitStory').onclick=proof
 $('continue').onclick=()=>$('proof').close()
 $('proof').onclose=()=>{$('sample').replaceChildren();F.dispose()}
 let uploading=false
 $('proof').oncancel=e=>{if(uploading)e.preventDefault()}
 $('publishNow').onclick=async()=>{
   if(!preview||busy()||uploading)return
   if(!connected()){$('proof').close();panel(true);window.scrollTo(0,0);return}
   const local=preview.blocks.some(b=>F.isLocal(b.url))
   uploading=true
   $('publishNow').disabled=$('continue').disabled=true
   const report=text=>$('uploadStatus').textContent=text
   try{
    if(local&&!await U.ensure()){
     report('请先登录站主账号，再确认发布。')
     return
    }
    const doc=await F.prepare(preview,U.upload,report)
    const error=validate(doc)
    if(error)throw Error(error)
    queued={key:draftKey(),text:JSON.stringify(preview)}
    $('proof').close()
    await dispatch(input('保存创作',doc))
   }catch(err){report((err.message||'上传失败')+' 草稿已保留，尚未提交发布。')}
   finally{uploading=false;$('publishNow').disabled=$('continue').disabled=false}
 }

 async function refresh(){
  $('entries').replaceChildren();$('stat').textContent='正在读取站点…'
  try{
   const r=await fetch('../content.js',{cache:'no-store',credentials:'omit'})
   if(!r.ok)throw Error()
   const data=await r.text()
   items=JSON.parse(data.slice(data.indexOf('=')+1).trim().replace(/;$/,'')).sort((a,b)=>b.date.localeCompare(a.date))
   listing()
  }catch{$('stat').textContent='未能读取已发布内容，请重新打开管理页。'}
 }
 function listing(){
  const q=$('filter').value.trim().toLowerCase()
  const entries=items.filter(x=>(by==='all'||x.type===by)&&[x.title,x.tag,x.body,x.summary].join(' ').toLowerCase().includes(q))
  $('stat').textContent='已发布 '+entries.length+' 项'
  $('kinds').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.kind===by))
  $('entries').innerHTML=entries.map(x=>'<article data-id="'+S.esc(x.id)+'"><small>'+types[x.type]+' · '+S.esc(x.date)+'</small><h3>'+S.esc(x.title)+'</h3><div class="row"><a href="../#item/'+encodeURIComponent(x.id)+'" target="_blank" rel="noopener">查看 ↗</a><button data-op="edit">编辑</button><button data-op="remove">撤下</button></div></article>').join('')
 }
 $('filter').oninput=listing
 $('kinds').onclick=e=>{if(e.target.dataset.kind){by=e.target.dataset.kind;listing()}}
 $('entries').onclick=async e=>{
   const op=e.target.dataset.op
   if(!op||busy())return
   const x=items.find(v=>v.id===e.target.closest('article').dataset.id)
   if(op==='edit'){change(x.type==='share'?'edit':x.type,x);return}
   if(!connected()){panel(true);window.scrollTo(0,0);return}
   if(!confirm('从网站撤下《'+x.title+'》？这不会清空仓库历史或外部存储。'))return
   queued=null
   await dispatch(input('撤下内容',{id:x.id,edition:x.edition||''}))
 }
 return {
   lock(flag){
    $('writer').inert=$('manager').inert=$('sections').inert=flag
    if(flag&&mode!=='share')tell('正在提交…')
   },
   sent(){
    if(mode==='share')queued=null
    $('writer').hidden=$('manager').hidden=true
    $('again').textContent=mode==='share'?'再分享一条':'返回管理'
    dirty=false
   },
   finished(ok){
    if(!ok){tell('发布未完成，请在管理里核对，草稿仍保存在本机。',true);return}
    tell('已更新网站。')
    if(queued){
     try{if(localStorage.getItem(queued.key)===queued.text){localStorage.removeItem(queued.key);F.discard(JSON.parse(queued.text).blocks)}}catch{}
    }
    queued=null
   },
   again(){change(mode==='share'?'share':'manage')}
 }
}
