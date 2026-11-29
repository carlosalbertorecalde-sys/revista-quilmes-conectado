// Solo planificación: no realiza borrados.
export function planLimpieza(manifests,objects,now){
  if(!Array.isArray(manifests)||manifests.length!==2||!Array.isArray(objects)||!Number.isFinite(now))throw Error("Inventario o ediciones incompletos");
  const protectedKeys=new Set();
  const keyRE=/^qc\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
  const origin="https://revista-quilmes-admin.carlosalbertorecalde.workers.dev";
  for(const m of manifests){
    if(!m||!Number.isInteger(m._pages)||m._pages<1||typeof m._layouts!=="object"||!m._layouts||Array.isArray(m._layouts))throw Error("Edición inválida");
    for(const [slot,item] of Object.entries(m)){
      if(!/^\d+$/.test(slot))continue;
      if(!item||typeof item.image!=="string")throw Error("Referencia inválida");
      if(item.image.startsWith(origin+"/imagenes/")){
        const key=item.image.slice((origin+"/imagenes/").length);
        if(!keyRE.test(key))throw Error("Referencia R2 inválida");
        protectedKeys.add(key);
      }else if(!/^anuncios\/[A-Za-z0-9._-]+\.(webp|png|jpe?g)$/i.test(item.image))throw Error("Origen desconocido; no limpiar");
    }
  }
  const index=new Map();
  for(const o of objects){if(!o||typeof o.key!=="string"||index.has(o.key)||!Number.isFinite(o.uploaded)||!Number.isSafeInteger(o.size)||o.size<0)throw Error("Objeto inválido");index.set(o.key,o);}
  for(const key of protectedKeys)if(!index.has(key))throw Error("Objeto referenciado ausente; no limpiar");
  const candidates=objects.filter(o=>keyRE.test(o.key)&&!protectedKeys.has(o.key)&&o.uploaded<=now-7*86400000);
  return {protegidos:protectedKeys.size,candidatos:candidates.map(o=>o.key),bytes:candidates.reduce((a,o)=>a+o.size,0),soloInforme:true};
}
