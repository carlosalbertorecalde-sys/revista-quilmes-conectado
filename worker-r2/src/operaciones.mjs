export function reservarOperacion(prev,clase,now){
 if(!["A","B"].includes(clase)||!Number.isFinite(now))throw Error("Operación inválida");
 const dia=new Date(now).toISOString().slice(0,10);
 if(prev&&(!/^\d{4}-\d{2}-\d{2}$/.test(prev.dia)||!Number.isSafeInteger(prev.A)||!Number.isSafeInteger(prev.B)||prev.A<0||prev.B<0||prev.dia>dia))throw Error("Contador inválido");
 const actual=prev?.dia===dia?prev:{dia,A:0,B:0},limites={A:10000,B:20000};
 if(actual[clase]>=limites[clase])return {permitido:false,estado:actual};
 return {permitido:true,estado:{...actual,[clase]:actual[clase]+1}};
}

export class PresupuestoR2{
 constructor(store,bucket){this.store=store;this.bucket=bucket;this.cola=Promise.resolve()}
 async usar(clase){
  const next=this.cola.then(async()=>{const r=reservarOperacion(await this.store.get("operaciones"),clase,Date.now());if(!r.permitido)throw Error("Límite preventivo de operaciones R2 alcanzado");await this.store.put("operaciones",r.estado)});
  this.cola=next.catch(()=>{});await next;
 }
 async list(opts){try{await this.usar("A")}catch{throw Error("QC-E4")}try{return await this.bucket.list(opts)}catch{throw Error("QC-E5")}}
 async put(key,data,opts){await this.usar("A");return this.bucket.put(key,data,opts)}
 async get(key){await this.usar("B");return this.bucket.get(key)}
 async delete(keys){if(!Array.isArray(keys)||!keys.length||keys.length>100||keys.some(k=>!/^qc\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/.test(k)))throw Error("Claves de limpieza inválidas");await this.usar("A");return this.bucket.delete(keys)}
 async head(key){await this.usar("B");return this.bucket.head(key)}
}

export function reconciliarEstado(s,bytes){
 if(!s||s.version!==1||!Array.isArray(s.avisos)||!Number.isSafeInteger(bytes)||bytes<0)throw Error("Inventario inválido");
 const avisos=[...s.avisos];
 for(const umbral of [7000000000,8000000000])if(bytes>=umbral&&!avisos.some(a=>a.umbral===umbral))avisos.push({umbral,bytes,estado:"pendiente"});
 const next={...s,bytes,avisos};
 if(next.bloqueoBytes!==undefined&&bytes<next.bloqueoBytes)delete next.bloqueoBytes;
 return next;
}
