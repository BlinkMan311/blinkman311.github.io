// Rigid exploded views for Blinkman. Only loaded while inspecting a model.
// Keep the imported hierarchy, material assignments and animation tracks intact.
const yieldTask=()=>globalThis.scheduler?.yield?.()||new Promise(resolve=>setTimeout(resolve,0))
const axes=['y','x','z']

// Preserve explicit objects (including separate instances of one GLB mesh). A
// material boundary inside one glTF node does not imply a separate part.
function objects(model,associations){
 const byNode=new Map()
 let rigged=false
 model.traverseVisible(mesh=>{
  if(!mesh.isMesh||!mesh.geometry.attributes.position?.count)return
  if(mesh.isSkinnedMesh||mesh.isInstancedMesh)rigged=true
  let node=mesh
  while(node&&associations?.get(node)?.nodes==null)node=node.parent
  const key=node||mesh
  if(!byNode.has(key))byNode.set(key,[])
  byNode.get(key).push({mesh,geometry:mesh.geometry})
 })
 return rigged?[]:[...byNode.values()]
}

// Some exporters put separate pieces in different material primitives of
// the SAME node. Only separate these when their bounds are clearly disjoint.
function separatePrimitives(items){
 if(items.length>512)return [items]
 const clusters=[]
 for(const item of items){
  const g=item.geometry
  if(!g.boundingBox)g.computeBoundingBox()
  const bounds=g.boundingBox.clone().applyMatrix4(item.mesh.matrixWorld)
  bounds.expandByScalar(1e-6)
  const cluster={boxes:[bounds],items:[item]}
  for(let i=clusters.length-1;i>=0;i--){
   const other=clusters[i]
   if(!other.boxes.some(box=>box.intersectsBox(bounds)))continue
   cluster.boxes.push(...other.boxes)
   cluster.items.push(...other.items)
   clusters.splice(i,1)
  }
  clusters.push(cluster)
 }
 return clusters.map(c=>c.items)
}

// Non-indexed STL and some CAD exports repeat every vertex. Weld coordinates
// for the connectivity test only; original normals, UV seams and colours survive.
async function components(g,count,signal){
 const pos=g.attributes.position, index=g.index
 const faces=count/3, parent=new Int32Array(faces).fill(-1)
 const find=i=>{
  let k=i
  while(parent[k]>=0)k=parent[k]
  while(i!==k){const next=parent[i];parent[i]=k;i=next}
  return k
 }
 const bounds=g.boundingBox
 const span=Math.max(...axes.map(k=>bounds.max[k]-bounds.min[k]))
 if(!Number.isFinite(span)||span<=0)return
 const unit=1e6/span
 const coord=(a,k)=>Math.round((a-bounds.min[k])*unit)
 // A compact open-addressed table stores one corner per distinct position.
 const mask=2**Math.ceil(Math.log2(Math.min(count,pos.count)*1.4+1))-1
 const seen=new Uint32Array(mask+1)
 const vertex=i=>index?index.getX(i):i
 let last=performance.now(),sets=faces
 for(let i=0;i<count;i++){
  if(!(i&8191)&&performance.now()-last>10){await yieldTask();if(signal.aborted)return;last=performance.now()}
  const v=vertex(i),x=coord(pos.getX(v),'x'),y=coord(pos.getY(v),'y'),z=coord(pos.getZ(v),'z')
  let h=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791))>>>0
  h=Math.imul(h^(h>>>16),0x7feb352d)
  let slot=(h^(h>>>15))&mask
  let probes=0
  while(seen[slot]){
   const old=seen[slot]-1,u=vertex(old)
   if(v===u||(x===coord(pos.getX(u),'x')&&y===coord(pos.getY(u),'y')&&z===coord(pos.getZ(u),'z'))){
    let a=find(Math.floor(i/3)),b=find(Math.floor(old/3))
    if(a!==b){
     if(parent[a]>parent[b])[a,b]=[b,a]
     parent[a]+=parent[b];parent[b]=a;sets--
    }
    break
   }
   if(++probes>512)return
   slot=(slot+1)&mask
  }
  if(!seen[slot])seen[slot]=i+1
 }
 // Very fragmented meshes (e.g. point clouds) should still open normally.
 if(sets<2||sets>512)return
 const parts=new Map()
 for(let i=0;i<faces;i++){
  const root=find(i)
  if(!parts.has(root))parts.set(root,{start:i*3,count:-parent[root]*3,spans:[]})
  const part=parts.get(root)
  if(i===0||find(i-1)!==root)part.spans.push(i*3,3)
  else part.spans[part.spans.length-1]+=3
  if(!(i&8191)&&performance.now()-last>10){await yieldTask();if(signal.aborted)return;last=performance.now()}
 }
 return [...parts.values()]
}

