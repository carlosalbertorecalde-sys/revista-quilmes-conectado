import { ControlCarga } from "./control.mjs";
import { PresupuestoR2 } from "./operaciones.mjs";
import { enviarAviso } from "./avisos.mjs";
import { autorizarMonitor } from "./monitor.mjs";
import { confirmarEdicion, clienteGit } from "./confirmacion.mjs";
export class CuotaQC {
  constructor(ctx,env){this.env=env;this.bucket=new PresupuestoR2(ctx.storage,env.QC_IMAGENES);this.control=new ControlCarga(ctx.storage,this.bucket)}
  async fetch(request){
    try{
      const path=new URL(request.url).pathname;
      if(request.method==="GET"&&path==="/estado")return Response.json(await this.control.estado());
      if(request.method==="POST"&&path==="/carga"){
        const key="qc/"+crypto.randomUUID()+".webp";
        const r=await this.control.guardar(key,await request.arrayBuffer());
        return Response.json(r,{status:r.status});
      }
      if(request.method==="POST"&&path==="/confirmar"){
        const input=await request.json(),auth=request.headers.get("Authorization");
        const result=await this.control.serial(()=>confirmarEdicion(input,clienteGit(auth),async key=>Boolean(await this.bucket.head(key))));
        return Response.json(result);
      }
      if(request.method==="POST"&&path==="/aviso-github")return Response.json(await this.control.avisoGitHub());
      if(request.method==="POST"&&path==="/mantenimiento"){
        const r=await this.control.reconciliar();
        const avisos=this.env.QC_AVISOS_ACTIVOS==="1"?await this.control.procesarAvisos(a=>enviarAviso(this.env,a)):{enviados:0};
        const limpieza=this.env.QC_REVISION_ACTIVA==='1'?await this.control.revisarLimpieza():{soloInforme:true,deshabilitada:true};
        return Response.json({...r,...avisos,limpieza});
      }
      if(request.method==="GET"&&path.startsWith("/objeto/")){
        const key=path.slice("/objeto/".length);
        if(!claveValida(key))return new Response(null,{status:404});
        const image=await this.bucket.get(key);
        return image?new Response(image.body,{headers:{"Content-Type":"image/webp"}}):new Response(null,{status:404});
      }
      return new Response("Not found",{status:404});
    }catch{return Response.json({error:"Control de almacenamiento no disponible; carga no confirmada"},{status:503})}
  }
}
import {claveValida,propietario,publicada,cuerpoLimitado,firma,verificarFirma} from "./seguridad.mjs";
const PANEL="https://revista-quilmes-conectado.pages.dev", WORKER="https://revista-quilmes-admin.carlosalbertorecalde.workers.dev";
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
function json(data,status=200,cors=false){return Response.json(data,{status,headers:{...headers,...(cors?{"Access-Control-Allow-Origin":PANEL,"Vary":"Origin"}:{})}})}
async function ediciones(){return Promise.all(["anuncios.json","borrador.json"].map(async p=>{const r=await fetch(PANEL+"/"+p,{cache:"no-store",redirect:"error"});if(!r.ok)throw Error("Edición no disponible");return r.json()}))}

// Diagnóstico temporal: no habilita API de producción, no acepta archivos ni claves de objetos.
async function pruebaR2(request,env,url){
 const preview=/^[a-z0-9-]+-revista-quilmes-admin\.carlosalbertorecalde\.workers\.dev$/.test(url.hostname);
 if(!preview)return new Response("No disponible",{status:404});
 const expectedHost="feature-r2-prueba-conexion-revista-quilmes-admin.carlosalbertorecalde.workers.dev";
 const diagnostic=(code)=>new Response(code,{status:503,headers:{"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"}});
 if(url.hostname!==expectedHost)return new Response("No disponible",{status:404});
 if(env.QC_ACTIVAR!=="0")return diagnostic("QC-D1: configuración de aislamiento no aplicada.");
 if(!env.QC_IMAGENES)return diagnostic("QC-D2: falta vinculación R2 de pruebas.");
 if(typeof env.QC_PRUEBA_SECRET!=="string")return diagnostic("QC-D3: clave de pruebas no incorporada.");
 if(env.QC_PRUEBA_SECRET.length<32||env.QC_PRUEBA_SECRET.length>256)return diagnostic("QC-D4: clave de pruebas fuera de longitud admitida (32 a 256 caracteres).");
 const h={"Cache-Control":"no-store","Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'","Referrer-Policy":"same-origin","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"};
 const page=(message,status=200)=>new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Prueba R2</title><h1>Quilmes Conectado · Prueba R2</h1><p>'+message+'</p><form method="post" action="/prueba-r2"><label>Clave privada de pruebas <input type="password" name="clave" required maxlength="256" autocomplete="off"></label><button type="submit">Comprobar R2</button></form><p>Solo escribe un marcador fijo de diagnóstico; no modifica la revista.</p></html>',{status,headers:h});
 if(request.method==="GET")return page("Formulario corregido. Ingresá tu clave para comprobar la escritura y lectura.");
 if(request.method!=="POST")return page("Método no admitido.",405);
 if(request.headers.get("Origin")!==url.origin)return page("Origen de la solicitud no admitido.",403);
 if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return page("Formato de formulario no admitido.",415);
 try{
  const form=new URLSearchParams(new TextDecoder().decode(await cuerpoLimitado(request,2048)));
  const clave=form.get("clave")||"";
  if(clave.length<32||clave.length>256)return page("Clave incorrecta.",401);
  const enc=new TextEncoder();
  const a=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(clave)));
  const b=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(env.QC_PRUEBA_SECRET)));
  let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
  if(diff!==0)return page("Clave incorrecta.",401);
  const key="_qc_diagnostico/prueba-r2.txt",value="Quilmes Conectado R2 OK";
  const stored=await env.QC_IMAGENES.put(key,value,{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"text/plain"}});
  const found=await env.QC_IMAGENES.get(key);
  if(!found||await found.text()!==value)return page("Lectura no verificada.",503);
  return page(stored?"OK: escritura y lectura verificadas. Marcador de 22 bytes guardado.":"OK: marcador existente leído; no se sobrescribió. La escritura fue realizada en una prueba anterior.");
 }catch{return page("No se pudo verificar R2. Revisar configuración.",503)}
}

