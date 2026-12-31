'use strict'
window.BlinkPrivacy=(()=>{
 const MAX=50_000_000
 function timeout(job,ms,message){
  let timer
  return Promise.race([job,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer))
 }
 function make(blob,name){
  if(!blob?.size||blob.size>MAX)throw Error('处理后的文件过大或无效，请选择小于 50 MB 的文件。')
  return new File([blob],name,{type:blob.type,lastModified:0})
 }
 async function bitmap(file){
  const header=new TextDecoder('latin1').decode(await file.slice(0,32).arrayBuffer())
  const heif=/^(heic|heix|heis|hevc|hevx|mif1|msf1)/.test(header.slice(8))||/\.hei[cf]$/i.test(file.name)
  if(typeof createImageBitmap==='function'){
   try{return await createImageBitmap(file,{imageOrientation:'from-image'})}catch{}
  }
  if(heif){
   const {heicTo}=await import('./heic-to.js?v=1.6.7')
   return timeout(heicTo({blob:file,type:'bitmap'}),90000,'解码 HEIC 超时，请换成 JPEG 后重试。')
  }
  const url=URL.createObjectURL(file),img=new Image()
  try{img.src=url;await img.decode();return img}
  finally{URL.revokeObjectURL(url)}
 }
 async function photo(file){
  let source
  const canvas=document.createElement('canvas')
  try{
   source=await bitmap(file)
   const w=source.width,h=source.height
   if(!w||!h||w*h>90000000)throw Error()
   const scale=Math.min(1,3200/Math.max(w,h),Math.sqrt(8400000/(w*h)))
   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
   const ctx=canvas.getContext('2d')
   ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high'
   ctx.drawImage(source,0,0,canvas.width,canvas.height)
   const alpha=/\.(avif|png|webp|bmp)$/i.test(file.name)||/image\/(png|webp|avif|bmp)/i.test(file.type)
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,alpha?'image/webp':'image/jpeg',0.91))
   const ext={'image/jpeg':'jpg','image/webp':'webp','image/png':'png'}[blob?.type]
   if(!ext)throw Error()
   return make(blob,'image.'+ext)
  }catch{throw Error('无法安全处理这张照片，未上传原图。请导出成 JPEG 或 PNG 后再试。')}
  finally{source?.close?.();canvas.width=canvas.height=1}
 }

 const ascii=(d,i,n)=>String.fromCharCode(...d.subarray(i,i+n))
 const fail=()=>{throw Error('媒体文件内容不完整，已停止处理。')}
 // GIFs may contain EXIF, XMP, comments or extra content after the trailer.
 async function gif(file){
  const d=new Uint8Array(await file.arrayBuffer())
  let i=13+(d[10]&128?3*(2**((d[10]&7)+1)):0),frames=0
  const out=[d.subarray(0,i)]
  while(i<d.length){
   const start=i,k=d[i++]
   if(k===59){
    if(!frames)fail()
    out.push(Uint8Array.of(59))
    return make(new Blob(out,{type:'image/gif'}),'image.gif')
   }
   let keep=false
   if(k===44){
    keep=true;frames++
    const f=d[i+8]
    i+=9+(f&128?3*(2**((f&7)+1)):0)+1
   }else if(k===33){
    const tag=d[i++]
    keep=tag===249&&d[i]===4&&d[i+5]===0||tag===255&&d[i]===11&&['NETSCAPE2.0','ANIMEXTS1.0'].includes(ascii(d,i+1,11))&&d[i+12]===3&&d[i+16]===0
   }else fail()
   while(i<d.length&&d[i]!==0)i+=d[i]+1
   if(i>=d.length)fail()
   i++
   if(keep)out.push(d.subarray(start,i))
  }
  fail()
 }
 async function animatedWebp(file){
  const data=new Uint8Array(await file.arrayBuffer()),v=new DataView(data.buffer)
  const parts=[data.slice(0,12)]
  let size=12,n=0
  for(let i=12;i+8<=data.length;){
   const type=ascii(data,i,4),len=v.getUint32(i+4,true),end=i+8+len+(len&1)
   if(end>data.length)fail()
   if(['VP8X','ANIM','ANMF'].includes(type)){
    const chunk=data.slice(i,end)
    if(type==='VP8X')chunk[8]&=0x12
    if(type==='ANMF')n++
    parts.push(chunk);size+=chunk.length
   }
   i=end
  }
  if(!n)fail()
  new DataView(parts[0].buffer).setUint32(4,size-8,true)
  return make(new Blob(parts,{type:'image/webp'}),'image.webp')
 }
 async function identify(file,guess){
  const d=new Uint8Array(await file.slice(0,80).arrayBuffer()),code=ascii(d,0,d.length)
  if(/^(GIF8[79]a|\x89PNG|\xff\xd8\xff|BM|II\x2a\x00|MM\x00\x2a|RIFF....WEBP)/s.test(code))return 'image'
  if(code.slice(4,8)==='ftyp'){
   if(/^(?:heic|heix|heis|hevc|hevx|mif1|msf1|avif|avis)/.test(code.slice(8)))return 'image'
   if(!/^M4[ABP] /.test(code.slice(8))&&guess!=='audio')return 'video'
  }
  if(/^(\x1a\x45\xdf\xa3|RIFF....AVI )/s.test(code)&&guess!=='audio')return 'video'
  if(/\.(tiff?|dng|raw|cr[23]|orf|nef|arw|jxl|apng)$/i.test(file.name))return 'image'
  if(/\.(m2ts|mts|vob|mpe?g|avi|flv|wmv|ts|3g2|hevc|h264|mxf|ogv|h265)$/i.test(file.name))return 'video'
  return guess
 }
 async function clean(f,kind,progress=()=>{}){
  if(kind==='image'){
   const d=new Uint8Array(await f.slice(0,32).arrayBuffer())
   if(ascii(d,0,3)==='GIF')return gif(f)
   if(ascii(d,8,8)==='WEBPVP8X'&&(d[20]&2))return animatedWebp(f)
   return photo(f)
  }
  if(kind==='video'){
   let blob
   try{
    const {convert}=await import('./video-convert.js?v=media4')
    blob=await convert(f,progress)
   }catch{
    throw Error('本机无法安全转换这个视频，原文件没有上传。请选用 H.264 的 MP4 或 WebM 视频。')
   }
   return make(blob,blob.type==='video/mp4'?'video.mp4':'video.webm')
  }
  return f
 }
 function isConverted(f,kind){
  const formats={'image/jpeg':'image.jpg','image/png':'image.png','image/webp':'image.webp','image/gif':'image.gif','video/mp4':'video.mp4','video/webm':'video.webm'}
  return f.type.startsWith(kind+'/')&&formats[f.type]===f.name&&f.lastModified===0
 }
 return {photo,identify,clean,isConverted}
})()
