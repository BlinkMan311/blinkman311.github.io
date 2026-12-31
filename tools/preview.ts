// Supabase Edge Function "link-preview". Deploy with JWT verification enabled.
// No storage, database writes, client secrets or user cookies on external requests.
import { DOMParser } from 'npm:linkedom@0.18.12'
import ipaddr from 'npm:ipaddr.js@2.2.0'

const SITE='https://blinkman311.github.io'
const LIMIT=6_000_000
const headers={'Access-Control-Allow-Origin':SITE,'Access-Control-Allow-Methods':'POST, OPTIONS',
 'Access-Control-Allow-Headers':'authorization, apikey, content-type','Cache-Control':'no-store',
 'X-Content-Type-Options':'nosniff','Vary':'Origin'}
const agent={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
 'Accept-Language':'zh-CN,zh;q=0.9,en;q=0.6','Accept':'text/html,application/json;q=0.9'}
const fixedHosts=new Set((
 'mp.weixin.qq.com channels.weixin.qq.com v.qq.com news.qq.com b23.tv bili2233.cn api.bilibili.com t.bilibili.com space.bilibili.com '+
 'xhslink.com xiaohongshu.com v.douyin.com v.kuaishou.com zhuanlan.zhihu.com zhihu.link weibo.cn m.weibo.cn '+
 'baijiahao.baidu.com news.163.com m.163.com blog.csdn.net juejin.cn article.bilibili.com '+
 'youtu.be publish.twitter.com publish.x.com mobile.twitter.com mobile.x.com player.vimeo.com '+
 'instagr.am fb.watch fb.com redd.it old.reddit.com vm.tiktok.com vt.tiktok.com lnkd.in bsky.app pin.it t.me telegram.me '+
 'developer.mozilla.org docs.github.com www.nasa.gov science.nasa.gov arxiv.org en.wikipedia.org zh.wikipedia.org'
 ).split(' '))