// Share the GPU vertex buffers. Most files have contiguous triangle ranges;
// for interleaved islands only the per-island index needs to be rebuilt.
async function islands(T,source,signal){
 const {mesh,geometry:g}=source
 const p=g.attributes.position,index=g.index,count=index?.count??p.count
 if(count<6||count%3||count>3000000||mesh.morphTargetInfluences||Array.isArray(mesh.material))return
 if(!g.boundingBox)g.computeBoundingBox()
 const solids=g.groups.filter(s=>s.count>0)
 const ranges=solids.length>1&&!index?solids:await components(g,count,signal)
 if(!ranges||ranges.length>512||signal.aborted)return
 const result=[],v=new T.Vector3()
 let last=performance.now()
 for(const range of ranges){
  const part=new g.constructor(),box=new T.Box3()
  for(const [key,attr] of Object.entries(g.attributes))part.setAttribute(key,attr)
  const spans=range.spans||[range.start,range.count]
  const indices=spans.length>2?[]:null
  for(let i=0;i<spans.length;i+=2){
   const stop=spans[i]+spans[i+1]
   for(let j=spans[i];j<stop;j++){
    const id=index?index.getX(j):j
    box.expandByPoint(v.fromBufferAttribute(p,id))
    if(indices)indices.push(id)
    if(!(j&8191)&&performance.now()-last>10){await yieldTask();if(signal.aborted)return;last=performance.now()}
   }
  }
  if(indices)part.setIndex(indices)
  else{part.setIndex(index);part.setDrawRange(range.start,range.count)}
  part.boundingBox=box
  // computeBoundingSphere() would include the vertices of all the other parts.
  if(!g.boundingSphere)g.computeBoundingSphere()
  part.boundingSphere=box.getBoundingSphere(g.boundingSphere.clone())
  result.push([{mesh,geometry:part}])
 }
 return result
}

// Work in normalised world space. Separate the parts radially, then spread
// overlapping boxes (including concentric rings) along the least costly axis.
function arrange(T,parts){
 const all=new T.Box3(),combined=new T.Box3()
 for(const part of parts)all.union(part.box)
 const origin=all.getCenter(new T.Vector3()),radius=all.getSize(new T.Vector3()).length()/2
 if(!Number.isFinite(radius)||radius<=0)throw Error('无法确定零件尺寸。')
 const gap=radius*Math.min(.14,.6/Math.sqrt(parts.length))
 for(const [i,p] of parts.entries()){
  p.start=p.box.getCenter(new T.Vector3())
  p.half=p.box.getSize(new T.Vector3()).multiplyScalar(.5)
  p.weight=1/(gap+p.half.length())
  const dir=p.start.clone().sub(origin)
  if(dir.length()<radius*.01&&parts.length>128){
   const y=1-2*(i+.5)/parts.length,r=Math.sqrt(1-y*y)
   dir.set(r*Math.cos(i*2.4),y,r*Math.sin(i*2.4)).multiplyScalar(radius*.43)
  }
  p.to=p.start.clone().addScaledVector(dir,.86)
  if(dir.length()>radius*.06)p.to.addScaledVector(dir.normalize(),radius*.24)
 }
 // Bound quadratic work for large assemblies.
 if(parts.length<=128)for(let pass=0;pass<18;pass++){
  let moved=false
  for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){
   const a=parts[i],b=parts[j]
   let axis='',cost=Infinity,shift=0
   for(const k of axes){
    const d=b.to[k]-a.to[k],overlap=a.half[k]+b.half[k]+gap-Math.abs(d)
    if(overlap<=1e-6){axis='';break}
    const score=overlap/(.45+Math.min(1,Math.abs(d)/radius*4))
    if(score<cost){cost=score;axis=k;shift=overlap*(d<0?-1:1)}
   }
   if(!axis)continue
   const ratio=a.weight/(a.weight+b.weight)
   a.to[axis]-=shift*ratio;b.to[axis]+=shift*(1-ratio);moved=true
  }
  if(!moved)break
 }
 for(const p of parts){
  p.delta=p.to.clone().sub(p.start)
  combined.union(p.box.clone().translate(p.delta))
 }
 const center=combined.getCenter(new T.Vector3())
 let fit=radius
 for(const p of parts){
  const v=p.to.clone().sub(center)
  for(const k of axes)v[k]=Math.abs(v[k])+p.half[k]
  fit=Math.max(fit,v.length())
 }
 return {center,ratio:Math.max(1,fit)}
}

