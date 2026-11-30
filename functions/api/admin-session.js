import {handle as portal} from './anunciantes.js';
const HOST='https://revista-quilmes-conectado.pages.dev', GIT='https://api.github.com/repos/carlosalbertorecalde-sys/revista-quilmes-conectado/', WORKER='https://revista-quilmes-r2.carlosalbertorecalde.workers.dev', NAME='__Host-QCAdmin', TTL=30*86400;
const safe={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=a=>btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
const tokenOk=t=>typeof t==='string'&&/^[A-Za-z0-9_]{20,255}$/.test(t);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function response(d,status=200,cookie){return Response.json(d,{status,headers:{...safe,...(cookie?{'Set-Cookie':cookie}:{})}})}
const cookie=(v,age=TTL)=>NAME+'='+v+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict';
async function key(secret){return crypto.subtle.importKey('raw',Uint8Array.from(secret.match(/../g),v=>parseInt(v,16)),{name:'AES-GCM'},false,['encrypt','decrypt'])}
async function seal(token,secret,now){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(NAME+HOST)},await key(secret),enc.encode(JSON.stringify({token,exp:now+TTL})));return b64(iv)+'.'+b64(new Uint8Array(data))}
async function unseal(request,secret,now){try{const matches=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(NAME+'='));if(matches.length!==1)return null;const raw=matches[0].slice(NAME.length+1);if(raw.length>1024||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(raw))return null;const [a,b]=raw.split('.'),iv=un64(a);if(iv.length!==12)return null;const d=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode(NAME+HOST)},await key(secret),un64(b))));return tokenOk(d.token)&&Number.isSafeInteger(d.exp)&&d.exp>now&&d.exp<=now+TTL?d.token:null}catch{return null}}
function githubHeaders(token){return {'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','User-Agent':'Quilmes-Conectado-Admin','X-GitHub-Api-Version':'2022-11-28'}}
async function authorized(token,fetcher){const h=githubHeaders(token);const u=await fetcher('https://api.github.com/user',{headers:h,redirect:'manual'});if(u.status===401||u.status===403)return false;if(!u.ok)throw Error('GitHub no disponible');const p=await u.json();if(p.id!==351245470||p.login!=='carlosalbertorecalde-sys')return false;const r=await fetcher(GIT.slice(0,-1),{headers:h,redirect:'manual'});if(r.status===401||r.status===403||r.status===404)return false;if(!r.ok)throw Error('GitHub no disponible');const d=await r.json();return d.permissions?.admin===true||d.permissions?.push===true}
async function bodyLimit(request,max){if(Number(request.headers.get('Content-Length'))>max||!request.body)throw Error('Cuerpo inválido');const chunks=[];let size=0;const reader=request.body.getReader();try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('Cuerpo demasiado grande')}chunks.push(value)}}finally{reader.releaseLock()}const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}return bytes}
function gitPath(path,method){if(method==='GET')return /^(?:contents\/(?:anuncios|borrador)\.json\?ref=(?:main|[a-f0-9]{40})|git\/ref\/heads\/main|git\/commits\/[a-f0-9]{40})$/.test(path);return method==='POST'&&['git/trees','git/commits'].includes(path)}
function gitBody(path,bytes){const d=JSON.parse(dec.decode(bytes)),sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);if(path==='git/trees')return d&&Object.keys(d).every(k=>['base_tree','tree'].includes(k))&&sha(d.base_tree)&&Array.isArray(d.tree)&&d.tree.length===1&&d.tree.every(t=>Object.keys(t).every(k=>['path','mode','type','content'].includes(k))&&['anuncios.json','borrador.json'].includes(t.path)&&t.mode==='100644'&&t.type==='blob'&&typeof t.content==='string');return d&&Object.keys(d).every(k=>['message','tree','parents'].includes(k))&&typeof d.message==='string'&&d.message.length<=500&&sha(d.tree)&&Array.isArray(d.parents)&&d.parents.length===1&&sha(d.parents[0])}
function relay(r){const h=new Headers(safe);for(const name of ['Content-Type','Content-Disposition','Retry-After','X-RateLimit-Remaining','X-RateLimit-Reset']){const v=r.headers.get(name);if(v)h.set(name,v)}return new Response(r.body,{status:r.status,headers:h})}
export async function session(request,env,fetcher=(url,init)=>globalThis.fetch(url,init),now=Math.floor(Date.now()/1000)){
 try{
 const url=new URL(request.url),method=request.method,action=url.searchParams.get('action');
 if(url.origin!==HOST||env.QC_ADMIN_SESSION_ENABLED!=='1'||!hex(env.QC_ADMIN_SESSION_KEY))return response({error:'Sesión persistente no disponible.'},503);
 if(request.headers.get('X-QC-Admin')!=='1'||(request.headers.get('Sec-Fetch-Site')&&request.headers.get('Sec-Fetch-Site')!=='same-origin')||(method!=='GET'&&request.headers.get('Origin')!==HOST))return response({error:'Origen no autorizado.'},403);
 const secret=env.QC_ADMIN_SESSION_KEY;
 if(action==='logout'&&method==='POST')return response({ok:true},200,cookie('',0));
 if(action==='login'&&method==='POST'){
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))return response({error:'Formato inválido.'},415);
  const d=JSON.parse(dec.decode(await bodyLimit(request,1024)));
  if(!tokenOk(d?.token)||!await authorized(d.token,fetcher))return response({error:'Acceso administrativo no autorizado.'},403,cookie('',0));
  return response({active:true},200,cookie(await seal(d.token,secret,now)));
 }
 const token=await unseal(request,secret,now);
 if(action==='restore'&&method==='GET'){
  if(!token)return response({active:false},200,cookie('',0));
  if(!await authorized(token,fetcher))return response({active:false},200,cookie('',0));
  return response({active:true},200,cookie(await seal(token,secret,now)));
 }
 if(!token)return response({error:'Sesión vencida. Conectá GitHub nuevamente.'},401,cookie('',0));
 if(action!=='proxy')return response({error:'Operación no autorizada.'},403);
 const target=url.searchParams.get('target'),path=url.searchParams.get('path')||'';
 if(target==='github'&&gitPath(path,method)){
  const h=githubHeaders(token);let bytes;if(method==='POST'){bytes=await bodyLimit(request,2000000);if(!gitBody(path,bytes))return response({error:'Operación GitHub no autorizada.'},403);h['Content-Type']='application/json'}
  return relay(await fetcher(GIT+path,{method,headers:h,redirect:'manual',...(bytes?{body:bytes}:{})}));
 }
 if(target==='r2'&&method==='POST'&&['/api/carga','/api/vista','/api/confirmar'].includes(path)){
  const ct=path==='/api/carga'?'image/webp':'application/json';if(request.headers.get('Content-Type')!==ct)return response({error:'Formato inválido.'},415);
  const bytes=await bodyLimit(request,path==='/api/carga'?5000000:100000);
  return relay(await fetcher(WORKER+path,{method,headers:{Authorization:'Bearer '+token,Origin:HOST,'Content-Type':ct},body:bytes,redirect:'manual'}));
 }
 if(target==='portal'&&['GET','PATCH'].includes(method)&&(/^\?(?:cursor=[^#]{1,4096}|id=[a-f0-9-]{36}&file=(?:ad|receipt)(?:&ready=1)?)$/.test(path)||path==='')){
  const h=new Headers({'Authorization':'Bearer '+token});for(const k of ['CF-Connecting-IP','Origin','Content-Type']){const v=request.headers.get(k);if(v)h.set(k,v)}
  const bytes=method==='PATCH'?await bodyLimit(request,4096):null;
  return relay(await portal(new Request(HOST+'/api/anunciantes'+path,{method,headers:h,...(bytes?{body:bytes}:{})}),env,fetcher));
 }
 return response({error:'Operación no autorizada.'},403);
 }catch{return response({error:'No se pudo completar la operación administrativa.'},503)}
}
export function onRequest(context){return session(context.request,context.env)}
