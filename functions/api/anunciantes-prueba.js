import {handle} from './anunciantes.js';
import {depositoControlado} from '../../portal-control/deposito-controlado.mjs';
const HOST='maintenance-portal-deposito.revista-quilmes-conectado.pages.dev';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVZkAAAAASUVORK5CYII=';
const json=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function prueba(request,env,fetcher=fetch){
 try{
 const u=new URL(request.url);
 if(!Number.isFinite(Date.parse(env.QC_PORTAL_QA_UNTIL))||Date.now()>=Date.parse(env.QC_PORTAL_QA_UNTIL)||u.hostname!==HOST||env.QC_PORTAL_QA_ENABLED!=='1'||env.QC_ADVERTISERS_ENABLED!=='0'||!env.QC_ADVERTISERS_QA_CONTROL||env.QC_ADVERTISERS_HOST!==HOST)return json({error:'Prueba deshabilitada'},503);
 const qa={...env,QC_ADVERTISERS_ENABLED:'1',QC_ADVERTISERS_CONTROL:env.QC_ADVERTISERS_QA_CONTROL};
 if(request.method==='GET'&&u.searchParams.get('config')==='1')return handle(request,qa,fetcher);
 if(request.method!=='POST'||request.headers.get('Origin')!==u.origin)return json({error:'Método u origen no permitido'},403);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'Formato inválido'},415);
 if(!request.body)return json({error:'Solicitud vacía'},400);
 const reader=request.body.getReader();let n=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>4096){await reader.cancel();return json({error:'Solicitud demasiado grande'},413)}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(n);let i=0;for(const b of chunks){bytes.set(b,i);i+=b.byteLength}
 let input;try{input=JSON.parse(new TextDecoder().decode(bytes))}catch{return json({error:'Solicitud inválida'},400)}
 if(!input||Object.keys(input).length!==1||typeof input.turnstile!=='string')return json({error:'Solo se permite la verificación ficticia'},400);
 const body={person:'PERSONA FICTICIA QA',business:'COMERCIO FICTICIO QA',phone:'1100000000',address:'',edition:'2027-01',format:'half',payment:'receipt',consent:true,turnstile:input.turnstile,ad:{type:'image/png',data:png},receipt:{type:'image/png',data:png}};
 const h=new Headers(request.headers);h.delete('Content-Length');h.delete('Authorization');
 const result=await handle(new Request(request.url,{method:'POST',headers:h,body:JSON.stringify(body)}),qa,fetcher);
 if(result.status!==201)return result;
 const {id}=await result.json(),d=depositoControlado(env.QC_ADVERTISERS_QA_CONTROL);
 const reg=await d.get('solicitudes/v2/registros/'+id),adj=await d.get('solicitudes/v2/adjuntos/'+id);
 const saved=await adj?.json();
 if(reg?.customMetadata?.person!==body.person||saved?.ad?.data!==png||saved?.receipt?.data!==png)return json({error:'No se confirmó la lectura de prueba'},503);
 return json({ok:true,verificacion:'Turnstile, escritura y lectura de adjuntos ficticios verificadas'},201);
 }catch{return json({error:'Prueba no confirmada'},503)}
}
export function onRequest(context){return prueba(context.request,context.env)}
