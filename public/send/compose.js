'use strict';
window.startStudio=({dispatch,tell,panel,connected,busy})=>{
 const $=id=>document.getElementById(id), S=window.BlinkStory, editor=$('editor')
 const F=window.BlinkFiles,U=window.BlinkUploads
 const types={post:'文章',work:'作品',share:'分享'},titles={post:'写文章',work:'发布作品',share:'分享新发现',manage:'内容管理',review:'评论审核',data:'数据中心',edit:'编辑分享',reviewShare:'编辑新分享'}
 const fields=['subject','intro','tag','external']
 const cover=coverPicker('writerCover',save),manager=coverPicker('manageCover')
 let coverTarget=null,coverBusy=false,processing=false
 let mode='share',model=null,items=[],by='all',savedRange,resourceNode,resourceKind,preview=null,queued=null,dirty=false
 const isWriter=()=>['post','work','edit','reviewShare'].includes(mode)
 const date=()=>new Date(Date.now()+28800000).toISOString().slice(0,10)
 const draftKey=()=> 'blinkman.draft.'+mode
 function normalUrl(s){
  const raw=s.trim().replace(/^\/\//,'https://')
  const v=S.url(raw)
  if(v&&[...new URL(v).searchParams.keys()].some(k=>/^(access_token|sessionid|authorization|password|secret|api_?key|signature|token|pass_ticket|x-amz-signature)$/i.test(k)))return ''
  if(!v||v.length>4096||/^(?:localhost|127\.|10\.|192\.168\.|0\.|\[)/i.test(new URL(v).hostname))return ''
  return v
 }
 // The native rich-text undo stack can clear a FONT run, but skips MARK
 // and inline backgrounds. In the editor only, reserve one native colour
 // as a highlight token. The stylesheet draws it with the current theme.
 const pen='#ffe58a'
 function editorHTML(blocks){
  return S.render(blocks,'../',true)
   .replaceAll('<mark>','<font color="'+pen+'">').replaceAll('</mark>','</font>')
   .replaceAll('<b>','<b data-bm-accent>')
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
   if(pasting&&['video','audio','iframe'].includes(tag)){
    const ref=normalUrl(n.getAttribute('src')||n.getAttribute('data-src')||n.querySelector('source')?.getAttribute('src')||'')
    if(ref&&(tag!=='iframe'||S.player(ref))){
     flush();blocks.push({kind:tag==='audio'?'audio':'video',url:ref,title:(n.getAttribute('title')||'').slice(0,200)})
    }else lost++
    return
   }
   if(['style','script','iframe','svg','canvas','form','input','button','object','meta','link','noscript','template','audio','video'].includes(tag)||n.hidden||n.style?.display==='none')return
   if(!pasting&&tag==='figure'&&Object.hasOwn(S.names,n.dataset.kind)){
    flush();blocks.push({kind:n.dataset.kind,url:n.dataset.url,title:n.dataset.title||'',...(n.dataset.article?S.wechatPreview(n.dataset):{})});return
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
   const accent=tag==='b'&&n.hasAttribute('data-bm-accent')
   if(!accent&&(['b','strong'].includes(tag)||weight>=600||st.fontWeight==='bold'))flags.add('b')
   if(tag==='i'||tag==='em'||st.fontStyle==='italic')flags.add('i')
   if(tag==='u'||st.textDecoration?.includes('underline'))flags.add('u')
   // The clipboard includes computed page colours, even on plain paragraphs.
   // Keep semantic marks and the editor's own pen, never infer emphasis from a theme.
   if(tag==='mark'||(tag==='font'&&n.getAttribute('color')?.toLowerCase()===pen))flags.add('h')
   if(accent)flags.add('c')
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
  const source=mode==='reviewShare'?{note:$('note').value.trim(),author:$('originalAuthor').value.trim()}:{}
  return {...model,...source,translation:$('translation').value.trim(),title:$('subject').value.trim(),summary:$('intro').value.trim(),tag:$('tag').value.trim(),...cover.options(),link:$('external').value.trim(),blocks:parse(editor).blocks}
 }
 function asPost(x){
  if(!x.reviewedShare)return x
  const {note,...doc}=x
  const paragraphs=doc.blocks.map(b=>(b.runs||[]).map(r=>r.t).join('')).filter(Boolean).join('\n\n')
  if(note&&note!==paragraphs)doc.blocks=[{kind:'quote',runs:[{t:note}]},...doc.blocks]
  doc.summary=Array.from(note||doc.summary||paragraphs||doc.title).slice(0,150).join('')
  doc.author=doc.author||new URL(doc.link).hostname
  doc.tag=doc.tag||'分享'
  return doc
 }
 function save(){
  if(!isWriter())return
  dirty=true
  try{
   const old=currentDraft(),draft=read()
   localStorage.setItem(draftKey(),JSON.stringify(draft))
   const kept=new Set(F.refs(draft).map(b=>b.url))
   if(old?.blocks)F.discard(F.refs(old).filter(b=>!kept.has(b.url)))
   cover.update(draft.blocks,draft.link)
   $('draft').textContent='草稿已存到本机'
  }
  catch{$('draft').textContent='无法保存草稿，请勿关闭'}
 }
 const currentDraft=()=>{try{return JSON.parse(localStorage.getItem(draftKey()))}catch{return null}}
 function load(x){
  model={type:x.type,id:x.id||'',edition:x.edition||'',date:x.date||date()}
  const reviewing=mode==='reviewShare'
  if(reviewing)Object.assign(model,{reviewedShare:true,source:x.source,sourceCovers:x.sourceCovers||[],platform:x.platform})
  $('shareFields').hidden=!reviewing
  $('translation').value=x.translation||''
  $('translationBlock').open=!!x.translation
  $('translationState').textContent=x.translation?'已添加':'选填'
  $('note').value=reviewing?x.note||'':''
  $('originalAuthor').value=reviewing?x.author||'':''
  $('external').readOnly=reviewing
  $('assetKind').querySelector('[value=import]').disabled=reviewing
  $('preview').textContent=reviewing?'返回分享预览':'排版预览'
  $('submitStory').textContent=reviewing?'核对发布':'检查并发布'
  const published=x.type==='share'&&(items.find(i=>i.id===x.id)||window.BLOG?.find(i=>i.id===x.id))
  cover.set(published&&x.link===published.link?{...x,sourceCovers:published.sourceCovers}:x)
  ;[x.title,x.summary,x.tag,x.link].forEach((v,i)=>$(fields[i]).value=v||'')
  $('tag').placeholder=types[x.type]
  $('externalLabel').firstChild.nodeValue=x.type==='work'?'作品网址':'来源网址'
  $('meta').open=reviewing
  let content=x.blocks||S.legacy(x.body)
  if(!x.blocks&&x.type==='share'){
   const player=S.player(x.link)
   const original=x.media||[x.cover,...(x.gallery||[])].filter(src=>src&&!['coast.png','dusk.png','night.png'].includes(src))
   content=[...(player?[{kind:'video',url:x.link,title:''}]:original.map(url=>({kind:'image',url,title:''}))),...content]
   cover.update(content)
  }
  const edge=b=>b&&Object.hasOwn(S.names,b.kind)?'<p><br></p>':''
  // A noneditable attachment at the edge otherwise traps the caret on mobile.
  editor.innerHTML=edge(content[0])+editorHTML(content)+edge(content.at(-1))
  F.hydrate(editor,true)
  $('draft').textContent=x.id?'编辑已发布的'+types[x.type]:'仅保存在当前浏览器'
  $('writerInfo').textContent=''
  $('reset').textContent=mode==='edit'?'放弃修改':reviewing?'放弃草稿':'新建'
  savedRange=null;dirty=false
 }
 function change(next,existing){
  if(busy()||processing||coverBusy)return
  if(cover.pending()){tell('本机仍在处理封面，请稍候。');return}
  if(isWriter()&&dirty)save()
  let draft=null
  try{draft=JSON.parse(localStorage.getItem('blinkman.draft.'+next))}catch{}
  const same=existing&&draft&&(next==='reviewShare'?draft.source===existing.source:draft.id===existing.id)
  if(existing&&draft&&!same&&!confirm('将替换这个分类在本机保存的草稿，继续吗？'))return
  mode=next
  $('done').hidden=true
  $('composer').hidden=mode!=='share'
  $('writer').hidden=!isWriter()
  $('manager').hidden=mode!=='manage'
  $('moderation').hidden=mode!=='review'
  $('insights').hidden=mode!=='data'
  if(['review','data'].includes(mode)||['#review','#data'].includes(location.hash)){
   history.replaceState(history.state,'',location.pathname+location.search+(['review','data'].includes(mode)?'#'+mode:''))
  }
  document.dispatchEvent(new CustomEvent('blink-section',{detail:mode}))
  $('sections').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===(mode==='edit'?'manage':mode==='reviewShare'?'share':mode)))
  $('heading').textContent=titles[mode]
  tell(({post:'直接写作，或粘贴自己的公众号图文。',work:'用一页展示文字、图片、视频和附件。',manage:'编辑已发布的内容，也可单独更换封面。',data:'仅站主可见。按北京时间统计，访客数按浏览器估算。',review:'审核通过后，评论才会显示在对应帖子下。',share:'粘贴公开链接，自动识别封面、标题和正文。确认后才会发布。',edit:'修改卡片文字和配图。',reviewShare:'可更换封面、修改标题和正文。发布时会保留下面的原文地址。'})[mode])
  if(isWriter()){
    const d=currentDraft()
    const restore=d&&(!existing||same&&(mode==='reviewShare'||confirm('有这条内容的本机草稿，要继续编辑草稿吗？')))
    if(restore){load(d);$('draft').textContent='已恢复本机草稿'}
    else {load(existing||{type:mode});if(existing)save()}
  }
  if(mode==='manage')refresh()
  window.scrollTo(0,0)
  return true
 }
 $('sections').onclick=e=>{const next=e.target.closest('[data-mode]')?.dataset.mode;if(next)change(next)}
 $('reset').onclick=()=>{
  if(!confirm('清除当前本机草稿？不影响线上内容。'))return
  F.discard(F.refs(currentDraft()))
  try{localStorage.removeItem(draftKey())}catch{}
  dirty=false
  if(mode==='reviewShare'){$('source').value='';change('share')}
  else if(mode==='edit')change('manage');else load({type:mode})
 }
 $('writer').oninput=e=>{if(!e.target.closest('.cover-choice')&&e.target.type!=='file')save()}
 function keep(){
  const sel=getSelection()
  if(sel.rangeCount&&editor.contains(sel.getRangeAt(0).commonAncestorContainer))savedRange=sel.getRangeAt(0).cloneRange()
 }
 document.addEventListener('selectionchange',keep)
 editor.onkeydown=e=>{
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='a'){
   e.preventDefault()
   const range=document.createRange()
   range.selectNodeContents(editor)
   const sel=getSelection()
   sel.removeAllRanges();sel.addRange(range);keep()
  }
 }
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
  const single=normalUrl(plain.trim())
  if(single&&!/\s/.test(plain.trim())&&!/<(?:img|video|audio)\b/i.test(html)){
   const kind=S.mediaKind(single)||(/\.(zip|rar|pdf|docx?|xlsx?|stl|glb|step|3mf)(?:[?#]|$)/i.test(single)?'file':mode==='reviewShare'?'link':'import')
   insert(S.render([{kind,url:single,title:''}],'../',true)+'<p><br></p>')
   $('writerInfo').textContent=kind==='import'?'发布时导入此网页的正文。请确认有权分享，普通引用请用「链接 → 普通链接」。':kind==='link'?'已作为原文中的普通链接保留。':'已插入外部媒体或文件，内容将从来源站加载。'
   return
  }
  let result={blocks:[],lost:0,srcImages:0}
  if(html){
   const t=document.createElement('template');t.innerHTML=html
   result=parse(t.content,true)
  }
  if(!result.blocks.length&&plain)result.blocks=plain.split(/\r?\n/).filter(s=>s.trim()).map(t=>({kind:'p',runs:[{t}]}))
  if(result.blocks.length)insert(editorHTML(result.blocks))
  $('writerInfo').textContent=(html?'已整理粘贴的图文，请预览核对排版。':'剪贴板仅提供文字，可用工具栏排版。')+(result.srcImages?'识别到 '+result.srcImages+' 张网络图片。':'')+(result.lost||clip.files.length?'部分图片没有公开地址，请另行插入。':'')
 }
 const insertRow=$('insert')
 const drawings={
  image:'M4 3h16v18H4z M4 16l5-5 4 4 3-3 4 4 M15 8h1',
  video:'M3 5h12v14H3z M15 10l6-4v12l-6-4',
  model:'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5M12 12v10',
  audio:'M9 17V5l11-2v13M9 17a3 3 0 1 1-3-3h3M20 16a3 3 0 1 1-3-3h3',
  file:'M5 2h9l5 5v15H5z M14 2v6h5M9 13h6M9 17h4',
  link:'M10 14l4-4M8 11l-2 2a4 4 0 1 0 5 5l2-2M16 13l2-2a4 4 0 1 0-5-5l-2 2'
 }
 for(const k of Object.keys(drawings)){
  const b=document.createElement(k==='link'?'button':'label')
  b.className='pick'
  const label=k==='model'?'3D 模型':S.names[k]
  b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+drawings[k]+'"/></svg>'+label
  if(k==='link')b.onclick=()=>openAsset(mode==='reviewShare'?'link':'import',null)
  else{
   const input=document.createElement('input')
   input.type='file';input.multiple=true;input.setAttribute('aria-label','选择'+label)
   if(k==='model')input.accept='.stl,.glb'
   else if(k!=='file')input.accept=k==='image'?'image/*,.heic,.heif':k+'/*'
   input.onchange=()=>{const files=[...input.files];input.value='';addFiles(files,k)}
   b.append(input)
  }
  insertRow.append(b)
 }
 async function addFiles(files,kind){
  if(!files.length||!isWriter()||insertRow.inert)return
  keep()
  if(kind==='model'&&files.some(f=>!/[.](stl|glb)$/i.test(f.name))){$('writerInfo').textContent='请选择 STL 或自包含 GLB 模型。';return}
  if(files.some(f=>f.size>50000000)){$('writerInfo').textContent='单个文件不能超过 50 MB，较大的视频请使用链接。';return}
  const info=$('writerInfo')
  processing=true
  info.textContent='正在本机准备附件…'
  insertRow.inert=$('sections').inert=$('actions').inert=$('reset').inert=true
  try{
   if(kind==='model'){
    for(const f of files)window.BlinkModels.inspect(await f.arrayBuffer(),f.name.split('.').pop().toLowerCase())
    kind='file'
   }
   const blocks=await F.save(files,kind,msg=>info.textContent=msg)
   insert(blocks.map(b=>F.element(b)).join('')+'<p><br></p>')
   await F.hydrate(editor,true)
   info.textContent='已插入 '+blocks.length+' 个文件，尚未上传。'+(blocks.some(b=>['image','video'].includes(b.kind))?'照片和视频已在本机完成处理。':'')
  }catch(err){info.textContent=err.message}
  finally{processing=false;insertRow.inert=$('sections').inert=$('actions').inert=$('reset').inert=false}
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
  else if(f==='mark')command('foreColor',pen)
  else if(f==='clear'){
   const sel=getSelection()
   if(!sel.rangeCount||sel.isCollapsed||!editor.contains(sel.getRangeAt(0).commonAncestorContainer)){
    $('writerInfo').textContent='请先选中要清除格式的文字。'
    return
   }
   const ok=command('removeFormat')
   if(ok)sel.collapseToEnd()
   $('writerInfo').textContent=ok?'已清除选中文字的行内格式，可点「撤销」恢复。':'未能清除格式，请重新选择文字。'
  }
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
  assetHelp(kind)
  if(local)$('assetHelp').textContent='此文件保存在本机。更换时请移除后重新选择。'
  $('asset').showModal()
 }
 function assetHelp(kind){
  $('assetHelp').textContent=kind==='import'?'发布时整理网页正文。只导入有权公开的内容，外站媒体不占用你的存储。':kind==='link'?'保留普通链接，图片和视频直链会自动显示。':'媒体直接从来源站加载。B 站和 YouTube 等支持嵌入的链接可在页面内播放。'
 }
 $('assetKind').onchange=()=>{resourceKind=$('assetKind').value;assetHelp(resourceKind);$('assetTitle').textContent='插入'+S.names[resourceKind]}
 $('assetCancel').onclick=()=>$('asset').close()
 $('assetRemove').onclick=()=>{resourceNode.remove();F.dispose();$('asset').close();save()}
 $('assetOk').onclick=()=>{
   if(F.isLocal(resourceNode?.dataset.url)){
    const title=$('assetText').value.trim()
    resourceNode.dataset.title=title
    resourceNode.querySelector('strong').textContent=title||S.names[resourceKind]
    $('asset').close();save();return
   }
   const raw=$('assetUrl').value.trim()
   const u=resourceKind==='image'&&raw===resourceNode?.dataset.url?raw:normalUrl(raw)
   if(!u){$('assetHelp').textContent='请检查网址，填写可公开访问的完整链接。';return}
   const actual=['import','link'].includes(resourceKind)?S.mediaKind(u)||resourceKind:resourceKind
   const info=resourceNode?.dataset.url===u&&resourceNode.dataset.article?S.wechatPreview(resourceNode.dataset):{}
   const code=S.render([{kind:actual,url:u,title:$('assetText').value.trim(),...info}],'../',true)
   $('asset').close()
   if(resourceNode){resourceNode.outerHTML=code;save()}
   else insert(code+'<p><br></p>')
 }

 $('assistantButton').onclick=()=>window.BlinkStudio?.assist(read(),mode==='reviewShare')
 function input(mode,x){
  return {mode,entry:JSON.stringify(x)}
 }
 const payloadSize=x=>new TextEncoder().encode(JSON.stringify(x)).length
 async function publishData(x){
  const data=input('保存创作',asPost(x))
  const limit=62000-170*F.count(x)
  if(payloadSize(data)<=limit)return data
  if(window.CompressionStream&&payloadSize(data.entry)<990000){
   const stream=new Blob([data.entry]).stream().pipeThrough(new CompressionStream('gzip'))
   const bytes=new Uint8Array(await new Response(stream).arrayBuffer())
   if(bytes.length<46500){
    data.entry='gz1:'+btoa(String.fromCharCode(...bytes))
    if(payloadSize(data)<=limit)return data
   }
  }
  throw Error('内容太长，请删减或拆分后再发布。完整草稿仍保存在本机。')
 }
 function validate(x){
  if(x.translation?.length>45000)return '译文最多 45000 个字符，请分篇发布。'
  if(!x.title||!x.blocks.some(b=>b.kind!=='hr'))return '请填写标题并添加正文或资源。'
  if(x.type!=='share'&&x.blocks.length>600)return '最多 600 个段落，请分篇发布。'
  if(x.type==='share'&&asPost(x).blocks.length>1400)return '分享最多 1400 个段落，请删减后再发布。'
  if(x.reviewedShare&&(!x.link||!normalUrl(x.source)||x.blocks.some(b=>b.kind==='import')))return '请核对来源网址与分享正文。'
  if(x.link&&!normalUrl(x.link))return '请检查来源或作品网址。'
  if(cover.check())return cover.check()
  if(x.cover?.includes('://')&&!normalUrl(x.cover))return '请使用不含授权信息的公开图片网址。'
  if(x.cover&&!F.isLocal(x.cover)&&!S.pic(x.cover)&&!['desk','palette'].includes(x.cover))return '请检查封面网址。'
  if(x.blocks.filter(b=>b.kind==='import').length>4)return '一次最多导入四篇网页。'
  if(x.blocks.some(b=>b.url&&!F.isLocal(b.url)&&!(b.kind==='image'&&S.pic(b.url,'../')&&!b.url.includes('://'))&&!normalUrl(b.url)))return '请检查附件或引用的网址。'
  return ''
 }
 function proof(){
  if(processing)return
  const x=read(),err=validate(x)
  if(err){$('writerInfo').textContent=err;return}
  save()
  preview=x
  if(x.reviewedShare)window.BlinkPreview.paint($('sample'),asPost(x))
  else $('sample').innerHTML=S.page({...x,tag:x.tag||types[x.type]},'../')
  $('checkInfo').textContent=(x.id?'将更新已有内容。':'将公开发布到「'+types[x.type]+'」。')+'请检查图片和外链权限，仓库历史可能保留旧版本。'
  if(x.reviewedShare)$('checkInfo').textContent='确认后将按此版本公开到「首页」和「分享」，不会重新抓取原文。请确认你有权分享。'
  $('publishNow').textContent=connected()?'确认发布':'连接后发布'
  const n=F.count(x)
  if(n)$('checkInfo').textContent+=' 确认后上传 '+n+' 个文件。照片和视频只上传处理后的版本，请先核对画面和声音。'
  if(x.blocks.some(b=>b.kind==='import'))$('checkInfo').textContent+=' 网页会在发布时导入正文，请确认有权分享。'
  $('uploadStatus').textContent=''
  $('proof').showModal()
  if(!x.reviewedShare){F.hydrate($('sample'));window.BlinkStudio?.showTranslation($('sample'),x)}
  $('proof').scrollTop=0
 }
 $('preview').onclick=()=>{
  if(mode!=='reviewShare'){proof();return}
  if(cover.pending()||processing)return
  save()
  if($('draft').textContent.startsWith('无法'))return
  change('share')
 }
 $('submitStory').onclick=proof
 $('continue').onclick=()=>$('proof').close()
 $('proof').onclose=()=>{$('sample').replaceChildren();F.dispose()}
 let uploading=false
 $('proof').oncancel=e=>{if(uploading)e.preventDefault()}
 $('publishNow').onclick=async()=>{
   if(!preview||busy()||uploading)return
   if(!connected()){$('proof').close();panel(true);window.scrollTo(0,0);return}
   const local=F.count(preview)>0
   uploading=true
   $('publishNow').disabled=$('continue').disabled=true
   const report=text=>$('uploadStatus').textContent=text
   try{
    const data=await publishData(preview)
    if(local&&!await U.ensure()){
     report('请先登录站主账号，再确认发布。')
     return
    }
    const doc=await F.prepare(preview,U.upload,report)
    const error=validate(doc)
    if(error)throw Error(error)
    queued={key:draftKey(),text:JSON.stringify(preview)}
    $('proof').close()
    await dispatch(local?await publishData(doc):data)
   }catch(err){report((err.message||'上传失败')+' 草稿已保留，尚未提交发布。')}
   finally{uploading=false;$('publishNow').disabled=$('continue').disabled=false}
 }

 async function refresh(){
  $('entries').replaceChildren();$('stat').textContent='正在读取站点…'
  try{
   const r=await fetch('../content.js?latest='+Date.now(),{cache:'no-store',credentials:'omit'})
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
  $('entries').innerHTML=entries.map(x=>'<article data-id="'+S.esc(x.id)+'"><small>'+types[x.type]+' · '+S.esc(x.date)+'</small><h3>'+S.esc(x.title)+'</h3><div class="row"><a href="../p/'+encodeURIComponent(x.id)+'/" target="_blank" rel="noopener">查看 ↗</a>'+(x.type==='share'&&x.link&&!x.blocks?.length?'<button data-op="complete">补全原文</button>':'')+'<button data-op="cover">封面</button><button data-op="edit">编辑</button><button data-op="remove">撤下</button></div></article>').join('')
 }
 $('filter').oninput=listing
 $('kinds').onclick=e=>{if(e.target.dataset.kind){by=e.target.dataset.kind;listing()}}
 $('entries').onclick=async e=>{
   const op=e.target.dataset.op
   if(!op||busy())return
   const x=items.find(v=>v.id===e.target.closest('article').dataset.id)
   if(!x)return
   if(op==='cover'){openCover(x);return}
   if(op==='edit'){change(x.type==='share'?'edit':x.type,x);return}
   if(!connected()){panel(true);window.scrollTo(0,0);return}
   if(op==='complete'){
    if(!confirm('为《'+x.title+'》导入公开正文？保留原有文字、原帖网址和评论。图片和视频使用外站地址。请确认你有权分享。'))return
    queued=null
    await dispatch(input('保存创作',{id:x.id,edition:x.edition||'',completeShare:true}))
    return
   }
   if(op!=='remove')return
   if(!confirm('从网站撤下《'+x.title+'》？这不会清空仓库历史或外部存储。'))return
   queued=null
   await dispatch(input('撤下内容',{id:x.id,edition:x.edition||''}))
 }
 function openCover(x){
  coverTarget=x
  $('coverPost').textContent=x.title
  $('manageStatus').textContent='只更新列表封面，正文、发布时间和评论保持不变。'
  manager.set(x)
  $('coverDialog').showModal()
 }
 $('cancelCover').onclick=()=>{if(!coverBusy&&!manager.pending())$('coverDialog').close()}
 $('coverDialog').oncancel=e=>{if(coverBusy||manager.pending())e.preventDefault()}
 $('coverDialog').onclose=()=>{manager.release();coverTarget=null}
 async function prepareCover(control,report){
  const why=control.check()
  if(why)throw Error(why)
  const doc=control.options()
  if(F.isLocal(doc.cover)){
   if(!await U.ensure())throw Error('请先登录站主账号。')
   const uploaded=await F.prepare({...doc,blocks:[]},U.upload,report)
   doc.cover=uploaded.cover
  }else if(doc.cover&&doc.cover.includes('://')&&!normalUrl(doc.cover))throw Error('请使用不含授权信息的公开图片网址。')
  return doc
 }
 $('applyCover').onclick=async()=>{
  if(!coverTarget||busy()||coverBusy)return
  if(!connected()){$('coverDialog').close();panel(true);window.scrollTo(0,0);return}
  if(manager.pending()){$('manageStatus').textContent='封面正在处理中，请稍候。';return}
  coverBusy=true
  const target=coverTarget
  const report=text=>$('manageStatus').textContent=text
  $('applyCover').disabled=$('cancelCover').disabled=$('manageCover').inert=true
  try{
   const selected=await prepareCover(manager,report)
   queued=null
   report('正在提交封面…')
   const ok=await dispatch(input('保存创作',{coverOnly:true,id:target.id,edition:target.edition||'',...selected}))
   if(ok)$('coverDialog').close()
   else report('提交未确认，请先在管理列表核对。')
  }catch(err){report(err.message||'封面未上传，请重试。')}
  finally{coverBusy=false;$('applyCover').disabled=$('cancelCover').disabled=$('manageCover').inert=false}
 }
 return {
   asPost,
   openShare(x,check){
    if(x.id){change('edit',x);return}
    if(!change('reviewShare',x))return
    if(check)proof()
   },
   lock(flag){
    $('writer').inert=$('manager').inert=$('sections').inert=flag
    if(flag&&mode!=='share')tell('正在提交…')
   },
   sent(){
    if(mode==='share')queued=null
    $('writer').hidden=$('manager').hidden=true
    $('again').textContent=mode==='reviewShare'?'再分享一条':'返回管理'
    dirty=false
   },
   finished(ok){
    if(!ok){tell('发布未完成，请在管理里核对，草稿仍保存在本机。',true);return}
    tell('已更新网站。')
    if(queued){
     try{if(localStorage.getItem(queued.key)===queued.text){localStorage.removeItem(queued.key);F.discard(F.refs(JSON.parse(queued.text)))}}catch{}
    }
    queued=null
   },
   again(){change(mode==='reviewShare'?'share':'manage')}
 }
}
