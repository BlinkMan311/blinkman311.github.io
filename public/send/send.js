'use strict';
(() => {
const $ = id => document.getElementById(id)
const owner = 'BlinkMan311'
const actions = '/repos/'+owner+'/blinkman311.github.io/actions/'
const workflow = actions+'workflows/share.yml'
const apiRoot = 'https://api.github.com'
let access = '', pending = false, generation = 0
if (window.top !== window.self) { document.body.textContent='请在独立浏览器窗口中打开。'; return }

function panel(open){
  $('setup').hidden=!open
  $('settings').setAttribute('aria-expanded',String(open))
  if(!open)$('token').value=''
}
function tell(msg,error=false){
  $('hint').textContent=msg
  $('hint').classList.toggle('error',error)
}
function showStatus(){
  $('settings').textContent=access?'已连接 · 设置':'连接设置'
  $('forget').hidden=!access
  change()
}
function busy(value){
  pending=value
  for (const id of ['settings','bind','forget','token','remember','clip','source','headline','category','note','post']) $(id).disabled=value
  if(!value)change()
}
function parse(text) {
  const hits=text.match(/https?:\/\/[^\s<>"'）】\]，。！？、；》]+/gi)||[]
  if(hits.length!==1)throw Error(hits.length?'包含多个链接，请只留一个。':'请粘贴含有网址的分享内容。')
  let raw=hits[0].replace(/[.,;!]+$/,'')
  while(raw.endsWith(')')&&raw.split(')').length>raw.split('(').length)raw=raw.slice(0,-1)
  let u
  try {u=new URL(raw)}catch{throw Error('网址无法识别，请重新复制。')}
  if (u.username||u.password||u.port||raw.includes('\\')||!u.hostname.includes('.')||/\.(local|internal|localhost|lan)$|^\d+\.\d+\.\d+\.\d+$/i.test(u.hostname))throw Error('请使用公开网页的网址。')
  u.hash=''
  for(const k of Array.from(u.searchParams.keys())){
    if(/^(token|access_token|api_key|key|password|session|sessionid|auth|signature|code|ticket|pass_ticket|secret|authorization|invite|x-amz-signature)$/i.test(k))throw Error('链接可能带有授权信息，请改用公开分享链接。')
    if(/^(utm_.*|share_source|share_medium|share_id|share_token|vd_source|spm_id_from|xsec_source|xsec_token|igsh|gclid|fbclid)$/i.test(k)
      ||(/(^|\.)(twitter|x)\.com$/.test(u.hostname)&&/^(t|s|ro)$/i.test(k))
      ||(/(^|\.)(youtu\.be|youtube\.com)$/.test(u.hostname)&&k==='si')) u.searchParams.delete(k)
  }
  if(u.href.length>4096)throw Error('链接太长，请换用短链接。')
  return u
}
function change(){
  $('post').disabled=true
  $('out').hidden=true
  $('clean').textContent=''
  if(!$('source').value.trim())return
  try{
    const u=parse($('source').value)
    $('clean').textContent='✓ '+u.hostname+' · 将整理公开正文'
    $('out').hidden=false
    $('out').textContent=u.href
    $('post').disabled=pending
    $('post').textContent=access?'确认发布':'先连接我的网站'
  }catch(e){$('clean').textContent=e.message}
}
// Persist only after explicit opt-in. The device key stays non-exportable in IndexedDB.
async function vault(op,value){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('blinkman-send',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('local')
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
    request.onblocked=()=>reject(Error())
  })
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('local',op==='read'?'readonly':'readwrite')
    const store=tx.objectStore('local')
    const req=op==='read'?store.get('device'):op==='save'?store.put(value,'device'):store.delete('device')
    tx.oncomplete=()=>resolve(req.result)
    tx.onabort=()=>reject(tx.error)
  })}finally{db.close()}
}
async function saveSecret(s){
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(s))
  await vault('save',{key,iv,body})
}
async function api(path,secret,body){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),18000)
  try{
    const headers={'Authorization':'Bearer '+secret,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2026-03-10'}
    if(body)headers['Content-Type']='application/json'
    const response=await fetch(apiRoot+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,signal:controller.signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'})
    if(!response.ok){
      const e=Error(({401:'令牌无效或已过期，请重新连接。',403:'请求被拒绝，请检查仓库和 Actions 读写权限或稍后再试。',404:'未找到发布入口，请检查令牌的仓库范围。',422:'发布参数未通过检查。请检查网址与表单。'})[response.status]||'GitHub 返回 '+response.status+'，请稍后再试。')
      e.status=response.status
      throw e
    }
    return response.status===204?{}:await response.json()
  }finally{clearTimeout(timer)}
}
$('settings').onclick=()=>panel($('setup').hidden)
$('bind').onclick=async()=>{
  const value=$('token').value.trim()
  if(!/^github_pat_[\w]+$/.test(value)){$('authStatus').textContent='请使用 GitHub 精细授权令牌。';return}
  busy(true)
  $('authStatus').textContent='正在验证账号与发布入口…'
  try{
    const profile=await api('/user',value)
    if(profile.login?.toLowerCase()!==owner.toLowerCase()){$('authStatus').textContent='请使用网站所有者的账号。';return}
    const wf=await api(workflow,value)
    if(wf.state!=='active'){$('authStatus').textContent='发布流程未启用。';return}
    let message='连接成功，仅本次页面有效。'
    try{
      if($('remember').checked){await saveSecret(value);message='已连接并记住此设备。'}
      else await vault('remove')
    }catch{
      $('remember').checked=false
      message='仅本页可用。浏览器无法更新设备记录，必要时清除本站数据。'
    }
    access=value
    $('authStatus').textContent=message
    tell(message)
    panel(false)
    showStatus()
  }catch(e){$('authStatus').textContent=e.status?e.message:'无法连接 GitHub API，请检查网络。'}
  finally{$('token').value='';busy(false)}
}
$('forget').onclick=async()=>{
  generation++
  access=''
  $('token').value=''
  $('remember').checked=false
  busy(true)
  try{await vault('remove');$('authStatus').textContent='已清除本机记录。如要撤销令牌，请前往 GitHub 设置。'}
  catch{$('authStatus').textContent='请在浏览器设置中清除本站数据。'}
  finally{showStatus();busy(false);tell('已断开连接。')}
}
$('source').oninput=change
$('clip').onclick=async()=>{
  try{
    const text=await navigator.clipboard.readText()
    if(!text||text.length>8000)throw Error()
    $('source').value=text
    change()
    tell('请核对将公开的网址。')
  }catch{
    $('source').focus()
    tell('请长按链接框，选择“粘贴”。')
  }
}
async function progress(id,ticket){
  for(let n=0;n<30;n++){
    await new Promise(r=>setTimeout(r,5000))
    if(ticket!==generation)return
    try{
      const run=await api(actions+'runs/'+id,access)
      if(ticket!==generation)return
      if(run.status==='completed'){
        studio.finished(run.conclusion==='success')
        $('done').querySelector('h2').textContent=run.conclusion==='success'?'发布成功':'发布未完成'
        $('result').textContent=run.conclusion==='success'?'网站已更新。若暂未显示，请稍后刷新。':'请先查看管理列表。若来源需要登录、禁止读取或没有完整正文，请改用「文章」粘贴获授权的图文。'
        return
      }
      $('result').textContent='正在处理，关掉页面也会继续。'
    }catch{break}
  }
  if(ticket===generation)$('result').textContent='已提交，暂时无法确认结果，请稍后查看网站。'
}
$('post').onclick=async()=>{
  if(pending)return
  if(!access){panel(true);window.scrollTo(0,0);return}
  let link
  try{link=parse($('source').value).href}catch{change();return}
  if(link!==$('out').textContent){change();return}
  const inputs={link,mode:'分享',note:$('note').value.trim(),category:$('category').value.trim(),headline:$('headline').value.trim(),full:true}
  await studio.publishLink(inputs)
}
async function dispatch(inputs){
  if(pending)return
  if(!access){panel(true);window.scrollTo(0,0);return}
  busy(true)
  studio.lock(true)
  $('post').textContent='正在提交…'
  try{
    const data=await api(workflow+'/dispatches',access,{ref:'main',inputs})
    studio.sent()
    $('composer').hidden=true
    $('done').hidden=false
    $('done').querySelector('h2').textContent='已提交'
    $('result').textContent='任务已交给 GitHub，关闭页面也会继续。'
    tell('等待网站更新。')
    const id=data.workflow_run_id||data.id
    if(id&&/^\d+$/.test(String(id)))progress(id,++generation)
    return true
  }catch(e){
    if(e.status===401||e.status===403){panel(true);$('authStatus').textContent=e.message}
    tell(e.status?e.message:'没有收到确认。请检查网络并先查看网站，避免重复提交。',true)
  }finally{busy(false);studio.lock(false);window.scrollTo(0,0)}
}
$('again').onclick=()=>{
  generation++
  for(const id of ['source','note','headline','category'])$(id).value=''
  studio.again()
  $('done').hidden=true
  change()
}
async function init(){
  busy(true)
  try{
    const entry=await vault('read')
    if(entry){
      access=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:entry.iv},entry.key,entry.body))
      $('remember').checked=true
      $('authStatus').textContent='此浏览器已记住连接。'
    }
  }catch{tell('无法读取本机记录，需要重新连接。')}
  finally{showStatus();busy(false)}
}
const studio=window.startStudio({dispatch,tell,panel,connected:()=>!!access,busy:()=>pending})
init().then(()=>{
 if(location.hash==='#review')$('sections').querySelector('[data-mode=review]').click()
})
})()
