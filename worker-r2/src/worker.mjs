import { ControlCarga } from "./control.mjs";
export class CuotaQC {
  constructor(ctx,env){this.control=new ControlCarga(ctx.storage,env.QC_IMAGENES)}
  async fetch(request){
    try{
      const path=new URL(request.url).pathname;
      if(request.method==="GET"&&path==="/estado")return Response.json(await this.control.estado());
      if(request.method==="POST"&&path==="/carga"){
        const key="qc/"+crypto.randomUUID()+".webp";
        const r=await this.control.guardar(key,await request.arrayBuffer());
        return Response.json(r,{status:r.status});
      }
      return new Response("Not found",{status:404});
    }catch{return Response.json({error:"Control de almacenamiento no disponible; carga no confirmada"},{status:503})}
  }
}
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(request.method==="GET"&&path==="/")return new Response("Hello World!");
    if(request.method==="GET"&&path==="/health")return Response.json({servicio:"quilmes-conectado-r2",vinculacion:Boolean(env.QC_IMAGENES),control:Boolean(env.QC_CUOTA),cargasHabilitadas:false},{headers:{"Cache-Control":"no-store"}});
    // No existe acceso público a la instancia de control, ni a las imágenes.
    // La autenticación y el panel se integrarán antes de habilitar rutas.
    return new Response("Not found",{status:404});
  }
};
