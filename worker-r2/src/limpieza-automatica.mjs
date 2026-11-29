import {planLimpieza} from "./limpieza.mjs";
import {edicionesGit,inventarioObjetos} from "./revision.mjs";
const DAY=86400000,KEY=/^qc\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
const canon=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
export async function leerEdicionesSeguras(fetcher=(url,init)=>globalThis.fetch(url,init)){
 const git=await edicionesGit((url,init)=>fetcher(url,{...init,headers:{Accept:"application/json","User-Agent":"Quilmes-Conectado","Cache-Control":"no-cache"}}));
 const pages=await Promise.all(["anuncios.json","borrador.json"].map(async p=>{
  const r=await fetcher("https://revista-quilmes-conectado.pages.dev/"+p+"?qc_limpieza="+Date.now(),{headers:{Accept:"application/json","User-Agent":"Quilmes-Conectado","Cache-Control":"no-cache"},redirect:"manual"});
  if(!r.ok)throw Error("Pages no disponible");return r.json();
 }));
 if(canon(git.manifests)!==canon(pages))throw Error("Ediciones no coinciden");
 return git;
}
function plan(ms,objects,now){
 const p=planLimpieza(ms,objects,now);
 // Proteger también cualquier referencia en metadatos, tapas o campos futuros.
 const all=JSON.stringify(ms);
 const protectedExtra=objects.filter(o=>KEY.test(o.key)&&all.includes(o.key)).map(o=>o.key);
 const extra=new Set(protectedExtra);
 return {...p,candidatos:p.candidatos.filter(k=>!extra.has(k))};
}
export async function limpiezaSegura(store,bucket,now,read=leerEdicionesSeguras){
 const previous=await store.get("limpiezaAutoV1");
 if(previous&&(!Number.isFinite(previous.at)||previous.at>now))throw Error("Registro inválido");
 if(previous&&now-previous.at<(previous.status?.estado==="suspendida"?15*60000:DAY))return {revisado:false,...previous.status};
 // Un fallo no conserva antigüedad: se reinicia la cuarentena tras interrupciones.
 const old=previous?.status?.estado==="verificada"&&now-previous.at<=2*DAY?previous.first:{};
 const fail=async(motivo)=>{const status={at:now,estado:"suspendida",motivo,candidatos:0,eliminados:0};await store.put("limpiezaAutoV1",{at:now,first:{},status});return {revisado:true,...status}};
 let s,objects,p;
 try{s=await read()}catch{return fail("lectura-ediciones")}
 try{objects=await inventarioObjetos(bucket);p=plan(s.manifests,objects,now)}catch{return fail("inventario-o-referencias")}
 const first={},ready=[];
 for(const k of p.candidatos){const since=old?.[k];first[k]=Number.isFinite(since)&&since<=now?since:now;if(now-first[k]>=7*DAY)ready.push(k)}
 let deleted=0;
 if(ready.length){
  try{
   const latest=await read();
   if(latest.head!==s.head||canon(latest.manifests)!==canon(s.manifests))return fail("edicion-cambio");
   const verified=new Set(plan(latest.manifests,objects,now).candidatos);
   // Acotado; no se aceptan claves ni instantáneas de solicitudes externas.
   const keys=ready.filter(k=>KEY.test(k)&&verified.has(k)).slice(0,100);
   if(keys.length){await bucket.delete(keys);deleted=keys.length;for(const k of keys)delete first[k]}
  }catch{return fail("revalidacion-o-borrado")}
 }
 const status={at:now,estado:"verificada",candidatos:Object.keys(first).length,eliminados:deleted};
 await store.put("limpiezaAutoV1",{at:now,first,status});
 return {revisado:true,...status};
}
