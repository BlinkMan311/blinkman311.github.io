'use strict'
// Only explicit loads. Documents and third-party model links remain ordinary downloads.
window.BlinkModels=(()=>{
 const active=new Map(),local=new WeakMap()
 const allowed='https://'+window.BlinkStorageConfig.ref+'.supabase.co/storage/v1/object/public/blinkman-media/'
 const ext=s=>s.match(/\.(stl|glb)$/i)?.[1].toLowerCase()||''
 const maximum=50000000
 const svg='<svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="m12 2 9 5v10l-9 5-9-5V7zm0 20V12L3 7m9 5 9-5M7.5 4.5l9 5"/></svg>'
 const safe=u=>u.startsWith(allowed)||u.startsWith(location.origin+'/')
 function panel(name,type,u=''){
  const esc=BlinkStory.esc
  return '<section class="bm-model" data-model="'+type+'" data-location="'+esc(u)+'"><div class="bm-model-space"><div class="bm-model-idle">'+svg+'<button type="button" data-mesh="open">查看 3D 模型</button><small>'+type.toUpperCase()+' · 按需加载</small></div></div>'+
   '<div class="bm-model-bar"><strong>'+esc(name||type.toUpperCase()+' 模型')+'</strong>'+
   (u?'<a href="'+esc(u)+'" target="_blank" rel="noreferrer" download>下载原文件 ↗</a>':'')+'</div><div class="bm-model-tools" hidden>'+
   [['out','缩小'],['in','放大'],['reset','复位'],['spin','自动旋转'],['split','拆分'],['wire','线框'],['full','全屏'],['close','收起']].map(([action,t])=>'<button type="button" data-mesh="'+action+'"'+(action==='split'?' hidden':'')+'>'+t+'</button>').join('')+
   '</div><p role="status"></p></section>'
 }
 function render(b,u){
  const kind=ext(new URL(u).pathname)
  return kind&&safe(u)?panel(b.title,kind,u):''
 }
 function attach(target,file,title){
  const type=ext(file.name)
  if(!type)return false
  target.innerHTML=panel(title||file.name,type)
  local.set(target.firstElementChild,file)
  return true
 }
 function demo(){
  return '<details class="bm-local-model"><summary>本机预览 3D 模型</summary><p>选择 STL 或自包含 GLB，文件只在当前页面读取，不会上传。单个文件最多 50 MB。</p><label>选择模型文件<input type="file" accept=".glb,.stl" aria-label="本机选择 3D 模型"></label><div></div></details>'
 }
 function inspect(data,type){
  const dv=new DataView(data)
  const fail=msg=>{throw Error(msg)}
  if(data.byteLength<24||data.byteLength>maximum)fail('文件大小无效，请选择 50 MB 以内的模型。')
  if(type==='stl'){
   if(data.byteLength>=84&&dv.getUint32(80,true)*50+84===data.byteLength)return
   if(!/^\s*solid/i.test(new TextDecoder().decode(data.slice(0,80)))||data.byteLength>16000000)fail('请使用二进制 STL 或较小的文本 STL。')
   return
  }
  const size=dv.getUint32(12,true)
  if(dv.getUint32(0,true)!==0x46546c67||dv.getUint32(4,true)!==2||dv.getUint32(8,true)!==data.byteLength||dv.getUint32(16,true)!==0x4e4f534a||size>data.byteLength-20||size>6000000)fail('请选择有效的 GLB 2.0 文件。')
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,size)))
  if((doc.buffers||[]).some(x=>x.uri!=null)||(doc.images||[]).some(x=>x.uri!=null||!/^image\/(png|jpe?g|webp)$/.test(x.mimeType)))fail('请将贴图和资源打包进一个 GLB 文件。')
  if(doc.extensionsUsed?.some(v=>/draco|meshopt|basisu|gpu_instancing/i.test(v)))fail('暂不支持这个压缩或实例化扩展，请导出标准 GLB。')
  if(doc.nodes?.length>6000||doc.images?.length>48||doc.accessors?.some(x=>x.count>6000000)||doc.accessors?.reduce((t,x)=>t+x.count,0)>24000000)fail('模型较复杂，请先降低网格或贴图数量。')
 }
 async function bytes(el,signal){
  if(local.has(el))return local.get(el).arrayBuffer()
  if(!safe(el.dataset.location))throw Error()
  const r=await fetch(el.dataset.location,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal})
  if(!r.ok||Number(r.headers.get('content-length'))>maximum)throw Error('无法读取模型，请检查链接或文件大小。')
  const reader=r.body.getReader(),parts=[]
  let n=0
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   n+=value.byteLength
   if(n>maximum){await reader.cancel();throw Error('模型超过 50 MB。')}
   parts.push(value)
  }
  return new Blob(parts).arrayBuffer()
 }
 function dispose(object){
  const textures=new Set(),materials=new Set(),geometries=new Set()
  object?.traverse(obj=>{
   if(obj.geometry)geometries.add(obj.geometry)
   if(obj.material)for(const m of [obj.material].flat())materials.add(m)
  })
  for(const g of geometries)g.dispose()
  for(const m of materials){
   for(const v of Object.values(m))if(v?.isTexture)textures.add(v)
   m.dispose()
  }
  for(const t of textures){t.image?.close?.();t.dispose()}
 }
 function close(el,message=''){
  active.get(el)?.stop()
  active.delete(el)
  el.classList.remove('bm-wide','bm-in-view')
  if(document.fullscreenElement===el)document.exitFullscreen().catch(()=>{})
  el.querySelector('.bm-model-idle').hidden=false
  el.querySelector('.bm-model-tools').hidden=true
  el.querySelector('[data-mesh=split]').hidden=true
  el.querySelector('[role=status]').textContent=message
 }
 async function open(el){
  if(active.has(el))return
  for(const other of active.keys())close(other)
  const status=el.querySelector('[role=status]'),space=el.querySelector('.bm-model-space')
  const controller=new AbortController()
  let renderer,scene,controls,observer,visible,raf=0,frameRef,live=true,shown=true
  const entry={stop(){
   live=false;controller.abort();observer?.disconnect();visible?.disconnect();cancelAnimationFrame(raf)
   controls?.dispose();dispose(scene)
   renderer?.dispose();renderer?.forceContextLoss?.();renderer?.domElement.remove()
  }}
  active.set(el,entry)
  const timeout=setTimeout(()=>controller.abort(),45000)
  status.textContent='加载模型中…'
  try{
   const [T,data]=await Promise.all([import('/mesh.min.js?v=six1'),bytes(el,controller.signal)])
   if(!live)return
   inspect(data,el.dataset.model)
   let object,associations,clips=[]
   if(el.dataset.model==='stl'){
    const geo=new T.STLLoader().parse(data)
    if(!geo.attributes.position?.count)throw Error('STL 中没有可显示的三角面。')
    geo.computeVertexNormals()
    const tint=document.documentElement.dataset.palette==='hot'?0xe37357:0x6794ef
    const colored=Boolean(geo.hasColors&&geo.attributes.color)
    object=new T.Mesh(geo,new T.MeshStandardMaterial({color:colored?0xffffff:tint,vertexColors:colored,roughness:.47,metalness:.15,side:T.DoubleSide}))
    object.rotation.x=-Math.PI/2
   }else{
    const manager=new T.LoadingManager()
    manager.setURLModifier(url=>{
     if(!url.startsWith('blob:'))throw Error('为保护隐私，已停止读取外部模型资源。')
     return url
    })
    const result=await new T.GLTFLoader(manager).parseAsync(data,'')
    object=result.scene;clips=result.animations;associations=result.parser.associations
   }
   if(!live){dispose(object);return}
   scene=new T.Scene()
   const group=new T.Group()
   group.add(object);scene.add(group)
   const bounds=new T.Box3().setFromObject(object),center=bounds.getCenter(new T.Vector3()),length=bounds.getSize(new T.Vector3()).length()
   if(!Number.isFinite(length)||length<=0)throw Error('模型尺寸无效。')
   group.scale.setScalar(2/length);group.position.copy(center).multiplyScalar(-2/length)
   scene.add(new T.HemisphereLight(0xffffff,0x9dabce,2.05))
   const key=new T.DirectionalLight(0xfff5ec,2.8),rim=new T.DirectionalLight(0xceebff,2.3)
   key.position.set(4,6,4);rim.position.set(-4,3,-4);scene.add(key,rim)
   const camera=new T.PerspectiveCamera(38,1,.01,150)
   renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'})
   renderer.setPixelRatio(Math.min(2,devicePixelRatio||1))
   const canvas=renderer.domElement
   canvas.tabIndex=0;canvas.setAttribute('aria-label','模型画布，拖动旋转，滚轮或双指缩放')
   el.querySelector('.bm-model-idle').hidden=true
   el.querySelector('.bm-model-tools').hidden=false
   space.append(canvas)
   controls=new T.OrbitControls(camera,canvas)
   controls.minDistance=.35;controls.maxDistance=12;controls.autoRotateSpeed=1.2
   let mixer=null,assembly=null
   if(clips.length){
    mixer=new T.AnimationMixer(object)
    mixer.clipAction(clips[0]).play()
   }
   function request(){if(live&&shown&&!raf)raf=requestAnimationFrame(draw)}
   function draw(now){
    raf=0
    if(!live||!shown)return
    const dt=Math.max(0,Math.min(.065,(now-(frameRef||now))/1000))
    frameRef=now
    if(controls.autoRotate)controls.update(dt)
    if(mixer&&!assembly?.active)mixer.update(dt)
    assembly?.update(dt)
    renderer.render(scene,camera)
    if(assembly?.moving||controls.autoRotate||(mixer&&!assembly?.active))request()
   }
   const btn=k=>el.querySelector('[data-mesh="'+k+'"]')
   const help='拖动旋转 · 双指或滚轮缩放 · 双指拖动平移'
   const split=btn('split')
   function syncButton(){
    split.hidden=!assembly
    split.textContent=assembly?.open?'装配':'拆分'
    split.setAttribute('aria-pressed',String(Boolean(assembly?.open)))
    status.textContent=assembly?(assembly.open?'已拆分 '+assembly.count+' 个零件':'共 '+assembly.count+' 个零件')+' · 拖动旋转 · 双指或滚轮缩放':help
   }
   function reset(){
    assembly?.reset();syncButton()
    camera.position.set(1.72,1.34,2.7).multiplyScalar(Math.max(1,1/camera.aspect))
    controls.target.set(0,0,0)
    controls.autoRotate=false;btn('spin').setAttribute('aria-pressed','false')
    controls.update();request()
   }
   function size(){
    const width=space.clientWidth,height=space.clientHeight
    if(!width||!height)return
    camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height,false);request()
   }
   size();reset()
   observer=new ResizeObserver(size);observer.observe(space)
   visible=new IntersectionObserver(([i])=>{
    if(!live)return
    shown=i.isIntersecting
    el.classList.toggle('bm-in-view',shown)
    if(shown)request()
   })
   visible.observe(el)
   controls.addEventListener('change',request)
   canvas.addEventListener('webglcontextlost',()=>{if(live)close(el,'图形设备暂停，请重新加载。')})
   let wire=false
   btn('wire').setAttribute('aria-pressed','false')
   entry.action=async key=>{
    if(key==='reset')reset()
    if(key==='split'&&assembly){
     try{assembly.toggle(matchMedia('(prefers-reduced-motion: reduce)').matches)}
     catch{assembly.reset();assembly=null;syncButton();status.textContent='当前模型无法拆分。'+help;request();return}
     frameRef=performance.now()
     syncButton()
    }
    if(key==='spin'){controls.autoRotate=!controls.autoRotate;btn('spin').setAttribute('aria-pressed',String(controls.autoRotate))}
    if(key==='wire'){
     wire=!wire
     object.traverse(o=>{if(o.isMesh)for(const m of [o.material].flat())m.wireframe=wire})
     btn('wire').setAttribute('aria-pressed',String(wire))
    }
    if(key==='in'||key==='out'){
     const v=camera.position.clone().sub(controls.target).multiplyScalar(key==='in'?.8:1.25)
     camera.position.copy(controls.target).add(v);controls.update()
    }
    if(key==='full'){
     if(document.fullscreenElement===el)await document.exitFullscreen()
     else if(el.classList.contains('bm-wide'))el.classList.remove('bm-wide')
     else try{await el.requestFullscreen()}catch{el.classList.add('bm-wide')}
     btn('full').textContent=el.classList.contains('bm-wide')||document.fullscreenElement===el?'退出全屏':'全屏'
    }
    request()
   }
   // Keep ordinary viewing available while detecting disconnected solids.
   import('/assembly.js?v=parts1').then(async ({prepareAssembly})=>{
    if(!live)return
    const parts=await prepareAssembly(T,scene,object,associations,controller.signal)
    if(live&&parts){assembly=parts;syncButton()}
   }).catch(()=>{if(live)status.textContent='当前模型无法拆分。'+help})
  }catch(error){
   if(live)close(el,/^[\u3400-\u9fff]/.test(error.message)?error.message:'无法预览，请检查文件格式和设备的 WebGL 支持。仍可下载原文件。')
  }finally{clearTimeout(timeout)}
 }
 document.addEventListener('fullscreenchange',()=>{
  for(const el of active.keys())el.querySelector('[data-mesh=full]').textContent=document.fullscreenElement===el?'退出全屏':'全屏'
 })
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return
  for(const el of active.keys())if(el.classList.contains('bm-wide')){e.preventDefault();el.classList.remove('bm-wide');el.querySelector('[data-mesh=full]').textContent='全屏'}
 })
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-mesh]'),el=b?.closest('.bm-model')
  if(!el)return
  if(b.dataset.mesh==='open')open(el)
  else if(b.dataset.mesh==='close')close(el)
  else active.get(el)?.action?.(b.dataset.mesh)
 })
 document.addEventListener('change',e=>{
  if(!e.target.matches?.('.bm-local-model input'))return
  const file=e.target.files[0],host=e.target.closest('details').querySelector('div')
  e.target.value=''
  if(!file)return
  if(file.size>maximum||!attach(host,file))host.textContent='请选择不超过 50 MB 的 STL 或自包含 GLB。'
  else open(host.firstElementChild)
 })
 new MutationObserver(()=>{for(const el of active.keys())if(!el.isConnected)close(el)}).observe(document.body,{subtree:true,childList:true})
 document.addEventListener('toggle',e=>{if(e.target.matches?.('.bm-local-model')&&!e.target.open){for(const el of active.keys())if(e.target.contains(el))close(el)}},true)
 return {render,attach,demo,inspect}
})()

