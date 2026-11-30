import { WorkerEntrypoint } from "cloudflare:workers";
import {portalPermitido} from "../../portal-control/acceso-portal.mjs";
export {CuotaQC,default} from "./worker.mjs";
export class PortalAnunciantes extends WorkerEntrypoint {
 async fetch(request){
  if(!this.env.QC_CUOTA)return new Response(null,{status:503});
  const url=new URL(request.url);
  if(request.method!=="POST"||!["/put","/get","/list","/rate"].includes(url.pathname))return new Response(null,{status:404});
  let tipo;
  if(url.pathname==="/rate"){try{const raw=await request.clone().text();if(raw.length>512)return new Response(null,{status:413});tipo=JSON.parse(raw).tipo}catch{return new Response(null,{status:400})}}
  if(!portalPermitido(this.env,url.pathname,tipo))return new Response(null,{status:503});
  url.pathname="/portal"+url.pathname;
  return this.env.QC_CUOTA.get(this.env.QC_CUOTA.idFromName("principal")).fetch(new Request(url,request));
 }
}

export class PortalPruebas extends WorkerEntrypoint {
 async fetch(request){
  if(this.env.QC_CUOTA_CONJUNTA_READY!=="1"||this.env.QC_PORTAL_QA!=="1"||!this.env.QC_CUOTA)return new Response(null,{status:503});
  const url=new URL(request.url);
  if(request.method!=="POST"||!["/put","/get","/list","/rate"].includes(url.pathname))return new Response(null,{status:404});
  url.pathname="/qa-portal"+url.pathname;
  return this.env.QC_CUOTA.get(this.env.QC_CUOTA.idFromName("principal")).fetch(new Request(url,request));
 }
}