for(const domain of ('bilibili.com xiaohongshu.com weibo.com zhihu.com douyin.com iesdouyin.com kuaishou.com gifshow.com douban.com toutiao.com toutiao.cn ixigua.com hupu.com sspai.com csdn.net jianshu.com x.com twitter.com youtube.com instagram.com facebook.com threads.net threads.com reddit.com tiktok.com linkedin.com medium.com pinterest.com github.com vimeo.com tumblr.com substack.com mastodon.social discord.com').split(' ')){
 for(const prefix of ['','www.','m.'])fixedHosts.add(prefix+domain)
}
const blocked=/^(?:password|passwd|session|sessionid|access_token|token|api_?key|key|auth|authorization|signature|pass_ticket|secret|x-amz-credential|x-amz-signature|x-goog-signature|id_token|refresh_token|ticket|invite)$/i
const tracking=/^(?:utm_.*|fbclid|gclid|igsh|share_id|share_token|xsec_source|xsec_token|share_source|share_medium|vd_source|spm_id_from)$/i
const gate=/^(?:just a moment|access denied|登录|请登录|请先登录|人机验证|微信公众平台安全验证|环境异常|安全验证|验证中心|访问异常|哔哩哔哩出错|error\b|sign in|log in|captcha|security verification|enable javascript|☹)/i
const short=(s:string,n=100)=>Array.from((s||'').trim()).slice(0,n).join('')
const field=(x:any,k='name'):string=>typeof x==='string'?x.trim():Array.isArray(x)?field(x[0],k):typeof x?.[k]==='string'?x[k].trim():''
type Cause='dns'|'address'|'connection'|'response'|'access'|'format'|'length'|'timeout'|'content'
class ReadFailure extends Error {
 constructor(readonly reason:Cause){super(reason)}
}
export function url(raw:unknown,base?:string):string{
 if(typeof raw!=='string'||!raw.trim()||raw.length>4096||/[\x00-\x20<>"'\\]/.test(raw))return ''
 try{
  const u=new URL(raw,base),h=u.hostname
  if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.port||!h.includes('.')||h.endsWith('.')||
    /^\[|^\d+\.\d+\.\d+\.\d+$|\.(?:localhost|home|local|internal|lan|arpa|onion)$/.test(h)||u.href.length>4096)return ''
  for(const k of u.searchParams.keys())if(blocked.test(k))return ''
  return u.href
 }catch{return ''}
}
function clean(raw:string){
 const u=new URL(raw)
 u.hash=''
 for(const k of [...u.searchParams.keys()]){
  if(tracking.test(k)||(/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname)&&k==='si'))u.searchParams.delete(k)
 }
 if(/(^|\.)(x|twitter)\.com$/.test(u.hostname)&&u.pathname.includes('/status/'))u.search=''
 return u.href
}
function still(raw:unknown,base:string){
 const src=url(raw,base)
 if(!src||/(?:^|[/_.-])(?:avatars?|emoji|profile_images|icons?|favicon|logo|spacer|pixel|tracking|qrcode)(?:[/_.-]|$)|\.(?:mp4|webm|m3u8|mp3|mov|m4a)$/i.test(new URL(src).pathname))return ''
 return src.replace(/^http:/,'https:').split('#')[0]
}
function media(u:string){
 return /\.(?:jpg|jpeg|gif|png|avif|webp|bmp)(?:[?#]|$)/i.test(u)?'image':
  /\.(?:mp4|mov|m4v|webm|ogv)(?:[?#]|$)/i.test(u)?'video':/\.(?:m4a|mp3|wav|aac|ogg|flac|opus)(?:[?#]|$)/i.test(u)?'audio':''
}
function video(u:string){
 const {hostname:h,pathname:path,searchParams:q}=new URL(u)
 const on=(d:string)=>h===d||h.endsWith('.'+d)
 const yt=h==='youtu.be'?path.split('/')[1]:q.get('v')||path.match(/^\/(?:embed|shorts|live)\/([\w-]+)/)?.[1]
 const bili=path.match(/\/video\/(BV\w{10}|av\d+)(?:\/|$)/i)?.[1]||q.get('bvid')
 if(on('bilibili.com')&&bili&&/^(BV\w{10}|av\d+)$/i.test(bili))return {kind:'哔哩哔哩',id:bili}
 if((on('youtube.com')||on('youtube-nocookie.com')||h==='youtu.be')&&yt&&/^[\w-]{11}$/.test(yt))return {kind:'YouTube',id:yt}
 if(on('vimeo.com')&&/^\/(?:video\/)?\d+\/?$/.test(path))return {kind:'Vimeo',id:path}
 if(h==='mp.weixin.qq.com'&&path==='/mp/readtemplate'&&q.get('t')==='pages/video_player_tmpl'&&q.get('action')==='mpvideo'&&/^[\w-]{8,100}$/.test(q.get('vid')||''))return {kind:'微信视频',id:q.get('vid')!}
 if(h==='v.qq.com'&&path==='/txp/iframe/player.html'&&/^[\w-]{8,40}$/.test(q.get('vid')||''))return {kind:'腾讯视频',id:q.get('vid')!}
 return null
}

// For other public HTTPS hosts, resolve once and pin the checked address to the
// connection, keeping the original hostname for TLS. Fail closed if unsupported.
async function pinned(u:URL,signal:AbortSignal){
 let ips:string[]
 try{ips=await Deno.resolveDns(u.hostname,'A',{signal})}
 catch{
  // Some hosted workers expose only the system resolver. Both paths still
  // reject all non-public results and connect to the checked numeric IP.
  signal.throwIfAborted()
  try{
   const {lookup}=await import('node:dns/promises')
   const rows=await lookup(u.hostname,{all:true,family:4})
   ips=rows.map(r=>r.address)
  }catch{throw new ReadFailure('dns')}
 }
 signal.throwIfAborted()
 if(!ips.length)throw new ReadFailure('dns')
 if(ips.some(ip=>ipaddr.parse(ip).range()!=='unicast'))throw new ReadFailure('address')
 const socket=await Deno.connect({hostname:ips[0],port:443,signal})
 let stream:Deno.TcpConn|Deno.TlsConn=socket
 const stop=()=>{try{stream.close()}catch{ /* Already closed by the peer. */ }}
 signal.addEventListener('abort',stop,{once:true})
 try{
  signal.throwIfAborted()
  if(socket.remoteAddr.hostname!==ips[0])throw new ReadFailure('address')
  // Upgrade the very same connection. The original name is used for both
  // SNI and certificate verification, with the runtime's default trust store.
  stream=await Deno.startTls(socket,{hostname:u.hostname,alpnProtocols:['http/1.1']})
  signal.throwIfAborted()
  const fields={Host:u.hostname,...agent,'Accept-Encoding':'identity',Connection:'close'}
  const bytes=new TextEncoder().encode(['GET '+u.pathname+u.search+' HTTP/1.1',
   ...Object.entries(fields).map(([k,v])=>k+': '+v),'',''].join('\r\n'))
  for(let pos=0;pos<bytes.length;){
   const n=await stream.write(bytes.subarray(pos))
   if(!n)throw new ReadFailure('connection')
   pos+=n
  }
  return await readReply(stream)
 }finally{signal.removeEventListener('abort',stop);stop()}
}

// Read one bounded reply on a single-use TLS socket. No cookies, forwarding
// or connection reuse. The caller checks the destination of every redirect.
export async function readReply(input:{read:(buf:Uint8Array)=>Promise<number|null>}){
 const buffer=new Uint8Array(32768),decoder=new TextDecoder('latin1')
 let start=0,end=0,framing=0
 async function more(){
  if(start<end)return true
  end=await input.read(buffer)||0
  start=0
  return end>0
 }
 async function line(){
  let s=''
  while(await more()){
   const nl=buffer.indexOf(10,start)
   const cut=nl<0||nl>=end?end:nl+1
   framing+=cut-start
   if(framing>262144||s.length+cut-start>16384)throw new ReadFailure('length')
   s+=decoder.decode(buffer.subarray(start,cut))
   start=cut
   if(s.endsWith('\r\n'))return s.slice(0,-2)
   if(s.includes('\n'))throw new ReadFailure('response')
  }
  throw new ReadFailure('response')
 }
 let status=0
 const headers=new Headers()
 for(let i=0;i<4;i++){
  const code=(await line()).match(/^HTTP\/1\.[01] (\d{3})(?: |$)/)
  if(!code)throw new ReadFailure('response')
  status=Number(code[1])
  for(let s=await line();s;s=await line()){
   const k=s.indexOf(':')
   if(k<1||framing>65536)throw new ReadFailure('response')
   const name=s.slice(0,k).toLowerCase()
   if(status>=200&&['content-type','content-length','content-encoding','transfer-encoding','location'].includes(name))
    headers.append(name,s.slice(k+1).trim())
  }
  if(status>=200)break
 }
 if(status<200||status>599)throw new ReadFailure('response')
 const type=headers.get('content-type')||''
 if(status!==200||!/html|application\/json/i.test(type))return new Response(null,{status,headers})
 const transfer=headers.get('transfer-encoding')?.toLowerCase()
 const size=headers.get('content-length')
 if(transfer&&(transfer!=='chunked'||size!==null)||size!==null&&!/^\d+$/.test(size))throw new ReadFailure('response')
 if(!/^(?:identity|gzip|deflate)$/i.test(headers.get('content-encoding')||'identity'))throw new ReadFailure('format')
 if(Number(size)>LIMIT)throw new ReadFailure('length')
 let raw=new Uint8Array(size===null?32768:Number(size))
 let total=0
 async function copy(count:number){
  if(count+total>LIMIT)throw new ReadFailure('length')
  while(count>0){
   if(!await more())throw new ReadFailure('response')
   const n=Math.min(end-start,count)
   if(total+n>raw.length){
    const larger=new Uint8Array(Math.min(LIMIT,Math.max(raw.length*2,total+n)))
    larger.set(raw);raw=larger
   }
   raw.set(buffer.subarray(start,start+n),total)
   start+=n;count-=n;total+=n
  }
 }
 if(transfer){
  while(true){
   const n=(await line()).split(';',1)[0].trim()
   if(!/^[a-f0-9]{1,12}$/i.test(n))throw new ReadFailure('response')
   const len=parseInt(n,16)
   if(!len){while(await line()){ /* Ignore trailers. */ }break}
   await copy(len)
   if(await line()!=='')throw new ReadFailure('response')
  }
 }else if(size!==null)await copy(Number(size))
 else while(await more())await copy(end-start)
 raw=raw.subarray(0,total)
 const encoding=headers.get('content-encoding')?.toLowerCase()
 const body=encoding==='gzip'||encoding==='deflate'?new Blob([raw]).stream().pipeThrough(new DecompressionStream(encoding)):raw
 return new Response(body,{status,headers})
}
type Page={link:string,html:string,kind:string}
type Reader=(link:string)=>Promise<Page>
export async function readPage(source:string,signal:AbortSignal):Promise<Page>{
 let target=source
 for(let i=0;i<5;i++){
  if(!url(target))throw Error()
  const u=new URL(target)
  u.protocol='https:'
  if(media(u.href))return {link:u.href,kind:media(u.href),html:''}
  let res:Response
  try{
   res=fixedHosts.has(u.hostname)?
    await fetch(u.href,{headers:agent,credentials:'omit',redirect:'manual',referrerPolicy:'no-referrer',signal}):
    await pinned(u,signal)
  }catch(e){
   if(signal.aborted)throw new ReadFailure('timeout')
   throw e instanceof ReadFailure?e:new ReadFailure('connection')
  }
  try{
   if([301,302,303,307,308].includes(res.status)){
    target=url(res.headers.get('location'),u.href)
    continue
   }
   const type=res.headers.get('content-type')||''
   if([401,403,412,429,451].includes(res.status))throw new ReadFailure('access')
   if(res.status!==200)throw new ReadFailure('response')
   if(/^(image|audio|video)\//.test(type))return {link:u.href,kind:type.split('/')[0],html:''}
   if(!res.body||!/html|application\/json/i.test(type))throw new ReadFailure('format')
   if(Number(res.headers.get('content-length'))>LIMIT)throw new ReadFailure('length')
   const reader=res.body.getReader()
   let html='',size=0
   const dec=new TextDecoder(type.match(/charset=["']?([\w-]+)/i)?.[1]||'utf-8')
   try{
    while(true){
     const {value,done}=await reader.read()
     if(done)break
     if((size+=value.length)>LIMIT)throw new ReadFailure('length')
     html+=dec.decode(value,{stream:true})
    }
   }finally{reader.releaseLock()}
   return {link:u.href,html:html+dec.decode(),kind:''}
  }finally{await res.body?.cancel().catch(()=>{})}
 }
 throw Error()
}

type Run={t:string,f?:string,href?:string}
type Block={kind:string,runs?:Run[],align?:string,url?:string,title?:string,article?:string,poster?:string}
const para=(t:string):Block=>({kind:'p',runs:[{t}]})
const plain=(rows:Block[])=>rows.map(b=>b.runs?.map(r=>r.t).join('')).filter(Boolean).join('\n\n').trim()
function paragraphs(root:any,base:string){
 const blocks:Block[]=[],seen=new Set<string>()
 const wx=new URL(base).hostname==='mp.weixin.qq.com'&&root?.id==='js_content'
 let row:Block|null=null, count=0
 function flush(){
  if(!row?.runs?.length)return
  const rs=row.runs
  rs[0].t=rs[0].t.trimStart()
  rs[rs.length-1].t=rs[rs.length-1].t.trimEnd()
  row.runs=rs.filter(r=>r.t)
  if(row.runs.length)blocks.push(row)
  row=null
 }
 function visit(n:any,kind='p',align='',f='',href='',depth=0){
  if(++count>100000||depth>115||blocks.length>1400)throw Error()
  if(n.nodeType===3){
   const t=kind==='code'?n.data:n.data.replace(/\s+/g,' ')
   if(!row&&!t.trim())return
   if(!row)row={kind,runs:[],...(align?{align}:{})}
   const last=row.runs!.at(-1)
   if(last&&(last.href||'')===href&&(last.f||'')===f)last.t+=t
   else row.runs!.push({t,...(href?{href}:{}),...(f?{f}:{})})
   return
  }
  if(n.nodeType!==1)return
  const tag=n.localName,attr=(k:string):string=>n.getAttribute(k)||''
  if(/^(?:head|script|style|template|noscript|nav|form|footer|button|aside|svg|canvas|object|textarea|input|embed|meta|link|base)$/.test(tag))return
  const css=attr('style').replace(/\s/g,'').toLowerCase()
  if(n.hasAttribute('hidden')||attr('aria-hidden')==='true'||css.includes('display:none')||(!wx&&css.includes('visibility:hidden')))return
  if(/(?:^|[-_ ])(?:ad|advertisement|comments?|share-tools|related-posts|recommended|subscription|post-nav|cookie|author-info|post-footer|toc)(?:[-_ ]|$)/i.test(attr('class')))return
  if(tag==='br'||tag==='hr'){flush();if(tag==='hr')blocks.push({kind:'hr'});return}
  if(['img','video','audio','iframe'].includes(tag)){
   const v=['data-src','data-original','data-actualsrc','data-lazy-src','data-url','src'].map(attr).find(u=>u&&!/^data:/i.test(u))
   const src=url(v||n.querySelector('source')?.getAttribute('src')||attr('srcset').split(',').pop()?.trim().split(' ')[0],base)
   if(!src||seen.has(src)||tag==='iframe'&&!video(src))return
   if(tag==='img'&&(!still(src,base)||['0','1'].includes(attr('width'))||['0','1'].includes(attr('height'))))return
   if(tag==='video'&&/\.(m3u8|mpd)(?:[?#]|$)/i.test(src))return
   seen.add(src);flush()
   const label=short(attr('alt')||attr('title'),200)
   const block:Block={kind:tag==='img'?'image':tag==='iframe'?'video':tag,url:src,
    title:/^(图片|image|视频|video)$/i.test(label)||n.parentNode?.localName==='figure'&&n.parentNode.querySelector('figcaption')?'':label}
   if(wx&&tag==='iframe'&&video(src)?.kind==='微信视频'){
    block.article=base
    let ref=attr('data-cover')
    try{if(/^https?%3A/i.test(ref))ref=decodeURIComponent(ref)}catch{ref=''}
    const poster=still(ref,base)
    if(/^https:\/\/mmbiz\.qpic\.cn\//.test(poster))block.poster=poster
   }
   blocks.push(block);return
  }
  const container=/^(?:p|section|article|div|main|pre|li|ul|ol|tr|td|figure|figcaption|blockquote|h[1-6])$/.test(tag)
  if(container)flush()
  if(tag==='a')href=url(attr('href'),base)
  if(/^h[12]$/.test(tag))kind='h2'
  if(/^h[3-6]$/.test(tag))kind='h3'
  if(tag==='li'||tag==='pre'||tag==='blockquote'||tag==='figcaption')kind=tag==='li'?'li':tag==='pre'?'code':tag==='blockquote'?'quote':'caption'
  if(tag==='b'||tag==='strong'||/font-weight:(bold|[6-9]00)/.test(css))f+='b'
  if(tag==='i'||tag==='em'||css.includes('font-style:italic'))f+='i'
  if(tag==='u')f+='u'
  if(tag==='mark')f+='h'
  f=[...new Set(f)].join('')
  for(const a of ['center','right'])if(css.includes('text-align:'+a)||attr('align')===a)align=a
  for(let c=n.firstChild;c;c=c.nextSibling)visit(c,kind,align,f,href,depth+1)
  if(container)flush()
 }
 if(root)visit(root)
 flush()
 return blocks
}
function structured(doc:any){
 for(const script of [...doc.querySelectorAll('script[type="application/ld+json"]')].slice(0,12)){
  try{
   const data=JSON.parse(script.textContent)
   const nodes=Array.isArray(data)?data:[data,...(Array.isArray(data?.['@graph'])?data['@graph']:[])]
   for(const obj of nodes)if(/Article|Posting|VideoObject|DiscussionForum/.test(String(obj?.['@type'])))return obj
  }catch{ /* Ignore malformed metadata. */ }
 }
 return {}
}
function result(source:string,link:string,title:string,author:string,blocks:Block[],covers:string[]=[],summary='',platform=''){
 const text=plain(blocks)
 if(gate.test(title)||gate.test(text)&&text.length<400||/登录(后|即可)(阅读|查看)|付费(后|即可)(阅读|查看)|订阅后阅读|sign in to (read|continue)|subscribe to (read|continue)/i.test(text))throw new ReadFailure('access')
 const data={source,link,title:short(title||text.split('\n')[0]),author:short(author||new URL(link).hostname),
  blocks,platform,sourceCovers:[...new Set(covers.filter(Boolean))].slice(0,4),summary:short(summary||text,150),
  state:(text||media(link))&&title?'ready':'partial',reason:''}
 if(text.length>140000||blocks.length>1400||new TextEncoder().encode(JSON.stringify(data)).length>930000){
  data.blocks=[];data.state='partial';data.reason='length'
 }
 return data
}
export function parseArticle(html:string,link:string,source=link){
 const doc=new DOMParser().parseFromString(html,'text/html')
 const info=structured(doc)
 const q=(sel:string)=>doc.querySelector(sel)
 if(q('#js_pay_preview,#js_pay_content,.paywall,[data-paywall="true"]')||info.isAccessibleForFree===false)throw new ReadFailure('access')
 const text=(node:any):string=>node?.textContent?.trim()||''
 const metas=new Map<string,string[]>()
 for(const m of doc.querySelectorAll('meta[content],link[itemprop][href]')){
  const k=(m.getAttribute('property')||m.getAttribute('name')||m.getAttribute('itemprop')||'').toLowerCase().trim()
  const v=(m.getAttribute('content')||m.getAttribute('href')||'').trim()
  if(k&&v){if(!metas.has(k))metas.set(k,[]);metas.get(k)!.push(v)}
 }
 const meta=(...keys:string[])=>keys.map(k=>metas.get(k)?.[0]).find(Boolean)||''
 const covers:string[]=[]
 const add=(src:string)=>{if(covers.length<4){const c=still(src,link);if(c&&!covers.includes(c))covers.push(c)}}
 for(const key of ['og:image:secure_url','og:image','og:image:url','twitter:image','twitter:image:src','thumbnailurl','image'])for(const v of metas.get(key)||[])add(v)
 for(const v of [info.thumbnailUrl,info.image,info.thumbnail]){
  for(const o of (Array.isArray(v)?v:[v]).slice(0,4))add(field(o,'url')||field(o,'contentUrl'))
 }
 for(const m of doc.querySelectorAll('link[rel~="image_src"][href],video[poster]'))add(m.getAttribute('poster')||m.getAttribute('href')||'')
 const title=meta('og:title','twitter:title')||field(info.headline)||field(info.name)||text(q('h1'))||text(q('title'))
 const author=text(q('#js_name,.up-name,.AuthorInfo-name,[rel="author"],.post-author'))||meta('author','article:author')||field(info.author)||meta('og:site_name')
 const desc=meta('og:description','twitter:description','description')||field(info.description)
 const player=video(link)
 if(player){
  if(player.kind==='YouTube')add('https://i.ytimg.com/vi/'+player.id+'/hqdefault.jpg')
  const detail=desc.split(/[,，] 视频播放量/)[0]
  return result(source,link,title.split('_哔哩哔哩')[0],author,[{kind:'video',url:link,title:''},...(detail?[para(detail)]:[])],covers,detail,player.kind)
 }
 const wx=new URL(link).hostname==='mp.weixin.qq.com'
 const root=wx?q('#js_content'):q('.RichText.ztext,.article-content,#content_views,.markdown-body,.bili-rich-text,[itemprop="articleBody"],.post-content,.entry-content,.rich_media_content,.article-body,.post-body,.note-content,.note-text,.Post-RichText,.article-detail,.tweet-text')||
   q('article')||q('main,[role="main"]')||(q('body p,body video,body audio,body img')?q('body'):null)
 let blocks=paragraphs(root,link)
 if(blocks[0]?.kind==='h2'&&[title,text(q('h1'))].includes(plain(blocks.slice(0,1))))blocks.shift()
 const words=field(info.articleBody)||field(info.text)
 if(words&&words.length>plain(blocks).length*1.2){
  blocks=[...words.split('\n').map(v=>v.trim()).filter(Boolean).map(para),...blocks.filter(b=>b.url)]
 }
 if(!plain(blocks))for(const value of [meta('og:video:secure_url','og:video:url','og:video','twitter:player'),field(info.contentUrl),field(info.embedUrl)]){
  const src=url(value,link)
  if(src&&(video(src)||['video','audio'].includes(media(src)))&&!blocks.some(b=>b.url===src)){
   blocks.push({kind:media(src)||'video',url:src,title:''});break
  }
 }
 return result(source,link,title,author,blocks,covers,desc,wx?'微信公众号':'')
}

async function xPost(source:string,link:string,reader:Reader){
 const match=new URL(link).pathname.match(/^\/([a-zA-Z0-9_]{1,30})\/status(?:es)?\/(\d{5,25})(?:\/|$)/)
 if(!match)throw Error()
 const original='https://twitter.com/'+match[1]+'/status/'+match[2]
 const query='https://publish.x.com/oembed?url='+encodeURIComponent(original)+'&hide_thread=true&omit_script=true'
 const widget:Block={kind:'video',url:link,title:''}
 try{
  const item=JSON.parse((await reader(query)).html)
  const body=new DOMParser().parseFromString(field(item.html),'text/html').querySelector('blockquote p')
  if(!body)throw Error()
  let attached=false
  for(const a of body.querySelectorAll('a')){
   if(/pic\.twitter\.com\//.test(a.textContent||'')||/\/(photo|video)\//.test(a.getAttribute('href')||'')){
    attached=true;a.remove()
   }
  }
  const blocks=paragraphs(body,link)
  if(attached||!plain(blocks))blocks.push(widget)
  const title=short(plain(blocks).split('\n')[0],65)||'@'+match[1]+' 的帖子'
  return result(source,link,title,field(item.author_name)||match[1],blocks,[still(item.thumbnail_url,link)],'','X')
 }catch{
  return result(source,link,'@'+match[1]+' 的帖子',match[1],[widget],[],'','X')
 }
}
async function videoInfo(source:string,link:string,reader:Reader){
 const v=video(link)!
 let author='',title='',desc='',pic=''
 try{
  if(v.kind==='哔哩哔哩'){
   const key=v.id.startsWith('av')?'aid='+v.id.slice(2):'bvid='+v.id
   const data=JSON.parse((await reader('https://api.bilibili.com/x/web-interface/view?'+key)).html).data
   title=field(data.title);author=field(data.owner);desc=field(data.desc);pic=still(data.pic,link)
  }else if(['YouTube','Vimeo'].includes(v.kind)){
   const base=v.kind==='YouTube'?'https://www.youtube.com/oembed?format=json&url=':'https://vimeo.com/api/oembed.json?url='
   if(v.kind==='YouTube')pic='https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg'
   const data=JSON.parse((await reader(base+encodeURIComponent(link))).html)
   title=field(data.title);author=field(data.author_name);pic=still(data.thumbnail_url,link)||pic
  }
 }catch{ /* Leave a working embed for the owner to review if metadata is unavailable. */ }
 const blocks:Block[]=[{kind:'video',url:link,title:''}]
 if(desc)blocks.push(para(desc))
 const data=result(source,link,title||v.kind+' 视频',author,blocks,[pic],desc,v.kind)
 if(title&&!gate.test(title))data.state='ready'
 return data
}
export async function identify(raw:string,reader:Reader){
 const source=url(raw)
 if(!source||source!==clean(source)||new URL(source).searchParams.has('code'))throw Error()
 let link=source
 const isX=(u:string)=>/^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/.test(new URL(u).hostname)
 if(isX(link))return xPost(source,link,reader)
 try{
  // Playback position and part belong in the post, not the metadata request.
  const requested=video(source)
  const bili=requested?.kind==='哔哩哔哩'
  const page=await reader(bili?'https://www.bilibili.com/video/'+requested.id+'/':source)
  if(bili&&video(page.link)?.id!==requested.id)throw Error()
  link=bili?source:clean(page.link)
  if(isX(link))return xPost(source,link,reader)
  if(page.kind){
   const label=short(decodeURIComponent(new URL(link).pathname.split('/').pop()||''))||'分享'
   return result(source,link,label,'',[{kind:page.kind,url:link,title:''}])
  }
  const data=parseArticle(page.html,link,source)
  if(video(link)&&(!data.title||!data.sourceCovers.length||data.state==='partial')){
   const fallback=await videoInfo(source,link,reader)
   if(!data.title||data.state==='partial'&&fallback.state==='ready'){
    if(!fallback.sourceCovers.length)fallback.sourceCovers=data.sourceCovers
    return fallback
   }
   if(!data.sourceCovers.length)data.sourceCovers=fallback.sourceCovers
  }
  return data
 }catch(e){
  if(video(link)){
   const info=await videoInfo(source,link,reader)
   if(info.state==='partial'&&e instanceof ReadFailure)info.reason=e.reason
   return info
  }
  throw e
 }
}

async function isOwner(authorization:string,key:string){
 const project=Deno.env.get('SUPABASE_URL')
 if(!project||!/^Bearer [\w.-]{30,10000}$/.test(authorization)||!key.startsWith('sb_publishable_'))return false
 const get=async(path:string)=>{
  const res=await fetch(project+path,{headers:{apikey:key,Authorization:authorization},
   redirect:'error',signal:AbortSignal.timeout(9000)})
  if(!res.ok)throw Error()
  return await res.json()
 }
 const [user,rows]=await Promise.all([get('/auth/v1/user'),get('/rest/v1/blinkman_owners?select=id&limit=1')])
 return !!user.id&&rows?.length===1&&rows[0].id===user.id
}
export async function handle(req:Request){
 const reply=(data:unknown,status=200)=>Response.json(data,{headers,status})
 if(req.headers.get('origin')!==SITE)return reply({error:'origin'},403)
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return reply({error:'method'},405)
 if(!req.headers.get('content-type')?.includes('application/json')||Number(req.headers.get('content-length'))>6000)return reply({error:'request'},400)
 try{
  if(!await isOwner(req.headers.get('authorization')||'',req.headers.get('apikey')||''))return reply({error:'owner'},403)
 }catch{return reply({error:'login'},401)}
 try{
  const {url:raw}=await req.json()
  if(typeof raw!=='string'||!url(raw))return reply({error:'link'},400)
  const signal=AbortSignal.timeout(19500)
  return reply(await identify(raw,p=>readPage(p,signal)))
 }catch(e){
  const reason=e instanceof ReadFailure?e.reason:'content'
  return reply({state:'unavailable',reason})
 }
}
// The dashboard uses the same entry point as the local integration tests.
Deno.serve(handle)
