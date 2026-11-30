// El espacio QA no permite acceder a archivos ajenos ni a los registros de producción.
export function depositoQA(bucket){
 const base="qc-portal-qa/";
 const key=k=>{if(typeof k!=="string"||!/^solicitudes\/v2\/(registros|adjuntos)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(k))throw Error("Clave QA inválida");return base+k};
 return {get:k=>bucket.get(key(k)),put:(k,v,o)=>bucket.put(key(k),v,o),list:o=>{if(o.prefix!=="solicitudes/v2/registros/")throw Error("Prefijo QA inválido");return bucket.list({...o,prefix:base+o.prefix})}};
}
