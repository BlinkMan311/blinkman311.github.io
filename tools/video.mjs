/* Bundled with Mediabunny 1.66.8 (MPL-2.0). See media-notices.txt. */
import {Input, BlobSource, MP4, QTFF, MATROSKA, WEBM, Output, BufferTarget,
 Mp4OutputFormat, WebMOutputFormat, Conversion} from 'mediabunny'

// Never send the selected file to the network. Only the new AV container is returned.
export async function convert(file,onProgress=()=>{}){
 const input=new Input({source:new BlobSource(file),formats:[MP4,QTFF,WEBM,MATROSKA]})
 try{
  const [video,audio]=await Promise.all([input.getPrimaryVideoTrack(),input.getPrimaryAudioTrack()])
  if(!video)throw Error('missing video')
  const [w,h,seconds,codec,sound]=await Promise.all([video.getDisplayWidth(),video.getDisplayHeight(),input.computeDuration(),video.getCodec(),audio?.getCodec()])
  if(!w||!h||w*h>40000000||!(seconds>0&&seconds<86400))throw Error('invalid video')
  const max=Math.floor(378000000/seconds)-(audio?128000:0)
  const limit=max<900000?854:max<2100000?1280:1920
  const scale=Math.min(1,limit/Math.max(w,h))
  const width=Math.max(2,2*Math.floor(w*scale/2)),height=Math.max(2,2*Math.floor(h*scale/2))
  const bitrate=Math.max(240000,Math.min(max,Math.max(700000,Math.round(width*height*2.85))))
  // Some browsers don't expose hardware audio encoders. Prefer MP4, then WebM.
  const tries=[['avc','aac',true,true],['vp8','opus',true,true]]
  if(codec==='avc'&&(!audio||sound==='aac'))tries.push(['avc','aac',false,false])
  if(['vp8','vp9','av1'].includes(codec)&&(!audio||sound==='opus'))tries.push([codec,'opus',false,false])
  let lastError
  for(const [vc,ac,encV,encA] of tries){
   try{
    const mp4=vc==='avc'
    const output=new Output({format:mp4?new Mp4OutputFormat({fastStart:'in-memory'}):new WebMOutputFormat(),target:new BufferTarget()})
    // Don't copy track titles, languages, device strings, or non-AV tracks.
    for(const key of ['addVideoTrack','addAudioTrack']){
     const add=output[key].bind(output)
     output[key]=(source,meta)=>add(source,{...meta,name:undefined,languageCode:undefined})
    }
    const plan=await Conversion.init({input,output,tracks:'primary',tags:{creationTime:null},
     video:encV?{codec:vc,forceTranscode:true,width,height,fit:'contain',bitrate,allowRotationMetadata:false}:{codec:vc},
     audio:encA?{codec:ac,forceTranscode:true,bitrate:128000,numberOfChannels:2,sampleRate:48000}:{codec:ac}})
    if(!plan.isValid||plan.discardedTracks.some(d=>d.track===video||d.track===audio))continue
    let sent=-1
    plan.onProgress=p=>{const n=Math.min(99,Math.floor(100*p));if(n>sent){sent=n;onProgress(n)}}
    await plan.execute()
    const blob=new Blob([output.target.buffer],{type:mp4?'video/mp4':'video/webm'})
    const check=new Input({source:new BlobSource(blob),formats:[MP4,WEBM]})
    try{
     const v=await check.getPrimaryVideoTrack(),a=await check.getPrimaryAudioTrack()
     if(!v||audio&&!a||Math.abs(await check.computeDuration()-seconds)>Math.max(0.75,seconds*.02))throw Error('incomplete AV output')
     if(await v.getName()||a&&await a.getName())throw Error('unexpected output title')
    }finally{check.dispose()}
    return blob
   }catch(e){lastError=e}
  }
  throw lastError||Error('unsupported codec')
 }finally{input.dispose()}
}
