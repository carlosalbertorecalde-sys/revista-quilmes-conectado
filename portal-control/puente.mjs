// Se ejecuta exclusivamente dentro del Durable Object compartido, nunca en la ruta pública.
const keyOk=k=>typeof k==='string'&&/^solicitudes\/v2\/(registros|adjuntos)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(k);
const size=s=>new TextEncoder().encode(s).byteLength;
const json=(value,status=200)=>Response.json({ok:status===200,value},{status});
const allowedOptions=o=>o&&Object.keys(o).every(k=>['customMetadata','httpMetadata','onlyIf'].includes(k))&&o.httpMetadata?.contentType==='application/json'&&o.onlyIf&&Object.keys(o.onlyIf).length===1&&(o.onlyIf.etagDoesNotMatch==='*'||typeof o.onlyIf.etagMatches==='string')&&(!o.customMetadata||Object.values(o.customMetadata).every(v=>typeof v==='string'));
export function puentePortal({bucket,cuota,usarOperacion,serialLectura}){
 if(!bucket||!cuota||typeof usarOperacion!=='function'||typeof serialLectura!=='function')throw Error('Control no disponible');
 return async request=>{
  try{
   if(request.method!=='POST')return json(null,405);
   const action=new URL(request.url).pathname;
   const raw=await request.text();if(size(raw)>10_100_000)return json(null,413);
   const d=JSON.parse(raw);
   if(action==='/put'){
    if(!keyOk(d.key)||typeof d.value!=='string'||!allowedOptions(d.options))return json(null,400);
    const adjunto=d.key.includes('/adjuntos/');
    if(adjunto&&(d.options.customMetadata||d.options.onlyIf.etagDoesNotMatch!=='*'))return json(null,400);
    if(size(d.value)>(adjunto?9_500_000:4096)||size(JSON.stringify(d.options))>4096)return json(null,413);
    const bytes=size(d.key)+size(d.value)+size(JSON.stringify(d.options))+1024;
    let stored;
    const r=await cuota.escribir('anunciantes',bytes,async()=>{
      await usarOperacion('A');stored=await bucket.put(d.key,d.value,d.options);
      // Fallo condicional confirmado: no liberar la reserva sin conciliación.
      return true;
    });
    if(!r.ok)return json(null,r.status);
    return json(stored?{etag:stored.etag}:null);
   }
   if(action==='/get'){
    if(!keyOk(d.key))return json(null,400);
    return serialLectura(async()=>{
     await usarOperacion('B');const o=await bucket.get(d.key);
     return json(o?{etag:o.etag,customMetadata:o.customMetadata||{},body:await o.text()}:null);
    });
   }
   if(action==='/list'){
    const o=d.options;
    if(!o||o.prefix!=='solicitudes/v2/registros/'||o.limit!==25||JSON.stringify(o.include)!=='["customMetadata"]'||(o.cursor!==undefined&&(typeof o.cursor!=='string'||o.cursor.length>4096)))return json(null,400);
    return serialLectura(async()=>{
     await usarOperacion('A');const r=await bucket.list({prefix:o.prefix,limit:25,include:['customMetadata'],...(o.cursor?{cursor:o.cursor}:{})});
     return json({objects:r.objects.map(x=>({customMetadata:x.customMetadata||{}})),truncated:r.truncated,cursor:r.truncated?r.cursor:null});
    });
   }
   return json(null,404);
  }catch{return json(null,503)}
 };
}
