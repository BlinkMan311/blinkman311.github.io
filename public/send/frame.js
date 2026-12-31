'use strict'
// Keep the editor non-interactive until we know it is in a top-level secure tab.
if(window.top===window.self&&window.isSecureContext){
 document.documentElement.classList.remove('studio-locked')
}else{
 document.addEventListener('DOMContentLoaded',()=>{
  const p=document.createElement('p')
  p.textContent='请在浏览器独立窗口中，使用 HTTPS 打开 Blinkman 创作台。'
  document.body.replaceChildren(p)
  document.documentElement.classList.remove('studio-locked')
 },{once:true})
}
