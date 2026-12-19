async function onRequest({request:r,env}){
 const db=env["manos amigas"], h=r.headers, reply=(x,status=200)=>Response.json(typeof x==='string'?{error:x}:x,{status,headers:{'Cache-Control':'no-store'}})
 if(!db)return reply('Falta configurar manos amigas.',503)
 if(!['POST','PUT'].includes(r.method)||h.get('X-App')!=='MA'||h.get('Origin')!==new URL(r.url).origin)return reply('Solicitud inválida',403)
 if(r.method==='PUT'){
 const n=Number(h.get('content-length'))
 if(!r.body||h.has('content-encoding')||h.get('X-Consent')!=='yes')return reply('Confirma el envío.',400)
 if(!Number.isSafeInteger(n)||n<17||n>80000000)return reply('Máximo 80 MB.',413)
 try{
 const {answers,note}=JSON.parse(decodeURIComponent(h.get('X-Case')||'{}'))
 if(!Array.isArray(answers)||answers.length!==4||!answers.every((v,i)=>Number.isInteger(v)&&v>=0&&v<[4,3,6,3][i])||answers[1]!==1||typeof note!=='string'||note.length>600)return reply('Revisa los datos del caso.',400)
 const path='adjuntos/'+crypto.randomUUID()
 await db.put(path,r.body,{httpMetadata:{contentType:'application/octet-stream',contentDisposition:'attachment'}})
 const head=await db.get(path,{range:{offset:0,length:17}})
 const bytes=new Uint8Array(await head.arrayBuffer()),starts=(...b)=>b.every((n,i)=>bytes[i]===n)
 if(!(starts(255,216,255)||starts(137,80,78,71,13,10,26,10)||String.fromCharCode(...bytes.slice(4,8))==='ftyp')){
 await db.delete(path);return reply('Selecciona JPG, PNG o MP4.',400)}
 const c={answers,note,file:path,kind:bytes[0]===255||bytes[0]===137?'Foto':'Video',size:n,log:[{date:new Date().toISOString(),status:0}]}
 for(let i=0;i<5;i++){
 c.id='MA-'+crypto.randomUUID().replaceAll('-','').toUpperCase()
 if(await db.put('pruebas/'+c.id+'.json',JSON.stringify(c),{onlyIf:{etagDoesNotMatch:'*'}}))return reply({id:c.id,attached:true,log:c.log},201)
 }
 await db.delete(path)
 return reply('No se generó el folio.',409)
 }catch{return reply('No se confirmó la recepción. Revisa el panel antes de repetir.',500)}
 }
 if(!h.has('content-length')||+h.get('content-length')>16384)return reply('Formulario demasiado largo.',413)
 try{
 const f=await r.formData(),get=k=>String(f.get(k)||''),op=get('op'),id=get('id').toUpperCase(),key=i=>'pruebas/'+i+'.json',date=new Date().toISOString()
 const admin=env.ADMIN_TOKEN?.length>=24&&h.get('Authorization')==='Bearer '+env.ADMIN_TOKEN
 if(!['create','get'].includes(op)&&!admin)return reply('Acceso restringido al equipo.',403)
 if(op==='list')return reply((await db.list({prefix:'pruebas/',limit:100})).objects.map(o=>o.key.slice(8,-5)).filter(valid))
 const publicData=c=>({id:c.id,log:c.log,attached:!!c.file})
 let c,obj
 if(op==='create'){
 const answers=JSON.parse(get('answers')),kind=get('kind'),note=get('note')
 if(!Array.isArray(answers)||answers.length!==4||!answers.every((n,i)=>Number.isInteger(n)&&n>=0&&n<[4,3,6,3][i])||!['Foto','Video','Mensaje','Publicación','Otro'].includes(kind)||note.length>600)return reply('Revisa el formulario.',400)
 c={answers,kind,note,log:[{date,status:0}]}
 }else{
 if(!valid(id)||!(obj=await db.get(key(id))))return reply('Verifica tu folio.',404)
 c=await obj.json()
 if(op==='get')return reply(publicData(c))
 if(op==='detail')return reply(c)
 if(op==='update'){
 const status=Number(get('status'))
 if(![0,1,2,3].includes(status))return reply('Estado inválido',400)
 if(c.log.at(-1).status!==status)c.log.push({date,status})
 }else if(op!=='attach')return reply('Operación inválida',400)
 }
 if(op==='attach'||f.has('file')||(op==='create'&&get('consent')!=='on'))return reply('Revisa el envío.',400)
 for(let i=0;i<(obj?1:10);i++){
 c.id=obj?id:'MA-'+crypto.randomUUID().replaceAll('-','').toUpperCase()
 if(await db.put(key(c.id),JSON.stringify(c),{onlyIf:obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}}))return reply(op==='update'?c:publicData(c))
 }

 return reply('Recarga y vuelve a intentar.',409)
 }catch{return reply('No se pudo confirmar el registro.',500)}
}
function valid(s){return /^(?:[A-Z0-9]{6}|MA-[A-F0-9]{32})$/.test(s)}

export default {fetch(request,env){
 if(new URL(request.url).pathname==='/api/casos')return onRequest({request,env})
 return env.ASSETS.fetch(request)
}}
