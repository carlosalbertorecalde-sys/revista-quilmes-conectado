import { operationKey, operationMetadata, matchesOperation } from "./idempotencia.mjs";
import { limpiezaSegura } from "./limpieza-automatica.mjs";
import { evaluarEspacio } from "./cuota.mjs";
import { reconciliarEstado } from "./operaciones.mjs";
import { decidirAviso } from "./monitor.mjs";
import { planLimpieza } from "./limpieza.mjs";
import { edicionesGit, inventarioObjetos, segundaRevision } from "./revision.mjs";
export function reservar(estado,bytes){
  if(!estado||estado.version!==1||!Array.isArray(estado.avisos))throw Error("Inventario no disponible");
  if(!Number.isSafeInteger(bytes)||bytes<=0)throw Error("Tamaño inválido");
  const r=evaluarEspacio(estado.bytes,0,bytes);
  if(!r.permitido)return {estado,resultado:r};
  const avisos=[...estado.avisos];
  for(const limite of [7000000000,8000000000])if(estado.bytes<limite&&r.proyectado>=limite&&!avisos.some(a=>a.umbral===limite))avisos.push({umbral:limite,bytes:r.proyectado,estado:"pendiente"});
  return {estado:{...estado,version:1,bytes:r.proyectado,avisos},resultado:r};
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
  constructor(store,bucket,adicionales=null){this.store=store;this.bucket=bucket;this.adicionales=adicionales;this.cola=Promise.resolve()}
  async inventarioAdicional(){if(!this.adicionales||this.adicionales.length!==2)throw Error('Inventario conjunto no confirmado');let n=0;for(const b of this.adicionales)n+=await inventariar(b);if(!Number.isSafeInteger(n))throw Error('Inventario fuera de rango');return n}
  async inventarioConjunto(){return await inventariar(this.bucket)+(this.adicionales?await this.inventarioAdicional():0)}
  async guardarPortal(bytes,write){
    if(!this.adicionales||typeof write!=='function')throw Error('Control conjunto deshabilitado');
    await this.estado();return this.serial(async()=>{
      const s=await this.store.get('cuota');if(s.conjunta!==true)throw Error('Migración no confirmada');
      const next=reservar(s,bytes),r=next.resultado;
      if(!r.permitido){if(s.bloqueoBytes===undefined)await this.store.put('cuota',{...s,bloqueoBytes:s.bytes});return {ok:false,status:507,...r}}
      await this.store.put('cuota',next.estado);if(!await write())throw Error('Escritura no confirmada; reserva conservada');return {ok:true,status:201,...r};
    });
  }
  serial(fn){const next=this.cola.then(fn);this.cola=next.catch(()=>{});return next}
  async estado(){
    return this.serial(async()=>{
      let s=await this.store.get("cuota");
      if(!s){const bytes=await this.inventarioConjunto();s={version:1,bytes,avisos:[7000000000,8000000000].filter(n=>bytes>=n).map(umbral=>({umbral,bytes,estado:"pendiente"})),...(this.adicionales?{conjunta:true}:{})};await this.store.put("cuota",s)}
      if(s.conjunta===true&&!this.adicionales)throw Error('No reducir cuota conjunta a inventario parcial');
      if(this.adicionales&&s.conjunta!==true){evaluarEspacio(s.bytes,0,0);const bytes=Math.max(s.bytes,await inventariar(this.bucket))+await this.inventarioAdicional();s={...reconciliarEstado(s,bytes),conjunta:true};await this.store.put('cuota',s)}
      evaluarEspacio(s.bytes,0,0);if(s.version!==1||!Array.isArray(s.avisos))throw Error("Estado inválido");
      return s;
    });
  }
  async guardar(key,data,op=null){
    if(!/^qc\/[a-f0-9-]{36}\.webp$/.test(key)||!(data instanceof ArrayBuffer)||data.byteLength<12||data.byteLength>5000000)throw Error("Carga inválida");
    const h=new Uint8Array(data,0,12);if(String.fromCharCode(...h.slice(0,4))!=="RIFF"||String.fromCharCode(...h.slice(8,12))!=="WEBP")throw Error("Formato inválido");
    const meta=op===null?null:await operationMetadata(op,data);
    if(meta&&key!==operationKey(op))throw Error("Referencia de operación inválida");
    await this.estado();
    return this.serial(async()=>{
      const s=await this.store.get("cuota");
      if(meta){
        const existing=await this.bucket.head(key);
        if(existing){
          if(!matchesOperation(existing,meta,data.byteLength))return {ok:false,status:409,error:"Operación en conflicto; no se sobrescribió ninguna imagen"};
          return {ok:true,status:200,key,reused:true};
        }
      }
      const next=reservar(s,data.byteLength),r=next.resultado;
      if(!r.permitido){
        // Registrar el rechazo sin reservar bytes ni consumir operaciones R2.
        if(s.bloqueoBytes===undefined)await this.store.put("cuota",{...s,bloqueoBytes:s.bytes});
        return {ok:false,status:507,...r};
      }
      await this.store.put("cuota",next.estado);
      // Mantener el mutex durante el PUT: no reconciliar reservas activas.
      const stored=await this.bucket.put(key,data,{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"image/webp"},...(meta?{customMetadata:meta}:{})});
      if(!stored)throw Error("Carga no confirmada; reserva conservada");
      return {ok:true,status:201,key,...r};
    });
  }
  async reconciliar(now=Date.now()){
    await this.estado();
    return this.serial(async()=>{
      const day=new Date(now).toISOString().slice(0,10);
      const previous=await this.store.get("ultimaRevision");
      if(previous===day)return {revisado:false};
      const bytes=await this.inventarioConjunto();
      const next=reconciliarEstado(await this.store.get("cuota"),bytes);
      await this.store.put("cuota",next);
      await this.store.put("ultimaRevision",day);
      return {revisado:true,bytes};
    });
  }
  async limpiezaAutomatica(now=Date.now()){return this.serial(()=>limpiezaSegura(this.store,this.bucket,now))}
  async estadoMantenimiento(){
    return this.serial(async()=>{
      const dia=await this.store.get("ultimaRevision"),r=await this.store.get("revisionLimpieza");
      const auto=await this.store.get("limpiezaAutoV1");
      return {ultimaConciliacion:dia||null,automatica:auto?.status||null,revision:r?{at:r.at,protegidos:r.protegidos,candidatos:Object.keys(r.first).length,confirmados:r.confirmados.length,soloInforme:true}:null};
    });
  }
  async revisarLimpieza(now=Date.now(),snapshot=null){
    return this.serial(async()=>{
      const previous=await this.store.get("revisionLimpieza");
      if(previous&&now-previous.at<86400000)return {revisado:false,confirmados:previous.confirmados.length,soloInforme:true};
      const {head,manifests}=snapshot===null?await edicionesGit():snapshot;
      if(!/^[a-f0-9]{40}$/.test(head||'')||!Array.isArray(manifests)||manifests.length!==2)throw Error('Instantánea inválida');
      const objects=await inventarioObjetos(this.bucket);
      const plan=planLimpieza(manifests,objects,now);
      const next=segundaRevision(previous,plan,now,head);
      await this.store.put("revisionLimpieza",next);
      return {revisado:true,protegidos:next.protegidos,confirmados:next.confirmados.length,candidatos:plan.candidatos.length,soloInforme:true};
    });
  }
  async avisoGitHub(now=Date.now()){
    await this.estado();
    return this.serial(async()=>{
      const s=await this.store.get("cuota"),prev=await this.store.get("avisoGitHub");
      // Un intento rechazado también debe activar el aviso preventivo de nivel 9.
      const r=decidirAviso(s.bloqueoBytes!==undefined?Math.max(s.bytes,9000000000):s.bytes,prev,now);
      if(!prev||prev.level!==r.record.level||prev.day!==r.record.day)await this.store.put("avisoGitHub",r.record);
      return {notify:r.notify,level:r.notify?r.level:0};
    });
  }
  async procesarAvisos(send){
    await this.estado();
    return this.serial(async()=>{
      const s=await this.store.get("cuota");
      let enviados=0;
      for(let i=0;i<s.avisos.length;i++){
        if(s.avisos[i].estado!=="pendiente")continue;
        const result=await send(s.avisos[i]);
        s.avisos[i]={...s.avisos[i],estado:"enviado",messageId:result.messageId};
        await this.store.put("cuota",s);
        enviados++;
      }
      return {enviados};
    });
  }
}
