'use strict'
// One cover control shared by the writer, quick share and published-item manager.
window.coverPicker=(id,change=()=>{})=>{
 const wrap=document.getElementById(id)
 const F=window.BlinkFiles,S=window.BlinkStory
 const writer=id==='writerCover',quick=id==='quickCover'
 wrap.className='cover-choice'
 wrap.innerHTML='<div class="cover-line"><div class="cover-pic"><img alt="列表封面预览" referrerpolicy="no-referrer" hidden><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m3 16 6-6 5 5 3-3 4 4"/><circle cx="16.5" cy="8.5" r="1"/></svg></div>'+
  '<div><strong>列表封面</strong><small role="status"></small></div></div>'+
  '<div class="cover-tools"><label class="cover-file">选择图片<input type="file" accept="image/*,.heic,.heif" aria-label="选择封面图片"></label>'+
  '<button type="button" data-cover="url" aria-expanded="false">图片网址</button><button type="button" data-cover="auto">恢复自动</button></div>'+
  '<input '+(writer?'id="cover" ':'')+'type="url" maxlength="4096" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://…" aria-label="封面图片地址" hidden>'+
  '<select aria-label="选择正文图片作封面" hidden></select><span class="cover-error" role="alert"></span>'
 const $=sel=>wrap.querySelector(sel)
 const select=$('select'),message=$('small'),image=$('img'),input=$('input[type=url]'),file=$('input[type=file]'),error=$('.cover-error'),link=$('[data-cover=url]')
 let value='',pictures=[],source='',object='',token=0,pending=false,own='',acceptOld='',share=null,automatic=[]
 function release(except=''){
  if(own&&own!==except&&!pictures.includes(own))F.discard([{url:own}])
  own=''
 }
 function revoke(){if(object)URL.revokeObjectURL(object);object=''}
 function paint(){
  const index=pictures.indexOf(value),choices=value?[value]:automatic,next=choices[0]||''
  const stored=value===acceptOld&&['desk','palette'].includes(value)
  message.textContent=value?(index>=0?'正文第 '+(index+1)+' 张':F.isLocal(value)?'自选图片 · 已在本机处理':stored?'保留当前封面':'使用自选图片'):
   quick?'发布时优先读取原帖封面，其次尝试视频预览图和正文图片':next?(share?'自动选择原帖封面或配图':'自动使用正文首图'):'无图时只显示标题'
  select.value=index<0?'':String(index)
  $('[data-cover=auto]').disabled=!value&&!input.value
  const key=JSON.stringify([!!value,choices])
  if(source===key)return
  source=key;revoke()
  const stamp=++token
  image.onload=image.onerror=null
  image.hidden=true;image.removeAttribute('src')
  if(!next||stored)return
  async function tryImage(i){
   if(stamp!==token)return
   revoke()
   const candidate=choices[i]
   if(!candidate){message.textContent=value?'暂时无法预览，请检查图片地址':'未找到合适的封面，只显示标题';return}
   try{
    let src=S.pic(candidate,'../')
    if(F.isLocal(candidate)){
     const f=await F.get(candidate)
     if(stamp!==token)return
     if(!f)throw Error()
     src=object=URL.createObjectURL(f)
    }
    if(!src)throw Error()
    image.onload=()=>{
     if(stamp!==token)return
     if(share&&!value&&!S.usableCover(image)){tryImage(i+1);return}
     image.hidden=false
    }
    image.onerror=()=>tryImage(i+1)
    image.src=src
   }catch{tryImage(i+1)}
  }
  tryImage(0)
 }
 function update(blocks,link=share?.link){
  const list=blocks.filter(b=>b.kind==='image'&&b.url).map(b=>b.url)
  automatic=share?S.shareCovers({...(link===share.link?share:{}),blocks}):list.slice(0,1)
  if(list.length!==pictures.length||list.some((v,i)=>v!==pictures[i])){
   pictures=list
   select.replaceChildren(new Option('从正文中选择图片',''))
   blocks.filter(b=>b.kind==='image'&&b.url).forEach((b,i)=>select.add(new Option('第 '+(i+1)+' 张'+(b.title?' · '+b.title.slice(0,24):''),String(i))))
  }
  select.hidden=!pictures.length
  paint()
 }
 function field(on){input.hidden=!on;link.setAttribute('aria-expanded',String(on))}
 function choose(next,notify=true){
  value=next
  input.value=S.url(next)||''
  field(false);error.textContent=''
  paint()
  if(notify)change()
 }
 function set(item={}){
  if(!writer)release()
  share=item.type==='share'?item:null
  acceptOld=S.coverFor(item)
  value=item.coverMode==='auto'||share&&item.coverMode!=='custom'||!item.cover||!acceptOld?'':item.cover
  const blocks=item.blocks||[...(item.media||[]),...(item.gallery||[])].map(url=>({kind:'image',url}))
  update(blocks)
  choose(value,false)
 }
 input.oninput=()=>{
  const next=input.value.trim()
  if(!writer)release(next)
  value=next;error.textContent='';paint();change()
 }
 link.onclick=()=>{field(input.hidden);if(!input.hidden)input.focus()}
 $('[data-cover=auto]').onclick=()=>{if(!writer)release();choose('')}
 select.onchange=()=>{if(!writer)release();choose(pictures[Number(select.value)]&&select.value!==''?pictures[Number(select.value)]:'')}
 file.onchange=async()=>{
  const f=file.files[0];file.value=''
  if(!f||pending)return
  pending=true;wrap.setAttribute('aria-busy','true')
  error.textContent='正在本机处理封面…'
  try{
   const [b]=await F.save([f],'image')
   if(!writer)release()
   own=b.url;choose(b.url)
  }catch(e){error.textContent=e.message}
  finally{pending=false;wrap.removeAttribute('aria-busy')}
 }
 function options(){
  return {cover:value,coverMode:value?'custom':'auto'}
 }
 function check(){
  if(pending)return '封面仍在本机处理中，请稍候。'
  if(value&&!F.isLocal(value)&&!S.url(value)&&!pictures.includes(value)&&value!==acceptOld)return '请填写可公开访问的封面图片地址。'
  return ''
 }
 set()
 return {set,options,update,check,pending:()=>pending,release:()=>{token++;source='';release();revoke()}}
}
