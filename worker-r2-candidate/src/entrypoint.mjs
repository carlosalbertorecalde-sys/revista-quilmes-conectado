import { WorkerEntrypoint } from "cloudflare:workers";
export {CuotaQC,default} from "./worker.mjs";
export class PortalAnunciantes extends WorkerEntrypoint {
 async fetch(request){
  if(this.env.QC_CUOTA_CONJUNTA_READY!=="1"||this.env.QC_PORTAL_INTERNO!=="1"||!this.env.QC_CUOTA)return new Response(null,{status:503});
  const url=new URL(request.url);
  if(request.method!=="POST"||!["/put","/get","/list","/rate"].includes(url.pathname))return new Response(null,{status:404});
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
