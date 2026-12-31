'use strict'
window.mountMedia=(()=>{
 const art={
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  prev:'<path d="m15 5-7 7 7 7"/>',next:'<path d="m9 5 7 7-7 7"/>',
  minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14m-7-7v14"/>',
  expand:'<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  pip:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M11 11h8v6h-8z" fill="currentColor"/>',
  back:'<path d="M4 11a8.5 8.5 0 1 0 3-6L4 8m0-5v5h5"/>',
  forward:'<path d="M20 11a8.5 8.5 0 1 1-3-6l3 3m0-5v5h-5"/>'
 }
 const btn=(action,label,text='')=>'<button type="button" data-media="'+action+'" title="'+label+'" aria-label="'+label+'">'+(art[action]?'<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+art[action]+'</svg>':'')+text+'</button>'
 const viewer=document.createElement('dialog')
 viewer.className='bm-viewer'
 viewer.setAttribute('aria-label','图片查看器')
 viewer.innerHTML='<div class="bv-head"><span aria-live="polite"></span>'+btn('close','关闭图片')+'</div>'+
 '<div class="bv-stage"><img draggable="false" alt="" referrerpolicy="no-referrer"><span role="status"></span></div>'+
 '<div class="bv-bottom"><div class="bv-caption"></div><div class="bv-dock">'+btn('prev','上一张')+btn('minus','缩小')+btn('reset','恢复适屏','100%')+btn('plus','放大')+btn('next','下一张')+'</div></div>'
 document.body.append(viewer)
 const get=s=>viewer.querySelector(s),button=k=>get('[data-media="'+k+'"]')
 const stage=get('.bv-stage'),img=get('img'),status=get('[role=status]')
 const points=new Map()
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
 let group=[],index=0,z=1,x=0,y=0,w=0,h=0,gesture,start,tap,opener,wait=0
 function draw(){
  const dx=Math.max(0,(w*z-stage.clientWidth)/2),dy=Math.max(0,(h*z-stage.clientHeight)/2)
  x=clamp(x,-dx,dx);y=clamp(y,-dy,dy)
  img.style.transform='translate(-50%,-50%) translate('+x+'px,'+y+'px) scale('+z+')'
  button('reset').textContent=Math.round(z*100)+'%'
  button('minus').disabled=z<=1;button('plus').disabled=z>=8
  stage.classList.toggle('zoomed',z>1)
 }
 function fit(){
  if(!viewer.open||!img.naturalWidth)return
  const scale=Math.min(stage.clientWidth/img.naturalWidth,stage.clientHeight/img.naturalHeight)
  w=img.naturalWidth*scale;h=img.naturalHeight*scale
  img.style.width=w+'px';img.style.height=h+'px'
  x=y=0;z=1;draw()
 }
 function show(n){
  index=(n+group.length)%group.length
  const source=group[index]
  tap=gesture=start=null;points.clear()
  const caption=source.closest('figure')?.querySelector('figcaption')?.textContent||''
  get('.bv-caption').textContent=caption;get('.bv-head span').textContent=(index+1)+' / '+group.length
  button('prev').hidden=button('next').hidden=group.length<2
  img.alt=source.alt||'图片';img.hidden=true;status.textContent='加载中…'
  img.onload=()=>{status.textContent='';img.hidden=false;fit()}
  img.onerror=()=>{status.textContent='暂时无法载入这张图片。';img.hidden=true}
  img.src=source.currentSrc||source.src
 }
 function open(source){
  if(source.hidden||viewer.open)return
  group=Array.from(source.closest('.inner').querySelectorAll('.bm-inline img:not([hidden])'))
  opener=source;viewer.showModal();document.documentElement.classList.add('bv-open')
  show(group.indexOf(source));button('close').focus({preventScroll:true})
 }
 function point(e){
  const r=stage.getBoundingClientRect()
  return {x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2}
 }
 function zoom(next,at={x:0,y:0},before=at){
  const k=clamp(next,1,8)
  x=at.x-(before.x-x)*k/z;y=at.y-(before.y-y)*k/z;z=k;draw()
 }
 function run(action){
  if(action==='close')viewer.close()
  if(action==='prev')show(index-1)
  if(action==='next')show(index+1)
  if(action==='minus')zoom(z/1.5)
  if(action==='plus')zoom(z*1.5)
  if(action==='reset')fit()
 }
 viewer.onclick=e=>run(e.target.closest('[data-media]')?.dataset.media)
 viewer.onclose=()=>{
  document.documentElement.classList.remove('bv-open')
  points.clear();gesture=start=tap=null;group=[]
  img.onload=img.onerror=null;img.removeAttribute('src')
  if(opener?.isConnected)opener.focus({preventScroll:true})
  opener=null
 }
 window.addEventListener('hashchange',()=>{if(viewer.open)viewer.close()})
 window.addEventListener('resize',()=>{if(viewer.open){cancelAnimationFrame(wait);wait=requestAnimationFrame(fit)}})
 viewer.onkeydown=e=>{
  e.stopPropagation()
  const key={ArrowLeft:'prev',ArrowRight:'next','-':'minus','+':'plus','=':'plus','0':'reset',Escape:'close'}[e.key]
  if(key){e.preventDefault();run(key)}
 }
 stage.addEventListener('wheel',e=>{e.preventDefault();zoom(z*Math.exp(clamp(-e.deltaY*0.003,-.45,.45)),point(e))},{passive:false})
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
 function pair(){
  const [a,b]=points.values()
  return b?{at:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},dist:Math.max(2,distance(a,b))}:null
 }
 stage.onpointerdown=e=>{
  if(e.button!==0||points.size>=2||img.hidden)return
  stage.setPointerCapture(e.pointerId)
  const p=point(e)
  points.set(e.pointerId,p)
  start=points.size===1?{...p,at:performance.now()}:null
  gesture=pair()
  if(gesture)tap=null
 }
 stage.onpointermove=e=>{
  const previous=points.get(e.pointerId)
  if(!previous)return
  const p=point(e);points.set(e.pointerId,p)
  const both=pair()
  if(gesture&&both){zoom(z*both.dist/gesture.dist,both.at,gesture.at);gesture=both}
  else if(z>1){x+=p.x-previous.x;y+=p.y-previous.y;draw()}
 }
 stage.onpointercancel=stage.onlostpointercapture=e=>{
  if(points.delete(e.pointerId)){start=gesture=tap=null}
 }
 stage.onpointerup=e=>{
  if(!points.delete(e.pointerId))return
  gesture=null
  if(!start||points.size)return
  const p=point(e),d=p.x-start.x,now=performance.now()
  if(z===1&&group.length>1&&Math.abs(d)>48&&Math.abs(d)>Math.abs(p.y-start.y)*1.4)show(index+(d<0?1:-1))
  else if(distance(start,p)<9&&now-start.at<450){
   if(tap&&now-tap.at<340&&distance(p,tap)<34){zoom(z>1?1:2.5,p);tap=null}
   else tap={...p,at:now}
  }
  start=null
 }
 function video(v){
  const bar=document.createElement('div')
  bar.className='bm-video-tools'
  bar.innerHTML=btn('back','后退 10 秒','10s')+btn('forward','快进 10 秒','10s')+
   '<select aria-label="播放速度">'+[0.5,0.75,1,1.25,1.5,1.75,2].map(n=>'<option value="'+n+'"'+(n===1?' selected':'')+'>'+(n===1?'倍速':n+'×')+'</option>').join('')+'</select>'+
   (document.pictureInPictureEnabled&&v.requestPictureInPicture?btn('pip','画中画'):'')+btn('expand','全屏播放')
  v.after(bar)
  v.addEventListener('error',()=>bar.hidden=true)
  v.addEventListener('loadeddata',()=>bar.hidden=false)
  if(v.error)bar.hidden=true
  const rate=bar.querySelector('select')
  rate.onchange=()=>{v.playbackRate=Number(rate.value)}
  v.onratechange=()=>rate.value=String(v.playbackRate)
  const seek=d=>{if(isFinite(v.duration))v.currentTime=clamp(v.currentTime+d,0,v.duration)}
  async function action(kind){
   try{
    if(kind==='back')seek(-10)
    if(kind==='forward')seek(10)
    if(kind==='expand'){
     if(document.fullscreenElement)await document.exitFullscreen()
     else if(v.requestFullscreen&&document.fullscreenEnabled)await v.requestFullscreen()
     else if(v.webkitEnterFullscreen)v.webkitEnterFullscreen()
     else if(v.webkitRequestFullscreen)v.webkitRequestFullscreen()
     else throw Error()
    }
    if(kind==='pip'){
     if(document.pictureInPictureElement===v)await document.exitPictureInPicture()
     else await v.requestPictureInPicture()
    }
   }catch{
    const message=v.parentNode.querySelector('.bm-unavailable')
    if(message){message.hidden=false;message.textContent='请先播放视频，再使用播放器内的按钮。';setTimeout(()=>{if(!v.error)message.hidden=true},3800)}
   }
  }
  bar.onclick=e=>action(e.target.closest('button')?.dataset.media)
  v.addEventListener('keydown',e=>{
   if(e.altKey||e.ctrlKey||e.metaKey)return
   if(e.key.toLowerCase()==='f'){e.preventDefault();action('expand')}
   if(e.key.toLowerCase()==='m'){e.preventDefault();v.muted=!v.muted}
  })
 }
 return root=>{
  for(const image of root.querySelectorAll('.bm-inline img')){
   image.tabIndex=0;image.setAttribute('role','button')
   image.setAttribute('aria-label','放大图片 · '+image.alt)
   image.title='点击放大'
   image.onclick=()=>open(image)
   image.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();open(image)}}
  }
  root.querySelectorAll('.bm-inline video').forEach(video)
 }
})()
