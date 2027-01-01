// Offline, no real Supabase project or credentials. Node 24 and @electric-sql/pglite@0.6.4.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createRequire,stripTypeScriptTypes} from 'node:module'
import {resolve} from 'node:path'
const {PGlite}=createRequire(resolve('package.json'))('@electric-sql/pglite')
const sqlFile=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8')
const src=sqlFile('studio.ts').replace(/^import postgres .*$/m,'').replace('Deno.serve(handle)','')
const ts=stripTypeScriptTypes(src,{mode:'transform'})
const svc=await import('data:text/javascript;base64,'+Buffer.from(ts).toString('base64'))
const pg=new PGlite()
const stub='https://db.invalid'
const main='https://blinkman311.github.io'
globalThis.Deno={env:{get:k=>k==='SUPABASE_URL'?stub:null}}
const user={id:'actor'}
let role=true
const log=[]
const fail=(t)=>{throw Error(t)}
globalThis.fetch=async (address,o)=>{
 if(address===stub+'/auth/v1/user')return Response.json(user)
 if(address.startsWith(stub+'/rest/v1/blinkman_owners'))return Response.json(role?[user]:[])
 if(address.startsWith('https://sctapi.ftqq.com/')){
  const text=o.body.toString()
  assert(!text.includes('private')&&!text.includes('nickname'));log.push('wx')
  return Response.json({code:0})
 }
 if(address==='https://api.deepseek.com/chat/completions'){
  const data=JSON.parse(o.body)
  assert.equal(data.messages[1].content,'Text from the editor')
  assert.equal(data.messages.length,2)
  log.push('ai')
  const content=data.response_format?JSON.stringify({summary:'短摘要',tags:['网站','模型'],note:'推荐语'}):'编辑器中的文字'
  return Response.json({choices:[{message:{content},finish_reason:'stop'}]})
 }
 fail('Unexpected endpoint')
}
const run=conn=>async(strings,...params)=>{
 const text=strings.reduce((acc,s,i)=>acc+(i?'$'+i:'')+s,'')
 return (await conn.query(text,params)).rows
}
const sql=run(pg)
sql.begin=f=>pg.transaction(t=>f(run(t)))
try{
 await pg.exec(`create role anon; create role authenticated;
 create schema blinkman_private;
 create schema vault;
 create table blinkman_private.post_likes(post_id text);
 create table public.blinkman_comments(item text,state text,nick text,body text,created timestamptz default now());
 create table vault.secrets(id uuid primary key default gen_random_uuid(),name text unique,secret text);
 create view vault.decrypted_secrets as select id,secret as decrypted_secret from vault.secrets;
 create function vault.create_secret(text,text) returns uuid language sql as $f$ insert into vault.secrets(secret,name) values($1,$2) returning id $f$;
 create function vault.update_secret(uuid,text) returns void language sql as $f$ update vault.secrets set secret=$2 where id=$1 $f$;`)
 for(let i=0;i<2;i++)await pg.exec(sqlFile('studio.sql'))
 assert.equal((await svc.settings(sql)).ai,false)
 const post=(d,origin=main,auth='')=>svc.handle(new Request('https://functions.invalid/',{method:'POST',headers:{origin,'Content-Type':'application/json',apikey:'sb_publishable_mock',authorization:auth},body:JSON.stringify(d)}))
 for(const action of ['settings','stats','connect','disconnect','test','ai']){
  assert.equal((await post({action})).status,403)
  assert.equal((await post({action},'https://other.invalid')).status,403)
  role=false;assert.equal((await post({action},main,'Bearer '+'x'.repeat(32))).status,403)
 }
 role=true
 for(const d of [{action:'event',item:'other'},{action:'notice',item:'not-public'},{action:'event',item:'motion',device:'phone'}])assert.equal((await post(d)).status,400)
 assert.equal((await post({action:'ai',text:' '.repeat(64500)})).status,413)
 const one={visitor:crypto.randomUUID(),item:'motion',event:'view',source:'direct',device:'android'}
 for(const e of [one,one,{...one,visitor:crypto.randomUUID(),device:'windows'},{...one,item:'@home'},{...one,event:'share'},{...one,event:'poster'}])await svc.record(sql,svc.eventInput(e))
 await sql`insert into blinkman_private.post_likes values('motion')`
 await sql`insert into public.blinkman_comments values('motion','public','nickname','private',now())`
 for(const days of [1,7,30]){
  const result=await svc.stats(sql,days)
  assert.equal(result.daily.length,days)
  assert.equal(result.groups.find(r=>r.item==='motion').views,3)
  assert.equal(result.likes[0].n,1)
  assert.equal(result.comments[0].n,1)
  assert.deepEqual(result.periods.find(p=>p.days===days),{days,visitors:2,views:4,shares:1,posters:1})
  for(const hidden of [one.visitor,'private','nickname'])assert(!JSON.stringify(result).includes(hidden))
 }
 await svc.notify(sql,false,'motion')
 assert.deepEqual(log,[])
 const wx={action:'connect',service:'wechat',secret:'SCT'+'x'.repeat(32)}
 const ai={action:'connect',service:'deepseek',model:'deepseek-flash',base:'https://api.deepseek.com/v1',secret:'sk-'+'x'.repeat(33)}
 for(const d of [{...wx,secret:'bad'},{...ai,base:'https://api.deepseek.com.evil.invalid'},{...ai,model:'wrong'},{...ai,secret:'no'}])assert.throws(()=>svc.config(d))
 for(const d of [wx,ai,{...ai,secret:'sk-'+'y'.repeat(33)},{...ai,secret:''}]){
  const result=await svc.configure(sql,svc.config(d))
  assert(!JSON.stringify(result).includes('SCT')&&!JSON.stringify(result).includes('sk-'))
 }
 assert.equal((await svc.settings(sql)).ai,true)
 await svc.notify(sql,false,'motion')
 assert.equal(log.length,0)
 await sql`insert into public.blinkman_comments values('motion','pending','nickname','private',now())`
 await svc.notify(sql,false,'cz10');assert.equal(log.length,0)
 await svc.notify(sql,false,'motion');await svc.notify(sql,false,'motion')
 assert.deepEqual(log,['wx'])
 for(let n=0;n<4;n++)await svc.notify(sql,true,'')
 await assert.rejects(()=>svc.notify(sql,true,''))
 assert.equal(log.length,5)
 assert.equal((await svc.settings(sql)).used,5)
 const input={mode:'translate',text:'Text from the editor',model:ai.model}
 assert.deepEqual(await svc.assist(sql,input),{translation:'编辑器中的文字'})
 assert.deepEqual((await svc.assist(sql,{...input,mode:'suggest'})).tags,['网站','模型'])
 assert.equal(log.length,7)
 assert.throws(()=>svc.aiInput({...input,text:'a'.repeat(12001)}))
 assert.throws(()=>svc.aiInput({...input,mode:'chat'}))
 for(const d of [wx,ai])await svc.configure(sql,svc.config({...d,action:'disconnect'}))
 assert.equal((await sql`select id from vault.secrets`).length,0)
 await assert.rejects(()=>svc.assist(sql,input))
 const frozen=await svc.settings(sql)
 assert(!frozen.ai&&!frozen.wechat)
 for(const name of ['studio_counts','studio_windows','studio_settings']){
  const [security]=await sql`select relrowsecurity,has_table_privilege('anon',oid,'select') as visible,has_table_privilege('authenticated',oid,'insert') as writable from pg_class where relname=${name}`
  assert(security.relrowsecurity&&!security.visible&&!security.writable)
 }
 console.log('OK • migration twice, RLS, origin, owner, 1/7/30 days, deduplication, privacy, Vault mocks, notice limits, DeepSeek mocks, disconnect')
}catch(e){console.error(e.message,e.code,e.detail||'',(e.stack||'').split('\n').filter(l=>l.includes('test_studio.mjs:')).join('').slice(0,140));process.exitCode=1}
finally{await pg.close()}

