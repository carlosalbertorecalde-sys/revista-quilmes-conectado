import { evaluarEspacio } from "./cuota.mjs";
export function reservar(estado,bytes){
  if(!estado||estado.version!==1||!Array.isArray(estado.avisos))throw Error("Inventario no disponible");
  if(!Number.isSafeInteger(bytes)||bytes<=0)throw Error("Tamaño inválido");
  const r=evaluarEspacio(estado.bytes,0,bytes);
  if(!r.permitido)return {estado,resultado:r};
  const avisos=[...estado.avisos];
  for(const limite of [7000000000,8000000000])if(estado.bytes<limite&&r.proyectado>=limite&&!avisos.some(a=>a.umbral===limite))avisos.push({umbral:limite,bytes:r.proyectado,estado:"pendiente"});
  return {estado:{version:1,bytes:r.proyectado,avisos},resultado:r};
}
export async function inventariar(bucket){
  let bytes=0,cursor,seen=new Set();
  for(let i=0;i<100;i++){
    const page=await bucket.list({limit:1000,...(cursor?{cursor}:{})});
    if(!Array.isArray(page.objects)||typeof page.truncated!=="boolean")throw Error("Inventario inválido");
    for(const o of page.objects){if(!Number.isSafeInteger(o.size)||o.size<0)throw Error("Tamaño inválido");bytes+=o.size;if(!Number.isSafeInteger(bytes))throw Error("Desbordamiento")}
    if(!page.truncated)return bytes;
    if(!page.cursor||seen.has(page.cursor))throw Error("Paginación inválida");
    cursor=page.cursor;seen.add(cursor);
  }
  throw Error("Inventario demasiado grande; cargas deshabilitadas");
}
export class ControlCarga {
  constructor(store,bucket){this.store=store;this.bucket=bucket;this.cola=Promise.resolve()}
  serial(fn){const next=this.cola.then(fn);this.cola=next.catch(()=>{});return next}
  async estado(){
    return this.serial(async()=>{
      let s=await this.store.get("cuota");
      if(!s){const bytes=await inventariar(this.bucket);s={version:1,bytes,avisos:[7000000000,8000000000].filter(n=>bytes>=n).map(umbral=>({umbral,bytes,estado:"pendiente"}))};await this.store.put("cuota",s)}
      evaluarEspacio(s.bytes,0,0);if(s.version!==1||!Array.isArray(s.avisos))throw Error("Estado inválido");
      return s;
    });
  }
  async guardar(key,data){
    if(!/^qc\/[a-f0-9-]{36}\.webp$/.test(key)||!(data instanceof ArrayBuffer)||data.byteLength<12||data.byteLength>5000000)throw Error("Carga inválida");
    const h=new Uint8Array(data,0,12);if(String.fromCharCode(...h.slice(0,4))!=="RIFF"||String.fromCharCode(...h.slice(8,12))!=="WEBP")throw Error("Formato inválido");
    await this.estado();
    const r=await this.serial(async()=>{const s=await this.store.get("cuota");const next=reservar(s,data.byteLength);if(next.resultado.permitido)await this.store.put("cuota",next.estado);return next.resultado});
    if(!r.permitido)return {ok:false,status:507,...r};
    // Nunca devolver el espacio si el resultado de R2 es incierto.
    // El contador persistente conserva la reserva incluso tras reiniciar.
    const stored=await this.bucket.put(key,data,{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"image/webp"}});
    if(!stored)throw Error("Carga no confirmada; reserva conservada");
    return {ok:true,status:201,key,...r};
  }
}