export async function prepareAssembly(T,scene,model,associations,signal){
 let groups=objects(model,associations)
 if(groups.length===1){
  if(groups[0].length===1)groups=await islands(T,groups[0][0],signal)||groups
  else{scene.updateMatrixWorld(true);groups=separatePrimitives(groups[0])}
 }
 if(signal.aborted||groups.length<2)return null
 const stage=new T.Group(),sources=new Map()
 stage.visible=false
 const parts=groups.map(items=>{
  const root=new T.Group()
  stage.add(root)
  for(const item of items){
   const {mesh,geometry}=item
   if(!geometry.boundingBox)geometry.computeBoundingBox()
   const copy=new T.Mesh(geometry,mesh.material)
   copy.matrixAutoUpdate=false
   if(mesh.morphTargetInfluences)copy.morphTargetInfluences=mesh.morphTargetInfluences
   root.add(copy);item.copy=copy
   sources.set(mesh,mesh.layers.mask)
  }
  return {items,root,box:new T.Box3()}
 })
 scene.add(stage)
 // Use the common CAD axes for tilted assemblies, keeping coaxial parts aligned.
 let frame=model
 while(!frame.isMesh&&frame.children.length===1)frame=frame.children[0]
 let layout,amount=0,target=0
 function begin(){
  // Snapshot after animation and all nested transforms, without modifying the
  // source objects' positions. Intermediate reversals use this same snapshot.
  scene.updateMatrixWorld(true)
  frame.getWorldQuaternion(stage.quaternion).normalize()
  if(!Number.isFinite(stage.quaternion.w))stage.quaternion.identity()
  const inverse=frame.matrixWorld.clone().makeRotationFromQuaternion(stage.quaternion).transpose()
  for(const part of parts){
   part.box.makeEmpty()
   for(const {mesh,geometry,copy} of part.items){
    copy.matrix.multiplyMatrices(inverse,mesh.matrixWorld)
    copy.matrixWorldNeedsUpdate=true
    part.box.union(geometry.boundingBox.clone().applyMatrix4(copy.matrix))
   }
  }
  layout=arrange(T,parts)
  for(const mesh of sources.keys())mesh.layers.mask=0
  stage.visible=true
 }
 function restore(){
  for(const [mesh,mask] of sources)mesh.layers.mask=mask
  stage.visible=false;amount=target=0
 }
 function update(dt){
  if(target===amount)return
  const step=dt/.52
  amount=target?Math.min(1,amount+step):Math.max(0,amount-step)
  if(!amount&&!target){restore();return}
  const t=amount*amount*(3-2*amount)
  const scale=1/(1+(layout.ratio-1)*t)
  stage.scale.setScalar(scale)
  stage.position.copy(layout.center).applyQuaternion(stage.quaternion).multiplyScalar(-scale*t)
  for(const p of parts)p.root.position.copy(p.delta).multiplyScalar(t)
 }
 return {
  count:parts.length,
  get open(){return Boolean(target)},
  get active(){return stage.visible},
  get moving(){return target!==amount},
  toggle(instant){
   if(!stage.visible)begin()
   target=target?0:1
   if(!target&&!amount)restore()
   else if(instant)update(1)
  },
  reset:restore,update
 }
}