export default {
 async scheduled(controller,env,ctx){
  if(env.QC_ACTIVAR!=="1")return;
  const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
  ctx.waitUntil((async()=>{const r=await stub.fetch("https://interno/mantenimiento",{method:"POST"});if(!r.ok)throw Error("Mantenimiento R2 no confirmado")})());
 },
 async fetch(request,env){
  const url=new URL(request.url),p=url.pathname,method=request.method;
  if(p==="/prueba-r2")return pruebaR2(request,env,url);
  if(p==="/"&&method==="GET")return new Response("Hello World!");
  if(p==="/health"&&method==="GET")return json({servicio:"quilmes-conectado-r2",vinculacion:Boolean(env.QC_IMAGENES),control:Boolean(env.QC_CUOTA),cargasHabilitadas:env.QC_ACTIVAR==="1"});
  if(env.QC_ACTIVAR!=="1")return json({error:"Integración aún deshabilitada"},503);
  try{
   if(p==="/monitor/aviso"&&method==="POST"){
    if(env.QC_MONITOR_ACTIVO!=="1"||!await autorizarMonitor(request,env.QC_MONITOR_SECRET))return json({error:"No autorizado"},401);
    const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
    const r=await stub.fetch("https://interno/aviso-github",{method:"POST"});
    return json(await r.json(),r.status);
   }
   if(p.startsWith("/api/")){
    if(request.headers.get("Origin")!==PANEL)return json({error:"Origen no autorizado"},403);
    if(method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":PANEL,"Access-Control-Allow-Methods":"POST, GET, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Vary":"Origin"}});
    if(!await propietario(request))return json({error:"No autorizado"},401,true);
    if(p==="/api/carga"&&method==="POST"){
     if(request.headers.get("Content-Type")!=="image/webp")return json({error:"Formato no admitido"},415,true);
     const body=await cuerpoLimitado(request,5000000);
     const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
     const r=await stub.fetch("https://interno/carga",{method:"POST",body});return json(await r.json(),r.status,true);
    }
    if(p==="/api/estado"&&method==="GET"){
     const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));const r=await stub.fetch("https://interno/estado");return json(await r.json(),r.status,true);
    }
    if(p==="/api/confirmar"&&method==="POST"){
     const input=JSON.parse(new TextDecoder().decode(await cuerpoLimitado(request,2000)));
     const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
     const r=await stub.fetch("https://interno/confirmar",{method:"POST",headers:{Authorization:request.headers.get("Authorization"),"Content-Type":"application/json"},body:JSON.stringify(input)});
     return json(await r.json(),r.status,true);
    }
    if(p==="/api/vista"&&method==="POST"){
     const keys=JSON.parse(new TextDecoder().decode(await cuerpoLimitado(request,100000)));
     if(!Array.isArray(keys)||keys.length>500||keys.some(k=>!claveValida(k)))return json({error:"Claves inválidas"},400,true);
     const exp=Math.floor(Date.now()/1000)+900,result={};
     for(const key of new Set(keys))result[key]=WORKER+"/imagenes/"+key+"?exp="+exp+"&sig="+await firma(env.QC_PREVIEW_SECRET,key,exp);
     return json(result,200,true);
    }
    return json({error:"Ruta no encontrada"},404,true);
   }
   if(method==="GET"&&p.startsWith("/imagenes/")){
    const key=p.slice("/imagenes/".length);
    if(!claveValida(key))return json({error:"Imagen no encontrada"},404);
    const signed=url.searchParams.has("sig")&&await verificarFirma(env.QC_PREVIEW_SECRET,key,url.searchParams.get("exp"),url.searchParams.get("sig"),Date.now());
    if(!signed&&!publicada(await ediciones(),key,Date.now()))return json({error:"Imagen no encontrada"},404);
    const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
    const image=await stub.fetch("https://interno/objeto/"+key);
    if(!image.ok)return json({error:"Imagen no disponible"},image.status);
    return new Response(image.body,{headers:{...headers,"Content-Type":"image/webp","Content-Security-Policy":"default-src 'none'"}});

   }
   return json({error:"Ruta no encontrada"},404);
  }catch{return json({error:"Servicio no disponible; no repetir cargas sin verificar"},503,p.startsWith("/api/")&&request.headers.get("Origin")===PANEL)}
 }
};
