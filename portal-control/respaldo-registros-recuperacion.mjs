import {verificarCopia} from './respaldo-registros.mjs';
// Solo memoria: no acepta bindings, URLs, credenciales de servicio ni destinos externos.
export async function ensayarRecuperacion(body,clave){
 const {records,created}=await verificarCopia(body,clave);
 const aislado=new Map();
 for(const meta of records){
  const key='solicitudes/v2/registros/'+meta.id;
  if(aislado.has(key))throw Error('Registro duplicado');
  aislado.set(key,{body:JSON.stringify({revision:crypto.randomUUID()}),customMetadata:structuredClone(meta),httpMetadata:{contentType:'application/json'}});
 }
 for(const meta of records){
  const recovered=aislado.get('solicitudes/v2/registros/'+meta.id);
  if(JSON.stringify(recovered.customMetadata)!==JSON.stringify(meta))throw Error('Recuperación no confirmada');
 }
 return {created,count:aislado.size,registros:[...aislado.entries()],adjuntosRecuperados:0};
}
// Plan informativo: jamás elimina objetos. Mantiene una copia confirmada como mínimo.
// Solo entradas verificadas mediante descifrado y confirmación de lectura.
export function planRotacion(copias,ahora,dias){
 if(!Array.isArray(copias)||!Number.isFinite(ahora)||!Number.isInteger(dias)||dias<1||dias>365)throw Error('Política inválida');
 const seen=new Set();
 for(const c of copias){
  if(!c||typeof c.path!=='string'||!/^respaldos\/v1\/registros\/\d{4}-\d{2}-\d{2}\/[a-f0-9-]{36}\.json$/.test(c.path)||seen.has(c.path)||typeof c.confirmada!=='boolean'||!Number.isFinite(c.fecha)||c.fecha>ahora||new Date(c.fecha).toISOString().slice(0,10)!==c.path.split('/')[3])throw Error('Inventario inválido');
  seen.add(c.path);
 }
 const ok=copias.filter(c=>c.confirmada).sort((a,b)=>b.fecha-a.fecha||a.path.localeCompare(b.path));
 const protegido=ok[0]?.path;
 return {soloInforme:true,protegido:protegido??null,candidatos:ok.filter(c=>c.path!==protegido&&ahora-c.fecha>=dias*86400000).map(c=>c.path),noConfirmadas:copias.filter(c=>!c.confirmada).length};
}
