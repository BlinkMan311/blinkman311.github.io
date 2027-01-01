'use strict'
window.BlinkStudio=(()=>{
 const $=id=>document.getElementById(id),owner=window.BlinkOwner
 const host='https://'+window.BlinkStorageConfig.ref+'.supabase.co/functions/v1/studio-data'
 const errors={owner:'请重新登录站主账号。',request:'请检查发送内容。',size:'文字太长，请分段处理。',input:'请检查输入。',wechat_key:'SendKey 格式不正确，请从 Server 酱 Turbo 复制。',ai_key:'请检查 DeepSeek API Key 是否完整、有效。',model:'请重新选择模型。',endpoint:'仅允许 DeepSeek 官方接口 https://api.deepseek.com。',not_bound:'请先保存 SendKey。',limit:'今天已使用 5 次微信提醒额度，明天再试。',send_failed:'发送失败，请核对 SendKey 和微信绑定状态。',balance:'DeepSeek 账户余额不足。',ai_rate:'DeepSeek 请求较多，请稍后重试。',ai_failed:'DeepSeek 未返回有效结果，请稍后重试。',ai_timeout:'DeepSeek 响应超时。请先核对用量再决定是否重试。',ai_unset:'当前接口未配置或模型已更换，请刷新设置。',length:'每次可提交 1 至 12000 个字符。',ai_incomplete:'结果不完整，请缩短或分段处理。'}
 const inactive='登录站主后才能查看。'
 const serviceError='暂时无法连接数据服务，请稍后重试。'
 let days=7,epoch=0,sequence=0,seen=0,settings=null,share=false,input='',controller,configBusy=false
 const services=['wx','ai'],fmt=n=>Number(n||0).toLocaleString('zh-CN')
 const messages=(id,t)=>$(id).textContent=t
 function node(tag,text,cls){
  const item=document.createElement(tag)
  if(cls)item.className=cls
  if(text!==undefined)item.textContent=text
  return item
 }
 async function call(action,options={},cancel=null){
  if(!owner.ready())throw Error(inactive)
  const gen=epoch,token=await owner.token()
  if(!token||gen!==epoch||!owner.ready())throw Error(inactive)
  const task=cancel||new AbortController(),timer=setTimeout(()=>task.abort(),action==='ai'?85000:22000)
  try{
   const r=await fetch(host,{method:'POST',headers:{Authorization:'Bearer '+token,apikey:BlinkStorageConfig.publishableKey,'Content-Type':'application/json'},
    credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:task.signal,body:JSON.stringify({action,...options})})
   const data=await r.json().catch(()=>null)
   if(gen!==epoch||!owner.ready())throw Error(inactive)
   if(!data||!r.ok||data.error)throw Error(Object.hasOwn(errors,data?.error)?errors[data.error]:serviceError)
   return data
  }catch(err){
   if(task.signal.aborted||err instanceof TypeError)throw Error(action==='ai'?errors.ai_timeout:serviceError)
   throw err
  }finally{clearTimeout(timer)}
 }
 function serviceStatus(data){
  settings=data
  messages('wxState',data.wechat?'已启用':'未绑定')
  messages('aiState',data.ai?'已配置':'未配置')
  $('aiModel').value=data.model
  $('aiBase').value=data.base
  $('aiSecret').placeholder=data.ai?'已保存，留空可只改模型':'sk-…'
  $('wxSecret').placeholder=data.wechat?'已保存，填写新密钥可更换':'SCT…'
  $('wxTest').hidden=$('wxOff').hidden=!data.wechat
  $('aiOff').hidden=!data.ai
  $('wxConnect').textContent=data.wechat?'更换密钥':'保存并启用'
  const last=({ok:'最近一次发送成功',failed:'最近一次发送失败',sending:'已发出请求'})[data.result]||''
  messages('wxStatus',data.wechat?'今日已用 '+data.used+' / 5 次。'+last:'尚未启用，评论仍按原流程进入审核区。')
  messages('aiStatus',data.ai?'已连接 '+data.model+'，今日发起 '+data.calls+' 次。':'未配置，不会发送正文或调用 API。')
 }
 async function update(id,action){
  if(configBusy||!owner.ready())return
  if(action==='disconnect'&&!confirm('确定断开并删除已保存的'+(id==='ai'?' DeepSeek 密钥':'微信 SendKey')+'吗？'))return
  const key=$(id+'Secret'),gen=epoch
  const values=action==='connect'?{secret:key.value.trim(),model:$('aiModel').value,base:$('aiBase').value.trim()}:{}
  if(action==='connect'&&!(id==='ai'&&settings?.ai)&&!values.secret){messages(id+'Status','请先填写密钥。');key.focus();return}
  key.value=''
  configBusy=true
  messages(id+'Status',action==='test'?'正在发送测试…':'正在更新设置…')
  document.querySelectorAll('.integrations button').forEach(b=>b.disabled=true)
  try{
   const data=await call(action,{service:id==='ai'?'deepseek':'wechat',...values})
   if(gen!==epoch)return
   serviceStatus(data)
   if(action==='connect')$(id+'Status').prepend('设置已保存。')
   if(action==='disconnect')$(id+'Status').prepend('已断开。')
  }catch(err){if(gen===epoch)messages(id+'Status',err.message)}
  finally{configBusy=false;document.querySelectorAll('.integrations button').forEach(b=>b.disabled=false)}
 }
 for(const id of services){
  $(id+'Connect').onclick=()=>update(id,'connect')
  $(id+'Off').onclick=()=>update(id,'disconnect')
 }
 $('wxTest').onclick=()=>update('wx','test')
 function showConfig(id){
  $('sections').querySelector('[data-mode=data]').click()
  if($('insights').hidden)return
  if(!owner.ready()){
   const afterLogin=()=>{
    if(!owner.ready())return
    document.removeEventListener('blink-owner',afterLogin)
    if(!$('insights').hidden)showConfig(id)
   }
   document.addEventListener('blink-owner',afterLogin)
   $('storageLogin').addEventListener('close',()=>setTimeout(()=>document.removeEventListener('blink-owner',afterLogin),400),{once:true})
   owner.ensure();return
  }
  $(id+'Config').open=true
  $(id+'Config').scrollIntoView({block:'start'})
 }
 for(const id of ['openWx','goWx','setupWx','goAi','setupAi'])$(id).onclick=()=>{
  if(!$('setup').hidden)$('settings').click()
  showConfig(id.endsWith('Wx')?'wx':'ai')
 }
 $('dataLogin').onclick=()=>owner.ensure()
 function number(grid,label,n){
  const tile=node('div')
  tile.append(node('span',label),node('strong',fmt(n)))
  grid.append(tile)
 }
 function group(title){
  const section=node('section',undefined,'bm-stat')
  section.append(node('h2',title))
  return section
 }
 function bars(label,rows){
  const box=group(label),max=Math.max(1,...rows.map(x=>x.n)),total=rows.reduce((s,x)=>s+x.n,0)
  for(const row of rows){
   const line=node('div',undefined,'stat-bar'),meter=node('progress')
   meter.value=row.n;meter.max=max;meter.setAttribute('aria-label',row.title)
   line.append(node('span',row.title),meter,node('b',fmt(row.n)+' · '+Math.round(100*row.n/total)+'%'))
   box.append(line)
  }
  if(!rows.length)box.append(node('p','这段时间还没有浏览记录。'))
  return box
 }
 function renderStats(data){
  const grid=node('div',undefined,'stats-grid')
  const period=data.periods.find(r=>r.days===days)
  const total=(list,filter=()=>true)=>list.filter(filter).reduce((n,r)=>n+r.n,0)
  number(grid,'浏览量',period.views);number(grid,'独立访客',period.visitors)
  number(grid,'分享链接',period.shares);number(grid,'保存 / 分享海报',period.posters)
  const trend=group('访问趋势'),chart=node('div',undefined,'stats-chart')
  const max=Math.max(1,...data.daily.map(d=>d.views))
  const caption=node('p','')
  function inspect(d){caption.textContent=d.date+'　浏览 '+fmt(d.views)+'　访客 '+fmt(d.visitors)}
  // Fixed-size SVG bars use presentation attributes, no inline style or HTML interpolation.
  for(const d of data.daily){
   const col=node('button')
   col.type='button'
   col.setAttribute('aria-label',d.date+'，浏览 '+d.views+'，访客 '+d.visitors)
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
   svg.setAttribute('viewBox','0 0 60 110');svg.setAttribute('preserveAspectRatio','none')
   for(const [name,x] of [['views',2],['visitors',32]]){
    const rect=document.createElementNS(svg.namespaceURI,'rect'),h=Math.max(1,Math.round(d[name]*100/max))
    for(const [k,v] of Object.entries({x,y:108-h,width:26,height:h,rx:4,class:name}))rect.setAttribute(k,String(v))
    svg.append(rect)
   }
   col.append(svg);col.onfocus=col.onclick=col.onmouseenter=()=>inspect(d);chart.append(col)
  }
  inspect(data.daily.at(-1))
  const axis=node('div',undefined,'stats-line')
  axis.append(node('small',data.daily[0].date.slice(5)),node('small','深色为浏览，浅色为访客'),node('small',data.daily.at(-1).date.slice(5)))
  trend.append(chart,axis,caption)
  const posts=new Map(window.BLOG.map(p=>[p.id,{id:p.id,title:p.title,views:0,likes:0,comments:0,shares:0}]))
  for(const r of data.groups)if(posts.has(r.item))Object.assign(posts.get(r.item),{views:r.views,shares:r.shares+r.posters})
  for(const l of data.likes)if(posts.has(l.item))posts.get(l.item).likes=l.n
  for(const c of data.comments)if(posts.has(c.item)&&c.state==='public')posts.get(c.item).comments=c.n
  const ranking=group('帖子表现'),table=node('table')
  const head=node('tr')
  ;['帖子','浏览','分享','点赞','评论'].forEach(n=>head.append(node('th',n)))
  table.append(head)
  for(const p of [...posts.values()].sort((a,b)=>b.views-a.views||b.shares-a.shares||b.likes-a.likes)){
   const tr=node('tr'),name=node('td'),link=node('a',p.title)
   link.href='/p/'+encodeURIComponent(p.id)+'/';link.target='_blank';link.rel='noopener noreferrer';name.append(link);tr.append(name)
   for(const k of ['views','shares','likes','comments'])tr.append(node('td',fmt(p[k])))
   table.append(tr)
  }
  const summary=node('div',undefined,'stats-line')
  summary.append(node('span','累计点赞 '+fmt(total(data.likes))),node('span','公开评论 '+fmt(total(data.comments,r=>r.state==='public'))))
  const pending=node('button','待审核 '+fmt(total(data.comments,r=>r.state==='pending')))
  pending.onclick=()=>$('sections').querySelector('[data-mode=review]').click()
  summary.append(pending)
  ranking.append(summary,table,node('p','浏览和分享按所选时段统计，分享含海报。点赞和公开评论为当前累计数。'))
  const labels={wechat:'微信',social:'社交平台',github:'GitHub',search:'搜索引擎',direct:'直接 / 未知',other:'其他',harmony:'鸿蒙',android:'安卓',ios:'iOS / iPadOS',windows:'Windows',mac:'macOS'}
  const rows=k=>data.groups.filter(r=>r[k]&&r.views).map(r=>({title:labels[r[k]]||'其他',n:r.views}))
  const split=node('div',undefined,'stats-split')
  split.append(bars('访问来源',rows('source')),bars('设备系统',rows('device')))
  $('numbers').replaceChildren(grid,trend,ranking,split,node('p','仅统计启用后的访问。按浏览器随机编号去重，保留近 35 天记录。来源被隐藏的访问归入直接 / 未知。'))
 }
 async function loadStats(refresh){
  const current=++sequence,gen=epoch
  $('dataPanel').hidden=!owner.ready()
  $('dataGate').hidden=owner.ready()
  if(!owner.ready()||$('insights').hidden)return
  if(refresh&&!configBusy)call('settings').then(data=>{if(gen===epoch&&!configBusy)serviceStatus(data)}).catch(err=>{
   if(gen===epoch)for(const id of services){messages(id+'State','未连接');messages(id+'Status',err.message)}
  })
  $('periods').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.days)===days)))
  messages('statsHint','正在读取…')
  try{
   const data=await call('stats',{days})
   if(current!==sequence||gen!==epoch)return
   renderStats(data)
   messages('statsHint','最近更新 '+new Date().toLocaleTimeString('zh-CN')+' · '+window.BLOG.length+' 条已发布内容')
  }catch(err){if(current===sequence&&gen===epoch){$('numbers').replaceChildren();messages('statsHint',err.message||serviceError)}}
 }
 $('periods').onclick=e=>{if(e.target.dataset.days){days=Number(e.target.dataset.days);loadStats(false)}}
 $('reloadData').onclick=()=>loadStats(true)
 $('checkSite').onclick=async()=>{
  if(!owner.ready())return
  const gen=epoch,box=$('siteTests')
  $('checkSite').disabled=true
  box.replaceChildren()
  const queue=[['首页','/'],['创作台','/send/'],['RSS 订阅','/rss.xml'],['站点地图','/sitemap.xml'],...window.BLOG.map(x=>[x.title,'/p/'+encodeURIComponent(x.id)+'/'])]
  async function worker(){
   while(gen===epoch&&owner.ready()&&queue.length){
    const [name,path]=queue.shift(),line=node('div',undefined,'stats-line'),val=node('small','检查中…'),a=node('a',name)
    a.href=path;a.target='_blank';a.rel='noopener noreferrer'
    line.append(a,val);box.append(line)
    const start=performance.now(),ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000)
    try{
     const r=await fetch(path,{cache:'no-store',credentials:'omit',redirect:'error',signal:ctrl.signal})
     const body=await r.text(),match=path.endsWith('.xml')?!new DOMParser().parseFromString(body,'application/xml').querySelector('parsererror'):
      body.includes(path==='/send/'?'id="writer"':'id="page"')&&(!path.startsWith('/p/')||body.includes('github.io'+path+'"'))
     val.textContent=!r.ok?'HTTP '+r.status:!match?'内容异常':Math.round(performance.now()-start)+' ms'
     val.className=r.ok&&match?'site-ok':'site-fail'
    }catch{val.textContent='超时或不可达';val.className='site-fail'}
    finally{clearTimeout(timer)}
   }
  }
  try{await Promise.all([worker(),worker(),worker()])}
  finally{$('checkSite').disabled=false}
 }
 function measure(){
  const length=$('aiInput').value.trim().length,limit=length>12000
  messages('aiLength',fmt(length)+' / 12,000 字符'+(limit?'，请节选或分段':''))
  $('doTranslate').disabled=$('doSuggest').disabled=!owner.ready()||!settings?.ai||!!controller||!length||limit
 }
 function wipe(){
  seen++
  controller?.abort();controller=null
  $('aiInput').readOnly=false
  $('aiRestore').disabled=false
  input=''
  for(const id of ['aiInput','translated','suggestSummary','suggestTag','suggestNote'])$(id).value=''
  $('aiReview').hidden=true
  $('tagChoices').replaceChildren()
  messages('aiResult','')
  messages('aiReady','')
  $('aiSetup').hidden=true
 }
 async function assist(doc,isShare){
  if(!await owner.ensure()||$('writer').hidden)return
  wipe()
  const gen=seen
  settings=null
  share=isShare
  input=doc.blocks.filter(b=>b.runs&&b.kind!=='code').map(b=>b.runs.map(r=>r.t).join('')).join('\n\n').trim()
  $('aiInput').value=input
  $('assistant').showModal()
  $('assistant').scrollTop=0
  messages('aiReady','正在核对接口配置…')
  measure()
  try{
   const s=await call('settings')
   if(gen!==seen||!$('assistant').open)return
   serviceStatus(s)
   messages('aiReady',s.ai?'将由 '+s.model+' 处理，官方 API 按用量收费。':'尚未配置 DeepSeek。你也可以直接在草稿中手动编辑。')
   $('aiSetup').hidden=s.ai
  }catch(err){if(gen===seen)messages('aiReady',err.message)}
  measure()
 }
 $('assistant').onclose=wipe
 $('aiClose').onclick=()=>$('assistant').close()
 $('aiSetup').onclick=()=>{$('assistant').close();showConfig('ai')}
 $('aiRestore').onclick=()=>{$('aiInput').value=input;measure()}
 $('aiInput').oninput=()=>{$('aiReview').hidden=true;measure()}
 async function request(mode){
  if(!settings?.ai||controller||!owner.ready())return
  const gen=seen
  controller=new AbortController()
  const text=$('aiInput').value.trim(),translate=mode==='translate'
  $('aiReview').hidden=true
  $('aiInput').readOnly=true
  $('aiRestore').disabled=true
  measure()
  messages('aiResult',translate?'正在翻译，请稍候…':'正在生成摘要和分类建议…')
  try{
   const result=await call('ai',{mode,text,model:settings.model},controller)
   if(gen!==seen||!$('assistant').open)return
   $('translationReview').hidden=!translate
   $('suggestReview').hidden=translate
   if(translate){
    $('translated').value=result.translation
   }else{
    $('suggestSummary').value=result.summary
    $('suggestNote').value=share?result.note:''
    $('suggestNoteLabel').hidden=!share
    $('suggestTag').value=result.tags[0]||''
    $('tagChoices').replaceChildren()
    for(const t of result.tags){
     const b=node('button',t)
     b.type='button';b.onclick=()=>{$('suggestTag').value=t}
     $('tagChoices').append(b)
    }
   }
   $('aiReview').hidden=false
   messages('aiResult','请核对后采用。不会自动发布。')
   $('aiResult').scrollIntoView({block:'start'})
  }catch(err){if(gen===seen)messages('aiResult',err.message)}
  finally{
   if(gen===seen){controller=null;$('aiInput').readOnly=false;$('aiRestore').disabled=false;measure()}
  }
 }
 $('doTranslate').onclick=()=>request('translate')
 $('doSuggest').onclick=()=>request('suggest')
 $('aiApply').onclick=()=>{
  if($('aiReview').hidden||!owner.ready()||$('writer').hidden)return
  if(!$('translationReview').hidden){
   const t=$('translated').value.trim()
   if(!t){messages('aiResult','请输入要保留的译文。');return}
   $('translation').value=t
   $('translationBlock').open=true
   $('translation').dispatchEvent(new Event('input',{bubbles:true}))
  }else{
   $('intro').value=$('suggestSummary').value.trim().slice(0,160)
   $('tag').value=$('suggestTag').value.trim().slice(0,12)
   $('meta').open=true
   if(share)$('note').value=$('suggestNote').value.trim()
   $('intro').dispatchEvent(new Event('input',{bubbles:true}))
  }
  $('assistant').close()
  messages('writerInfo','已采用到草稿，请核对后预览。')
 }
 $('translation').addEventListener('input',()=>messages('translationState',$('translation').value.trim()?'已添加':'选填'))
 $('helpShare').onclick=()=>{
  $('editShare').click()
  if(!$('writer').hidden)$('assistantButton').click()
 }
 function showTranslation(root,x){
  if(!x.translation)return
  const d=node('details',undefined,'studio-translation')
  d.append(node('summary','查看中文译文'),node('p',x.translation,'bm-translated'))
  root.append(d)
 }
 function sync(){
  epoch++
  sequence++
  if(!owner.ready()){
   if($('assistant').open)$('assistant').close()
   wipe()
   settings=null
   for(const id of services){
    $(id+'Secret').value='';$(id+'Config').open=false
    messages(id+'State','未读取');messages(id+'Status','')
   }
   $('siteTests').replaceChildren();$('numbers').replaceChildren();messages('statsHint','')
  }
  loadStats(true)
 }
 document.addEventListener('blink-section',e=>{
  for(const id of services)$(id+'Secret').value=''
  if(e.detail==='data')loadStats(true)
 })
 document.addEventListener('blink-owner',sync)
 window.addEventListener('pagehide',()=>{for(const id of services)$(id+'Secret').value=''})
 sync()
 return {assist,showTranslation}
})()

