import {crearCopia,verificarCopia} from '../../portal-control/respaldo-registros.mjs';
const size=x=>new TextEncoder().encode(x).length;
const marker='respaldoComercialV1';
export function claveRespaldo(raw){
 if(typeof raw!=='string'||!/^[a-fA-F0-9]{64}$/.test(raw))throw Error('Clave de respaldo no configurada');
 return Uint8Array.from(raw.match(/../g),x=>parseInt(x,16));
}
// Instancia exclusiva del Durable Object principal. Sin ruta pública.
export class RespaldoComercial{
 constructor({control,bucket,store,usarOperacion,clave}){
  if(!control||!bucket||!store||typeof usarOperacion!=='function')throw Error('Control de respaldo no disponible');
  this.control=control;this.bucket=bucket;this.store=store;this.usarOperacion=usarOperacion;this.clave=clave;this.cola=Promise.resolve();
 }
 diario(ahora=new Date()){
  const job=this.cola.then(()=>this.ejecutar(ahora));this.cola=job.catch(()=>{});return job;
 }
 async ejecutar(ahora){
  const dia=ahora.toISOString().slice(0,10);
  if(!(this.clave instanceof Uint8Array)||this.clave.length!==32)throw Error('Clave de respaldo no configurada');
  const prev=await this.store.get(marker);
  if(prev?.dia>dia)throw Error('Fecha de respaldo inválida');
  if(prev?.dia===dia){
   if(prev.estado==='confirmado')return {realizado:false,estado:'confirmado'};
   // No reintentar una escritura ambigua en el mismo día.
   throw Error('Respaldo anterior no confirmado');
  }
  await this.control.estado();
  const ultimaConfirmada=prev?.estado==='confirmado'?{dia:prev.dia,path:prev.path}:prev?.ultimaConfirmada;
  await this.store.put(marker,{dia,estado:'pendiente',...(ultimaConfirmada?{ultimaConfirmada}:{})});
  try{
   const r=await crearCopia({
    clave:this.clave,ahora,
    leerConsistente:fn=>this.control.serial(()=>fn(async options=>{
      await this.usarOperacion('A');return this.bucket.list(options);
    })),
    guardarPrivado:async({path,body,bytes,onlyIf})=>{
      if(!/^respaldos\/v1\/registros\/\d{4}-\d{2}-\d{2}\/[a-f0-9-]{36}\.json$/.test(path)||size(body)!==bytes||onlyIf?.etagDoesNotMatch!=='*')throw Error('Copia inválida');
      const options={onlyIf,httpMetadata:{contentType:'application/json'}};
      const reserved=bytes+size(path)+size(JSON.stringify(options))+1024;
      const result=await this.control.guardarPortal(reserved,async()=>{
       await this.usarOperacion('A');
       const stored=await this.bucket.put(path,body,options);
       if(!stored)return false;
       await this.usarOperacion('B');
       const read=await this.bucket.get(path);
       return !!read&&typeof read.text==='function'&&await read.text()===body;
      });
      if(!result.ok)throw Object.assign(Error('Límite preventivo de respaldo'),{status:result.status});
      return true;
    }
   });
   await this.store.put(marker,{dia,estado:'confirmado',path:r.path,count:r.count,ultimaConfirmada:{dia,path:r.path}});
   return {realizado:true,estado:'confirmado',count:r.count};
  }catch(e){
   await this.store.put(marker,{dia,estado:e?.status===507?'cuota':'no-confirmado',...(ultimaConfirmada?{ultimaConfirmada}:{})});
   throw Error(e?.status===507?'Respaldo bloqueado por cuota':'Respaldo no confirmado');
  }
 }
}

export async function estadoRespaldo(store,env,ahora=new Date()){
 if(env.QC_RESPALDO_COMERCIAL!=='1')return {estado:'deshabilitado'};
 if(env.QC_RESPALDO_POLITICA_READY!=='1'||env.QC_CUOTA_CONJUNTA_READY!=='1'||!env.QC_ADVERTISERS||typeof env.QC_RESPALDO_KEY!=='string'||!/^[a-fA-F0-9]{64}$/.test(env.QC_RESPALDO_KEY))return {estado:'configuracion-incompleta'};
 const today=ahora.toISOString().slice(0,10),prev=await store.get(marker);
 if(!prev)return {estado:'sin-copia'};
 if(!/^\d{4}-\d{2}-\d{2}$/.test(prev.dia)||prev.dia>today||!['confirmado','pendiente','cuota','no-confirmado'].includes(prev.estado))return {estado:'no-verificable'};
 const age=(Date.parse(today)-Date.parse(prev.dia))/86400000;
 if(!Number.isInteger(age)||age<0)return {estado:'no-verificable'};
 if(prev.estado!=='confirmado')return {estado:prev.estado,dia:prev.dia};
 return {estado:age===0?'confirmado':age===1?'copia-anterior':'atrasado',dia:prev.dia};
}

export async function exportarUltimaCopia({store,env,control,usarOperacion}){
 if(env.QC_RESPALDO_COMERCIAL!=='1'||env.QC_RESPALDO_POLITICA_READY!=='1'||env.QC_RESPALDO_EXPORT_READY!=='1'||env.QC_CUOTA_CONJUNTA_READY!=='1'||!env.QC_ADVERTISERS)throw Error('Exportación deshabilitada');
 const clave=claveRespaldo(env.QC_RESPALDO_KEY);
 return control.serial(async()=>{
  const s=await store.get(marker);
  const p=s?.estado==='confirmado'?{dia:s.dia,path:s.path}:s?.ultimaConfirmada;
  if(!p||typeof p.dia!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(p.dia)||typeof p.path!=='string'||!/^respaldos\/v1\/registros\/\d{4}-\d{2}-\d{2}\/[a-f0-9-]{36}\.json$/.test(p.path)||p.path.split('/')[3]!==p.dia)throw Error('Copia no confirmada');
  await usarOperacion('B');
  const obj=await env.QC_ADVERTISERS.get(p.path);
  if(!obj||!Number.isSafeInteger(obj.size)||obj.size>4_000_256)throw Error('Copia no disponible');
  const body=await obj.text();
  if(size(body)!==obj.size)throw Error('Copia incompleta');
  const verified=await verificarCopia(body,clave);
  if(verified.created.slice(0,10)!==p.dia)throw Error('Fecha no coincide');
  return {body,dia:p.dia};
 });
}
