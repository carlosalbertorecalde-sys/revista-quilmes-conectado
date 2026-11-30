// No fallback al bucket directo. Todas las operaciones pasan por el servicio interno.
export function depositoControlado(service){
 if(!service||typeof service.fetch!=='function')throw Error('Control de almacenamiento no disponible');
 async function call(action,payload){
  const r=await service.fetch(new Request('https://interno.qc/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));
  if(r.status===507)throw Object.assign(Error('Límite preventivo de almacenamiento alcanzado.'),{status:507});
  if(r.status===429)throw Object.assign(Error('Demasiadas solicitudes. Volvé a intentarlo más tarde.'),{status:429});
  if(!r.ok)throw Error('Control de almacenamiento no disponible');
  const d=await r.json();
  if(d?.ok!==true)throw Error('Respuesta de almacenamiento no confirmada');
  return d.value;
 }
 return {
  async intento(tipo,id){const allowed=await call('rate',{tipo,id});if(allowed!==true)throw Error('Control de intentos no confirmado');return true},
  async put(key,value,options){return call('put',{key,value,options})},
  async list(options){return call('list',{options})},
  async get(key){
   const o=await call('get',{key});if(o===null)return null;
   if(!o||typeof o.body!=='string'||typeof o.etag!=='string')throw Error('Objeto inválido');
   return {...o,json:async()=>JSON.parse(o.body)};
  }
 };
}
