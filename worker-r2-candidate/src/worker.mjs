import {RespaldoComercial,claveRespaldo,estadoRespaldo,exportarUltimaCopia} from "./respaldo-comercial.mjs";
import {reservarIntento} from "../../portal-control/antiabuso.mjs";
import { leerEdicionesSeguras } from "./limpieza-automatica.mjs";
import { diagnosticoLectura } from "./diagnostico-lectura.mjs";
import { puentePortal } from "../../portal-control/puente.mjs";
import { ControlCarga } from "./control.mjs";
import { PresupuestoR2 } from "./operaciones.mjs";
import { enviarAviso } from "./avisos.mjs";
import { autorizarMonitor } from "./monitor.mjs";
import { autorizarGithub } from "./github-oidc.mjs";
import { confirmarEdicion, clienteGit } from "./confirmacion.mjs";
import { depositoQA } from "../../portal-control/deposito-qa.mjs";
import {portalPermitido} from "../../portal-control/acceso-portal.mjs";
export class CuotaQC {
  constructor(ctx,env){
    this.env=env;this.store=ctx.storage;this.bucket=new PresupuestoR2(ctx.storage,env.QC_IMAGENES);
    const shared=env.QC_CUOTA_CONJUNTA_READY==="1";
    if(shared&&(!env.QC_ADVERTISERS||!env.QC_R2_PRUEBAS))throw Error("Inventario conjunto incompleto");
    const bounded=b=>({list:async o=>{await this.bucket.usar("A");return b.list(o)},get:async k=>{await this.bucket.usar("B");return b.get(k)},put:async(k,v,o)=>b.put(k,v,o)});
    const privateBucket=shared?bounded(env.QC_ADVERTISERS):null;
    this.control=new ControlCarga(ctx.storage,this.bucket,shared?[privateBucket,bounded(env.QC_R2_PRUEBAS)]:null);
    this.portal=shared?puentePortal({bucket:env.QC_ADVERTISERS,cuota:{escribir:(source,bytes,write)=>{if(source!=="anunciantes")throw Error("Origen inválido");return this.control.guardarPortal(bytes,write)}},usarOperacion:c=>this.bucket.usar(c),serialLectura:fn=>this.control.serial(fn)}):null;
    this.qa=shared&&env.QC_PORTAL_QA==="1"?puentePortal({bucket:depositoQA(env.QC_R2_PRUEBAS),cuota:{escribir:(source,bytes,write)=>{if(source!=="anunciantes")throw Error("Origen inválido");return this.control.guardarPortal(bytes,write)}},usarOperacion:c=>this.bucket.usar(c),serialLectura:fn=>this.control.serial(fn)}):null;
  }
  async fetch(request){
    try{
      const path=new URL(request.url).pathname;
      if(path.startsWith("/qa-portal/")&&this.qa){
        if(path==="/qa-portal/rate"){
          if(request.method!=="POST")return new Response(null,{status:405});
          const raw=await request.text();if(raw.length>512)return new Response(null,{status:413});
          const d=JSON.parse(raw),store={get:k=>this.store.get("qa:"+k),put:(k,v)=>this.store.put("qa:"+k,v)};
          const allowed=await this.control.serial(()=>reservarIntento(store,d.tipo,d.id));
          return Response.json({ok:allowed,value:allowed},{status:allowed?200:429});
        }
        const url=new URL(request.url);url.pathname=path.slice(10);
        return this.qa(new Request(url,request));
      }
      if(path.startsWith("/portal/")&&this.portal){
        if(path!=="/portal/rate"&&!portalPermitido(this.env,path.slice(7)))return new Response(null,{status:503});
        if(path==="/portal/rate"){
          if(request.method!=="POST")return new Response(null,{status:405});
          const raw=await request.text();if(raw.length>512)return new Response(null,{status:413});
          const d=JSON.parse(raw);
          if(!portalPermitido(this.env,"/rate",d.tipo))return new Response(null,{status:503});
          const allowed=await this.control.serial(()=>reservarIntento(this.store,d.tipo,d.id));
          return Response.json({ok:allowed,value:allowed},{status:allowed?200:429});
        }
        const url=new URL(request.url);url.pathname=path.slice(7);
        return this.portal(new Request(url,request));
      }
      if(request.method==="GET"&&path==="/mantenimiento/respaldo-exportar"){
        const copy=await exportarUltimaCopia({store:this.store,env:this.env,control:this.control,usarOperacion:c=>this.bucket.usar(c)});
        return new Response(copy.body,{headers:{"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="QC_RESPALDO_'+copy.dia+'.json"',"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
      }
      if(request.method==="GET"&&path==="/mantenimiento/respaldo-estado"){
        return Response.json(await estadoRespaldo(this.store,this.env));
      }
      if(request.method==="POST"&&(path==="/mantenimiento/respaldo-comercial"||path==="/mantenimiento/respaldo-manual")){
        if(path==="/mantenimiento/respaldo-manual"&&this.env.QC_RESPALDO_MANUAL_READY!=="1")return Response.json({habilitado:false},{status:503});
        if(this.env.QC_RESPALDO_COMERCIAL!=="1"||this.env.QC_RESPALDO_POLITICA_READY!=="1"||this.env.QC_CUOTA_CONJUNTA_READY!=="1"||!this.env.QC_ADVERTISERS)return Response.json({habilitado:false});
        this.respaldo??=new RespaldoComercial({control:this.control,bucket:this.env.QC_ADVERTISERS,store:this.store,usarOperacion:c=>this.bucket.usar(c),clave:claveRespaldo(this.env.QC_RESPALDO_KEY)});
        return Response.json(path==='/mantenimiento/respaldo-manual'?await this.respaldo.manual():await this.respaldo.diario());
      }
      if(request.method==="GET"&&path==="/estado"){
        try{return Response.json(await this.control.estado())}
        catch(e){return Response.json({codigo:["QC-E3","QC-E4","QC-E5"].includes(e?.message)?e.message:"QC-E3"},{status:503})}
      }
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
      if(request.method==="GET"&&path==="/mantenimiento/verificar-lectura"){
        try{await leerEdicionesSeguras();return Response.json({coinciden:true})}catch(e){const msg=String(e?.message||"");const motivo=/^(github-(?:red|sha|http-\d{3})|git-(?:refs-(?:http-\d{3}|tipo|tamano)|manifiesto-http-\d{3})|referencias-(?:invalidas|incompletas|duplicadas)|pages-http-\d{3}|ediciones-no-coinciden)$/.test(msg)?msg:"lectura-no-confirmada";return Response.json({coinciden:false,motivo},503)}
      }
      if(request.method==="GET"&&path==="/mantenimiento/diagnostico")return Response.json(await diagnosticoLectura());
      if(request.method==="GET"&&path==="/mantenimiento/estado")return Response.json(await this.control.estadoMantenimiento());
      if(request.method==="POST"&&path==="/mantenimiento/informe"){
        const input=await request.json();
        return Response.json(await this.control.revisarLimpieza(Date.now(),input));
      }
      if(request.method==="POST"&&path==="/mantenimiento/automatico"){
        if(this.env.QC_LIMPIEZA_AUTOMATICA!=="1")return Response.json({habilitada:false});
        return Response.json(await this.control.limpiezaAutomatica());
      }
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
const PANEL="https://revista-quilmes-conectado.pages.dev", WORKER="https://revista-quilmes-r2.carlosalbertorecalde.workers.dev";
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
function json(data,status=200,cors=false){return Response.json(data,{status,headers:{...headers,...(cors?{"Access-Control-Allow-Origin":PANEL,"Vary":"Origin"}:{})}})}
async function ediciones(){return Promise.all(["anuncios.json","borrador.json"].map(async p=>{const r=await globalThis.fetch(PANEL+"/"+p,{redirect:"manual"});if(!r.ok)throw Error("Edición no disponible");return r.json()}))}

export default {
 async scheduled(controller,env,ctx){
  if(env.QC_ACTIVAR!=="1")return;
  const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
  ctx.waitUntil((async()=>{const r=await stub.fetch("https://interno/mantenimiento",{method:"POST"});if(!r.ok)throw Error("Mantenimiento R2 no confirmado");if(env.QC_LIMPIEZA_AUTOMATICA==="1"){const c=await stub.fetch("https://interno/mantenimiento/automatico",{method:"POST"});if(!c.ok)throw Error("Limpieza R2 no confirmada")}if(env.QC_RESPALDO_COMERCIAL==="1"&&env.QC_RESPALDO_POLITICA_READY==="1"){const b=await stub.fetch("https://interno/mantenimiento/respaldo-comercial",{method:"POST"});if(!b.ok)throw Error("Respaldo comercial no confirmado")}})());
 },
 async fetch(request,env){
  const url=new URL(request.url),p=url.pathname,method=request.method;
  if(p==="/"&&method==="GET")return new Response("Hello World!");
  if(p==="/health"&&method==="GET")return json({servicio:"quilmes-conectado-r2",vinculacion:Boolean(env.QC_IMAGENES),control:Boolean(env.QC_CUOTA),cargasHabilitadas:env.QC_ACTIVAR==="1"});
  if(p==="/monitor/respaldo"&&method==="GET"){
    if(env.QC_MONITOR_ACTIVO!=="1"||!await autorizarMonitor(request,env.QC_MONITOR_SECRET))return json({error:"No autorizado"},401);
    try{
      if(!env.QC_CUOTA)return json({error:"No disponible"},503);
      const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
      const r=await stub.fetch("https://interno/mantenimiento/respaldo-estado");
      if(!r.ok)return json({error:"No disponible"},503);
      return json(await r.json());
    }catch{return json({error:"No disponible"},503)}
  }
  if(p==="/monitor/estado"&&method==="GET"){
    if(env.QC_MONITOR_ACTIVO!=="1"||!await autorizarMonitor(request,env.QC_MONITOR_SECRET))return json({error:"No autorizado"},401);
    try{
      if(!env.QC_CUOTA)return json({error:"QC-E1"},503);
      const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
      const r=await stub.fetch("https://interno/estado");
      if(!r.ok){
        const detail=await r.json().catch(()=>null);
        return json({error:["QC-E3","QC-E4","QC-E5"].includes(detail?.codigo)?detail.codigo:"QC-E2"},503);
      }
      const s=await r.json();
      if(s.version!==1||!Number.isSafeInteger(s.bytes)||s.bytes<0)return json({error:"QC-E6"},503);
      return json({version:s.version,bytes:s.bytes,limite:9000000000,bloqueado:s.bytes>=9000000000||s.bloqueoBytes!==undefined});
    }catch{return json({error:"QC-E7"},503)}
  }
  if(env.QC_ACTIVAR!=="1")return json({error:"Integración aún deshabilitada"},503);
  try{
   if(p==="/monitor/github"&&method==="POST"){
    let stage="claims";
    if(env.QC_MONITOR_ACTIVO!=="1"||!await autorizarGithub(request,(url,init)=>globalThis.fetch(url,init),Date.now(),s=>{stage=s}))return json({error:"No autorizado",...(stage==="claims"?{}:{diagnostico:stage})},401);
    const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
    const r=await stub.fetch("https://interno/aviso-github",{method:"POST"});
    return json(await r.json(),r.status);
   }
   if(p==="/monitor/informe"&&method==="POST"){
    if(env.QC_MONITOR_ACTIVO!=="1"||!await autorizarMonitor(request,env.QC_MONITOR_SECRET))return json({error:"No autorizado"},401);
    const input=JSON.parse(new TextDecoder().decode(await cuerpoLimitado(request,2000000)));
    const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
    const r=await stub.fetch("https://interno/mantenimiento/informe",{method:"POST",body:JSON.stringify(input),headers:{"Content-Type":"application/json"}});
    return json(await r.json(),r.status);
   }
   if(p==="/monitor/verificar-lectura"&&method==="GET"){
    if(env.QC_MONITOR_ACTIVO!=="1"||!await autorizarMonitor(request,env.QC_MONITOR_SECRET))return json({error:"No autorizado"},401);
    const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
    const r=await stub.fetch("https://interno/mantenimiento/verificar-lectura");
    return json(await r.json(),r.status);
   }
   if(p==="/monitor/diagnostico"&&method==="GET"){
    if(env.QC_MONITOR_ACTIVO!=="1"||!await autorizarMonitor(request,env.QC_MONITOR_SECRET))return json({error:"No autorizado"},401);
    const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
    const [edge,r]=await Promise.all([diagnosticoLectura(),stub.fetch("https://interno/mantenimiento/diagnostico")]);
    return json({edge,control:r.ok?await r.json():{status:r.status}},r.ok?200:503);
   }
   if(p==="/monitor/mantenimiento"&&["GET","POST"].includes(method)){
    if(env.QC_MONITOR_ACTIVO!=="1"||!await autorizarMonitor(request,env.QC_MONITOR_SECRET))return json({error:"No autorizado"},401);
    const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
    const r=await stub.fetch("https://interno/mantenimiento"+(method==="GET"?"/estado":""),{method});
    return json(await r.json(),r.status);
   }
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
    if(p==="/api/respaldo-manual"&&method==="POST"){
     if(env.QC_RESPALDO_MANUAL_READY!=="1"||env.QC_RESPALDO_COMERCIAL!=="1"||env.QC_RESPALDO_POLITICA_READY!=="1")return json({error:"Respaldo manual deshabilitado"},503,true);
     const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
     const r=await stub.fetch("https://interno/mantenimiento/respaldo-manual",{method:"POST"});
     if(!r.ok)return json({error:"Respaldo manual no confirmado"},503,true);
     const d=await r.json();
     if(d.estado==='limite-manual')return json({realizado:false,estado:d.estado},429,true);
     if(d.estado!=='confirmado'||d.realizado!==true)return json({error:"Respaldo manual no confirmado"},503,true);
     return json({realizado:true,estado:"confirmado"},200,true);
    }
    if(p==="/api/respaldo-exportar"&&method==="GET"){
     if(env.QC_RESPALDO_EXPORT_READY!=="1"||env.QC_RESPALDO_COMERCIAL!=="1"||env.QC_RESPALDO_POLITICA_READY!=="1")return json({error:"Exportación deshabilitada"},503,true);
     const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("principal"));
     const r=await stub.fetch("https://interno/mantenimiento/respaldo-exportar");
     if(!r.ok)return json({error:"Copia no disponible"},503,true);
     const disposition=r.headers.get("Content-Disposition")||"";
     if(!/^attachment; filename="QC_RESPALDO_\d{4}-\d{2}-\d{2}\.json"$/.test(disposition))return json({error:"Copia no confirmada"},503,true);
     return new Response(r.body,{headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":disposition,"Access-Control-Allow-Origin":PANEL,"Access-Control-Expose-Headers":"Content-Disposition","Vary":"Origin"}});
    }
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
