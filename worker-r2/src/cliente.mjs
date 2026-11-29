// Cliente para futura integración de las cargas. No guarda credenciales.
export async function subirImagen(bytes,token,fetcher=fetch){
  if(!(bytes instanceof Uint8Array)||bytes.byteLength<12||bytes.byteLength>5000000)throw Error("Imagen WebP de hasta 5 MB requerida.");
  if(typeof token!=="string"||!token.trim())throw Error("Conectá la administración.");
  const response=await fetcher("https://revista-quilmes-admin.carlosalbertorecalde.workers.dev/api/carga",{method:"POST",headers:{"Authorization":"Bearer "+token,"Content-Type":"image/webp"},body:bytes,redirect:"error",cache:"no-store"});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.ok!==true)throw Error(response.status===507?"Almacenamiento próximo a 9 GB: carga bloqueada.":result.error||"Carga R2 no confirmada.");
  if(typeof result.key!=="string"||!/^qc\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/.test(result.key))throw Error("Referencia R2 inválida.");
  return "https://revista-quilmes-admin.carlosalbertorecalde.workers.dev/imagenes/"+result.key;
}
