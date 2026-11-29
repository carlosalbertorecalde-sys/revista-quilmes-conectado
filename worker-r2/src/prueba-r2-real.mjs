import {CuotaQC} from "./worker.mjs";
import {autorizarMonitor} from "./monitor.mjs";
import {firma,verificarFirma,claveValida} from "./seguridad.mjs";
export {CuotaQC};
const HEADERS={"Cache-Control":"no-store"};
export default {async fetch(request,env){
 if(!await autorizarMonitor(request,env.QC_MONITOR_SECRET))return new Response(null,{status:401,headers:HEADERS});
 const p=new URL(request.url).pathname;
 const stub=env.QC_CUOTA.get(env.QC_CUOTA.idFromName("prueba-unica"));
 if(p==="/estado"&&request.method==="GET")return stub.fetch("https://interno/estado");
 if(p==="/carga"&&request.method==="POST"){
  const data=await request.arrayBuffer();
  if(data.byteLength>1000||request.headers.get("Content-Type")!=="image/webp")return new Response(null,{status:400});
  const r=await stub.fetch("https://interno/carga",{method:"POST",body:data});
  if(!r.ok)return r;
  const saved=await r.json();
  const exp=Math.floor(Date.now()/1000)+60;
  const sig=await firma(env.QC_MONITOR_SECRET,saved.key,exp);
  return Response.json({...saved,exp,sig},{status:201});
 }
 if(p.startsWith("/imagen/")&&request.method==="GET"){
  const key=p.slice(8),u=new URL(request.url);
  if(!claveValida(key)||!await verificarFirma(env.QC_MONITOR_SECRET,key,u.searchParams.get("exp"),u.searchParams.get("sig"),Date.now()))return new Response(null,{status:403});
  return stub.fetch("https://interno/objeto/"+key);
 }
 return new Response(null,{status:404});
}};
