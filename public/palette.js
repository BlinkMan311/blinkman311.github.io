// Shared, device-local accent preference. No network requests or account access.
;(()=>{
 const key='blinkPalette'
 const root=document.documentElement
 const buttons=document.querySelectorAll('[data-color]')
 const icon=document.querySelector('link[rel="icon"]')
 const color=document.querySelector('meta[name="theme-color"]')
 const base=icon.href
 function paint(value){
  const hot=value==='hot'
  root.dataset.palette=hot?'hot':'royal'
  buttons.forEach(button=>button.setAttribute('aria-pressed',button.dataset.color===root.dataset.palette))
  icon.href=hot?new URL('cat-hot.svg',base).href:base
  if(color)color.content=hot?'#FF3B3B':'#1D4ED8'
 }
 function choose(value){
  paint(value)
  try{localStorage.setItem(key,value)}catch{}
 }
 buttons.forEach(button=>button.addEventListener('click',()=>choose(button.dataset.color)))
 window.addEventListener('storage',event=>{if(event.key===key||event.key===null)paint(event.newValue)})
 function restore(){
  try{paint(localStorage.getItem(key))}catch{paint('royal')}
 }
 window.addEventListener('pageshow',restore)
 restore()
})()
