// Núcleo aislado: integrar en el único Durable Object de cuota antes de activar.
export const LIMITE=9_000_000_000;
const KEY='cuota-compartida-v1';
const sources=['revista','anunciantes'];
function entero(n){if(!Number.isSafeInteger(n)||n<0)throw Error('Contador inválido');return n}
function total(s){if(s?.version!==1)throw Error('Inventario no inicializado');return entero(entero(s.revista)+entero(s.anunciantes)+entero(s.otros))}
export function proyectar(s,bytes){const actual=total(s),proyectado=entero(actual+entero(bytes));return {actual,proyectado,permitido:proyectado<LIMITE,nivel:proyectado>=LIMITE?9:proyectado>=8_000_000_000?8:proyectado>=7_000_000_000?7:0}}
export async function inventario(bucket){
 let bytes=0,cursor;const seen=new Set();
 for(let i=0;i<100;i++){
  const p=await bucket.list({limit:1000,...(cursor?{cursor}:{})});
  if(!Array.isArray(p.objects)||typeof p.truncated!=='boolean')throw Error('Inventario inválido');
  for(const o of p.objects)bytes=entero(bytes+entero(o.size));
  if(!p.truncated)return bytes;
  if(typeof p.cursor!=='string'||!p.cursor||seen.has(p.cursor))throw Error('Paginación inválida');
  seen.add(p.cursor);cursor=p.cursor;
 }
 throw Error('Inventario incompleto');
}
// Un solo ejemplar por cuenta en un Durable Object; todos los escritores deben usarlo.
// No exponer este objeto ni aceptar bytes declarados por clientes.
export class CuotaCompartida{
 constructor(store){this.store=store;this.queue=Promise.resolve()}
 serial(fn){const p=this.queue.then(fn);this.queue=p.catch(()=>{});return p}
 // Sólo bajo exclusión de TODOS los escritores externos. No sustituye inventario de cuenta.
 async conciliar(buckets,otros,exclusividad){
  return this.serial(async()=>{
   if(exclusividad!==true)throw Error('Escritores no coordinados');
   const [revista,anunciantes]=await Promise.all(sources.map(k=>inventario(buckets[k])));
   const s={version:1,revista,anunciantes,otros:entero(otros),bloqueo:false};total(s);
   await this.store.put(KEY,s);return s;
  });
 }
 // Conserva reservas si falla el PUT: nunca supone que un error implica ausencia de datos.
 // bytes incluye todo el valor serializado, claves y metadatos estimados conservadoramente.
 async escribir(origen,bytes,write){
  if(!sources.includes(origen)||entero(bytes)===0||typeof write!=='function')throw Error('Carga inválida');
  return this.serial(async()=>{
   const s=await this.store.get(KEY),r=proyectar(s,bytes);
   if(!r.permitido){await this.store.put(KEY,{...s,bloqueo:true});return {...r,ok:false,status:507}}
   await this.store.put(KEY,{...s,[origen]:entero(s[origen]+bytes)});
   const result=await write();
   if(!result)throw Error('Escritura no confirmada; reserva conservada');
   return {...r,ok:true,status:201};
  });
 }
 async estado(){return this.serial(async()=>{const s=await this.store.get(KEY);return {...s,...proyectar(s,0)}})}
}
