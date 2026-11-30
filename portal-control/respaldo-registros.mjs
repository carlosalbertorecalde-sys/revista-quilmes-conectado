// Núcleo aislado. No se importa desde el Worker ni se ejecuta en producción.
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const prefix='solicitudes/v2/registros/';
const maxBytes=2_000_000;
const fields=['id','person','business','phone','address','edition','format','payment','adType','receiptType','payState','adState','included','created','updated'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function checkRecord(key,meta){
 if(!meta||typeof meta!=='object'||!uuid.test(meta.id)||key!==prefix+meta.id)throw Error('Registro inválido');
 if(!fields.every(f=>typeof meta[f]==='string')||!Number.isFinite(Date.parse(meta.created))||!Number.isFinite(Date.parse(meta.updated)))throw Error('Metadatos inválidos');
 return Object.fromEntries(fields.map(f=>[f,meta[f]]));
}
function hex(bytes){return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}
function unhex(s){if(typeof s!=='string'||s.length%2||!/^[a-f0-9]+$/.test(s)||s.length>maxBytes*2+128)throw Error('Copia inválida');return Uint8Array.from(s.match(/../g),v=>parseInt(v,16))}
const aad=enc.encode('QC-registros-comerciales-v1');
async function keyFor(raw){if(!(raw instanceof Uint8Array)||raw.length!==32)throw Error('Clave de respaldo inválida');return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])}
// El adaptador debe ejecutar la lectura completa bajo exclusión de escrituras del controlador principal.
export async function crearCopia({leerConsistente,guardarPrivado,clave,ahora=new Date()}){
 if(typeof leerConsistente!=='function'||typeof guardarPrivado!=='function')throw Error('Adaptadores no disponibles');
 const key=await keyFor(clave);
 const records=await leerConsistente(async list=>{
   const all=[],seen=new Set(),cursors=new Set();let cursor,bytes=0;
   do{
     const page=await list({prefix,limit:100,include:['customMetadata'],...(cursor?{cursor}:{})});
     if(!Array.isArray(page?.objects)||typeof page.truncated!=='boolean')throw Error('Inventario incompleto');
     for(const o of page.objects){
       const record=checkRecord(o.key,o.customMetadata);
       if(seen.has(record.id))throw Error('Registro duplicado');
       seen.add(record.id);bytes+=enc.encode(JSON.stringify(record)).length+1;
       if(bytes>maxBytes-1024)throw Error('Copia excede capacidad del candidato');
       all.push(record);
     }
     cursor=page.truncated?page.cursor:undefined;
     if(page.truncated&&(!cursor||typeof cursor!=='string'||cursors.has(cursor)))throw Error('Paginación incompleta');
     if(cursor)cursors.add(cursor);
   }while(cursor);
   return all.sort((a,b)=>a.id.localeCompare(b.id));
 });
 const created=ahora.toISOString();
 const plain=enc.encode(JSON.stringify({version:1,created,records}));
 if(plain.length>maxBytes)throw Error('Copia excede capacidad del candidato');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,plain));
 const body=JSON.stringify({version:1,iv:hex(iv),cipher:hex(cipher)});
 const path='respaldos/v1/registros/'+created.slice(0,10)+'/'+crypto.randomUUID()+'.json';
 // El adaptador debe reservar cuota y operaciones, escribir sin sobrescribir, y confirmar lectura íntegra.
 const confirmation=await guardarPrivado({path,body,bytes:enc.encode(body).length,onlyIf:{etagDoesNotMatch:'*'}});
 if(confirmation!==true)throw Error('Respaldo no confirmado');
 return {path,count:records.length,created};
}
// Recuperación de solo lectura: no escribe ni altera registros activos.
export async function verificarCopia(body,clave){
 if(typeof body!=='string'||body.length>maxBytes*2+256)throw Error('Copia inválida');
 const e=JSON.parse(body);
 if(e.version!==1||typeof e.iv!=='string'||e.iv.length!==24)throw Error('Versión inválida');
 const key=await keyFor(clave);
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(e.iv),additionalData:aad},key,unhex(e.cipher));
 const d=JSON.parse(dec.decode(plain));
 if(d.version!==1||!Number.isFinite(Date.parse(d.created))||!Array.isArray(d.records))throw Error('Contenido inválido');
 const seen=new Set();
 const records=d.records.map(r=>{const m=checkRecord(prefix+r.id,r);if(seen.has(m.id))throw Error('Registro duplicado');seen.add(m.id);return m});
 return {created:d.created,records};
}
