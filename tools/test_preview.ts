// Run: deno test --allow-env=SUPABASE_URL tools/test_preview.ts
// No production requests, owner login, persistent services or post writes.
import assert from 'node:assert/strict'
const serve=Deno.serve
Deno.serve=(()=>{}) as unknown as typeof serve
const {parseArticle,readPage,readReply,identify,url,handle}=await import('./preview.ts')
Deno.serve=serve

const wx='https://mp.weixin.qq.com/s/example'
const bidi='https://www.bilibili.com/video/BV1234567890/'
const snap=(link:string,html:string)=>({link,html,kind:''})
function bytes(s:string,step=3){
 const src=new TextEncoder().encode(s)
 let pos=0
 return {async read(buf:Uint8Array){
  if(pos===src.length)return null
  const n=Math.min(src.length-pos,step,buf.length)
  buf.set(src.subarray(pos,pos+n));pos+=n
  return n
 }}
}
const ok='HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=UTF-8\r\n'
Deno.test('TLS reader accepts fragmented, fixed-length, chunked and EOF-delimited pages',async()=>{
 const page='HTTP/1.1 103 Early Hints\r\nLink: </style>\r\n\r\n'+ok+
  'Transfer-Encoding: chunked\r\nSet-Cookie: ignore\r\n\r\n3;foo=bar\r\nabc\r\n6\r\n你好\r\n0\r\nExtra: discard\r\n\r\n'
 for(const n of [1,7,13,500]){
  const res=await readReply(bytes(page,n))
  assert.equal(res.status,200)
  assert.equal(res.headers.get('set-cookie'),null)
  assert.equal(await res.text(),'abc你好')
 }
 const plain='a'.repeat(102400)
 assert.equal(await (await readReply(bytes(ok+'Content-Length: 102400\r\n\r\n'+plain,20000))).text(),plain)
 assert.equal(await (await readReply(bytes(ok+'\r\n'+plain,1000))).text(),plain)
})
Deno.test('TLS reader returns only redirect or media headers and rejects ambiguous and oversized data',async()=>{
 const redirect=await readReply(bytes('HTTP/1.1 302 Found\r\nLocation: /next\r\n\r\nunused'))
 assert.equal(redirect.headers.get('location'),'/next')
 assert.equal(redirect.body,null)
 assert.equal((await readReply(bytes('HTTP/1.1 200 OK\r\nContent-Type: image/webp\r\n\r\nignored'))).body,null)
 for(const response of ['Transfer-Encoding: chunked\r\nContent-Length: 3\r\n\r\nabc','Content-Length: 4\r\n\r\nab',
   'Transfer-Encoding: chunked\r\n\r\nZ\r\n','Transfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n','Content-Length: 4\r\nContent-Length: 5\r\n\r\nabcde'])
  await assert.rejects(readReply(bytes(ok+response)),{reason:'response'})
 await assert.rejects(readReply(bytes(ok+'Content-Length: 6000001\r\n\r\n')),{reason:'length'})
 await assert.rejects(readReply(bytes(ok+'Transfer-Encoding: chunked\r\n\r\nFFFFFF\r\n')),{reason:'length'})
})
Deno.test('article and public cover, safe rich text, no raw HTML',()=>{
 const html='<meta property="og:image" content="/logo.jpg"><meta name="twitter:image" content="//cdn.example.org/cover.png">'+
  '<title>Title</title><article><h1>Title</h1><p>Test <b>title</b></p><script>no</script>'+
  '<img src="data:image/png,x" data-src="/test.jpeg"><p><a href="/author">A</a><a href="javascript:bad()">B</a></p>'+
  '<p class="comments">hidden</p><iframe src="https://example.org/unsafe"></iframe></article>'
 const result=parseArticle(html,'https://blog.example.org/1')
 assert.equal(result.title,'Title')
 assert.equal(result.state,'ready')
 assert.deepEqual(result.sourceCovers,['https://cdn.example.org/cover.png'])
 assert.deepEqual(result.blocks.map(b=>b.kind),['p','image','p'])
 assert.equal(result.blocks[0].runs![1].f,'b')
 assert.equal(result.blocks[2].runs![0].href,'https://blog.example.org/author')
 assert.equal(result.blocks[2].runs![1].href,undefined)
})
Deno.test('WeChat video and lazy images survive preview',()=>{
 const player='https://mp.weixin.qq.com/mp/readtemplate?t=pages/video_player_tmpl&action=mpvideo&vid=abcd12345'
 const src='https://mmbiz.qpic.cn/example.jpg'
 const doc=parseArticle('<meta property="og:title" content="标题"><span id="js_name">作者</span>'+
  '<div id="js_content" style="visibility:hidden"><p>示例</p><iframe data-src="'+player+'" data-cover="'+encodeURIComponent(src)+'"></iframe>'+
  '<img data-src="'+src+'"></div>',wx)
 assert.equal(doc.author,'作者')
 assert.equal(doc.blocks[1].poster,src)
 assert.equal(doc.blocks[1].article,wx)
 assert.equal(doc.blocks[2].url,src)
})
Deno.test('Bilibili fallback and X oEmbed use native media',async()=>{
 const b=await identify(bidi,async u=>{
  if(u===bidi)throw Error()
  return snap(u,JSON.stringify({data:{pic:'https://i0.hdslb.com/cover.jpg',title:'Video',desc:'Intro',owner:{name:'Author'}}}))
 })
 assert.equal(b.author,'Author')
 assert.equal(b.sourceCovers[0],'https://i0.hdslb.com/cover.jpg')
 assert.equal(b.blocks[0].url,bidi)
 const x='https://x.com/user/status/123456789'
 let endpoint=''
 const t=await identify(x,async u=>{
  endpoint=u
  return snap(u,JSON.stringify({html:'<blockquote><p>Post! <a href="https://t.co/clip">pic.twitter.com/clip</a></p></blockquote>',author_name:'Author'}))
 })
 assert.equal(new URL(endpoint).origin,'https://publish.x.com')
 assert.equal(new URL(endpoint).searchParams.get('url'),'https://twitter.com/user/status/123456789')
 assert.equal(t.title,'Post!')
 assert.equal(t.blocks[1].url,x)
 assert.equal(t.author,'Author')
})
Deno.test('Bilibili preview uses the public page, playback retains the selected part',async()=>{
 const requested='https://m.bilibili.com/video/BV1234567890?p=2'
 const reads:string[]=[]
 const b=await identify(requested,async u=>{
  reads.push(u)
  return snap(u,'<meta property="og:title" content="Video"><meta property="og:image" content="https://i0.hdslb.com/cover.jpg"><meta name="description" content="Intro">')
 })
 assert.deepEqual(reads,[bidi])
 assert.equal(b.state,'ready')
 assert.equal(b.blocks[0].url,requested)
 assert.equal(b.link,requested)
 assert.equal(b.sourceCovers[0],'https://i0.hdslb.com/cover.jpg')
})
Deno.test('metadata alone stays partial, login and paid pages never become articles',()=>{
 assert.equal(parseArticle('<title>News</title><meta name="description" content="Teaser">',wx).state,'partial')
 assert.throws(()=>parseArticle('<title>请登录</title>',wx))
 assert.throws(()=>parseArticle('<div id="js_pay_content">Private</div>',wx))
})
Deno.test('local URLs, credentials and redirects are not followed',async()=>{
 for(const raw of ['http://127.0.0.1/','http://0x7F000001/','http://[::1]/','http://router.lan/','http://169.254.169.254/',
  'https://host:pass@a.org/','https://a.org/?access_token=test','javascript:example','http://example.org:9000'])assert.equal(url(raw),'')
 const orig=globalThis.fetch
 let visits=0
 try{
  globalThis.fetch=async()=>{visits++;return new Response(null,{status:302,headers:{location:'https://127.0.0.1/private'}})}
  await assert.rejects(readPage(wx,new AbortController().signal))
  assert.equal(visits,1)
 }finally{globalThis.fetch=orig}
})
Deno.test('unlisted hosts reject mixed public and private DNS responses',async()=>{
 const original=Deno.resolveDns
 try{
  Deno.resolveDns=(async()=>['93.184.216.34','192.168.0.1']) as unknown as typeof Deno.resolveDns
  await assert.rejects(readPage('https://example.org/',new AbortController().signal),{reason:'address'})
 }finally{Deno.resolveDns=original}
})
Deno.test('owner sees useful failure categories without raw provider responses',async()=>{
 const original=globalThis.fetch
 try{
  const read=(u:string)=>readPage(u,new AbortController().signal)
  globalThis.fetch=async()=>new Response('private error details',{status:403})
  await assert.rejects(identify(wx,read),{reason:'access'})
  const player=await identify(bidi,read)
  assert.equal(player.state,'partial')
  assert.equal(player.reason,'access')
  assert.ok(!JSON.stringify(player).includes('private error details'))
  globalThis.fetch=async()=>new Response('data',{headers:{'Content-Type':'application/zip'}})
  await assert.rejects(identify(wx,read),{reason:'format'})
  globalThis.fetch=async()=>{throw Error('private host details')}
  await assert.rejects(identify(wx,read),{reason:'connection'})
 }finally{globalThis.fetch=original}
})
Deno.test('owner required and user credentials never go to external sites',async()=>{
 const api='https://project.example.org'
 const prev=Deno.env.get('SUPABASE_URL')
 const origin='https://blinkman311.github.io'
 const make=(auth=true,site=origin)=>new Request(api+'/functions/v1/link-preview',{method:'POST',
  headers:{origin:site,'Content-Type':'application/json',apikey:'sb_publishable_test',...(auth?{authorization:'Bearer '+'0'.repeat(40)}:{})},
  body:JSON.stringify({url:wx})})
 const orig=globalThis.fetch
 let calls=0,who='viewer'
 try{
  Deno.env.set('SUPABASE_URL',api)
  globalThis.fetch=async(req,init)=>{
   if(String(req)===api+'/auth/v1/user')return Response.json({id:who})
   if(String(req).startsWith(api+'/rest/v1/blinkman_owners?'))return Response.json([{id:'owner'}])
   calls++
   assert.equal(String(req),wx)
   assert.equal(init?.redirect,'manual')
   for(const key of ['authorization','apikey','cookie'])assert.ok(!new Headers(init?.headers).has(key))
   return new Response('<title>Post</title><div id="js_content"><p>Hello</p></div>',{headers:{'Content-Type':'text/html'}})
  }
  assert.equal((await handle(make(false))).status,403)
  assert.equal((await handle(make(true,'https://thirdparty.example.org'))).status,403)
  assert.equal((await handle(make())).status,403)
  assert.equal(calls,0)
  who='owner'
  const res=await handle(make())
  assert.equal(res.headers.get('cache-control'),'no-store')
  assert.equal((await res.json()).title,'Post')
  assert.equal(calls,1)
 }finally{
  globalThis.fetch=orig
  if(prev===undefined)Deno.env.delete('SUPABASE_URL')
  else Deno.env.set('SUPABASE_URL',prev)
 }
})
