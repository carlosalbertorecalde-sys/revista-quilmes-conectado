import {CuotaQC} from "./worker.mjs";
import {autorizarMonitor} from "./monitor.mjs";
export {CuotaQC};
const key="qc/1a9d593d-c77b-4e7c-b765-0d96d295d3a4.webp";
export default {async fetch(request,env){
 if(!await autorizarMonitor(request,env.QC_MONITOR_SECRET))return new Response(null,{status:401});
 if(request.method!=="POST"||new URL(request.url).pathname!=="/retirar-prueba")return new Response(null,{status:404});
 await env.QC_IMAGENES.delete(key);
 if(await env.QC_IMAGENES.head(key))return Response.json({retirado:false},{status:503});
 return Response.json({retirado:true});
}};
